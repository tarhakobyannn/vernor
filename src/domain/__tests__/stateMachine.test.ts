import { describe, expect, it } from "vitest";
import { DomainError, type ErrorCode } from "../errors";
import { actionsFrom, transition, TRANSITIONS, type JobFacts } from "../stateMachine";
import { ACTIONS, JOB_STATES, type Action, type ActorType, type JobState } from "../types";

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

/** Facts that satisfy every guard, so only state/actor decide the outcome. */
const facts = (state: JobState, over: Partial<JobFacts> = {}): JobFacts => ({
  state,
  selectedBidExists: true,
  agreement: { version: 2, clientApprovedVersion: 2, masterApprovedVersion: 2 },
  pendingExtras: 0,
  total: 72_000,
  payment: { method: "ONLINE", status: "SUCCEEDED", amount: 72_000, clientMarkedAt: null, masterConfirmedAt: null },
  ...over,
});

const VALID_ACTOR: Record<Action, ActorType> = {
  PICK_BID: "CLIENT",
  BACK_OUT: "CLIENT",
  CANCEL: "CLIENT",
  LOCK: "SYSTEM",
  MARK_FINISHED: "MASTER",
  CONFIRM_DONE: "CLIENT",
  PAYMENT_SETTLED: "SYSTEM",
};

const EXPECTED: Record<string, JobState> = {
  "OPEN:PICK_BID": "PENDING_AGREEMENT",
  "OPEN:CANCEL": "CANCELLED",
  "PENDING_AGREEMENT:BACK_OUT": "OPEN",
  "PENDING_AGREEMENT:CANCEL": "CANCELLED",
  "PENDING_AGREEMENT:LOCK": "LOCKED",
  "LOCKED:MARK_FINISHED": "AWAITING_CONFIRMATION",
  "AWAITING_CONFIRMATION:CONFIRM_DONE": "AWAITING_PAYMENT",
  "AWAITING_PAYMENT:PAYMENT_SETTLED": "COMPLETED",
};

