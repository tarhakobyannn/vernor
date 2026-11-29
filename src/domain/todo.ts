import type { JobState, Party } from "./types";

/** What the viewer needs to do on a job right now (drives list badges and the tab-bar counter). */
export type TodoKey = "pick" | "sign" | "extra" | "confirm" | "pay" | "cash" | "review" | "bid";

export interface TodoFacts {
  state: JobState;
  bidsCount: number;
  draft: { version: number; clientApprovedVersion: number | null; masterApprovedVersion: number | null } | null;
  pendingExtras: { clientApprovedAt: Date | null; masterApprovedAt: Date | null }[];
  pendingCash: { masterConfirmedAt: Date | null } | null;
  hasReview: boolean;
}

export function todoFor(f: TodoFacts, role: Party): TodoKey | null {
  switch (f.state) {
    case "OPEN":
      return role === "CLIENT" && f.bidsCount > 0 ? "pick" : null;
    case "PENDING_AGREEMENT": {
      if (!f.draft) return null;
      const mine = role === "CLIENT" ? f.draft.clientApprovedVersion : f.draft.masterApprovedVersion;
      return mine === f.draft.version ? null : "sign";
    }
    case "LOCKED":
      return f.pendingExtras.some((x) => !(role === "CLIENT" ? x.clientApprovedAt : x.masterApprovedAt)) ? "extra" : null;
    case "AWAITING_CONFIRMATION":
      return role === "CLIENT" ? "confirm" : null;
    case "AWAITING_PAYMENT":
      if (role === "CLIENT") return f.pendingCash ? null : "pay";
      return f.pendingCash && !f.pendingCash.masterConfirmedAt ? "cash" : null;
    case "COMPLETED":
      return role === "CLIENT" && !f.hasReview ? "review" : null;
    default:
      return null;
  }
}
