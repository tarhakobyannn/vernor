"use server";
// Server actions: the only bridge from the UI to the services. Each returns a result object with a
// stable error code that the UI translates; nothing here trusts the browser.
import type { AreaType, Category, MaterialsBy, Timing } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { isLocale, type Locale } from "@/i18n/locales";
import type { Caller } from "@/server/actors";
import { RateLimitedError, requestCode, verifyCode } from "@/server/auth/otp";
import { adminLogin, adminLogout, getViewer, isAdmin, logout, setSessionCookie } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { fromDbError } from "@/server/db-errors";
import { isOwnPhotoUrl } from "@/server/ports/storage";
import { editAgreement, signAgreement } from "@/server/services/agreement";
import { backOut, pickBid, placeBid, withdrawBid } from "@/server/services/bids";
import { cancelJob, postJob, setHidden, updateOptionalDetails } from "@/server/services/jobs";
import { confirmCash, markCashPaid, payOnline } from "@/server/services/payments";
import { addPortfolioPhoto, leaveReview, sendMessage, setMasterVerified, upsertMasterProfile } from "@/server/services/social";
import { addAddendum, confirmDone, decideExtra, markFinished, proposeExtra, raiseIssue, resolveFlag } from "@/server/services/work";

export type ActionResult<T = null> = { ok: true; data: T } | { ok: false; code: string };

async function run<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof RateLimitedError) return { ok: false, code: "RATE_LIMITED" };
    const mapped = fromDbError(e);
    if (mapped instanceof DomainError) return { ok: false, code: mapped.code };
    console.error("[action]", e);
    return { ok: false, code: "UNKNOWN" };
  }
}

class LoginRequired extends Error {}

async function user(): Promise<Caller & { kind: "user" }> {
  const v = await getViewer();
  if (!v) throw new LoginRequired();
  return { kind: "user", viewer: { userId: v.userId, masterId: v.masterId } };
}

async function runUser<T>(fn: (c: Caller & { kind: "user" }) => Promise<T>): Promise<ActionResult<T>> {
  try {
    const c = await user();
    return run(() => fn(c));
  } catch (e) {
    if (e instanceof LoginRequired) return { ok: false, code: "LOGIN_REQUIRED" };
    throw e;
  }
}

async function runAdmin<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  if (!(await isAdmin())) return { ok: false, code: "NOT_ALLOWED" };
  return run(fn);
}

const int = (v: unknown) => (typeof v === "number" ? v : Number.parseInt(String(v ?? "").replace(/[^\d]/g, ""), 10) || 0);
const str = (v: unknown, max = 4000) => String(v ?? "").slice(0, max);
const photo = (u: unknown) => {
  if (u === null || u === undefined || u === "") return null;
  const s = String(u);
  if (!isOwnPhotoUrl(s)) throw new DomainError("VALIDATION", { field: "photo" });
  return s;
};
const loc = (l: unknown): Locale => (isLocale(String(l)) ? (String(l) as Locale) : "hy");

// ─── auth ───────────────────────────────────────────────────────────────────

export async function requestLoginCode(phone: string, locale: string) {
  return run(() => requestCode(str(phone, 40), loc(locale)));
}

export async function verifyLoginCode(phone: string, code: string, locale: string) {
  return run(async () => {
    const r = await verifyCode(str(phone, 40), str(code, 10), loc(locale));
    await setSessionCookie(r.token);
    return { needsName: r.isNew };
  });
}

export async function saveName(name: string) {
  return runUser(async (c) => {
    const n = str(name, 80).trim();
    if (n.length < 2) throw new DomainError("VALIDATION", { field: "name" });
    await prisma.user.update({ where: { id: c.viewer.userId }, data: { name: n } });
    return null;
  });
}

export async function setLocalePreference(locale: string) {
  return runUser(async (c) => {
    await prisma.user.update({ where: { id: c.viewer.userId }, data: { locale: loc(locale) } });
    return null;
  });
}

export async function logoutAction() {
  await logout();
  return { ok: true, data: null } as ActionResult;
}

// ─── jobs & bids ────────────────────────────────────────────────────────────

export interface PostJobForm {
  category: Category;
  areaType: AreaType;
  sizeText: string;
  timing: Timing;
  preferredDate: string;
  description: string;
  location: string;
  photoUrls: string[];
}

export async function postJobAction(f: PostJobForm) {
  return runUser((c) =>
    postJob(c.viewer, {
      category: f.category,
      areaType: f.areaType,
      sizeText: str(f.sizeText, 60),
      timing: f.timing,
      preferredDate: f.preferredDate || null,
      description: str(f.description, 2000),
      location: str(f.location, 40),
      photoUrls: (f.photoUrls ?? []).slice(0, 8).map((u) => photo(u)!).filter(Boolean),
    }),
  );
}

export async function updateDetailsAction(jobId: string, d: { brandNotes: string; quantityNotes: string; materialNotes: string }) {
  return runUser((c) => updateOptionalDetails(c, jobId, { brandNotes: str(d.brandNotes, 1000), quantityNotes: str(d.quantityNotes, 1000), materialNotes: str(d.materialNotes, 1000) }));
}

export async function cancelJobAction(jobId: string) {
  return runUser((c) => cancelJob(c, jobId));
}

