import { notFound, redirect } from "next/navigation";
import { getT, isLocale, type Locale } from "@/i18n";
import { getViewer } from "@/server/auth/session";

export type LangParams = { params: Promise<{ lang: string }> };

export async function langOf(params: Promise<{ lang: string }>) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return { lang: lang as Locale, t: getT(lang as Locale) };
}

/** Logged-in user with a name, or a redirect to login / the name step. */
export async function requireViewer(lang: Locale, next: string) {
  const v = await getViewer();
  if (!v) redirect(`/${lang}/login?next=${encodeURIComponent(next)}`);
  if (!v.name) redirect(`/${lang}/welcome?next=${encodeURIComponent(next)}`);
  return v;
}

/** Only allow redirects back into this site. */
export const safeNext = (n: string | string[] | undefined, lang: Locale) => {
  const s = Array.isArray(n) ? n[0] : n;
  return s && s.startsWith("/") && !s.startsWith("//") ? s : `/${lang}/jobs`;
};
