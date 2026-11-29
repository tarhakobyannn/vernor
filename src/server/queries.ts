// Read models for the pages. Each function decides what the viewer may see:
// phone numbers only between the two parties of a picked job, other masters' bids only for the client.
import type { Prisma } from "@prisma/client";
import { jobTotal } from "@/domain/extras";
import { todoFor, type TodoFacts } from "@/domain/todo";
import type { Party } from "@/domain/types";
import type { Viewer } from "./actors";
import { prisma } from "./db";

export const masterCardSelect = {
  id: true,
  displayName: true,
  photoUrl: true,
  verified: true,
  ratingSum: true,
  ratingCount: true,
  yearsExperience: true,
} satisfies Prisma.MasterProfileSelect;
export type MasterCard = Prisma.MasterProfileGetPayload<{ select: typeof masterCardSelect }>;

const listInclude = {
  photos: { orderBy: { position: "asc" }, take: 1 },
  master: { select: { displayName: true } },
  draft: { select: { version: true, clientApprovedVersion: true, masterApprovedVersion: true } },
  snapshot: { select: { price: true } },
  extras: { select: { status: true, price: true, clientApprovedAt: true, masterApprovedAt: true } },
  payments: { where: { method: "CASH", status: "PENDING" }, select: { masterConfirmedAt: true } },
  review: { select: { id: true } },
  _count: { select: { bids: true } },
} satisfies Prisma.JobInclude;
type ListRow = Prisma.JobGetPayload<{ include: typeof listInclude }>;

export interface JobListItem {
  id: string;
  category: string;
  areaType: string;
  location: string;
  sizeText: string | null;
  timing: string;
  preferredDate: Date | null;
  state: ListRow["state"];
  photo: string | null;
  masterName: string | null;
  bidsCount: number;
  total: number | null;
  flagged: boolean;
  hidden: boolean;
  todo: ReturnType<typeof todoFor>;
  createdAt: Date;
}

function todoFacts(j: ListRow): TodoFacts {
  return {
    state: j.state,
    bidsCount: j._count.bids,
    draft: j.draft,
    pendingExtras: j.extras.filter((x) => x.status === "PENDING"),
    pendingCash: j.payments[0] ?? null,
    hasReview: !!j.review,
  };
}

function toListItem(j: ListRow, role: Party | null): JobListItem {
  return {
    id: j.id,
    category: j.category,
    areaType: j.areaType,
    location: j.location,
    sizeText: j.sizeText,
    timing: j.timing,
    preferredDate: j.preferredDate,
    state: j.state,
    photo: j.photos[0]?.url ?? null,
    masterName: j.master?.displayName ?? null,
    bidsCount: j._count.bids,
    total: j.snapshot ? jobTotal(j.snapshot.price, j.extras) : null,
    flagged: j.flaggedForReview,
    hidden: j.hidden,
    todo: role ? todoFor(todoFacts(j), role) : null,
    createdAt: j.createdAt,
  };
}

const TERMINAL = ["COMPLETED", "CANCELLED"] as const;

export async function listClientJobs(userId: string) {
  const rows = await prisma.job.findMany({ where: { clientId: userId }, include: listInclude, orderBy: { updatedAt: "desc" } });
  return rows.map((j) => toListItem(j, "CLIENT"));
}

