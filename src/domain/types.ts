// Pure domain types. They mirror the Prisma enums one-to-one so the domain layer
// has no database dependency and can be unit-tested in isolation.

export const JOB_STATES = [
  "OPEN",
  "PENDING_AGREEMENT",
  "LOCKED",
  "AWAITING_CONFIRMATION",
  "AWAITING_PAYMENT",
  "COMPLETED",
  "CANCELLED",
] as const;
export type JobState = (typeof JOB_STATES)[number];

/** States in which the agreed terms are frozen forever (snapshot exists). */
export const TERMS_FROZEN_STATES: readonly JobState[] = [
  "LOCKED",
  "AWAITING_CONFIRMATION",
  "AWAITING_PAYMENT",
  "COMPLETED",
];

/** States in which append-only addenda (notes/photos) may be added. */
export const ADDENDA_OPEN_STATES: readonly JobState[] = [
  "LOCKED",
  "AWAITING_CONFIRMATION",
  "AWAITING_PAYMENT",
];

export type Party = "CLIENT" | "MASTER";
export type ActorType = Party | "ADMIN" | "SYSTEM";
export const isParty = (a: ActorType): a is Party => a === "CLIENT" || a === "MASTER";
export const otherParty = (p: Party): Party => (p === "CLIENT" ? "MASTER" : "CLIENT");

export const ACTIONS = [
  "PICK_BID",
  "BACK_OUT",
  "CANCEL",
  "LOCK",
  "MARK_FINISHED",
  "CONFIRM_DONE",
  "PAYMENT_SETTLED",
] as const;
export type Action = (typeof ACTIONS)[number];

export const CATEGORIES = [
  "TILING",
  "PAINTING",
  "PLUMBING",
  "ELECTRICAL",
  "DRYWALL",
  "FLOORING",
  "WINDOWS_DOORS",
  "DEMOLITION",
  "FULL_RENOVATION",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const AREA_TYPES = [
  "BATHROOM",
  "KITCHEN",
  "LIVING_ROOM",
  "BEDROOM",
  "HALL",
  "BALCONY",
  "WHOLE_APARTMENT",
  "HOUSE",
  "OFFICE",
  "OTHER",
] as const;
export type AreaType = (typeof AREA_TYPES)[number];

export const TIMINGS = ["ASAP", "WITHIN_MONTH", "FLEXIBLE", "SPECIFIC_DATE"] as const;
export type Timing = (typeof TIMINGS)[number];

export const MATERIALS_BY = ["CLIENT", "MASTER", "SHARED"] as const;
export type MaterialsBy = (typeof MATERIALS_BY)[number];

export type ExtraItemStatus = "PENDING" | "APPROVED" | "REJECTED";
export type PaymentMethod = "ONLINE" | "CASH";
export type PaymentStatus = "PENDING" | "SUCCEEDED" | "FAILED";

/** Yerevan districts plus other cities. Stored as these codes; labels live in the dictionaries. */
export const YEREVAN_DISTRICTS = [
  "kentron",
  "arabkir",
  "ajapnyak",
  "davtashen",
  "malatia_sebastia",
  "shengavit",
  "nor_nork",
  "erebuni",
  "avan",
  "kanaker_zeytun",
  "nork_marash",
  "nubarashen",
] as const;
export const OTHER_CITIES = ["gyumri", "vanadzor", "abovyan", "vagharshapat", "hrazdan", "kapan", "dilijan"] as const;
export const LOCATIONS = [...YEREVAN_DISTRICTS, ...OTHER_CITIES] as const;
export type LocationCode = (typeof LOCATIONS)[number];

export const MAX_JOB_PHOTOS = 8;
