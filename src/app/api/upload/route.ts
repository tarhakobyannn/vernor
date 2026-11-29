import { NextResponse, type NextRequest } from "next/server";
import { getViewer } from "@/server/auth/session";
import { getStorage, sniffImage } from "@/server/ports/storage";

const MAX_BYTES = 6 * 1024 * 1024; // the browser shrinks photos before upload; this is a safety cap

/** Logged-in users upload one photo at a time. The bytes are checked, not the declared type. */
export async function POST(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "LOGIN_REQUIRED" }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  if (file.size === 0 || file.size > MAX_BYTES) return NextResponse.json({ error: "VALIDATION" }, { status: 413 });

  const buf = Buffer.from(await file.arrayBuffer());
  const ext = sniffImage(buf);
  if (!ext) return NextResponse.json({ error: "VALIDATION" }, { status: 415 });

  const url = await getStorage().save(buf, ext);
  return NextResponse.json({ url });
}