describe("state × action matrix (49 combinations)", () => {
  for (const state of JOB_STATES) {
    for (const action of ACTIONS) {
      const key = `${state}:${action}`;
      if (EXPECTED[key]) {
        it(`${key} → ${EXPECTED[key]}`, () => {
          expect(transition(facts(state), action, VALID_ACTOR[action])).toBe(EXPECTED[key]);
        });
      } else {
        it(`${key} is rejected`, () => {
          expectCode(() => transition(facts(state), action, VALID_ACTOR[action]), "INVALID_TRANSITION");
        });
      }
    }
  }

  it("defines exactly the 8 documented transitions", () => {
    const defined = Object.entries(TRANSITIONS).flatMap(([a, d]) => d.from.map((s) => `${s}:${a}`));
    expect(defined.sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it("COMPLETED and CANCELLED are terminal", () => {
    expect(actionsFrom("COMPLETED")).toEqual([]);
    expect(actionsFrom("CANCELLED")).toEqual([]);
  });

  it("CANCELLED is reachable only from OPEN and PENDING_AGREEMENT", () => {
    const sources = Object.values(TRANSITIONS)
      .filter((d) => d.to === "CANCELLED")
      .flatMap((d) => d.from);
    expect([...sources].sort()).toEqual(["OPEN", "PENDING_AGREEMENT"]);
  });
});

describe("who may perform each transition", () => {
  const ALL: ActorType[] = ["CLIENT", "MASTER", "ADMIN", "SYSTEM"];
  const allowed: Record<Action, ActorType[]> = {
    PICK_BID: ["CLIENT"],
    BACK_OUT: ["CLIENT", "MASTER"],
    CANCEL: ["CLIENT"],
    LOCK: ["SYSTEM"],
    MARK_FINISHED: ["MASTER"],
    CONFIRM_DONE: ["CLIENT"],
    PAYMENT_SETTLED: ["SYSTEM"],
  };
  for (const action of ACTIONS) {
    const from = TRANSITIONS[action].from[0];
    for (const actor of ALL) {
      if (allowed[action].includes(actor)) {
        it(`${actor} can ${action}`, () => {
          expect(() => transition(facts(from), action, actor)).not.toThrow();
        });
      } else {
        it(`${actor} cannot ${action}`, () => {
          expectCode(() => transition(facts(from), action, actor), "NOT_ALLOWED");
        });
      }
    }
  }

  it("admins can never move a job", () => {
    for (const state of JOB_STATES) {
      for (const action of ACTIONS) {
        expect(() => transition(facts(state), action, "ADMIN")).toThrow(DomainError);
      }
    }
  });
});

describe("guards", () => {
  it("PICK_BID needs a real bid", () => {
    expectCode(() => transition(facts("OPEN", { selectedBidExists: false }), "PICK_BID", "CLIENT"), "NO_BID");
  });

  it("LOCK needs both signatures on the current version", () => {
    const cases: JobFacts["agreement"][] = [
      null,
      { version: 2, clientApprovedVersion: null, masterApprovedVersion: null },
      { version: 2, clientApprovedVersion: 2, masterApprovedVersion: null },
      { version: 2, clientApprovedVersion: null, masterApprovedVersion: 2 },
      { version: 3, clientApprovedVersion: 2, masterApprovedVersion: 3 }, // client signed an older edition
      { version: 3, clientApprovedVersion: 3, masterApprovedVersion: 2 },
    ];
    for (const agreement of cases) {
      expectCode(() => transition(facts("PENDING_AGREEMENT", { agreement }), "LOCK", "SYSTEM"), "NOT_BOTH_APPROVED");
    }
  });

  it("MARK_FINISHED is blocked while an extra item is pending", () => {
    expectCode(() => transition(facts("LOCKED", { pendingExtras: 1 }), "MARK_FINISHED", "MASTER"), "PENDING_EXTRAS");
  });

  it("PAYMENT_SETTLED needs a payment for exactly the total", () => {
    expectCode(() => transition(facts("AWAITING_PAYMENT", { payment: null }), "PAYMENT_SETTLED", "SYSTEM"), "NO_PAYMENT");
    expectCode(
      () =>
        transition(
          facts("AWAITING_PAYMENT", {
            payment: { method: "ONLINE", status: "SUCCEEDED", amount: 70_000, clientMarkedAt: null, masterConfirmedAt: null },
          }),
          "PAYMENT_SETTLED",
          "SYSTEM",
        ),
      "AMOUNT_MISMATCH",
    );
    expectCode(
      () =>
        transition(
          facts("AWAITING_PAYMENT", {
            payment: { method: "ONLINE", status: "FAILED", amount: 72_000, clientMarkedAt: null, masterConfirmedAt: null },
          }),
          "PAYMENT_SETTLED",
          "SYSTEM",
        ),
      "NO_PAYMENT",
    );
  });

  it("cash settles only after the client marks it AND the master confirms it", () => {
    const cash = (clientMarkedAt: Date | null, masterConfirmedAt: Date | null) =>
      facts("AWAITING_PAYMENT", {
        payment: { method: "CASH", status: "PENDING", amount: 72_000, clientMarkedAt, masterConfirmedAt },
      });
    expectCode(() => transition(cash(new Date(), null), "PAYMENT_SETTLED", "SYSTEM"), "NO_PAYMENT");
    expectCode(() => transition(cash(null, new Date()), "PAYMENT_SETTLED", "SYSTEM"), "NO_PAYMENT");
    expect(transition(cash(new Date(), new Date()), "PAYMENT_SETTLED", "SYSTEM")).toBe("COMPLETED");
  });

  it("is pure: the facts object is not modified", () => {
    const f = facts("OPEN");
    const copy = structuredClone(f);
    transition(f, "PICK_BID", "CLIENT");
    expect(f).toEqual(copy);
  });
});
