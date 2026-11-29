import { describe, expect, it } from "vitest";
import { isOwnPhotoUrl, isSafeFileName, sniffImage } from "../ports/storage";

describe("photo upload safety", () => {
  it("recognises real image bytes, not the declared type", () => {
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]))).toBe("jpg");
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe("png");
    expect(sniffImage(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("webp");
    expect(sniffImage(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
    expect(sniffImage(Buffer.from("%PDF-1.7"))).toBeNull();
  });

  it("serves only random-name files (no path traversal)", () => {
    expect(isSafeFileName("0123456789abcdef0123456789abcdef.jpg")).toBe(true);
    expect(isSafeFileName("../.env")).toBe(false);
    expect(isSafeFileName("0123456789abcdef0123456789abcdef.svg")).toBe(false);
  });

  it("only our own uploads and seed placeholders can be attached", () => {
    expect(isOwnPhotoUrl("/api/files/0123456789abcdef0123456789abcdef.webp")).toBe(true);
    expect(isOwnPhotoUrl("/seed/tiling-1.svg")).toBe(true);
    expect(isOwnPhotoUrl("https://evil.example/x.jpg")).toBe(false);
    expect(isOwnPhotoUrl("javascript:alert(1)")).toBe(false);
  });
});