export async function masterFeed(masterId: string) {
  const me = await prisma.masterProfile.findUnique({ where: { id: masterId }, select: { categories: true, districts: true, userId: true } });
  if (!me) return [];
  const rows = await prisma.job.findMany({
    where: {
      state: "OPEN",
      hidden: false,
      category: { in: me.categories },
      location: { in: me.districts },
      clientId: { not: me.userId },
    },
    include: { ...listInclude, bids: { where: { masterId }, select: { id: true } } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map((j) => ({ ...toListItem(j, null), myBid: j.bids.length > 0 }));
}

export async function masterWork(masterId: string) {
  const [mine, bidOn] = await Promise.all([
    prisma.job.findMany({ where: { masterId }, include: listInclude, orderBy: { updatedAt: "desc" } }),
    prisma.job.findMany({ where: { state: "OPEN", bids: { some: { masterId } } }, include: listInclude, orderBy: { updatedAt: "desc" } }),
  ]);
  const items = mine.map((j) => toListItem(j, "MASTER"));
  return {
    todo: items.filter((j) => j.todo),
    active: items.filter((j) => !j.todo && !(TERMINAL as readonly string[]).includes(j.state)),
    done: items.filter((j) => !j.todo && j.state === "COMPLETED"),
    bids: bidOn.map((j) => toListItem(j, null)),
  };
}

/** Number of jobs waiting for this person (tab-bar badge). */
export async function countTodos(viewer: Viewer): Promise<number> {
  const [asClient, asMaster] = await Promise.all([
    prisma.job.findMany({ where: { clientId: viewer.userId, state: { notIn: ["CANCELLED"] } }, include: listInclude }),
    viewer.masterId ? prisma.job.findMany({ where: { masterId: viewer.masterId, state: { notIn: ["OPEN", "CANCELLED"] } }, include: listInclude }) : [],
  ]);
  return asClient.filter((j) => todoFor(todoFacts(j), "CLIENT")).length + asMaster.filter((j) => todoFor(todoFacts(j), "MASTER")).length;
}

export type JobRole = "CLIENT" | "MASTER" | "BIDDER" | "PROSPECT" | "ADMIN";

/** Everything the job page needs, already filtered for the viewer. null → 404. */
export async function getJobPage(jobId: string, viewer: Viewer | null, isAdmin: boolean) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    include: {
      client: { select: { id: true, name: true, phone: true } },
      master: { select: { ...masterCardSelect, user: { select: { phone: true } } } },
      photos: { orderBy: { position: "asc" } },
      bids: { include: { master: { select: masterCardSelect } }, orderBy: { createdAt: "asc" } },
      draft: true,
      snapshot: true,
      extras: { orderBy: { createdAt: "asc" } },
      addenda: { orderBy: { createdAt: "asc" } },
      events: { orderBy: { createdAt: "desc" }, take: 80 },
      payments: { orderBy: { createdAt: "desc" } },
      review: true,
    },
  });
  if (!job) return null;

  let role: JobRole | null = null;
  if (viewer?.userId === job.clientId) role = "CLIENT";
  else if (viewer?.masterId && viewer.masterId === job.masterId) role = "MASTER";
  else if (isAdmin) role = "ADMIN";
  else if (viewer?.masterId && job.state === "OPEN" && !job.hidden) {
    role = job.bids.some((b) => b.masterId === viewer.masterId) ? "BIDDER" : "PROSPECT";
  }
  if (!role) return null;

  const party = role === "CLIENT" || role === "MASTER";
  const picked = !!job.masterId && job.state !== "OPEN" && job.state !== "CANCELLED";
  const seesAllBids = role === "CLIENT" || role === "ADMIN";
  const myBid = viewer?.masterId ? job.bids.find((b) => b.masterId === viewer.masterId) ?? null : null;

  const chatCount = picked
    ? await prisma.chatMessage.count({ where: { jobId, threadMasterId: job.masterId } })
    : 0;

  return {
    role,
    job: {
      id: job.id,
      category: job.category,
      areaType: job.areaType,
      sizeText: job.sizeText,
      timing: job.timing,
      preferredDate: job.preferredDate,
      description: job.description,
      location: job.location,
      brandNotes: job.brandNotes,
      quantityNotes: job.quantityNotes,
      materialNotes: job.materialNotes,
      state: job.state,
      hidden: job.hidden,
      flagged: job.flaggedForReview,
      issueText: role === "CLIENT" || role === "ADMIN" || role === "MASTER" ? job.issueText : null,
      frozenTotal: job.frozenTotal,
      finishedAt: job.finishedAt,
      createdAt: job.createdAt,
      clientName: job.client.name ?? "",
    },
    photos: job.photos.map((p) => p.url),
    master: job.master
      ? {
          id: job.master.id,
          displayName: job.master.displayName,
          photoUrl: job.master.photoUrl,
          verified: job.master.verified,
          ratingSum: job.master.ratingSum,
          ratingCount: job.master.ratingCount,
          yearsExperience: job.master.yearsExperience,
        }
      : null,
    // Phones only between the two parties once a master is picked (and for the admin).
    contact:
      picked && (party || role === "ADMIN")
        ? {
            clientPhone: role === "MASTER" || role === "ADMIN" ? job.client.phone : null,
            masterPhone: role === "CLIENT" || role === "ADMIN" ? job.master?.user.phone ?? null : null,
          }
        : null,
    bids: seesAllBids ? job.bids : myBid ? [myBid] : [],
    bidsCount: job.bids.length,
    myBid,
    draft: party || role === "ADMIN" ? job.draft : null,
    snapshot: party || role === "ADMIN" ? job.snapshot : null,
    extras: party || role === "ADMIN" ? job.extras : [],
    addenda: party || role === "ADMIN" ? job.addenda : [],
    events: party || role === "ADMIN" ? job.events : [],
    payments: party || role === "ADMIN" ? job.payments : [],
    review: job.review,
    total: job.snapshot ? jobTotal(job.snapshot.price, job.extras) : null,
    chatCount,
  };
}
export type JobPageData = NonNullable<Awaited<ReturnType<typeof getJobPage>>>;

