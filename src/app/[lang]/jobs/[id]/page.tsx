import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  backOutAction,
  cancelJobAction,
  confirmCashAction,
  confirmDoneAction,
  decideExtraAction,
  markCashPaidAction,
  markFinishedAction,
  payOnlineAction,
  pickBidAction,
  setHiddenAction,
  withdrawBidAction,
} from "@/app/actions";
import { ActionButton } from "@/components/client/feedback";
import { ContactButtons } from "@/components/client/inputs";
import {
  AddendumForm,
  AdminTryEdit,
  AgreementPanel,
  BidForm,
  DetailsForm,
  ExtraProposeForm,
  IssueForm,
  ResolveForm,
  ReviewForm,
  type DraftView,
} from "@/components/client/job";
import { Icon, type IconName } from "@/components/icons";
import {
  Avatar,
  Banner,
  MasterMini,
  NextBox,
  PhotoTile,
  Signature,
  Stepper,
  StatePill,
  TermsList,
  whenText,
  type TermChange,
} from "@/components/ui";
import { formatArmenianPhone } from "@/domain/phone";
import { getT, isLocale, type Locale, type TFunction } from "@/i18n";
import { avgRating, fmtDate, fmtDateTime, money, ymd } from "@/lib/format";
import { getViewer, isAdmin } from "@/server/auth/session";
import { getJobPage, type JobPageData } from "@/server/queries";

