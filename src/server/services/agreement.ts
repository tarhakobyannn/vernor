import type { AgreementDraft, Prisma } from "@prisma/client";
import { editDraft, signDraft, type Draft, type Terms } from "@/domain/agreement";
import { DomainError } from "@/domain/errors";
import { transition } from "@/domain/stateMachine";
import { TERMS_FROZEN_STATES, type JobState } from "@/domain/types";
import { actorFor, SYSTEM, type Caller } from "../actors";
import type { Tx } from "../db";
import { dateToYmd, inJobTx, logEvent, ymdToDate } from "../tx";

const toDomain = (r: AgreementDraft): Draft => ({
  price: r.price,
  days: r.days,
  startDate: dateToYmd(r.startDate),
  scope: r.scope,
  materialsBy: r.materialsBy,
  materialsNote: r.materialsNote,
  version: r.version,
  clientApprovedVersion: r.clientApprovedVersion,
  masterApprovedVersion: r.masterApprovedVersion,
  lastEditedBy: r.lastEditedBy,
});

async function loadDraft(tx: Tx, jobId: string, state: JobState): Promise<AgreementDraft> {
  const row = await tx.agreementDraft.findUnique({ where: { jobId } });
  if (row) return row;
  // No draft: either already signed (frozen forever) or never picked.
  throw new DomainError(TERMS_FROZEN_STATES.includes(state) ? "AGREEMENT_LOCKED" : "INVALID_TRANSITION");
}

/**
 * Change the terms while PENDING_AGREEMENT. Bumps the edition, clears both signatures and posts a
 * "what changed" message in the chat. Admins and anyone after signing get AGREEMENT_LOCKED.
 */
export async function editAgreement(caller: Caller, jobId: string, patch: Partial<Terms>) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (TERMS_FROZEN_STATES.includes(job.state)) throw new DomainError("AGREEMENT_LOCKED");
    const row = await loadDraft(tx, jobId, job.state);
    const { draft, changes } = editDraft(job.state, toDomain(row), patch, actor.type);
    const changesJson = changes as unknown as Prisma.InputJsonValue;

    await tx.agreementDraft.update({
      where: { jobId },
      data: {
        price: draft.price,
        days: draft.days,
        startDate: ymdToDate(draft.startDate),
        scope: draft.scope,
        materialsBy: draft.materialsBy,
        materialsNote: draft.materialsNote,
        version: draft.version,
        clientApprovedVersion: null,
        clientApprovedAt: null,
        masterApprovedVersion: null,
        masterApprovedAt: null,
        lastEditedBy: draft.lastEditedBy,
        lastChanges: changesJson,
      },
    });
    await tx.chatMessage.create({
      data: {
        jobId,
        threadMasterId: job.masterId,
        senderType: actor.type,
        senderId: actor.id,
        kind: "TERMS_CHANGED",
        payload: { version: draft.version, changes: changesJson },
      },
    });
    await logEvent(tx, jobId, actor, "TERMS_EDITED", { data: { version: draft.version, changes: changesJson } });
    return { version: draft.version, changes };
  });
}

/**
 * Sign the edition the user saw. When both have signed the same edition, the same transaction
 * inserts the immutable snapshot and moves the job to LOCKED.
 */
export async function signAgreement(caller: Caller, jobId: string, version: number) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (TERMS_FROZEN_STATES.includes(job.state)) throw new DomainError("AGREEMENT_LOCKED");
    const row = await loadDraft(tx, jobId, job.state);
    const { draft, bothSigned } = signDraft(job.state, toDomain(row), actor.type, version);
    const now = new Date();

    const signed = await tx.agreementDraft.update({
      where: { jobId },
      data:
        actor.type === "CLIENT"
          ? { clientApprovedVersion: draft.clientApprovedVersion, clientApprovedAt: now }
          : { masterApprovedVersion: draft.masterApprovedVersion, masterApprovedAt: now },
    });
    await logEvent(tx, jobId, actor, "SIGNED", { data: { version } });
    if (!bothSigned) return { locked: false };

    const to = transition(
      {
        state: job.state,
        agreement: {
          version: signed.version,
          clientApprovedVersion: signed.clientApprovedVersion,
          masterApprovedVersion: signed.masterApprovedVersion,
        },
      },
      "LOCK",
      SYSTEM.type,
    );
    // Snapshot first (its trigger checks the job is still PENDING_AGREEMENT and the copy is exact),
    // then the state (the job trigger checks a snapshot exists).
    await tx.agreementSnapshot.create({
      data: {
        jobId,
        version: signed.version,
        price: signed.price,
        days: signed.days,
        startDate: signed.startDate,
        scope: signed.scope,
        materialsBy: signed.materialsBy,
        materialsNote: signed.materialsNote,
        clientId: job.clientId,
        masterId: job.masterId!,
        clientApprovedAt: signed.clientApprovedAt!,
        masterApprovedAt: signed.masterApprovedAt!,
      },
    });
    await tx.job.update({ where: { id: jobId }, data: { state: to } });
    await logEvent(tx, jobId, SYSTEM, "LOCK", { from: job.state, to, data: { version: signed.version } });
    return { locked: true };
  });
}
