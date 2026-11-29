import { connection, NextResponse } from "next/server";
import { prisma } from "@/server/db";

/** Liveness + database check for monitoring. Returns no personal data. */
export async function GET() {
  await connection(); // always run at request time, never prerendered (Cache Components mode)
  const started = Date.now();
  try {
    const [jobs, masters] = await Promise.all([prisma.job.count(), prisma.masterProfile.count()]);
    return NextResponse.json({ ok: true, db: "up", jobs, masters, ms: Date.now() - started });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503 });
  }
}
