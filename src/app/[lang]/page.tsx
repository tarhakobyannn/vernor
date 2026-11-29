import Link from "next/link";
import { Icon, type IconName } from "@/components/icons";
import { getViewer } from "@/server/auth/session";
import { langOf, type LangParams } from "./shared";

export default async function Home({ params }: LangParams) {
  const { lang, t } = await langOf(params);
  const viewer = await getViewer();
  const steps: [IconName, "home.step1t" | "home.step2t" | "home.step3t", "home.step1" | "home.step2" | "home.step3"][] = [
    ["plus", "home.step1t", "home.step1"],
    ["shield", "home.step2t", "home.step2"],
    ["lock", "home.step3t", "home.step3"],
  ];
  return (
    <div className="rise flex flex-col gap-4">
      <section className="card intro !gap-4 !p-5">
        <span className="seal-badge">
          <Icon name="lock" />
        </span>
        <h1 className="font-display text-[34px] font-bold leading-[1.05] text-[var(--cert-ink)]">{t("home.title")}</h1>
        <p className="text-[15px] text-[var(--cert-muted)]">{t("home.sub")}</p>
        <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          <Link href={`/${lang}/jobs/new`} className="btn btn-cta">
            <Icon name="plus" size={18} />
            {t("home.ctaPost")}
          </Link>
          <Link href={viewer ? `/${lang}/jobs` : `/${lang}/master`} className="btn border border-[var(--cert-line)] bg-[rgba(255,255,255,.06)] text-[var(--cert-ink)]">
            <Icon name={viewer ? "list" : "brief"} size={18} />
            {viewer ? t("home.ctaMyJobs") : t("home.ctaMaster")}
          </Link>
        </div>
      </section>

      <ol className="flex flex-col gap-3">
        {steps.map(([icon, title, body], i) => (
          <li key={title} className="card !flex-row items-start !gap-3.5">
            <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-surface-2 text-accent-text">
              <Icon name={icon} />
            </span>
            <div className="min-w-0">
              <div className="eyebrow !text-[11px]">{i + 1} / 3</div>
              <h2 className="h2 mt-0.5">{t(title)}</h2>
              <p className="sub mt-1 !text-[14px]">{t(body)}</p>
            </div>
          </li>
        ))}
      </ol>

      {viewer && (
        <Link href={`/${lang}/master`} className="btn btn-ghost">
          <Icon name="brief" size={18} />
          {t("home.ctaMaster")}
        </Link>
      )}
    </div>
  );
}
