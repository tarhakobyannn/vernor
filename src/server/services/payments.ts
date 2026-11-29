import type { Payment } from "@prisma/client";
import { DomainError } from "@/domain/errors";
import { transition } from "@/domain/stateMachine";
import { actorFor, SYSTEM, type Caller } from "../actors";
import type { Tx } from "../db";
import { getPaymentProvider } from "../ports/payments";
import { inJobTx, logEvent } from "../tx";
import { computeTotal } from "./work";

async function settle(tx: Tx, jobId: string, from: "AWAITING_PAYMENT", payment: Payment) {
  const total = await computeTotal(tx, jobId);
  const to = transition({ state: from, total, payment }, "PAYMENT_SETTLED", SYSTEM.type);
  await tx.job.update({ where: { id: jobId }, data: { state: to, completedAt: new Date() } });
  await logEvent(tx, jobId, SYSTEM, "PAYMENT_SETTLED", { from, to, data: { paymentId: payment.id, method: payment.method } });
}

function assertPayable(job: { state: string; frozenTotal: number | null }) {
  if (job.state !== "AWAITING_PAYMENT" || !job.frozenTotal) throw new DomainError("INVALID_TRANSITION");
  return job.frozenTotal;
}

/**
 * Online payment through the PaymentProvider (stub for now). A failed attempt is stored as FAILED
 * and the client can try again; a success completes the job in the same transaction.
 * Note for a real gateway: move the charge to a redirect + webhook and settle from the webhook.
 */
export async function payOnline(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "CLIENT") throw new DomainError("NOT_ALLOWED");
    const amount = assertPayable(job);
    const pending = await tx.payment.findFirst({ where: { jobId, status: "PENDING" } });
    if (pending) throw new DomainError("PAYMENT_PENDING");

    const provider = getPaymentProvider();
    const result = await provider.charge({ jobId, amount, currency: "AMD" });
    const payment = await tx.payment.create({
      data: {
        jobId,
        method: "ONLINE",
        amount,
        status: result.ok ? "SUCCEEDED" : "FAILED",
        provider: provider.name,
        providerRef: result.providerRef,
      },
    });
    await logEvent(tx, jobId, actor, result.ok ? "PAID_ONLINE" : "PAYMENT_FAILED", { data: { paymentId: payment.id, amount } });
    if (result.ok) await settle(tx, jobId, "AWAITING_PAYMENT", payment);
    return { ok: result.ok };
  });
}

/** Client: "I paid in cash". The job completes when the master confirms receiving it. */
export async function markCashPaid(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "CLIENT") throw new DomainError("NOT_ALLOWED");
    const amount = assertPayable(job);
    const pending = await tx.payment.findFirst({ where: { jobId, status: "PENDING" } });
    if (pending) throw new DomainError("PAYMENT_PENDING");
    const p = await tx.payment.create({
      data: { jobId, method: "CASH", amount, status: "PENDING", clientMarkedAt: new Date() },
    });
    await logEvent(tx, jobId, actor, "CASH_MARKED_PAID", { data: { paymentId: p.id, amount } });
  });
}

/** Master: "I received the cash". Completes the job. */
export async function confirmCash(caller: Caller, jobId: string) {
  return inJobTx(jobId, async (tx, job) => {
    const actor = actorFor(job, caller);
    if (actor.type !== "MASTER") throw new DomainError("NOT_ALLOWED");
    assertPayable(job);
    const p = await tx.payment.findFirst({ where: { jobId, method: "CASH", status: "PENDING" } });
    if (!p || !p.clientMarkedAt) throw new DomainError("NO_PAYMENT");
    const confirmed = await tx.payment.update({
      where: { id: p.id },
      data: { status: "SUCCEEDED", masterConfirmedAt: new Date() },
    });
    await logEvent(tx, jobId, actor, "CASH_CONFIRMED", { data: { paymentId: p.id, amount: p.amount } });
    await settle(tx, jobId, "AWAITING_PAYMENT", confirmed);
  });
}
