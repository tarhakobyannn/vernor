import { describe, expect, it } from "vitest";
import { DomainError, type ErrorCode } from "../errors";
import { assertCanAddAddendum, decideExtra, jobTotal, proposeExtra } from "../extras";
import { JOB_STATES } from "../types";

const now = new Date("2026-11-28T10:00:00Z");
const expectCode = (fn: () => unknown, code: ErrorCode) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DomainError);
    expect((e as DomainError).code).toBe(code);
    return;
  }
  throw new Error(`expected DomainError ${code}, nothing was thrown`);
};

describe("extra work items", () => {
  it("can be proposed only while LOCKED", () => {
    for (const s of JOB_STATES.filter((x) => x !== "LOCKED")) {
      expectCode(() => proposeExtra(s, "MASTER", "Extra waterproofing", 18_000, now), "EXTRAS_CLOSED");
    }
    expect(proposeExtra("LOCKED", "MASTER", "Extra waterproofing", 18_000, now).status).toBe("PENDING");
  });

  it("the proposer's approval is implied; the other side's approval makes it APPROVED", () => {
    const x = proposeExtra("LOCKED", "MASTER", "Extra waterproofing", 18_000, now);
    expect(x.masterApprovedAt).toEqual(now);
    expect(x.clientApprovedAt).toBeNull();
    const y = decideExtra("LOCKED", x, "CLIENT", true, now);
    expect(y.status).toBe("APPROVED");
  });

  it("only the other side can reject", () => {
    const x = proposeExtra("LOCKED", "CLIENT", "Mount a mirror", 8_000, now);
    expectCode(() => decideExtra("LOCKED", x, "CLIENT", false, now), "NOT_ALLOWED");
    const r = decideExtra("LOCKED", x, "MASTER", false, now);
    expect(r.status).toBe("REJECTED");
    expect(r.rejectedBy).toBe("MASTER");
  });

  it("approved and rejected items are final", () => {
    const x = proposeExtra("LOCKED", "MASTER", "Move the water heater", 25_000, now);
    const approved = decideExtra("LOCKED", x, "CLIENT", true, now);
    expectCode(() => decideExtra("LOCKED", approved, "CLIENT", false, now), "IMMUTABLE");
    expectCode(() => decideExtra("LOCKED", approved, "MASTER", true, now), "IMMUTABLE");
  });

  it("admins cannot propose or decide", () => {
    expectCode(() => proposeExtra("LOCKED", "ADMIN", "anything", 1_000, now), "NOT_ALLOWED");
    const x = proposeExtra("LOCKED", "MASTER", "Move the water heater", 25_000, now);
    expectCode(() => decideExtra("LOCKED", x, "ADMIN", true, now), "NOT_ALLOWED");
  });

  it("validates description and price", () => {
    expectCode(() => proposeExtra("LOCKED", "MASTER", "ab", 1_000, now), "VALIDATION");
    expectCode(() => proposeExtra("LOCKED", "MASTER", "Valid text", 0, now), "VALIDATION");
    expectCode(() => proposeExtra("LOCKED", "MASTER", "Valid text", 99.5, now), "VALIDATION");
  });
});

describe("job total", () => {
  it("adds only APPROVED extras to the agreed price", () => {
    expect(
      jobTotal(650_000, [
        { status: "APPROVED", price: 25_000 },
        { status: "PENDING", price: 18_000 },
        { status: "REJECTED", price: 8_000 },
      ]),
    ).toBe(675_000);
  });
});

describe("addenda (append-only notes)", () => {
  it("are allowed from LOCKED until payment, by either party", () => {
    for (const s of ["LOCKED", "AWAITING_CONFIRMATION", "AWAITING_PAYMENT"] as const) {
      expect(() => assertCanAddAddendum(s, "CLIENT")).not.toThrow();
      expect(() => assertCanAddAddendum(s, "MASTER")).not.toThrow();
    }
    for (const s of ["OPEN", "PENDING_AGREEMENT", "COMPLETED", "CANCELLED"] as const) {
      expectCode(() => assertCanAddAddendum(s, "CLIENT"), "READ_ONLY");
    }
  });
});
