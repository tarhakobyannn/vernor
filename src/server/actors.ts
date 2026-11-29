import { DomainError } from "@/domain/errors";
import type { ActorType, Party } from "@/domain/types";

/** A logged-in person. `masterId` is set when the account also has a master profile. */
export interface Viewer {
  userId: string;
  masterId: string | null;
}

/** Who is calling a service: a logged-in user, or the admin (env password). */
export type Caller = { kind: "user"; viewer: Viewer } | { kind: "admin" };

export interface ActorRef {
  type: ActorType;
  id: string | null;
}

export const SYSTEM: ActorRef = { type: "SYSTEM", id: null };
export const ADMIN: ActorRef = { type: "ADMIN", id: null };

/** CLIENT if the viewer posted the job, MASTER if the viewer is its chosen master, else null. */
export function partyOf(job: { clientId: string; masterId: string | null }, v: Viewer): Party | null {
  if (job.clientId === v.userId) return "CLIENT";
  if (v.masterId && job.masterId === v.masterId) return "MASTER";
  return null;
}

/** The caller's role on this job. Strangers are refused; the admin is returned as ADMIN. */
export function actorFor(job: { clientId: string; masterId: string | null }, caller: Caller): ActorRef {
  if (caller.kind === "admin") return ADMIN;
  const party = partyOf(job, caller.viewer);
  if (!party) throw new DomainError("NOT_ALLOWED");
  return { type: party, id: party === "CLIENT" ? caller.viewer.userId : caller.viewer.masterId };
}
