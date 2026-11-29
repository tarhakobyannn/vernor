import { Prisma } from "@prisma/client";
import { DomainError, ERROR_CODES, type ErrorCode } from "@/domain/errors";

// Database triggers raise messages like "AGREEMENT_LOCKED: …". Turn them back into
// DomainErrors so the UI shows the same translated message whichever layer refused.
const TRIGGER_CODE = new RegExp(`\\b(${ERROR_CODES.join("|")}):`);

export function fromDbError(e: unknown): unknown {
  if (e instanceof DomainError) return e;
  const message = e instanceof Error ? e.message : String(e);
  const m = message.match(TRIGGER_CODE);
  if (m) return new DomainError(m[1] as ErrorCode, { source: "database" });
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === "P2025") return new DomainError("NOT_FOUND");
    if (e.code === "P2002") return new DomainError("VALIDATION", { unique: e.meta?.target });
  }
  return e;
}

/** Runs `fn` and rethrows database rule violations as DomainErrors. */
export async function mapDbErrors<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    throw fromDbError(e);
  }
}
