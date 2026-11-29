import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import type { Viewer } from "../actors";
import { prisma } from "../db";
import { hmac, safeEqual, sha256 } from "./crypto";
import { SESSION_TTL_MS } from "./otp";

const SESSION_COOKIE = "vr_session";
const ADMIN_COOKIE = "vr_admin";
const secure = process.env.NODE_ENV === "production";

export async function setSessionCookie(token: string) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

/** The logged-in user for this request, or null. Cached per request. */
export const getViewer = cache(async (): Promise<(Viewer & { name: string | null; phone: string }) | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: { include: { masterProfile: { select: { id: true } } } } },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return {
    userId: session.userId,
    masterId: session.user.masterProfile?.id ?? null,
    name: session.user.name,
    phone: session.user.phone,
  };
});

export async function logout() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.delete(SESSION_COOKIE);
}

// ─── Admin: a single env-var password for the MVP ───────────────────────────

const adminProof = () => hmac("vernor-admin");

export async function adminLogin(password: string): Promise<boolean> {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected || expected === "change-me" || !safeEqual(password, expected)) return false;
  (await cookies()).set(ADMIN_COOKIE, adminProof(), { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: 8 * 3600 });
  return true;
}

export async function isAdmin(): Promise<boolean> {
  const v = (await cookies()).get(ADMIN_COOKIE)?.value;
  return !!v && safeEqual(v, adminProof());
}

export async function adminLogout() {
  (await cookies()).delete(ADMIN_COOKIE);
}
