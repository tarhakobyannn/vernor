import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "../../domain/errors";
import { AREA_TYPES, CATEGORIES, JOB_STATES, LOCATIONS, MATERIALS_BY, TIMINGS } from "../../domain/types";
import { dictionaries, getT, LOCALES, negotiateLocale } from "..";

const enKeys = Object.keys(dictionaries.en).sort();

describe("dictionaries", () => {
  for (const locale of LOCALES) {
    it(`${locale} has exactly the same keys as English`, () => {
      expect(Object.keys(dictionaries[locale]).sort()).toEqual(enKeys);
    });
    it(`${locale} has no empty strings`, () => {
      for (const [k, v] of Object.entries(dictionaries[locale])) expect(v.trim(), k).not.toBe("");
    });
    it(`${locale} keeps every {placeholder} of the English text`, () => {
      for (const [k, v] of Object.entries(dictionaries.en)) {
        const vars = (v.match(/\{\w+\}/g) ?? []).sort();
        const got = ((dictionaries[locale] as Record<string, string>)[k].match(/\{\w+\}/g) ?? []).sort();
        expect(got, k).toEqual(vars);
      }
    });
  }

  it("covers every domain enum and error code", () => {
    const need = [
      ...JOB_STATES.map((s) => `state.${s}`),
      ...CATEGORIES.map((c) => `cat.${c}`),
      ...AREA_TYPES.map((a) => `area.${a}`),
      ...TIMINGS.map((x) => `timing.${x}`),
      ...MATERIALS_BY.map((m) => `materials.${m}`),
      ...LOCATIONS.map((l) => `loc.${l}`),
      ...ERROR_CODES.map((e) => `err.${e}`),
    ];
    for (const k of need) expect(enKeys, k).toContain(k);
  });
});

describe("locale helpers", () => {
  it("negotiates hy / ru / en, Armenian by default", () => {
    expect(negotiateLocale("ru-RU,ru;q=0.9,en;q=0.8")).toBe("ru");
    expect(negotiateLocale("en-US,en;q=0.9")).toBe("en");
    expect(negotiateLocale("hy-AM")).toBe("hy");
    expect(negotiateLocale("de-DE,fr;q=0.5")).toBe("hy");
    expect(negotiateLocale(null)).toBe("hy");
    expect(negotiateLocale("en;q=0.4,ru;q=0.8")).toBe("ru");
  });

  it("interpolates variables", () => {
    expect(getT("en")("agreement.edition", { n: 3 })).toBe("Edition 3");
    expect(getT("hy")("auth.codeSent", { phone: "+374 91 23 45 67" })).toContain("+374 91 23 45 67");
  });
});
