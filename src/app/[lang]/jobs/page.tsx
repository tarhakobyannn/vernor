import Link from "next/link";
import { Icon } from "@/components/icons";
import { Empty, JobCard, PageTitle, SectionTitle } from "@/components/ui";
import { listClientJobs } from "@/server/queries";
import { langOf, requireViewer, type LangParams } from "../shared";

export default async function MyJobs({ params }: LangParams) {
  const { lang, t } = await langOf(params);
  const v = await requireViewer(lang, `/${lang}/jobs`);
  const jobs = await listClientJobs(v.userId);
  const todo = jobs.filter((j) => j.todo);
  const active = jobs.filter((j) => !j.todo && j.state !== "COMPLETED" && j.state !== "CANCELLED");
  const archive = jobs.filter((j) => !j.todo && (j.state === "COMPLETED" || j.state === "CANCELLED"));

  return (
    <>
      <PageTitle title={t("jobs.title")} />
      {jobs.length === 0 ? (
        <>
          <Empty>{t("jobs.empty")}</Empty>
          <Link href={`/${lang}/jobs/new`} className="btn btn-cta">
            <Icon name="plus" size={18} />
            {t("home.ctaPost")}
          </Link>
        </>
      ) : (
        <>
          {todo.length > 0 && (
            <>
              <SectionTitle>{t("jobs.todo")}</SectionTitle>
              {todo.map((j) => (
                <JobCard key={j.id} j={j} t={t} lang={lang} />
              ))}
            </>
          )}
          {active.length > 0 && (
            <>
              <SectionTitle>{t("jobs.active")}</SectionTitle>
              {active.map((j) => (
                <JobCard key={j.id} j={j} t={t} lang={lang} />
              ))}
            </>
          )}
          {archive.length > 0 && (
            <>
              <SectionTitle>{t("jobs.archive")}</SectionTitle>
              {archive.map((j) => (
                <JobCard key={j.id} j={j} t={t} lang={lang} />
              ))}
            </>
          )}
        </>
      )}
    </>
  );
}
