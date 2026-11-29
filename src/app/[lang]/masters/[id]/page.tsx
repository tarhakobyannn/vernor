import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { Avatar, PageTitle, PhotoTile, Rating, VerifiedBadge } from "@/components/ui";
import { getT, isLocale, type Locale } from "@/i18n";
import { fmtDate } from "@/lib/format";
import { getMasterPublic } from "@/server/queries";

export default async function MasterProfile({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang: l, id } = await params;
  if (!isLocale(l)) notFound();
  const lang = l as Locale;
  const t = getT(lang);
  const m = await getMasterPublic(id);
  if (!m) notFound();

  return (
    <>
      <PageTitle title={t("bids.profile")} />
      <section className="card">
        <div className="flex items-center gap-3.5">
          <Avatar id={m.id} name={m.displayName} photoUrl={m.photoUrl} large />
          <div className="min-w-0">
            <h1 className="font-display text-[28px] font-bold leading-tight">{m.displayName}</h1>
            <div className="flex flex-wrap items-center gap-2">
              <VerifiedBadge verified={m.verified} t={t} />
              <Rating ratingSum={m.ratingSum} ratingCount={m.ratingCount} t={t} />
            </div>
            <div className="sub">
              {t("master.years", { n: m.yearsExperience })} · {t("master.reviews", { n: m.ratingCount })}
            </div>
          </div>
        </div>
        {m.bio && <p className="wrap-anywhere">{m.bio}</p>}
        <div className="field">
          <span className="label">{t("pp.cats")}</span>
          <div className="flex flex-wrap gap-2">
            {m.categories.map((c) => (
              <span key={c} className="tag">
                {t(`cat.${c}`)}
              </span>
            ))}
          </div>
        </div>
        <div className="field">
          <span className="label">{t("pp.districts")}</span>
          <div className="flex flex-wrap gap-2">
            {m.districts.map((d) => (
              <span key={d} className="tag">
                {t(`loc.${d}` as "loc.kentron")}
              </span>
            ))}
          </div>
        </div>
      </section>

      {m.portfolio.length > 0 && (
        <section className="card">
          <h2 className="h2">{t("pp.portfolio")}</h2>
          <div className="grid grid-cols-3 gap-1.5">
            {m.portfolio.map((p, i) => (
              <a key={p.id} href={p.url} target="_blank" className="aspect-square max-w-full overflow-hidden rounded-xl">
                <PhotoTile src={p.url} category={m.categories[i % m.categories.length]} i={i} />
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <h2 className="h2">{t("pp.reviews")}</h2>
        {m.reviews.length === 0 ? (
          <p className="fine">{t("pp.noReviews")}</p>
        ) : (
          <div className="flex flex-col gap-2">
            {m.reviews.map((r) => (
              <div key={r.id} className="item">
                <div className="flex items-center justify-between gap-2">
                  <b>{r.by}</b>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Icon name="star" size={15} fill className="text-accent" />
                    {r.stars}
                  </span>
                </div>
                {r.text && <p>{r.text}</p>}
                <span className="text-[12px] text-muted">
                  {t(`cat.${r.category}`)} · {fmtDate(r.createdAt, lang)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
