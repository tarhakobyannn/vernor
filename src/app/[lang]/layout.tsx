import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Montserrat, Noto_Sans_Armenian, Noto_Serif_Armenian } from "next/font/google";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { ToastProvider } from "@/components/client/feedback";
import { LangSwitch, TabBar } from "@/components/client/nav";
import { Logo } from "@/components/icons";
import { dictionaries, getT, isLocale, LOCALES, type Locale } from "@/i18n";
import { I18nProvider } from "@/i18n/client";
import { getViewer } from "@/server/auth/session";
import { countTodos } from "@/server/queries";
import "../globals.css";

const display = Cormorant_Garamond({ subsets: ["latin", "cyrillic"], weight: ["600", "700"], variable: "--font-cormorant", display: "swap" });
const sans = Montserrat({ subsets: ["latin", "cyrillic"], weight: ["400", "500", "600", "700"], variable: "--font-montserrat", display: "swap" });
const arm = Noto_Sans_Armenian({ subsets: ["armenian"], weight: ["400", "500", "600", "700"], variable: "--font-noto-arm", display: "swap" });
const armSerif = Noto_Serif_Armenian({ subsets: ["armenian"], weight: ["600", "700"], variable: "--font-noto-serif-arm", display: "swap" });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> {
  const { lang } = await params;
  const t = getT(isLocale(lang) ? lang : "hy");
  return {
    title: { default: `Vernor · ${t("app.tagline")}`, template: "%s · Vernor" },
    description: t("app.metaDescription"),
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `/${l}`])) },
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1c1917" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0908" },
  ],
};

export default async function LangLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const locale = lang as Locale;
  const t = getT(locale);
  const viewer = await getViewer();
  const todo = viewer ? await countTodos(viewer).catch(() => 0) : 0;

  return (
    <html lang={locale} className={`${display.variable} ${sans.variable} ${arm.variable} ${armSerif.variable}`}>
      <body>
        <I18nProvider locale={locale} dict={dictionaries[locale]}>
          <ToastProvider>
            <header className="topbar">
              <div className="page flex items-center justify-between gap-3 py-2.5">
                <Link href={`/${locale}`} className="flex min-w-0 items-center gap-2.5 rounded-xl">
                  <Logo />
                  <div className="min-w-0">
                    <div className="font-display text-[26px] font-bold leading-none tracking-[.01em]">Vernor</div>
                    <div className="truncate text-[12px] tracking-[.02em] text-chrome-muted">{t("app.tagline")}</div>
                  </div>
                </Link>
                <div className="flex flex-none items-center gap-2">
                  <LangSwitch />
                  {!viewer && (
                    <Link href={`/${locale}/login`} className="hidden rounded-xl bg-chrome-ink px-3 py-2 text-[13px] font-semibold text-chrome min-[420px]:inline-block">
                      {t("nav.login")}
                    </Link>
                  )}
                </div>
              </div>
            </header>
            <main className="page flex flex-col gap-4 pb-[120px] pt-4">{children}</main>
            {viewer && <TabBar todo={todo} />}
          </ToastProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
