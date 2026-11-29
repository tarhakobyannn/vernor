import { en, type DictKey, type Dictionary } from "./dictionaries/en";
import { hy } from "./dictionaries/hy";
import { ru } from "./dictionaries/ru";
import type { Locale } from "./locales";

export * from "./locales";

export const dictionaries: Record<Locale, Dictionary> = { hy, ru, en };

export type TVars = Record<string, string | number>;
export type TFunction = (key: DictKey, vars?: TVars) => string;

export function translate(dict: Dictionary, key: DictKey, vars?: TVars): string {
  let s: string = dict[key] ?? en[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

export function getT(locale: Locale): TFunction {
  const dict = dictionaries[locale];
  return (key, vars) => translate(dict, key, vars);
}

/** Translate an error code from a server action, falling back to a generic message. */
export function errorMessage(t: TFunction, code: string): string {
  const key = `err.${code}` as DictKey;
  return (en as Record<string, string>)[key] ? t(key) : t("err.UNKNOWN");
}

export type { DictKey, Dictionary };
