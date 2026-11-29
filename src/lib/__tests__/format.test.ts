import { describe, expect, it } from "vitest";
import { fmtDate, fmtDateTime, groupDigits, money } from "../format";

describe("format", () => {
  it("money groups thousands with non-breaking spaces and the dram sign", () => {
    expect(money(185000)).toBe("185 000 ֏");
    expect(money(650)).toBe("650 ֏");
    expect(money(1_250_000)).toBe("1 250 000 ֏");
  });
  it("input grouping uses normal spaces", () => {
    expect(groupDigits(80000)).toBe("80 000");
    expect(groupDigits(0)).toBe("");
  });
  it("plain dates are not shifted by time zone", () => {
    expect(fmtDate("2026-12-01", "en")).toBe("1 Dec 2026");
    expect(fmtDate("2026-12-01", "ru")).toBe("1 дек 2026");
    expect(fmtDate("2026-12-01", "hy")).toBe("1 դեկ 2026");
  });
  it("timestamps are shown in Yerevan time (UTC+4)", () => {
    expect(fmtDateTime("2026-11-30T21:30:00Z", "en")).toBe("1 Dec, 01:30");
    expect(fmtDate(new Date("2026-11-30T21:30:00Z"), "en")).toBe("1 Dec 2026");
  });
});
