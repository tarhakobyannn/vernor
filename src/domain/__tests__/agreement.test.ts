import { describe, expect, it } from "vitest";
import { draftFromBid, editDraft, signDraft, type Draft } from "../agreement";
import { DomainError, type ErrorCode } from "../errors";
import { JOB_STATES, TERMS_FROZEN_STATES, type ActorType } from "../types";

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

const base = (): Draft => ({
  ...draftFromBid({ priceMin: 70_000, priceMax: 85_000, days: 3 }, "Kitchen backsplash tiling, 4 m2", "2026-12-01"),
});

describe("draft from bid", () => {
  it("uses the middle of a range, rounded to 1 000 AMD", () => {
    expect(base().price).toBe(78_000);
    expect(draftFromBid({ priceMin: 50_000, priceMax: 50_000, days: 1 }, "x x x", "2026-12-01").price).toBe(50_000);
  });
  it("starts at version 1 with no signatures", () => {
    const d = base();
    expect([d.version, d.clientApprovedVersion, d.masterApprovedVersion]).toEqual([1, null, null]);
  });
});

describe("editing while PENDING_AGREEMENT", () => {
  it("bumps the version, resets both signatures and lists the changes", () => {
    let d = signDraft("PENDING_AGREEMENT", base(), "CLIENT", 1).draft;
    const r = editDraft("PENDING_AGREEMENT", d, { price: 80_000, materialsNote: "Client buys the tiles" }, "MASTER");
    d = r.draft;
    expect(d.version).toBe(2);
    expect(d.clientApprovedVersion).toBeNull();
    expect(d.masterApprovedVersion).toBeNull();
    expect(d.lastEditedBy).toBe("MASTER");
    expect(r.changes).toEqual([
      { field: "price", from: 78_000, to: 80_000 },
      { field: "materialsNote", from: "", to: "Client buys the tiles" },
    ]);
  });

  it("rejects an edit that changes nothing (so it can't wipe a signature)", () => {
    expectCode(() => editDraft("PENDING_AGREEMENT", base(), { price: 78_000, scope: "  Kitchen backsplash tiling, 4 m2 " }, "CLIENT"), "NO_CHANGES");
  });

  it("validates the terms", () => {
    const bad: Partial<Draft>[] = [
      { price: 0 },
      { price: 12.5 },
      { days: 0 },
      { days: 400 },
      { startDate: "01.12.2026" },
      { scope: "ok" },
      { materialsBy: "NOBODY" as Draft["materialsBy"] },
    ];
    for (const patch of bad) expectCode(() => editDraft("PENDING_AGREEMENT", base(), patch, "CLIENT"), "VALIDATION");
  });

  it("admins cannot negotiate", () => {
    expectCode(() => editDraft("PENDING_AGREEMENT", base(), { price: 1_000 }, "ADMIN"), "NOT_ALLOWED");
  });
});

describe("after both sign, nobody can change the terms", () => {
  const actors: ActorType[] = ["CLIENT", "MASTER", "ADMIN", "SYSTEM"];
  for (const state of TERMS_FROZEN_STATES) {
    for (const actor of actors) {
      it(`${actor} editing in ${state} → AGREEMENT_LOCKED`, () => {
        expectCode(() => editDraft(state, base(), { price: 1 }, actor), "AGREEMENT_LOCKED");
      });
      it(`${actor} signing in ${state} → AGREEMENT_LOCKED`, () => {
        expectCode(() => signDraft(state, base(), actor, 1), "AGREEMENT_LOCKED");
      });
    }
  }

  it("no edits outside negotiation (OPEN / CANCELLED)", () => {
    const others = JOB_STATES.filter((s) => s !== "PENDING_AGREEMENT" && !TERMS_FROZEN_STATES.includes(s));
    for (const s of others) expectCode(() => editDraft(s, base(), { price: 1 }, "CLIENT"), "INVALID_TRANSITION");
  });
});

describe("signing", () => {
  it("one signature is not enough", () => {
    const r = signDraft("PENDING_AGREEMENT", base(), "MASTER", 1);
    expect(r.bothSigned).toBe(false);
    expect(r.draft.masterApprovedVersion).toBe(1);
  });

  it("both signatures on the same version → bothSigned", () => {
    const a = signDraft("PENDING_AGREEMENT", base(), "MASTER", 1).draft;
    const b = signDraft("PENDING_AGREEMENT", a, "CLIENT", 1);
    expect(b.bothSigned).toBe(true);
  });

  it("signing an old version is refused", () => {
    const edited = editDraft("PENDING_AGREEMENT", base(), { days: 4 }, "MASTER").draft;
    expectCode(() => signDraft("PENDING_AGREEMENT", edited, "CLIENT", 1), "STALE_VERSION");
  });

  it("a signature from before an edit does not count", () => {
    const signed = signDraft("PENDING_AGREEMENT", base(), "CLIENT", 1).draft;
    const edited = editDraft("PENDING_AGREEMENT", signed, { days: 4 }, "MASTER").draft;
    const r = signDraft("PENDING_AGREEMENT", edited, "MASTER", 2);
    expect(r.bothSigned).toBe(false);
  });

  it("does not mutate the input draft", () => {
    const d = base();
    const copy = structuredClone(d);
    signDraft("PENDING_AGREEMENT", d, "CLIENT", 1);
    editDraft("PENDING_AGREEMENT", d, { price: 90_000 }, "CLIENT");
    expect(d).toEqual(copy);
  });
});
