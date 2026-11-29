import type { Job, JobState, Prisma } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import type { ActorRef } from "./actors";
import { prisma, type Tx } from "./db";
import { mapDbErrors } from "./db-errors";

/**
 * Runs `fn` in one transaction holding a row lock on the job, so two people pressing
 * buttons at the same moment can't interleave (e.g. both signing while one edits).
 */
export function inJobTx<T>(jobId: string, fn: (tx: Tx, job: Job) => Promise<T>): Promise<T> {
  return mapDbErrors(() =>
    prisma.$transaction(
      async (tx) => {
        // A no-op UPDATE takes the row lock until commit. It goes through Prisma (not raw SQL), so it
        // targets the right schema even over Neon's pooled connection, where search_path can't be set.
        const job = await tx.job.update({ where: { id: jobId }, data: { updatedAt: new Date() } }).catch((e) => {
          throw (e as { code?: string }).code === "P2025" ? new DomainError("NOT_FOUND") : e;
        });
        return fn(tx, job);
      },
      { timeout: 20_000, maxWait: 10_000 },
    ),
  );
}

export function logEvent(
  tx: Tx,
  jobId: string,
  actor: ActorRef,
  action: string,
  opts: { from?: JobState; to?: JobState; data?: Prisma.InputJsonValue } = {},
) {
  return tx.jobEvent.create({
    data: {
      jobId,
      actorType: actor.type,
      actorId: actor.id,
      action,
      fromState: opts.from,
      toState: opts.to,
      data: opts.data,
    },
  });
}

/** "2026-12-01" ⇄ Date at UTC midnight (Postgres DATE columns). */
export const ymdToDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
export const dateToYmd = (d: Date) => d.toISOString().slice(0, 10);
export const addDaysYmd = (days: number, from = new Date()) =>
  dateToYmd(new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate() + days)));