export async function getChat(jobId: string, viewer: Viewer | null, isAdmin: boolean) {
  const job = await prisma.job.findUnique({
    where: { id: jobId },
    select: {
      id: true, state: true, clientId: true, masterId: true, category: true, areaType: true,
      client: { select: { name: true, phone: true } },
      master: { select: { displayName: true, user: { select: { phone: true } } } },
    },
  });
  if (!job || !job.masterId) return null;
  let role: "CLIENT" | "MASTER" | "ADMIN" | null = null;
  if (viewer?.userId === job.clientId) role = "CLIENT";
  else if (viewer?.masterId && viewer.masterId === job.masterId) role = "MASTER";
  else if (isAdmin) role = "ADMIN";
  if (!role) return null;
  const messages = await prisma.chatMessage.findMany({
    where: { jobId, threadMasterId: job.masterId },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return {
    role,
    job: { id: job.id, state: job.state, category: job.category, areaType: job.areaType },
    clientName: job.client.name ?? "",
    masterName: job.master?.displayName ?? "",
    otherPhone: role === "CLIENT" ? job.master?.user.phone ?? null : role === "MASTER" ? job.client.phone : null,
    messages,
  };
}

export async function getMasterPublic(id: string) {
  const m = await prisma.masterProfile.findUnique({
    where: { id },
    include: {
      portfolio: { orderBy: { position: "asc" } },
      reviews: { orderBy: { createdAt: "desc" }, take: 30, include: { client: { select: { name: true } }, job: { select: { category: true } } } },
      _count: { select: { jobs: { where: { state: "COMPLETED" } } } },
    },
  });
  if (!m) return null;
  return {
    ...m,
    // Only first names of reviewers are shown publicly.
    reviews: m.reviews.map((r) => ({ id: r.id, stars: r.stars, text: r.text, createdAt: r.createdAt, category: r.job.category, by: (r.client.name ?? "").split(" ")[0] })),
    completed: m._count.jobs,
  };
}

export async function getMasterForEdit(userId: string) {
  return prisma.masterProfile.findUnique({ where: { userId }, include: { portfolio: { orderBy: { position: "asc" } } } });
}

export async function adminJobs(filter: "all" | "flagged") {
  const rows = await prisma.job.findMany({
    where: filter === "flagged" ? { flaggedForReview: true } : {},
    include: listInclude,
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return rows.map((j) => toListItem(j, null));
}

export async function adminMasters() {
  return prisma.masterProfile.findMany({
    select: { ...masterCardSelect, categories: true, districts: true, user: { select: { phone: true } } },
    orderBy: [{ verified: "asc" }, { createdAt: "desc" }],
  });
}
