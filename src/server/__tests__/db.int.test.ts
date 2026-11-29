/* Database-level guarantees. These run against a real Postgres in a separate schema ("vr_test"):
 *   npm run test:db
 * They walk a job through the real services, then try to break the rules with raw SQL — the way a
 * bug, a script or an admin with database access might — and expect Postgres to refuse.
 */
import { Prisma } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError } from "@/domain/errors";
import type { Caller, Viewer } from "../actors";
import { prisma } from "../db";
import { fromDbError } from "../db-errors";
import { editAgreement, signAgreement } from "../services/agreement";
import { pickBid, placeBid } from "../services/bids";
import { postJob } from "../services/jobs";
import { confirmCash, markCashPaid } from "../services/payments";
import { leaveReview, sendMessage, upsertMasterProfile } from "../services/social";
import { addAddendum, confirmDone, decideExtra, markFinished, proposeExtra } from "../services/work";

const enabled = !!process.env.DATABASE_URL && process.env.RUN_DB_TESTS === "1";

// Prisma applies ?schema= to model queries but NOT to raw SQL, so name the schema explicitly.
const SCHEMA = (() => {
  try {
    return new URL(process.env.DATABASE_URL ?? "").searchParams.get("schema") || "public";
  } catch {
    return "public";
  }
})();
if (!/^[a-z_][a-z0-9_]*$/.test(SCHEMA)) throw new Error(`unexpected schema name ${SCHEMA}`);
const T = (table: string) => Prisma.raw(`"${SCHEMA}"."${table}"`);
const rnd = () => String(Math.floor(10_000_000 + Math.random() * 89_999_999)).replace(/^0/, "9");