export async function placeBidAction(jobId: string, b: { priceMin: unknown; priceMax: unknown; days: unknown; note: string }) {
  return runUser((c) => placeBid(c.viewer, jobId, { priceMin: int(b.priceMin), priceMax: int(b.priceMax) || null, days: int(b.days), note: str(b.note, 500) }));
}

export async function withdrawBidAction(jobId: string) {
  return runUser((c) => withdrawBid(c.viewer, jobId));
}

export async function pickBidAction(jobId: string, masterId: string) {
  return runUser((c) => pickBid(c, jobId, str(masterId, 40)));
}

export async function backOutAction(jobId: string) {
  return runUser((c) => backOut(c, jobId));
}

// ─── agreement ──────────────────────────────────────────────────────────────

export async function editAgreementAction(
  jobId: string,
  p: { price: unknown; days: unknown; startDate: string; scope: string; materialsBy: MaterialsBy; materialsNote: string },
) {
  return runUser((c) =>
    editAgreement(c, jobId, {
      price: int(p.price),
      days: int(p.days),
      startDate: str(p.startDate, 10),
      scope: str(p.scope, 4000),
      materialsBy: p.materialsBy,
      materialsNote: str(p.materialsNote, 1000),
    }),
  );
}

export async function signAgreementAction(jobId: string, version: number) {
  return runUser((c) => signAgreement(c, jobId, int(version)));
}

// ─── during the work ────────────────────────────────────────────────────────

export async function proposeExtraAction(jobId: string, description: string, price: unknown) {
  return runUser((c) => proposeExtra(c, jobId, str(description, 500), int(price)));
}

export async function decideExtraAction(jobId: string, extraId: string, approve: boolean) {
  return runUser((c) => decideExtra(c, jobId, str(extraId, 40), !!approve));
}

export async function addAddendumAction(jobId: string, text: string, photoUrl: string | null) {
  return runUser((c) => addAddendum(c, jobId, { text: str(text, 2000), photoUrl: photo(photoUrl) }));
}

export async function sendMessageAction(jobId: string, text: string, photoUrl: string | null) {
  return runUser((c) => sendMessage(c, jobId, { text: str(text, 4000), photoUrl: photo(photoUrl) }));
}

export async function markFinishedAction(jobId: string) {
  return runUser((c) => markFinished(c, jobId));
}

export async function confirmDoneAction(jobId: string) {
  return runUser((c) => confirmDone(c, jobId));
}

export async function raiseIssueAction(jobId: string, text: string) {
  return runUser((c) => raiseIssue(c, jobId, str(text, 2000)));
}

// ─── payment & review ───────────────────────────────────────────────────────

export async function payOnlineAction(jobId: string) {
  return runUser((c) => payOnline(c, jobId));
}

export async function markCashPaidAction(jobId: string) {
  return runUser((c) => markCashPaid(c, jobId));
}

export async function confirmCashAction(jobId: string) {
  return runUser((c) => confirmCash(c, jobId));
}

export async function leaveReviewAction(jobId: string, stars: number, text: string) {
  return runUser((c) => leaveReview(c, jobId, int(stars), str(text, 2000)));
}

// ─── master profile ─────────────────────────────────────────────────────────

export async function saveMasterProfileAction(p: {
  displayName: string;
  bio: string;
  yearsExperience: unknown;
  categories: Category[];
  districts: string[];
  photoUrl: string | null;
}) {
  return runUser(async (c) => {
    const profile = await upsertMasterProfile(c.viewer, {
      displayName: str(p.displayName, 80),
      bio: str(p.bio, 1500),
      yearsExperience: int(p.yearsExperience),
      categories: (p.categories ?? []).slice(0, 9),
      districts: (p.districts ?? []).slice(0, 30).map((d) => str(d, 40)),
      photoUrl: photo(p.photoUrl),
    });
    return { id: profile.id };
  });
}

export async function addPortfolioPhotoAction(url: string) {
  return runUser(async (c) => {
    await addPortfolioPhoto(c.viewer, photo(url)!);
    return null;
  });
}

// ─── admin ──────────────────────────────────────────────────────────────────

export async function adminLoginAction(password: string) {
  const ok = await adminLogin(str(password, 200));
  return ok ? ({ ok: true, data: null } as ActionResult) : ({ ok: false, code: "NOT_ALLOWED" } as ActionResult);
}

export async function adminLogoutAction() {
  await adminLogout();
  return { ok: true, data: null } as ActionResult;
}

export async function verifyMasterAction(masterId: string, verified: boolean) {
  return runAdmin(async () => {
    await setMasterVerified(str(masterId, 40), !!verified);
    return null;
  });
}

export async function setHiddenAction(jobId: string, hidden: boolean) {
  return runAdmin(() => setHidden(jobId, !!hidden));
}

export async function resolveFlagAction(jobId: string, note: string) {
  return runAdmin(() => resolveFlag(jobId, str(note, 2000)));
}

/** Demonstration: the admin tries to raise a signed price. Always refused with AGREEMENT_LOCKED. */
export async function adminTryEditPriceAction(jobId: string) {
  return runAdmin(async () => {
    const snap = await prisma.agreementSnapshot.findUnique({ where: { jobId } });
    await editAgreement({ kind: "admin" }, jobId, { price: (snap?.price ?? 0) + 10_000 });
    return null;
  });
}
