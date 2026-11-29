import type { Locale } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { normalizeArmenianPhone } from "@/domain/phone";
import { prisma } from "../db";
import { getSmsSender } from "../ports/sms";
import { hmac, randomToken, safeEqual, sha256, sixDigitCode } from "./crypto";

export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_PER_WINDOW = 3; // codes per phone per 10 minutes
export const SESSION_TTL_MS = 30 * 24 * 60 * 60_000;

const SMS_TEXT: Record<Locale, (code: string) => string> = {
  hy: (c) => `Vernor: ձեր մուտքի կոդը՝ ${c}`,
  ru: (c) => `Vernor: ваш код входа ${c}`,
  en: (c) => `Vernor: your login code is ${c}`,
};

export class RateLimitedError extends Error {
  constructor() {
    super("RATE_LIMITED");
  }
}

/** Step 1: send a 6-digit code. Only an HMAC of the code is stored. */
export async function requestCode(rawPhone: string, locale: Locale): Promise<{ phone: string; devCode?: string }> {
  const phone = normalizeArmenianPhone(rawPhone);
  if (!phone) throw new DomainError("VALIDATION", { field: "phone" });

  // In production a code must really reach the phone. Without a real SMS provider, login is closed,
  // unless DEMO_SHOW_CODES=1 (test mode: the code is shown on screen instead of sent).
  const sms = getSmsSender();
  const showOnScreen = !sms.real && (process.env.NODE_ENV !== "production" || process.env.DEMO_SHOW_CODES === "1");
  if (!sms.real && !showOnScreen) throw new DomainError("SMS_UNAVAILABLE");

  const recent = await prisma.otpCode.count({
    where: { phone, createdAt: { gt: new Date(Date.now() - 10 * 60_000) } },
  });
  if (recent >= OTP_MAX_PER_WINDOW) throw new RateLimitedError();

  const code = sixDigitCode();
  await prisma.otpCode.create({
    data: { phone, codeHash: hmac(`${phone}:${code}`), expiresAt: new Date(Date.now() + OTP_TTL_MS) },
  });
  await sms.send(phone, SMS_TEXT[locale](code));
  // No real SMS (development or test mode): show the code in the UI.
  const devCode = showOnScreen ? code : undefined;
  return { phone, devCode };
}

/**
 * Step 2: check the code. On success the user is created if new (phone = identity) and a
 * session is opened. Returns the raw session token for the cookie; only its hash is stored.
 */
export async function verifyCode(rawPhone: string, code: string, locale: Locale) {
  const phone = normalizeArmenianPhone(rawPhone);
  if (!phone || !/^\d{6}$/.test(code.trim())) throw new DomainError("VALIDATION", { field: "code" });

  const otp = await prisma.otpCode.findFirst({
    where: { phone, consumedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!otp || otp.attempts >= OTP_MAX_ATTEMPTS) throw new DomainError("VALIDATION", { field: "code", reason: "expired" });

  if (!safeEqual(otp.codeHash, hmac(`${phone}:${code.trim()}`))) {
    await prisma.otpCode.update({ where: { id: otp.id }, data: { attempts: { increment: 1 } } });
    throw new DomainError("VALIDATION", { field: "code", reason: "wrong" });
  }

  const token = randomToken();
  const user = await prisma.$transaction(async (tx) => {
    await tx.otpCode.update({ where: { id: otp.id }, data: { consumedAt: new Date() } });
    const u = await tx.user.upsert({ where: { phone }, create: { phone, locale }, update: {} });
    await tx.session.create({
      data: { userId: u.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + SESSION_TTL_MS) },
    });
    return u;
  });
  return { token, userId: user.id, isNew: !user.name };
}
