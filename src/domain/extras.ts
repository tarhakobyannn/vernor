import { DomainError } from "./errors";
import { ADDENDA_OPEN_STATES, isParty } from "./types";
import type { ActorType, ExtraItemStatus, JobState, Party } from "./types";

export interface ExtraItem {
  proposedBy: Party;
  description: string;
  price: number;
  status: ExtraItemStatus;
  clientApprovedAt: Date | null;
  masterApprovedAt: Date | null;
  rejectedBy: Party | null;
}

/** Extra work can only be proposed or decided while the job is LOCKED (work in progress). */
export function proposeExtra(
  state: JobState,
  actor: ActorType,
  description: string,
  price: number,
  now: Date,
): ExtraItem {
  if (state !== "LOCKED") throw new DomainError("EXTRAS_CLOSED");
  if (!isParty(actor)) throw new DomainError("NOT_ALLOWED");
  const d = description.trim();
  if (d.length < 3 || d.length > 500) throw new DomainError("VALIDATION", { field: "description" });
  if (!Number.isInteger(price) || price <= 0 || price > 1_000_000_000) {
    throw new DomainError("VALIDATION", { field: "price" });
  }
  // Proposing counts as the proposer's own approval.
  return {
    proposedBy: actor,
    description: d,
    price,
    status: "PENDING",
    clientApprovedAt: actor === "CLIENT" ? now : null,
    masterApprovedAt: actor === "MASTER" ? now : null,
    rejectedBy: null,
  };
}

/**
 * Approve or reject a pending extra. Once APPROVED or REJECTED the item is final
 * (the database trigger enforces the same rule).
 */
export function decideExtra(
  state: JobState,
  item: ExtraItem,
  actor: ActorType,
  approve: boolean,
  now: Date,
): ExtraItem {
  if (item.status !== "PENDING") throw new DomainError("IMMUTABLE");
  if (state !== "LOCKED") throw new DomainError("EXTRAS_CLOSED");
  if (!isParty(actor)) throw new DomainError("NOT_ALLOWED");

  if (!approve) {
    // The proposer can't "reject" their own proposal; only the other side can.
    if (item.proposedBy === actor) throw new DomainError("NOT_ALLOWED");
    return { ...item, status: "REJECTED", rejectedBy: actor };
  }
  const next: ExtraItem = {
    ...item,
    clientApprovedAt: actor === "CLIENT" ? (item.clientApprovedAt ?? now) : item.clientApprovedAt,
    masterApprovedAt: actor === "MASTER" ? (item.masterApprovedAt ?? now) : item.masterApprovedAt,
  };
  if (next.clientApprovedAt && next.masterApprovedAt) next.status = "APPROVED";
  return next;
}

/** Agreed price plus every APPROVED extra. Pending and rejected items never count. */
export function jobTotal(agreedPrice: number, extras: Pick<ExtraItem, "status" | "price">[]): number {
  return agreedPrice + extras.filter((x) => x.status === "APPROVED").reduce((s, x) => s + x.price, 0);
}

/** Notes/photos may be appended by either party from LOCKED until payment. */
export function assertCanAddAddendum(state: JobState, actor: ActorType): void {
  if (!ADDENDA_OPEN_STATES.includes(state)) throw new DomainError("READ_ONLY");
  if (!isParty(actor)) throw new DomainError("NOT_ALLOWED");
}