/** Expects the promise to fail with this domain code (raised by the DB or the services). */
async function refused(p: Promise<unknown>, code: string) {
  try {
    await p;
  } catch (e) {
    const mapped = fromDbError(e);
    expect(mapped).toBeInstanceOf(DomainError);
    expect((mapped as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`expected ${code}, but the write succeeded`);
}

describe.runIf(enabled)("Postgres immutability triggers", () => {
  let client: Viewer, master: Viewer, jobId: string;
  const C = (): Caller => ({ kind: "user", viewer: client });
  const M = (): Caller => ({ kind: "user", viewer: master });
  const ADMIN: Caller = { kind: "admin" };

  beforeAll(async () => {
    const cu = await prisma.user.create({ data: { phone: `+3749${rnd().slice(1)}`, name: "Test Client" } });
    const mu = await prisma.user.create({ data: { phone: `+3749${rnd().slice(1)}`, name: "Test Master" } });
    client = { userId: cu.id, masterId: null };
    const p = await upsertMasterProfile({ userId: mu.id, masterId: null }, { displayName: "Test Master", yearsExperience: 5, categories: ["TILING"], districts: ["kentron"] });
    master = { userId: mu.id, masterId: p.id };

    jobId = (await postJob(client, { category: "TILING", areaType: "KITCHEN", timing: "FLEXIBLE", location: "kentron", description: "Integration test job" })).id;
    await placeBid(master, jobId, { priceMin: 70_000, priceMax: 85_000, days: 3 });
    await pickBid(C(), jobId, master.masterId!);
    await editAgreement(M(), jobId, { price: 80_000 });
    await signAgreement(M(), jobId, 2);
    const r = await signAgreement(C(), jobId, 2);
    expect(r.locked).toBe(true);
  }, 60_000);

  afterAll(() => prisma.$disconnect());

  it("the job is LOCKED with a snapshot of edition 2", async () => {
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId }, include: { snapshot: true } });
    expect(job.state).toBe("LOCKED");
    expect(job.snapshot?.price).toBe(80_000);
    expect(job.snapshot?.version).toBe(2);
  });

  it("raw SQL cannot change or delete the signed snapshot", async () => {
    await refused(prisma.$executeRaw`UPDATE ${T("AgreementSnapshot")} SET price = 1 WHERE "jobId" = ${jobId}`, "IMMUTABLE");
    await refused(prisma.$executeRaw`DELETE FROM ${T("AgreementSnapshot")} WHERE "jobId" = ${jobId}`, "IMMUTABLE");
  });

  it("raw SQL cannot change the draft after signing", async () => {
    await refused(prisma.$executeRaw`UPDATE ${T("AgreementDraft")} SET price = 1 WHERE "jobId" = ${jobId}`, "AGREEMENT_LOCKED");
  });

  it("the admin (and anyone) gets AGREEMENT_LOCKED from the service", async () => {
    await refused(editAgreement(ADMIN, jobId, { price: 90_000 }), "AGREEMENT_LOCKED");
    await refused(editAgreement(C(), jobId, { price: 90_000 }), "AGREEMENT_LOCKED");
    await refused(signAgreement(M(), jobId, 2), "AGREEMENT_LOCKED");
  });

  it("raw SQL cannot move a job backwards, swap the master, or delete it", async () => {
    await refused(prisma.$executeRaw`UPDATE ${T("Job")} SET state = 'OPEN' WHERE id = ${jobId}`, "INVALID_TRANSITION");
    await refused(prisma.$executeRaw`UPDATE ${T("Job")} SET state = 'COMPLETED' WHERE id = ${jobId}`, "INVALID_TRANSITION");
    await refused(prisma.$executeRaw`UPDATE ${T("Job")} SET "masterId" = NULL WHERE id = ${jobId}`, "AGREEMENT_LOCKED");
    await refused(prisma.$executeRaw`DELETE FROM ${T("Job")} WHERE id = ${jobId}`, "IMMUTABLE");
  });

  it("a fake snapshot that doesn't match the signed draft is refused", async () => {
    const other = (await postJob(client, { category: "TILING", areaType: "HALL", timing: "ASAP", location: "kentron", description: "Second test job" })).id;
    await refused(
      prisma.$executeRaw`INSERT INTO ${T("AgreementSnapshot")} (id, "jobId", version, price, days, "startDate", scope, "materialsBy", "materialsNote", "clientId", "masterId", "clientApprovedAt", "masterApprovedAt")
        VALUES (${"fake-" + other}, ${other}, 1, 1, 1, CURRENT_DATE, 'x', 'CLIENT', '', ${client.userId}, ${master.masterId}, now(), now())`,
      "NOT_BOTH_APPROVED",
    );
  });

  it("decided extra items and addenda are frozen; chat is append-only", async () => {
    const { id } = await proposeExtra(M(), jobId, "Extra waterproofing", 18_000);
    await decideExtra(C(), jobId, id, true);
    await refused(prisma.$executeRaw`UPDATE ${T("ExtraItem")} SET price = 1 WHERE id = ${id}`, "IMMUTABLE");
    await refused(prisma.$executeRaw`UPDATE ${T("ExtraItem")} SET status = 'REJECTED' WHERE id = ${id}`, "IMMUTABLE");
    await refused(prisma.$executeRaw`DELETE FROM ${T("ExtraItem")} WHERE id = ${id}`, "IMMUTABLE");

    await addAddendum(C(), jobId, { text: "Grey matte tiles, as agreed" });
    await refused(prisma.$executeRaw`UPDATE ${T("Addendum")} SET text = 'changed' WHERE "jobId" = ${jobId}`, "IMMUTABLE");

    await sendMessage(C(), jobId, { text: "hello" });
    await refused(prisma.$executeRaw`UPDATE ${T("ChatMessage")} SET text = 'edited' WHERE "jobId" = ${jobId}`, "IMMUTABLE");
    await refused(prisma.$executeRaw`DELETE FROM ${T("ChatMessage")} WHERE "jobId" = ${jobId}`, "IMMUTABLE");
  });

  it("payments must equal the frozen total, and finished payments are final", async () => {
    await markFinished(M(), jobId);
    const { total } = await confirmDone(C(), jobId);
    expect(total).toBe(98_000); // 80 000 + 18 000

    await refused(
      prisma.$executeRaw`INSERT INTO ${T("Payment")} (id, "jobId", method, amount, status, "updatedAt") VALUES (${"bad-" + jobId}, ${jobId}, 'CASH', 1000, 'PENDING', now())`,
      "AMOUNT_MISMATCH",
    );
    await refused(prisma.$executeRaw`UPDATE ${T("Job")} SET "frozenTotal" = 1 WHERE id = ${jobId}`, "IMMUTABLE");

    await markCashPaid(C(), jobId);
    await confirmCash(M(), jobId);
    const job = await prisma.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.state).toBe("COMPLETED");
    await refused(prisma.$executeRaw`UPDATE ${T("Payment")} SET amount = 1 WHERE "jobId" = ${jobId}`, "IMMUTABLE");
    await refused(prisma.$executeRaw`DELETE FROM ${T("Payment")} WHERE "jobId" = ${jobId}`, "IMMUTABLE");
  });

  it("COMPLETED is final; one review, and it can't be edited", async () => {
    await refused(prisma.$executeRaw`UPDATE ${T("Job")} SET state = 'CANCELLED' WHERE id = ${jobId}`, "INVALID_TRANSITION");
    await leaveReview(C(), jobId, 5, "Great");
    await refused(leaveReview(C(), jobId, 1, "Changed my mind"), "ALREADY_REVIEWED");
    await refused(prisma.$executeRaw`UPDATE ${T("Review")} SET stars = 1 WHERE "jobId" = ${jobId}`, "IMMUTABLE");
  });
});
