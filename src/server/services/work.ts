import type { ExtraItem as ExtraRow } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { assertCanAddAddendum, decideExtra as decide, jobTotal, proposeExtra as propose } from "@/domain/extras";
import { transition } from "@/domain/stateMachine";
import { ADMIN, actorFor, type Caller } from "../actors";
import type { Tx } from "../db";
import { inJobTx, logEvent } from "../tx";

/** Agreed price + approved extras, from the database. */
export async function computeTotal(tx: Tx, jobId: string): Promise<number> {
  const snap = await tx.agreementSnapshot.findUnique({ where: { jobId } });
  if (!snap) throw new DomainError("INVALID_TRANSITION");
  const extras = await tx.extraItem.findMany({ where: { jobId }, select: { status: true, price: true } });
  return jobTotal(snap.price, extras);
}

export async function proposeExtra(caller: Caller, jobId: string, description: string, price: number) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const item = propose(job.state, actor.type, description, price, new Date());
    const row = await tx.extraItem.create({ data: { jobId, ...item, proposedBy: item.proposedBy } });
    await logEvent(tx, jobId, actor, "EXTRA_PROPOSED", { data: { extraId: row.id, description: row.description, price } });
    return { id: row.id };
  });
}

export async function decideExtra(caller: Caller, jobId: string, extraId: string, approve: boolean) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const row: ExtraRow | null = await tx.extraItem.findFirst({ where: { id: extraId, jobId } });
    if (!row) throw new DomainError("NOT_FOUND");
    const next = decide(job.state, row, actor.type, approve, new Date());
    const final = next.status !== "PENDING";
    await tx.extraItem.update({
      where: { id: extraId },
      data: {
        status: next.status,
        clientApprovedAt: next.clientApprovedAt,
        masterApprovedAt: next.masterApprovedAt,
        rejectedBy: next.rejectedBy,
        decidedAt: final ? new Date() : null,
      },
    });
    await logEvent(tx, jobId, actor, `EXTRA_${next.status === "PENDING" ? "APPROVED_BY_ONE" : next.status}`, {
      data: { extraId, description: row.description, price: row.price },
    });
    return { status: next.status };
  });
}

/** Append-only note and/or photo. Never changes the agreed terms. */
export async function addAddendum(caller: Caller, jobId: string, d: { text?: string | null; photoUrl?: string | null }) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    assertCanAddAddendum(job.state, actor.type);
    const text = (d.text ?? "").trim().slice(0, 2000) || null;
    if (!text && !d.photoUrl) throw new DomainError("VALIDATION", { field: "text" });
    const row = await tx.addendum.create({
      data: { jobId, authorType: actor.type, authorId: actor.id, text, photoUrl: d.photoUrl ?? null },
    });
    await logEvent(tx, jobId, actor, "ADDENDUM", { data: { addendumId: row.id } });
  });
}

/** Master: "the work is finished" (the master's end approval). Blocked while extras are pending. */
export async function markFinished(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const pendingExtras = await tx.extraItem.count({ where: { jobId, status: "PENDING" } });
    const to = transition({ state: job.state, pendingExtras }, "MARK_FINISHED", actor.type);
    await tx.job.update({ where: { id: jobId }, data: { state: to, finishedAt: new Date() } });
    await logEvent(tx, jobId, actor, "MARK_FINISHED", { from: job.state, to });
  });
}

/** Client: "everything is done" (the client's end approval). Freezes the final total. */
export async function confirmDone(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    const to = transition({ state: job.state }, "CONFIRM_DONE", actor.type);
    const total = await computeTotal(tx, jobId);
    await tx.job.update({ where: { id: jobId }, data: { state: to, frozenTotal: total, confirmedAt: new Date() } });
    await logEvent(tx, jobId, actor, "CONFIRM_DONE", { from: job.state, to, data: { total } });
    return { total };
  });
}

/** Client reports a problem instead of confirming. Flags the job for the admin; state stays. */
export async function raiseIssue(caller: Caller, jobId: string, text: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "CLIENT") throw new DomainError("NOT_ALLOWED");
    if (job.state !== "AWAITING_CONFIRMATION") throw new DomainError("INVALID_TRANSITION");
    const t = text.trim();
    if (t.length < 3 || t.length > 2000) throw new DomainError("VALIDATION", { field: "text" });
    await tx.job.update({ where: { id: jobId }, data: { flaggedForReview: true, issueText: t, issueAt: new Date() } });
    await logEvent(tx, jobId, actor, "ISSUE_RAISED", { data: { text: t } });
  });
}

/** Admin closes a flag, optionally leaving a note both sides can see. Never touches terms. */
export async function resolveFlag(jobId: string, note?: string) {
  return inJobTx(jobId, async (tx, job) => {
    if (!job.flaggedForReview) throw new DomainError("INVALID_TRANSITION");
    const t = (note ?? "").trim().slice(0, 2000);
    if (t) await tx.addendum.create({ data: { jobId, authorType: "ADMIN", text: t } });
    await tx.job.update({ where: { id: jobId }, data: { flaggedForReview: false } });
    await logEvent(tx, jobId, ADMIN, "FLAG_RESOLVED", { data: t ? { note: t } : undefined });
  });
}
