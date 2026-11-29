import type { Metadata } from "next";
import Link from "next/link";
import { verifyMasterAction } from "@/app/actions";
import { ActionButton } from "@/components/client/feedback";
import { AdminLoginForm, AdminLogoutButton } from "@/components/client/forms";
import { Empty, JobCard, MasterMini, PageTitle } from "@/components/ui";
import { formatArmenianPhone } from "@/domain/phone";
import { isAdmin } from "@/server/auth/session";
import { adminJobs, adminMasters } from "@/server/queries";
import { langOf } from "../shared";

export const metadata: Metadata = { robots: { index: false } };

type Tab = "jobs" | "flagged" | "masters";

export default async function Admin({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { lang, t } = await langOf(params);
  if (!(await isAdmin())) {
    return (
      <>
        <PageTitle title={t("adm.title")} />
        <AdminLoginForm />
      </>
    );
  }
  const sp = await searchParams;
  const tab: Tab = sp.tab === "flagged" || sp.tab === "masters" ? sp.tab : "jobs";
  const tabs: [Tab, string][] = [
    ["jobs", t("adm.jobs")],
    ["flagged", t("adm.flagged")],
    ["masters", t("adm.masters")],
  ];

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h1 className="h1">{t("adm.title")}</h1>
        <AdminLogoutButton />
      </div>
      <nav className="segment" aria-label={t("adm.title")}>
        {tabs.map(([k, label]) => (
          <Link key={k} href={`/${lang}/admin?tab=${k}`} aria-current={tab === k ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>

      {tab !== "masters" &&
        (await (async () => {
          const jobs = await adminJobs(tab === "flagged" ? "flagged" : "all");
          if (!jobs.length) return <Empty>{t("adm.noFlags")}</Empty>;
          return jobs.map((j) => <JobCard key={j.id} j={j} t={t} lang={lang} />);
        })())}

      {tab === "masters" &&
        (await adminMasters()).map((m) => (
          <section key={m.id} className="card">
            <MasterMini m={m} t={t} lang={lang} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="sub num">{formatArmenianPhone(m.user.phone)}</span>
              <ActionButton
                action={verifyMasterAction.bind(null, m.id, !m.verified)}
                label={m.verified ? t("adm.unverify") : t("adm.verify")}
                className={`btn btn-sm ${m.verified ? "btn-ghost" : "btn-sealed"}`}
                icon={m.verified ? "x" : "shield"}
              />
            </div>
          </section>
        ))}
    </>
  );
}
