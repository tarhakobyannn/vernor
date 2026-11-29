import { describe, expect, it } from "vitest";
import { formatArmenianPhone, normalizeArmenianPhone } from "../phone";

describe("Armenian phone numbers", () => {
  it.each([
    ["091 23 45 67", "+37491234567"],
    ["91234567", "+37491234567"],
    ["+374 91 234567", "+37491234567"],
    ["00374 91 23 45 67", "+37491234567"],
    ["374-91-23-45-67", "+37491234567"],
    ["(077) 40-50-6", null],
    ["077 40 50 60", "+37477405060"],
  ])("%s → %s", (input, out) => {
    expect(normalizeArmenianPhone(input)).toBe(out);
  });

  it.each(["", "12345", "+1 555 123 4567", "+374 01 23 45 67", "+374 91 23 45 678"])("rejects %s", (input) => {
    expect(normalizeArmenianPhone(input)).toBeNull();
  });

  it("formats for display", () => {
    expect(formatArmenianPhone("+37491234567")).toBe("+374 91 23 45 67");
  });
});
