"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { errorMessage, translate, type DictKey, type Dictionary, type TFunction } from ".";
import type { Locale } from "./locales";

const Ctx = createContext<{ locale: Locale; t: TFunction; err: (code: string) => string } | null>(null);

export function I18nProvider({ locale, dict, children }: { locale: Locale; dict: Dictionary; children: ReactNode }) {
  const value = useMemo(() => {
    const t: TFunction = (key: DictKey, vars) => translate(dict, key, vars);
    return { locale, t, err: (code: string) => errorMessage(t, code) };
  }, [locale, dict]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n outside I18nProvider");
  return v;
}
