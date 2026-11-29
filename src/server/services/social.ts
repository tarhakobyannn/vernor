import type { Category } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { CATEGORIES, LOCATIONS } from "@/domain/types";
import { actorFor, type Caller, type Viewer } from "../actors";
import { prisma } from "../db";
import { mapDbErrors } from "../db-errors";
import { inJobTx, logEvent } from "../tx";

/** Chat between the client and the chosen master. Messages are append-only. */
export async function sendMessage(caller: Caller, jobId: string, d: { text?: string | null; photoUrl?: string | null }) {
  return inJobTx(jobId, async (tx, job) => {
    if (!job.masterId || job.state === "OPEN" || job.state === "CANCELLED") throw new DomainError("CHAT_CLOSED");
    const actor = actorFor(job, caller);
    if (actor.type === "ADMIN") throw new DomainError("NOT_ALLOWED");
    const text = (d.text ?? "").trim().slice(0, 4000) || null;
    if (!text && !d.photoUrl) throw new DomainError("VALIDATION", { field: "text" });
    const m = await tx.chatMessage.create({
      data: {
        jobId,
        threadMasterId: job.masterId,
        senderType: actor.type,
        senderId: actor.id,
        kind: d.photoUrl ? "PHOTO" : "TEXT",
        text,
        photoUrl: d.photoUrl ?? null,
      },
    });
    return { id: m.id };
  });
}

/** One review per completed job, by the client. Updates the master's average. */
export async function leaveReview(caller: Caller, jobId: string, stars: number, text?: string | null) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "CLIENT") throw new DomainError("NOT_ALLOWED");
    if (job.state !== "COMPLETED" || !job.masterId) throw new DomainError("INVALID_TRANSITION");
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw new DomainError("VALIDATION", { field: "stars" });
    if (await tx.review.findUnique({ where: { jobId } })) throw new DomainError("ALREADY_REVIEWED");
    await tx.review.create({
      data: { jobId, masterId: job.masterId, clientId: job.clientId, stars, text: (text ?? "").trim().slice(0, 2000) || null },
    });
    await tx.masterProfile.update({
      where: { id: job.masterId },
      data: { ratingSum: { increment: stars }, ratingCount: { increment: 1 } },
    });
    await logEvent(tx, jobId, actor, "REVIEW", { data: { stars } });
  });
}

export interface MasterProfileInput {
  displayName: string;
  bio?: string | null;
  photoUrl?: string | null;
  yearsExperience: number;
  categories: Category[];
  districts: string[];
}

/** Create or update the master profile of the logged-in user (an account can be both roles). */
export async function upsertMasterProfile(viewer: Viewer, input: MasterProfileInput) {
  const name = input.displayName.trim();
  if (name.length < 2 || name.length > 80) throw new DomainError("VALIDATION", { field: "displayName" });
  if (!Number.isInteger(input.yearsExperience) || input.yearsExperience < 0 || input.yearsExperience > 70) {
    throw new DomainError("VALIDATION", { field: "yearsExperience" });
  }
  const categories = [...new Set(input.categories)].filter((c) => CATEGORIES.includes(c));
  const districts = [...new Set(input.districts)].filter((d) => (LOCATIONS as readonly string[]).includes(d));
  if (categories.length === 0) throw new DomainError("VALIDATION", { field: "categories" });
  if (districts.length === 0) throw new DomainError("VALIDATION", { field: "districts" });
  const data = {
    displayName: name,
    bio: (input.bio ?? "").trim().slice(0, 1500) || null,
    photoUrl: input.photoUrl ?? null,
    yearsExperience: input.yearsExperience,
    categories,
    districts,
  };
  return mapDbErrors(() =>
    prisma.masterProfile.upsert({ where: { userId: viewer.userId }, create: { userId: viewer.userId, ...data }, update: data }),
  );
}

export async function addPortfolioPhoto(viewer: Viewer, url: string, caption?: string) {
  if (!viewer.masterId) throw new DomainError("NOT_ALLOWED");
  const count = await prisma.portfolioPhoto.count({ where: { masterId: viewer.masterId } });
  if (count >= 30) throw new DomainError("VALIDATION", { field: "portfolio" });
  return prisma.portfolioPhoto.create({
    data: { masterId: viewer.masterId, url, caption: caption?.trim().slice(0, 200) || null, position: count },
  });
}

/** Admin: verify or un-verify a master. */
export async function setMasterVerified(masterId: string, verified: boolean) {
  return mapDbErrors(() =>
    prisma.masterProfile.update({ where: { id: masterId }, data: { verified, verifiedAt: verified ? new Date() : null } }),
  );
}

// Re-exported so callers have one place for job-scoped audit logging.
export { logEvent };
