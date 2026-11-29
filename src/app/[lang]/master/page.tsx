import Link from "next/link";
import { MasterProfileForm, PortfolioAdder } from "@/components/client/forms";
import { Icon } from "@/components/icons";
import { Empty, JobCard, PageTitle, PhotoTile, SectionTitle } from "@/components/ui";
import { getMasterForEdit, masterFeed, masterWork } from "@/server/queries";
import { langOf, requireViewer } from "../shared";

type Tab = "feed" | "work" | "profile";

export default async function MasterHub({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { lang, t } = await langOf(params);
  const v = await requireViewer(lang, `/${lang}/master`);
  const sp = await searchParams;
  const tab: Tab = sp.tab === "work" || sp.tab === "profile" ? sp.tab : "feed";

  if (!v.masterId) {
    return (
      <>
        <PageTitle title={t("mp.createTitle")} sub={t("mp.createSub")} />
        <MasterProfileForm isNew initial={{ displayName: v.name ?? "", bio: "", yearsExperience: 0, categories: [], districts: [], photoUrl: null }} />
      </>
    );
  }

  const tabs: [Tab, string][] = [
    ["feed", t("mh.feed")],
    ["work", t("mh.work")],
    ["profile", t("mh.profile")],
  ];

  return (
    <>
      <nav className="segment" aria-label={t("nav.work")}>
        {tabs.map(([k, label]) => (
          <Link key={k} href={`/${lang}/master?tab=${k}`} aria-current={tab === k ? "page" : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      {tab === "feed" && <Feed masterId={v.masterId} lang={lang} t={t} />}
      {tab === "work" && <Work masterId={v.masterId} lang={lang} t={t} />}
      {tab === "profile" && <Profile userId={v.userId} lang={lang} t={t} />}
    </>
  );
}

type P = { lang: Awaited<ReturnType<typeof langOf>>["lang"]; t: Awaited<ReturnType<typeof langOf>>["t"] };

async function Feed({ masterId, lang, t }: P & { masterId: string }) {
  const jobs = await masterFeed(masterId);
  return (
    <>
      <PageTitle title={t("mh.feed")} sub={t("mh.feedSub")} />
      {jobs.length === 0 ? <Empty>{t("mh.feedEmpty")}</Empty> : jobs.map((j) => <JobCard key={j.id} j={j} t={t} lang={lang} />)}
    </>
  );
}

async function Work({ masterId, lang, t }: P & { masterId: string }) {
  const w = await masterWork(masterId);
  const none = !w.todo.length && !w.active.length && !w.bids.length && !w.done.length;
  return (
    <>
      <PageTitle title={t("mh.work")} />
      {none && <Empty>{t("mh.workEmpty")}</Empty>}
      {w.todo.length > 0 && (
        <>
          <SectionTitle>{t("jobs.todo")}</SectionTitle>
          {w.todo.map((j) => <JobCard key={j.id} j={j} t={t} lang={lang} />)}
        </>
      )}
      {w.active.length > 0 && (
        <>
          <SectionTitle>{t("mh.active")}</SectionTitle>
          {w.active.map((j) => <JobCard key={j.id} j={j} t={t} lang={lang} />)}
        </>
      )}
      {w.bids.length > 0 && (
        <>
          <SectionTitle>{t("mh.myBids")}</SectionTitle>
          {w.bids.map((j) => <JobCard key={j.id} j={{ ...j, myBid: true }} t={t} lang={lang} />)}
        </>
      )}
      {w.done.length > 0 && (
        <>
          <SectionTitle>{t("mh.done")}</SectionTitle>
          {w.done.map((j) => <JobCard key={j.id} j={j} t={t} lang={lang} />)}
        </>
      )}
    </>
  );
}

async function Profile({ userId, lang, t }: P & { userId: string }) {
  const m = await getMasterForEdit(userId);
  if (!m) return null;
  return (
    <>
      <PageTitle title={t("mp.editTitle")} />
      <Link href={`/${lang}/masters/${m.id}`} className="btn btn-ghost">
        <Icon name="eye" size={18} />
        {t("mp.viewPublic")}
      </Link>
      <MasterProfileForm
        isNew={false}
        initial={{ displayName: m.displayName, bio: m.bio ?? "", yearsExperience: m.yearsExperience, categories: m.categories, districts: m.districts, photoUrl: m.photoUrl }}
      />
      <section className="card">
        <h2 className="h2">{t("mp.portfolio")}</h2>
        {m.portfolio.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5">
            {m.portfolio.map((p, i) => (
              <div key={p.id} className="aspect-square max-w-full overflow-hidden rounded-xl">
                <PhotoTile src={p.url} category={m.categories[i % m.categories.length] ?? "TILING"} i={i} />
              </div>
            ))}
          </div>
        )}
        <PortfolioAdder />
      </section>
    </>
  );
}