type Props = { params: Promise<{ lang: string; id: string }>; searchParams: Promise<{ sort?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  return { title: getT(isLocale(lang) ? lang : "hy")("job.details"), robots: { index: false } };
}

export default async function JobPage({ params, searchParams }: Props) {
  const { lang: l, id } = await params;
  if (!isLocale(l)) notFound();
  const lang = l as Locale;
  const t = getT(lang);
  const [viewer, admin] = await Promise.all([getViewer(), isAdmin()]);
  if (!viewer && !admin) redirect(`/${lang}/login?next=${encodeURIComponent(`/${lang}/jobs/${id}`)}`);
  const d = await getJobPage(id, viewer, admin);
  if (!d) notFound();
  const { sort = "price" } = await searchParams;
  const { job, role } = d;
  const party = role === "CLIENT" || role === "MASTER";
  const masterName = d.master?.displayName ?? "";
  const back = role === "ADMIN" ? `/${lang}/admin` : role === "CLIENT" ? `/${lang}/jobs` : `/${lang}/master`;
  const picked = !!d.master && job.state !== "OPEN" && job.state !== "CANCELLED";
  const next = nextStep(d, t, lang);

  return (
    <>
      <div className="flex items-center gap-3">
        <Link href={back} aria-label={t("common.back")} className="grid h-11 w-11 flex-none place-items-center rounded-xl border border-line bg-surface shadow-[var(--shadow)]">
          <Icon name="back" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[26px] font-bold leading-[1.1]">
            {t(`cat.${job.category}`)} · {t(`area.${job.areaType}`)}
          </h1>
          <div className="sub">
            #{job.id.slice(-6).toUpperCase()} · {t(`loc.${job.location}` as "loc.kentron")}
          </div>
        </div>
        <StatePill state={job.state} t={t} />
      </div>

      <Stepper state={job.state} t={t} />
      {job.state === "CANCELLED" && <Banner kind="danger" icon="x">{t("job.cancelled")}</Banner>}
      {job.hidden && <Banner kind="warn" icon="eye">{t("job.hidden")}</Banner>}
      {job.flagged && (
        <Banner kind="danger" icon="flag">
          <b className="block">{t("job.flagged")}</b>
          {job.issueText}
        </Banner>
      )}
      {next && <NextBox {...next} t={t} />}

      {picked && party && (
        <Link href={`/${lang}/jobs/${job.id}/chat`} className="btn btn-ghost">
          <Icon name="chat" size={18} />
          {t("job.openChat")}
          {d.chatCount > 0 && <span className="rounded-full bg-accent-soft px-2 text-[12px] text-accent-text">{d.chatCount}</span>}
        </Link>
      )}

      {/* ── OPEN: offers ─────────────────────────────────────────────── */}
      {job.state === "OPEN" && (role === "CLIENT" || role === "ADMIN") && <BidsList d={d} t={t} lang={lang} sort={sort} />}
      {job.state === "OPEN" && (role === "BIDDER" || role === "PROSPECT") && (
        <>
          <BidForm
            jobId={job.id}
            existing={d.myBid ? { priceMin: d.myBid.priceMin, priceMax: d.myBid.priceMax, days: d.myBid.days, note: d.myBid.note } : null}
            othersCount={d.bidsCount - (d.myBid ? 1 : 0)}
          />
          {d.myBid && (
            <ActionButton action={withdrawBidAction.bind(null, job.id)} label={t("bid.withdraw")} className="btn-link danger self-start" icon="x" />
          )}
        </>
      )}

      {/* ── PENDING_AGREEMENT: negotiate and sign ────────────────────── */}
      {job.state === "PENDING_AGREEMENT" && d.draft && (party || role === "ADMIN") && (
        <AgreementPanel jobId={job.id} d={draftView(d.draft)} role={role === "ADMIN" ? "ADMIN" : role} clientName={job.clientName} masterName={masterName} />
      )}

      {/* ── after signing ────────────────────────────────────────────── */}
      {d.snapshot && job.state !== "CANCELLED" && (
        <>
          <div id="sec-act" className="flex scroll-mt-36 flex-col gap-4">
            <ActionPanel d={d} t={t} lang={lang} />
          </div>
          <Certificate d={d} t={t} lang={lang} />
          <Extras d={d} t={t} lang={lang} />
          <Addenda d={d} t={t} lang={lang} />
        </>
      )}

      {/* contact once a master is picked */}
      {picked && party && d.contact && (
        <section className="card">
          <div className="flex items-center gap-3">
            {role === "CLIENT" && d.master ? (
              <MasterMini m={d.master} t={t} lang={lang} />
            ) : (
              <>
                <Avatar id={job.id} name={job.clientName} />
                <div className="min-w-0">
                  <b className="block truncate">{job.clientName}</b>
                  <span className="sub">{t("role.CLIENT")}</span>
                </div>
              </>
            )}
          </div>
          <ContactButtons phone={formatArmenianPhone((role === "CLIENT" ? d.contact.masterPhone : d.contact.clientPhone) ?? "")} />
          <p className="fine">{t("contact.note")}</p>
        </section>
      )}

      {job.state === "PENDING_AGREEMENT" && party && (
        <div>
          <ActionButton
            action={backOutAction.bind(null, job.id)}
            label={t("job.backOut")}
            className="btn-link"
            confirm={{ title: t("confirm.backOut.title"), warn: t("confirm.backOut.warn"), ok: t("confirm.backOut.ok") }}
          />
          <p className="fine">{t("job.backOutNote")}</p>
        </div>
      )}

      <JobInfo d={d} t={t} lang={lang} />

      {role === "CLIENT" && (job.state === "OPEN" || job.state === "PENDING_AGREEMENT") && (
        <>
          <DetailsForm jobId={job.id} initial={{ brandNotes: job.brandNotes ?? "", quantityNotes: job.quantityNotes ?? "", materialNotes: job.materialNotes ?? "" }} />
          <ActionButton
            action={cancelJobAction.bind(null, job.id)}
            label={t("job.cancel")}
            className="btn-link danger self-start"
            icon="x"
            confirm={{ title: t("confirm.cancel.title"), warn: t("confirm.cancel.warn"), ok: t("confirm.cancel.ok") }}
          />
        </>
      )}

      {(party || role === "ADMIN") && d.events.length > 0 && <History d={d} t={t} lang={lang} />}

      {role === "ADMIN" && (
        <section className="card">
          <h2 className="h2 flex items-center gap-2">
            <Icon name="shield" size={18} />
            {t("adm.tools")}
          </h2>
          {job.state === "OPEN" && (
            <ActionButton action={setHiddenAction.bind(null, job.id, !job.hidden)} label={job.hidden ? t("adm.unhide") : t("adm.hide")} className="btn btn-ghost btn-block" icon="eye" />
          )}
          {job.flagged && <ResolveForm jobId={job.id} />}
          {d.snapshot && <AdminTryEdit jobId={job.id} />}
        </section>
      )}
    </>
  );
}

// ─── next step (the "your turn / waiting" box) ──────────────────────────────
function nextStep(d: JobPageData, t: TFunction, lang: Locale): { kind: "act" | "wait" | "done"; icon: IconName; title: string; text: string; action?: { href: string; label: string } } | null {
  const { job, role } = d;
  const a = (title: string, text: string, icon: IconName, anchor?: string, btn?: string) => ({ kind: "act" as const, icon, title, text, action: anchor && btn ? { href: `#${anchor}`, label: btn } : undefined });
  const w = (title: string, text: string) => ({ kind: "wait" as const, icon: "clock" as const, title, text });
  if (job.state === "OPEN" && (role === "BIDDER" || role === "PROSPECT")) {
    return role === "BIDDER" ? w(t("nx.bidSent"), t("nx.bidSentT")) : a(t("nx.bid"), t("nx.bidT"), "send", "sec-bid", t("nx.bidBtn"));
  }
  if (role !== "CLIENT" && role !== "MASTER") return null;
  const other = role === "CLIENT" ? d.master?.displayName ?? "" : job.clientName;
  const total = d.total ?? 0;
  switch (job.state) {
    case "OPEN":
      return d.bidsCount ? a(t("nx.pick"), t("nx.pickT"), "users", "sec-bids", t("nx.pickBtn")) : w(t("nx.waitBids"), t("nx.waitBidsT"));
    case "PENDING_AGREEMENT": {
      const dr = d.draft!;
      const mine = role === "CLIENT" ? dr.clientApprovedVersion : dr.masterApprovedVersion;
      return mine === dr.version ? w(t("nx.waitSign"), t("nx.waitSignT", { name: other })) : a(t("nx.sign"), t("nx.signT"), "edit", "sec-agree", t("nx.signBtn"));
    }
    case "LOCKED":
      if (d.extras.some((x) => x.status === "PENDING" && !(role === "CLIENT" ? x.clientApprovedAt : x.masterApprovedAt))) {
        return a(t("nx.extra"), t("nx.extraT"), "plus", "sec-extras", t("nx.extraBtn"));
      }
      return role === "MASTER" ? a(t("nx.work"), t("nx.workT"), "brief", "sec-act", t("nx.workBtn")) : w(t("nx.inWork"), t("nx.inWorkT", { name: other }));
    case "AWAITING_CONFIRMATION":
      return role === "CLIENT" ? a(t("nx.check"), t("nx.checkT"), "check", "sec-act", t("nx.checkBtn")) : w(t("nx.waitCheck"), t("nx.waitCheckT"));
    case "AWAITING_PAYMENT": {
      const cash = d.payments.find((p) => p.method === "CASH" && p.status === "PENDING");
      if (role === "CLIENT") return cash ? w(t("nx.waitCash"), t("nx.waitCashT")) : a(t("nx.pay", { amount: money(total) }), t("nx.payT"), "card", "sec-act", t("nx.payBtn"));
      return cash ? a(t("nx.cash", { amount: money(total) }), t("nx.cashT"), "cash", "sec-act", t("nx.cashBtn")) : w(t("nx.waitPay"), t("nx.waitPayT"));
    }
    case "COMPLETED":
      return role === "CLIENT" && !d.review ? a(t("nx.rate"), t("nx.rateT"), "star", "sec-act", t("nx.rateBtn")) : { kind: "done", icon: "check", title: t("nx.done"), text: t("nx.doneT") };
  }
  void lang;
  return null;
}

function draftView(dr: NonNullable<JobPageData["draft"]>): DraftView {
  return {
    price: dr.price,
    days: dr.days,
    startDate: ymd(dr.startDate),
    scope: dr.scope,
    materialsBy: dr.materialsBy,
    materialsNote: dr.materialsNote,
    version: dr.version,
    clientApprovedVersion: dr.clientApprovedVersion,
    clientApprovedAt: dr.clientApprovedAt?.toISOString() ?? null,
    masterApprovedVersion: dr.masterApprovedVersion,
    masterApprovedAt: dr.masterApprovedAt?.toISOString() ?? null,
    lastEditedBy: dr.lastEditedBy,
    lastChanges: (dr.lastChanges as unknown as TermChange[] | null) ?? null,
  };
}

// ─── sections ───────────────────────────────────────────────────────────────
type S = { d: JobPageData; t: TFunction; lang: Locale };

function BidsList({ d, t, lang, sort }: S & { sort: string }) {
  if (!d.bids.length)
    return (
      <section className="card" id="sec-bids">
        <h2 className="h2">{t("bids.title")}</h2>
        <p className="fine">{t("bids.none")}</p>
      </section>
    );
  const rows = [...d.bids];
  const avg = (b: (typeof rows)[number]) => avgRating(b.master);
  const many = rows.length > 1;
  const minP = Math.min(...rows.map((b) => b.priceMin));
  const maxR = Math.max(...rows.map(avg));
  const minD = Math.min(...rows.map((b) => b.days));
  const varies = (f: (b: (typeof rows)[number]) => number) => new Set(rows.map(f)).size > 1;
  const [vP, vR, vD] = [varies((b) => b.priceMin), varies((b) => Math.round(avg(b) * 10)), varies((b) => b.days)];
  rows.sort((x, y) => (sort === "rating" ? avg(y) - avg(x) : sort === "days" ? x.days - y.days : x.priceMin - y.priceMin));
  const sorts = ["price", "rating", "days"] as const;

  return (
    <>
      <div className="mt-2 flex items-baseline justify-between gap-2" id="sec-bids">
        <h2 className="eyebrow">
          {t("bids.title")} · {rows.length}
        </h2>
      </div>
      {many && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t("bids.sortBy")}>
          {sorts.map((s) => (
            <Link key={s} href={`?sort=${s}#sec-bids`} scroll={false} className="chip inline-flex flex-none items-center !min-h-10 text-[13px]" aria-pressed={sort === s || (s === "price" && !sorts.includes(sort as never))}>
              {t(`bids.sort.${s}`)}
            </Link>
          ))}
        </div>
      )}
      {d.role === "CLIENT" && (
        <p className="fine flex items-center gap-1.5">
          <Icon name="phone" size={15} />
          {t("bids.phoneHidden")}
        </p>
      )}
      {rows.map((b) => {
        const tags: [string, string][] = [];
        if (many && vP && b.priceMin === minP) tags.push(["cheap", t("bids.tag.cheap")]);
        if (many && vR && maxR > 0 && avg(b) === maxR) tags.push(["top", t("bids.tag.top")]);
        if (many && vD && b.days === minD) tags.push(["fast", t("bids.tag.fast")]);
        return (
          <article key={b.id} className="card">
            <MasterMini m={b.master} t={t} lang={lang} />
            {tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {tags.map(([k, label]) => (
                  <span key={k} className={`btag ${k === "cheap" ? "btag-cheap" : ""}`}>
                    {label}
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-baseline justify-between gap-2">
              <span className="money-d text-[24px]">{b.priceMin === b.priceMax ? money(b.priceMin) : `${money(b.priceMin)} – ${money(b.priceMax)}`}</span>
              <span className="sub inline-flex items-center gap-1">
                <Icon name="clock" size={15} />
                {t("master.days", { n: b.days })}
              </span>
            </div>
            {b.note && <p>{b.note}</p>}
            <div className={`grid gap-2 ${d.role === "CLIENT" ? "grid-cols-2" : "grid-cols-1"}`}>
              <Link href={`/${lang}/masters/${b.master.id}`} className="btn btn-ghost">
                {t("bids.profile")}
              </Link>
              {d.role === "CLIENT" && (
                <ActionButton
                  action={pickBidAction.bind(null, d.job.id, b.masterId)}
                  label={t("bids.choose")}
                  className="btn btn-pri"
                  confirm={{
                    title: t("bids.chooseT", { name: b.master.displayName }),
                    warn: t("bids.chooseW"),
                    ok: t("bids.chooseOk"),
                    rows: [
                      [t("agreement.price"), b.priceMin === b.priceMax ? money(b.priceMin) : `${money(b.priceMin)} – ${money(b.priceMax)}`],
                      [t("agreement.days"), t("master.days", { n: b.days })],
                    ],
                  }}
                />
              )}
            </div>
          </article>
        );
      })}
    </>
  );
}

function Bill({ d, t }: Omit<S, "lang">) {
  const approved = d.extras.filter((x) => x.status === "APPROVED");
  return (
    <ul className="bill">
      <li>
        <span>{t("pay.agreed")}</span>
        <span className="num">{money(d.snapshot!.price)}</span>
      </li>
      {approved.map((x) => (
        <li key={x.id}>
          <span className="min-w-0">+ {x.description}</span>
          <span className="num">{money(x.price)}</span>
        </li>
      ))}
      <li className="total">
        <span>{t("pay.total")}</span>
        <span className="num">{money(d.total ?? 0)}</span>
      </li>
    </ul>
  );
}

function ActionPanel({ d, t, lang }: S) {
  const { job, role } = d;
  const s = d.snapshot!;
  if (job.state === "LOCKED") {
    const pending = d.extras.some((x) => x.status === "PENDING");
    if (role === "MASTER")
      return (
        <section className="card">
          <h2 className="h2">{t("work.inProgress")}</h2>
          <p className="fine">{t("work.inProgressNote", { date: fmtDate(s.startDate, lang), days: s.days })}</p>
          <ActionButton
            action={markFinishedAction.bind(null, job.id)}
            label={t("work.finish")}
            className="btn btn-cta btn-block"
            icon="check"
            disabledReason={pending ? t("work.finishBlocked") : undefined}
            confirm={{ title: t("confirm.finish.title"), warn: t("confirm.finish.warn"), ok: t("confirm.finish.ok"), rows: [[t("pay.total"), money(d.total ?? 0)]] }}
          />
          <p className={pending ? "err-t" : "fine"}>{pending ? t("work.finishBlocked") : t("work.finishNote")}</p>
        </section>
      );
    return (
      <Banner kind="sealed" icon="clock">
        <b className="block">{t("work.inProgress")}</b>
        {t("work.inProgressNote", { date: fmtDate(s.startDate, lang), days: s.days })}
      </Banner>
    );
  }
  if (job.state === "AWAITING_CONFIRMATION") {
    if (role === "CLIENT")
      return (
        <section className="card">
          <h2 className="h2">{t("work.confirmTitle")}</h2>
          <p className="fine">{t("work.confirmNote")}</p>
          <ActionButton
            action={confirmDoneAction.bind(null, job.id)}
            label={t("work.confirm")}
            className="btn btn-cta btn-block"
            icon="check"
            confirm={{ title: t("confirm.done.title"), warn: t("confirm.done.warn"), ok: t("confirm.done.ok"), rows: [[t("pay.total"), money(d.total ?? 0)]] }}
          />
          {!job.flagged && <IssueForm jobId={job.id} />}
        </section>
      );
    return (
      <Banner kind="info" icon="clock">
        <b className="block">{t("work.waitConfirm")}</b>
        {job.finishedAt && t("work.waitConfirmNote", { date: fmtDate(job.finishedAt, lang) })}
      </Banner>
    );
  }
  if (job.state === "AWAITING_PAYMENT") {
    const cash = d.payments.find((p) => p.method === "CASH" && p.status === "PENDING");
    const failed = d.payments[0]?.status === "FAILED";
    const total = money(d.total ?? 0);
    return (
      <section className="card">
        <h2 className="h2">{t("pay.bill")}</h2>
        <Bill d={d} t={t} />
        <p className="fine">{t("pay.note")}</p>
        {role === "CLIENT" &&
          (cash ? (
            <Banner kind="info" icon="clock">{t("pay.cashMarked")}</Banner>
          ) : (
            <>
              {failed && <Banner kind="danger" icon="alert">{t("pay.failed")}</Banner>}
              <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
                <ActionButton
                  action={markCashPaidAction.bind(null, job.id)}
                  label={t("pay.cash")}
                  className="btn btn-ghost"
                  icon="cash"
                  confirm={{ title: t("confirm.cash.title"), warn: t("confirm.cash.warn"), ok: t("confirm.cash.ok"), rows: [[t("confirm.to"), d.master?.displayName ?? ""], [t("confirm.amount"), total]] }}
                />
                <ActionButton
                  action={payOnlineAction.bind(null, job.id)}
                  label={t("pay.card")}
                  className="btn btn-cta"
                  icon="card"
                  success={t("pay.done")}
                  confirm={{ title: t("confirm.card.title"), warn: t("confirm.card.warn"), ok: t("confirm.card.ok"), rows: [[t("confirm.amount"), total]] }}
                />
              </div>
            </>
          ))}
        {role === "MASTER" &&
          (cash ? (
            <>
              <Banner kind="warn" icon="cash">{t("pay.cashToConfirm")}</Banner>
              <ActionButton
                action={confirmCashAction.bind(null, job.id)}
                label={t("pay.cashConfirm", { amount: total })}
                className="btn btn-cta btn-block"
                icon="check"
                success={t("pay.done")}
                confirm={{ title: t("confirm.received.title"), warn: t("confirm.received.warn"), ok: t("confirm.received.ok"), rows: [[t("confirm.amount"), total]] }}
              />
            </>
          ) : (
            <Banner kind="info" icon="clock">{t("pay.waitClient")}</Banner>
          ))}
      </section>
    );
  }
  if (job.state === "COMPLETED") {
    const paid = d.payments.find((p) => p.status === "SUCCEEDED");
    return (
      <section className="card">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">{t("pay.bill")}</h2>
          <span className="paid-stamp">
            <Icon name="check" size={16} />
            {t("pay.paid")}
          </span>
        </div>
        <Bill d={d} t={t} />
        {paid && <p className="fine">{t("pay.via", { method: t(`pay.method.${paid.method}`), date: fmtDate(paid.masterConfirmedAt ?? paid.updatedAt, lang) })}</p>}
        {d.review ? (
          <div className="item">
            <div className="flex items-center justify-between gap-2">
              <b>{t("rev.label")}</b>
              <span className="inline-flex text-accent" aria-label={t("rev.stars", { n: d.review.stars })}>
                {Array.from({ length: d.review.stars }, (_, i) => (
                  <Icon key={i} name="star" size={16} fill />
                ))}
              </span>
            </div>
            {d.review.text && <p>{d.review.text}</p>}
          </div>
        ) : (
          role === "CLIENT" && <ReviewForm jobId={job.id} />
        )}
      </section>
    );
  }
  return null;
}

function Certificate({ d, t, lang }: S) {
  const s = d.snapshot!;
  const signedAt = s.clientApprovedAt > s.masterApprovedAt ? s.clientApprovedAt : s.masterApprovedAt;
  return (
    <section className="card cert" aria-labelledby="cert-title">
      <div className="flex items-center gap-3 border-b border-[var(--cert-line)] pb-3.5">
        <span className="seal-badge">
          <Icon name="lock" />
        </span>
        <div className="min-w-0">
          <h2 id="cert-title" className="font-display text-[25px] font-bold leading-[1.1] text-brass">
            {t("agreement.signedTitle")}
          </h2>
          <div className="sub num">
            {t("agreement.ref", { id: s.id.slice(-8).toUpperCase() })} · {t("agreement.edition", { n: s.version })} · {t("agreement.signedOn", { date: fmtDate(signedAt, lang) })}
          </div>
        </div>
      </div>
      <TermsList d={{ ...s, startDate: ymd(s.startDate) }} t={t} lang={lang} />
      <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
        <Signature name={d.job.clientName} ok at={s.clientApprovedAt} t={t} lang={lang} />
        <Signature name={d.master?.displayName ?? ""} ok at={s.masterApprovedAt} t={t} lang={lang} />
      </div>
      <p className="fine">{t("agreement.signedNote")}</p>
    </section>
  );
}

function Extras({ d, t, lang }: S) {
  const { job, role } = d;
  const open = job.state === "LOCKED";
  const party = role === "CLIENT" || role === "MASTER";
  if (!open && d.extras.length === 0) return null;
  return (
    <section className="card scroll-mt-36" id="sec-extras">
      <h2 className="h2">{t("extras.title")}</h2>
      {open && <p className="fine">{t("extras.hint")}</p>}
      {d.extras.length === 0 ? (
        <p className="fine">{t("extras.none")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {d.extras.map((x) => {
            const mine = role === "CLIENT" ? x.clientApprovedAt : role === "MASTER" ? x.masterApprovedAt : null;
            const otherName = role === "CLIENT" ? d.master?.displayName ?? "" : job.clientName;
            return (
              <div key={x.id} className="item">
                <div className="flex items-start justify-between gap-2">
                  <b className="font-semibold">{x.description}</b>
                  <span className="num whitespace-nowrap font-bold">+{money(x.price)}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`pill pill-${x.status}`}>
                    {x.status === "APPROVED" && <Icon name="lock" size={13} />}
                    {t(`extras.status.${x.status}`)}
                  </span>
                  <span className="text-[12px] text-muted">
                    {t("extras.by", { who: t(`actor.${x.proposedBy}`) })} · {fmtDateTime(x.createdAt, lang)}
                  </span>
                </div>
                {x.status === "PENDING" && open && party &&
                  (mine ? (
                    <span className="text-[12px] text-muted">{t("extras.waiting", { name: otherName })}</span>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <ActionButton action={decideExtraAction.bind(null, job.id, x.id, false)} label={t("extras.reject")} className="btn btn-ghost btn-sm" />
                      <ActionButton action={decideExtraAction.bind(null, job.id, x.id, true)} label={t("extras.approve")} className="btn btn-sealed btn-sm" icon="check" />
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      )}
      {open && party ? <ExtraProposeForm jobId={job.id} /> : d.extras.length > 0 && <p className="fine">{t("extras.closed")}</p>}
    </section>
  );
}

function Addenda({ d, t, lang }: S) {
  const { job, role } = d;
  const canAdd = (role === "CLIENT" || role === "MASTER") && ["LOCKED", "AWAITING_CONFIRMATION", "AWAITING_PAYMENT"].includes(job.state);
  return (
    <section className="card">
      <h2 className="h2">{t("add.title")}</h2>
      <p className="fine">{t("add.hint")}</p>
      {d.addenda.length === 0 ? (
        <p className="fine">{t("add.none")}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {d.addenda.map((a) => (
            <div key={a.id} className="item">
              <div className="flex items-center gap-2 text-[13px]">
                <Icon name={a.authorType === "ADMIN" ? "shield" : "note"} size={15} />
                <b>{a.authorType === "CLIENT" ? job.clientName : a.authorType === "MASTER" ? d.master?.displayName : t("role.ADMIN")}</b>
                <span className="text-[12px] text-muted">{fmtDateTime(a.createdAt, lang)}</span>
              </div>
              {a.text && <p className="wrap-anywhere">{a.text}</p>}
              {a.photoUrl && (
                <a href={a.photoUrl} target="_blank" className="block h-[120px] w-[160px] overflow-hidden rounded-lg">
                  <PhotoTile src={a.photoUrl.endsWith(".svg") ? a.photoUrl : a.photoUrl} category={job.category} />
                </a>
              )}
            </div>
          ))}
        </div>
      )}
      {canAdd && <AddendumForm jobId={job.id} />}
    </section>
  );
}

function JobInfo({ d, t, lang }: S) {
  const { job } = d;
  return (
    <section className="card">
      <h2 className="h2">{t("job.details")}</h2>
      {d.photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {d.photos.map((p, i) => (
            <a key={p} href={p} target="_blank" className="h-24 w-24 flex-none overflow-hidden rounded-xl">
              <PhotoTile src={p} category={job.category} i={i} />
            </a>
          ))}
        </div>
      )}
      <p className="wrap-anywhere whitespace-pre-line">{job.description}</p>
      <dl className="terms">
        <dt>{t("job.when")}</dt>
        <dd>{whenText(job, t, lang)}</dd>
        {job.sizeText && (
          <>
            <dt>{t("job.size")}</dt>
            <dd>{job.sizeText}</dd>
          </>
        )}
        <dt>{t("job.where")}</dt>
        <dd>{t(`loc.${job.location}` as "loc.kentron")}</dd>
        <dt>{t("job.postedBy")}</dt>
        <dd>{job.clientName.split(" ")[0]}</dd>
        <dt>{t("job.posted")}</dt>
        <dd className="num">{fmtDate(job.createdAt, lang)}</dd>
        {job.brandNotes && (
          <>
            <dt>{t("job.brandNotes")}</dt>
            <dd>{job.brandNotes}</dd>
          </>
        )}
        {job.quantityNotes && (
          <>
            <dt>{t("job.quantityNotes")}</dt>
            <dd>{job.quantityNotes}</dd>
          </>
        )}
        {job.materialNotes && (
          <>
            <dt>{t("job.materialNotes")}</dt>
            <dd>{job.materialNotes}</dd>
          </>
        )}
      </dl>
    </section>
  );
}

function History({ d, t, lang }: S) {
  return (
    <details className="card">
      <summary className="cursor-pointer font-bold">{t("job.history")}</summary>
      <ol className="mt-3 flex flex-col">
        {d.events.map((e, i) => (
          <li key={e.id} className="relative grid grid-cols-[14px_minmax(0,1fr)] gap-3 pb-3.5">
            <span className="mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
            {i < d.events.length - 1 && <span className="absolute bottom-0 left-[4px] top-[18px] w-0.5 bg-line" aria-hidden="true" />}
            <div>
              <div>{(t as (k: string) => string)(`ev.${e.action}`)}</div>
              <div className="text-[12px] text-muted">
                {t(`role.${e.actorType}`)} · <span className="num">{fmtDateTime(e.createdAt, lang)}</span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}
