import { DomainError } from "./errors";
import type { Action, ActorType, JobState, PaymentMethod, PaymentStatus } from "./types";

/**
 * Everything the guards need to know about a job, loaded by the service layer
 * inside the same database transaction that performs the transition.
 */
export interface JobFacts {
  state: JobState;
  /** PICK_BID: the bid the client chose exists and belongs to this job. */
  selectedBidExists?: boolean;
  /** PENDING_AGREEMENT draft approvals. */
  agreement?: {
    version: number;
    clientApprovedVersion: number | null;
    masterApprovedVersion: number | null;
  } | null;
  /** Number of extra items still waiting for a decision. */
  pendingExtras?: number;
  /** Agreed price + approved extras, computed on the server. */
  total?: number;
  payment?: {
    method: PaymentMethod;
    status: PaymentStatus;
    amount: number;
    clientMarkedAt: Date | null;
    masterConfirmedAt: Date | null;
  } | null;
}

interface TransitionDef {
  from: readonly JobState[];
  to: JobState;
  actors: readonly ActorType[];
  guard?: (facts: JobFacts) => void;
}

/**
 * The complete job lifecycle. Nothing else in the codebase changes `Job.state`;
 * the service layer calls `transition()` and writes the returned state.
 *
 * OPEN → PENDING_AGREEMENT → LOCKED → AWAITING_CONFIRMATION → AWAITING_PAYMENT → COMPLETED
 * PENDING_AGREEMENT → OPEN (either side backs out before both have signed)
 * OPEN | PENDING_AGREEMENT → CANCELLED (client only)
 */
export const TRANSITIONS: Readonly<Record<Action, TransitionDef>> = {
  PICK_BID: {
    from: ["OPEN"],
    to: "PENDING_AGREEMENT",
    actors: ["CLIENT"],
    guard: (f) => {
      if (!f.selectedBidExists) throw new DomainError("NO_BID");
    },
  },
  BACK_OUT: {
    from: ["PENDING_AGREEMENT"],
    to: "OPEN",
    actors: ["CLIENT", "MASTER"],
  },
  CANCEL: {
    from: ["OPEN", "PENDING_AGREEMENT"],
    to: "CANCELLED",
    actors: ["CLIENT"],
  },
  LOCK: {
    from: ["PENDING_AGREEMENT"],
    to: "LOCKED",
    actors: ["SYSTEM"],
    guard: (f) => {
      const a = f.agreement;
      if (!a || a.clientApprovedVersion !== a.version || a.masterApprovedVersion !== a.version) {
        throw new DomainError("NOT_BOTH_APPROVED");
      }
    },
  },
  MARK_FINISHED: {
    from: ["LOCKED"],
    to: "AWAITING_CONFIRMATION",
    actors: ["MASTER"],
    guard: (f) => {
      if ((f.pendingExtras ?? 0) > 0) throw new DomainError("PENDING_EXTRAS");
    },
  },
  CONFIRM_DONE: {
    from: ["AWAITING_CONFIRMATION"],
    to: "AWAITING_PAYMENT",
    actors: ["CLIENT"],
  },
  PAYMENT_SETTLED: {
    from: ["AWAITING_PAYMENT"],
    to: "COMPLETED",
    actors: ["SYSTEM"],
    guard: (f) => {
      const p = f.payment;
      if (!p) throw new DomainError("NO_PAYMENT");
      if (f.total === undefined || p.amount !== f.total) throw new DomainError("AMOUNT_MISMATCH");
      if (p.method === "ONLINE" && p.status !== "SUCCEEDED") throw new DomainError("NO_PAYMENT");
      if (p.method === "CASH" && !(p.clientMarkedAt && p.masterConfirmedAt)) {
        throw new DomainError("NO_PAYMENT");
      }
    },
  },
};

/**
 * Validates an action against the current state, the actor and the guards.
 * Returns the next state, or throws a DomainError. Pure: never mutates `facts`.
 */
export function transition(facts: JobFacts, action: Action, actor: ActorType): JobState {
  const def = TRANSITIONS[action];
  if (!def || !def.from.includes(facts.state)) {
    throw new DomainError("INVALID_TRANSITION", { from: facts.state, action });
  }
  if (!def.actors.includes(actor)) {
    throw new DomainError("NOT_ALLOWED", { action, actor });
  }
  def.guard?.(facts);
  return def.to;
}

/** Actions structurally available from a state (ignores actor and guards). For UI hints only. */
export function actionsFrom(state: JobState): Action[] {
  return (Object.keys(TRANSITIONS) as Action[]).filter((a) => TRANSITIONS[a].from.includes(state));
}
