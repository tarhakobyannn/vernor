import type { AreaType, Category, Timing } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { transition } from "@/domain/stateMachine";
import { AREA_TYPES, CATEGORIES, LOCATIONS, MAX_JOB_PHOTOS, TIMINGS } from "@/domain/types";
import { ADMIN, actorFor, type Caller, type Viewer } from "../actors";
import { prisma } from "../db";
import { mapDbErrors } from "../db-errors";
import { addDaysYmd, inJobTx, logEvent, ymdToDate } from "../tx";

export interface PostJobInput {
  category: Category;
  areaType: AreaType;
  sizeText?: string | null;
  timing: Timing;
  preferredDate?: string | null; // YYYY-MM-DD, required for SPECIFIC_DATE
  description: string;
  location: string;
  photoUrls?: string[];
}

const bad = (field: string) => new DomainError("VALIDATION", { field });

/** The five quick steps. Nothing else is required: brands, quantities and materials come later or in chat. */
export function validatePostJob(input: PostJobInput): Required<Omit<PostJobInput, "preferredDate">> & { preferredDate: string | null } {
  if (!CATEGORIES.includes(input.category)) throw bad("category");
  if (!AREA_TYPES.includes(input.areaType)) throw bad("areaType");
  if (!TIMINGS.includes(input.timing)) throw bad("timing");
  if (!(LOCATIONS as readonly string[]).includes(input.location)) throw bad("location");
  const description = (input.description ?? "").trim();
  if (description.length < 3 || description.length > 2000) throw bad("description");
  const sizeText = (input.sizeText ?? "").trim().slice(0, 60);
  const photoUrls = input.photoUrls ?? [];
  if (photoUrls.length > MAX_JOB_PHOTOS) throw bad("photos");
  let preferredDate: string | null = null;
  if (input.timing === "SPECIFIC_DATE") {
    const d = input.preferredDate ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d < addDaysYmd(0)) throw bad("preferredDate");
    preferredDate = d;
  }
  return { ...input, description, sizeText, photoUrls, preferredDate };
}

export async function postJob(viewer: Viewer, input: PostJobInput): Promise<{ id: string }> {
  const v = validatePostJob(input);
  return mapDbErrors(() =>
    prisma.$transaction(async (tx) => {
      const job = await tx.job.create({
        data: {
          clientId: viewer.userId,
          category: v.category,
          areaType: v.areaType,
          sizeText: v.sizeText || null,
          timing: v.timing,
          preferredDate: v.preferredDate ? ymdToDate(v.preferredDate) : null,
          description: v.description,
          location: v.location,
          photos: { create: v.photoUrls.map((url, position) => ({ url, position })) },
        },
      });
      await logEvent(tx, job.id, { type: "CLIENT", id: viewer.userId }, "CREATED", { to: "OPEN" });
      return { id: job.id };
    }),
  );
}

/** Optional details the client may add later. They are not agreement terms. */
export async function updateOptionalDetails(
  caller: Caller,
  jobId: string,
  d: { brandNotes?: string; quantityNotes?: string; materialNotes?: string },
) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "CLIENT") throw new DomainError("NOT_ALLOWED");
    if (job.state !== "OPEN" && job.state !== "PENDING_AGREEMENT") throw new DomainError("READ_ONLY");
    const clip = (s?: string) => (s === undefined ? undefined : s.trim().slice(0, 1000) || null);
    await tx.job.update({
      where: { id: jobId },
      data: { brandNotes: clip(d.brandNotes), quantityNotes: clip(d.quantityNotes), materialNotes: clip(d.materialNotes) },
    });
    await logEvent(tx, jobId, actor, "DETAILS_UPDATED");
  });
}

export async function cancelJob(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const to = transition({ state: job.state }, "CANCEL", actor.type);
    await tx.job.update({ where: { id: jobId }, data: { state: to, cancelledAt: new Date() } });
    await logEvent(tx, jobId, actor, "CANCEL", { from: job.state, to });
  });
}

/** Admin: hide spam. Only open listings can be hidden; it never touches agreements. */
export async function setHidden(jobId: string, hidden: boolean) {
  return inJobTx(jobId, async (tx, job) => {
    if (job.state !== "OPEN") throw new DomainError("INVALID_TRANSITION");
    await tx.job.update({ where: { id: jobId }, data: { hidden } });
    await logEvent(tx, jobId, ADMIN, hidden ? "HIDE" : "UNHIDE");
  });
}
