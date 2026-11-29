// Photo storage behind an interface. Development stores files on local disk (./storage/uploads)
// and serves them through /api/files/[name]; swap in S3 / R2 / Neon Object Storage later.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export interface FileStorage {
  save(data: Buffer, ext: "jpg" | "png" | "webp"): Promise<string>; // returns a public URL path
  read(name: string): Promise<Buffer | null>;
}

const NAME_RE = /^[a-f0-9]{32}\.(jpg|png|webp)$/;
export const isSafeFileName = (name: string) => NAME_RE.test(name);

class LocalDiskStorage implements FileStorage {
  constructor(private readonly dir: string) {}

  async save(data: Buffer, ext: "jpg" | "png" | "webp") {
    await mkdir(this.dir, { recursive: true });
    const name = `${randomBytes(16).toString("hex")}.${ext}`;
    await writeFile(path.join(/*turbopackIgnore: true*/ this.dir, name), data);
    return `/api/files/${name}`;
  }

  async read(name: string) {
    if (!isSafeFileName(name)) return null;
    try {
      return await readFile(path.join(/*turbopackIgnore: true*/ this.dir, name));
    } catch {
      return null;
    }
  }
}

let storage: FileStorage = new LocalDiskStorage(path.join(/*turbopackIgnore: true*/ process.cwd(), "storage", "uploads"));
export const getStorage = () => storage;
export const setStorage = (s: FileStorage) => {
  storage = s;
};

/** Only our own uploads and the seed placeholders may be attached to jobs, chats and profiles. */
export const isOwnPhotoUrl = (u: string) => /^\/api\/files\/[a-f0-9]{32}\.(jpg|png|webp)$/.test(u) || /^\/seed\/[a-z_]+-\d\.svg$/.test(u);

/** Recognise real image bytes (never trust the browser's content type). */
export function sniffImage(buf: Buffer): "jpg" | "png" | "webp" | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "webp";
  return null;
}
