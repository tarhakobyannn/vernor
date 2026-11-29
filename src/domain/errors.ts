// Every rule violation in the domain throws a DomainError with a stable code.
// The UI maps the code to a translated message (dictionary key `err.<CODE>`).

export const ERROR_CODES = [
  "INVALID_TRANSITION",
  "NOT_ALLOWED",
  "NOT_BOTH_APPROVED",
  "STALE_VERSION",
  "AGREEMENT_LOCKED",
  "NO_CHANGES",
  "VALIDATION",
  "PENDING_EXTRAS",
  "EXTRAS_CLOSED",
  "IMMUTABLE",
  "READ_ONLY",
  "NO_BID",
  "NO_PAYMENT",
  "PAYMENT_PENDING",
  "AMOUNT_MISMATCH",
  "ALREADY_REVIEWED",
  "CHAT_CLOSED",
  "NOT_FOUND",
  "SMS_UNAVAILABLE",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly details?: Record<string, unknown>;

  constructor(code: ErrorCode, details?: Record<string, unknown>) {
    super(details ? `${code} ${JSON.stringify(details)}` : code);
    this.name = "DomainError";
    this.code = code;
    this.details = details;
  }
}

export const isDomainError = (e: unknown): e is DomainError => e instanceof DomainError;
