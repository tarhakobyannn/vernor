"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LOCALES } from "@/i18n/locales";
import { useI18n } from "@/i18n/client";
import { Icon, type IconName } from "../icons";

const SHORT = { hy: "ՀԱՅ", ru: "РУС", en: "EN" } as const;

/** Same page, other language. */
export function LangSwitch() {
  const { locale, t } = useI18n();
  const path = usePathname();
  const rest = path.replace(/^\/(hy|ru|en)(?=\/|$)/, "");
  return (
    <nav className="lang flex items-center gap-0.5 rounded-xl border border-[var(--chrome-line)] bg-[var(--chrome-2)] p-0.5" aria-label={t("lang.label")}>
      {LOCALES.map((l) => (
        <Link key={l} href={`/${l}${rest}`} hrefLang={l} lang={l} aria-current={l === locale ? "true" : undefined} title={t(`lang.${l}`)}>
          {SHORT[l]}
        </Link>
      ))}
    </nav>
  );
}

export function TabBar({ todo }: { todo: number }) {
  const { locale, t } = useI18n();
  const path = usePathname();
  const items: { href: string; icon: IconName; label: string; cta?: boolean; match: (p: string) => boolean; badge?: number }[] = [
    { href: `/${locale}/jobs`, icon: "list", label: t("nav.myJobs"), match: (p) => /^\/\w+\/jobs(\/(?!new)[^/]+.*)?$/.test(p) && !p.endsWith("/jobs/new"), badge: todo },
    { href: `/${locale}/jobs/new`, icon: "plus", label: t("nav.post"), cta: true, match: (p) => p.endsWith("/jobs/new") },
    { href: `/${locale}/master`, icon: "brief", label: t("nav.work"), match: (p) => /^\/\w+\/master(\/|$|\?)/.test(p) },
    { href: `/${locale}/account`, icon: "user", label: t("nav.account"), match: (p) => p.includes("/account") },
  ];
  return (
    <nav className="tabbar" aria-label="Main">
      <div className="page !px-0 grid grid-cols-4">
        {items.map((it) => {
          const on = it.match(path);
          return (
            <Link key={it.href} href={it.href} aria-current={on ? "page" : undefined}>
              {it.cta ? (
                <span className="cta-ic">
                  <Icon name={it.icon} size={18} />
                </span>
              ) : (
                <Icon name={it.icon} />
              )}
              <span className="block max-w-full truncate px-1 text-[11.5px] leading-tight">{it.label}</span>
              {!!it.badge && <span className="cnt">{it.badge}</span>}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
