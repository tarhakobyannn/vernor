import { NextResponse } from "next/server";
import { getStorage, isSafeFileName } from "@/server/ports/storage";

const TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;

export async function GET(_req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!isSafeFileName(name)) return new NextResponse(null, { status: 404 });
  const data = await getStorage().read(name);
  if (!data) return new NextResponse(null, { status: 404 });
  const ext = name.split(".").pop() as keyof typeof TYPES;
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": TYPES[ext],
      "Cache-Control": "public, max-age=31536000, immutable", // names are random and never reused
      "X-Content-Type-Options": "nosniff",
    },
  });
}
