import { DomainError } from "./errors";
import { isParty, MATERIALS_BY, TERMS_FROZEN_STATES } from "./types";
import type { ActorType, JobState, MaterialsBy, Party } from "./types";

/** The negotiable terms. Money is whole AMD (dram). Dates are YYYY-MM-DD. */
export interface Terms {
  price: number;
  days: number;
  startDate: string;
  scope: string;
  materialsBy: MaterialsBy;
  materialsNote: string;
}

export interface Draft extends Terms {
  version: number;
  clientApprovedVersion: number | null;
  masterApprovedVersion: number | null;
  lastEditedBy: Party | null;
}

export interface TermChange {
  field: keyof Terms;
  from: string | number;
  to: string | number;
}

const TERM_FIELDS: (keyof Terms)[] = ["price", "days", "startDate", "scope", "materialsBy", "materialsNote"];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PRICE = 1_000_000_000; // 1 billion AMD

export function normalizeTerms(t: Terms): Terms {
  return {
    price: t.price,
    days: t.days,
    startDate: t.startDate,
    scope: t.scope.trim(),
    materialsBy: t.materialsBy,
    materialsNote: (t.materialsNote ?? "").trim(),
  };
}

export function validateTerms(t: Terms): void {
  const bad = (field: string) => new DomainError("VALIDATION", { field });
  if (!Number.isInteger(t.price) || t.price <= 0 || t.price > MAX_PRICE) throw bad("price");
  if (!Number.isInteger(t.days) || t.days <= 0 || t.days > 365) throw bad("days");
  if (!DATE_RE.test(t.startDate) || Number.isNaN(Date.parse(t.startDate))) throw bad("startDate");
  if (t.scope.length < 3 || t.scope.length > 4000) throw bad("scope");
  if (!MATERIALS_BY.includes(t.materialsBy)) throw bad("materialsBy");
  if (t.materialsNote.length > 1000) throw bad("materialsNote");
}

export function diffTerms(before: Terms, after: Terms): TermChange[] {
  return TERM_FIELDS.filter((f) => String(before[f] ?? "") !== String(after[f] ?? "")).map((f) => ({
    field: f,
    from: before[f],
    to: after[f],
  }));
}

/** Throws unless the agreement may still be negotiated by this actor. */
function assertNegotiable(state: JobState, actor: ActorType): asserts actor is Party {
  // Frozen check comes first so that *nobody* — admins included — gets past it.
  if (TERMS_FROZEN_STATES.includes(state)) throw new DomainError("AGREEMENT_LOCKED");
  if (state !== "PENDING_AGREEMENT") throw new DomainError("INVALID_TRANSITION", { from: state });
  if (!isParty(actor)) throw new DomainError("NOT_ALLOWED");
}

/** First draft after the client picks a bid: middle of the bid range, rounded to 1 000 AMD. */
export function draftFromBid(
  bid: { priceMin: number; priceMax: number; days: number },
  scope: string,
  startDate: string,
): Draft {
  const price =
    bid.priceMin === bid.priceMax ? bid.priceMin : Math.round((bid.priceMin + bid.priceMax) / 2 / 1000) * 1000;
  return {
    price,
    days: bid.days,
    startDate,
    scope: scope.trim(),
    materialsBy: "CLIENT",
    materialsNote: "",
    version: 1,
    clientApprovedVersion: null,
    masterApprovedVersion: null,
    lastEditedBy: null,
  };
}

/**
 * Edit while PENDING_AGREEMENT. Every real change bumps the version and resets both
 * signatures. An edit that changes nothing is rejected, so it cannot wipe the other
 * side's signature by accident.
 */
export function editDraft(
  state: JobState,
  draft: Draft,
  patch: Partial<Terms>,
  actor: ActorType,
): { draft: Draft; changes: TermChange[] } {
  assertNegotiable(state, actor);
  const next = normalizeTerms({ ...draft, ...patch });
  validateTerms(next);
  const changes = diffTerms(draft, next);
  if (changes.length === 0) throw new DomainError("NO_CHANGES");
  return {
    draft: {
      ...next,
      version: draft.version + 1,
      clientApprovedVersion: null,
      masterApprovedVersion: null,
      lastEditedBy: actor,
    },
    changes,
  };
}

/**
 * Sign a specific version. `version` is what the user saw on screen: if the terms
 * changed in the meantime the signature is refused (STALE_VERSION).
 * `bothSigned` tells the caller to run the LOCK transition in the same transaction.
 */
export function signDraft(
  state: JobState,
  draft: Draft,
  actor: ActorType,
  version: number,
): { draft: Draft; bothSigned: boolean } {
  assertNegotiable(state, actor);
  if (version !== draft.version) throw new DomainError("STALE_VERSION", { expected: draft.version, got: version });
  const next: Draft =
    actor === "CLIENT" ? { ...draft, clientApprovedVersion: version } : { ...draft, masterApprovedVersion: version };
  const bothSigned = next.clientApprovedVersion === next.version && next.masterApprovedVersion === next.version;
  return { draft: next, bothSigned };
}
