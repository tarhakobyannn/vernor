import { draftFromBid } from "@/domain/agreement";
import { DomainError } from "@/domain/errors";
import { canMasterBid } from "@/domain/leads";
import { transition } from "@/domain/stateMachine";
import { actorFor, type Caller, type Viewer } from "../actors";
import { addDaysYmd, inJobTx, logEvent, ymdToDate } from "../tx";

export interface BidInput {
  priceMin: number;
  priceMax?: number | null;
  days: number;
  note?: string | null;
}

function validateBid(b: BidInput) {
  const priceMax = b.priceMax || b.priceMin;
  const ok = (n: number) => Number.isInteger(n) && n > 0 && n <= 1_000_000_000;
  if (!ok(b.priceMin)) throw new DomainError("VALIDATION", { field: "priceMin" });
  if (!ok(priceMax) || priceMax < b.priceMin) throw new DomainError("VALIDATION", { field: "priceMax" });
  if (!Number.isInteger(b.days) || b.days < 1 || b.days > 365) throw new DomainError("VALIDATION", { field: "days" });
  return { priceMin: b.priceMin, priceMax, days: b.days, note: (b.note ?? "").trim().slice(0, 500) || null };
}

/** One bid per master per job; calling again edits it (allowed until the client picks). */
export async function placeBid(viewer: Viewer, jobId: string, input: BidInput) {
  if (!viewer.masterId) throw new DomainError("NOT_ALLOWED");
  const bid = validateBid(input);
  return inJobTx(jobId, async (tx, job) => {
    if (job.state !== "OPEN" || job.hidden) throw new DomainError("INVALID_TRANSITION");
    if (job.clientId === viewer.userId) throw new DomainError("NOT_ALLOWED"); // no bidding on your own job
    const master = await tx.masterProfile.findUniqueOrThrow({ where: { id: viewer.masterId! } });
    if (!canMasterBid(master, job)) throw new DomainError("NOT_ALLOWED");

    const existing = await tx.bid.findUnique({ where: { jobId_masterId: { jobId, masterId: master.id } } });
    await tx.bid.upsert({
      where: { jobId_masterId: { jobId, masterId: master.id } },
      create: { jobId, masterId: master.id, ...bid },
      update: bid,
    });
    await logEvent(tx, jobId, { type: "MASTER", id: master.id }, existing ? "BID_EDITED" : "BID_PLACED", {
      data: { masterId: master.id, ...bid },
    });
    return { updated: !!existing };
  });
}

export async function withdrawBid(viewer: Viewer, jobId: string) {
  if (!viewer.masterId) throw new DomainError("NOT_ALLOWED");
  return inJobTx(jobId, async (tx, job) => {
    if (job.state !== "OPEN") throw new DomainError("INVALID_TRANSITION");
    const { count } = await tx.bid.deleteMany({ where: { jobId, masterId: viewer.masterId! } });
    if (count === 0) throw new DomainError("NO_BID");
    await logEvent(tx, jobId, { type: "MASTER", id: viewer.masterId }, "BID_WITHDRAWN");
  });
}

/** The client picks a bid: job → PENDING_AGREEMENT and a first draft is created from the bid. */
export async function pickBid(caller: Caller, jobId: string, masterId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const bid = await tx.bid.findUnique({ where: { jobId_masterId: { jobId, masterId } } });
    const to = transition({ state: job.state, selectedBidExists: !!bid }, "PICK_BID", actor.type);

    // State first: the draft trigger only accepts drafts for PENDING_AGREEMENT jobs.
    await tx.job.update({ where: { id: jobId }, data: { state: to, masterId } });
    const d = draftFromBid(bid!, job.description, addDaysYmd(3));
    await tx.agreementDraft.create({
      data: {
        jobId,
        price: d.price,
        days: d.days,
        startDate: ymdToDate(d.startDate),
        scope: d.scope,
        materialsBy: d.materialsBy,
        materialsNote: d.materialsNote,
        version: 1,
      },
    });
    await logEvent(tx, jobId, actor, "PICK_BID", { from: job.state, to, data: { masterId } });
  });
}

/** Either side walks away before both have signed: the job reopens, other bids stay. */
export async function backOut(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const to = transition({ state: job.state }, "BACK_OUT", actor.type);
    // Order matters for the DB triggers: the draft may only be removed while PENDING_AGREEMENT,
    // bids may only change once the job is OPEN again.
    await tx.agreementDraft.delete({ where: { jobId } });
    await tx.job.update({ where: { id: jobId }, data: { state: to, masterId: null } });
    // That master's offer no longer stands; they may send a new one if they want.
    if (job.masterId) await tx.bid.deleteMany({ where: { jobId, masterId: job.masterId } });
    await logEvent(tx, jobId, actor, "BACK_OUT", { from: job.state, to, data: { masterId: job.masterId } });
  });
}
