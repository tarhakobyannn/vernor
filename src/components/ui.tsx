// Presentational building blocks shared by server pages. No hooks, no client state.
import Link from "next/link";
import type { ReactNode } from "react";
import type { TodoKey } from "@/domain/todo";
import type { JobState } from "@/domain/types";
import type { TFunction } from "@/i18n";
import type { Locale } from "@/i18n/locales";
import { avgRating, CAT_HUE, fmtDate, hueOf, initials, money } from "@/lib/format";
import { Icon, type IconName } from "./icons";

export function StatePill({ state, t }: { state: JobState; t: TFunction }) {
  return (
    <span className={`pill pill-${state}`}>
      {state === "LOCKED" && <Icon name="lock" size={14} />}
      {state === "COMPLETED" && <Icon name="check" size={14} />}
      {t(`state.${state}`)}
    </span>
  );
}

export function Banner({ kind, icon, children }: { kind: "warn" | "danger" | "info" | "sealed"; icon: IconName; children: ReactNode }) {
  return (
    <div className={`banner banner-${kind}`} role={kind === "danger" ? "alert" : undefined}>
      <Icon name={icon} />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PhotoTile({ src, category, i = 0, className = "" }: { src?: string | null; category: string; i?: number; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" className={`h-full w-full object-cover ${className}`} />;
  }
  return <div className={`ph ${className}`} style={{ ["--h" as string]: (CAT_HUE[category] ?? 210) + (i % 3) * 6 }} aria-hidden="true" />;
}

export function Avatar({ id, name, photoUrl, large = false }: { id: string; name: string; photoUrl?: string | null; large?: boolean }) {
  return (
    <span className={`av ${large ? "av-lg" : ""}`} style={{ ["--h" as string]: hueOf(id) }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {photoUrl ? <img src={photoUrl} alt="" className="h-full w-full object-cover" /> : initials(name)}
    </span>
  );
}

export function Rating({ ratingSum, ratingCount, t }: { ratingSum: number; ratingCount: number; t: TFunction }) {
  if (!ratingCount) return <span className="sub">{t("master.new")}</span>;
  return (
    <span className="inline-flex items-center gap-1 text-[13px] font-semibold">
      <Icon name="star" size={15} fill className="text-accent" />
      <span className="num">{avgRating({ ratingSum, ratingCount }).toFixed(1)}</span>
      <span className="sub">({ratingCount})</span>
    </span>
  );
}

export function VerifiedBadge({ verified, t }: { verified: boolean; t: TFunction }) {
  return verified ? (
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-sealed">
      <Icon name="shield" size={15} />
      {t("master.verified")}
    </span>
  ) : (
    <span className="text-[12px] text-muted">{t("master.notVerified")}</span>
  );
}

export function MasterMini({
  m,
  t,
  lang,
  link = true,
}: {
  m: { id: string; displayName: string; photoUrl: string | null; verified: boolean; ratingSum: number; ratingCount: number; yearsExperience: number };
  t: TFunction;
  lang: Locale;
  link?: boolean;
}) {
  const body = (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar id={m.id} name={m.displayName} photoUrl={m.photoUrl} />
      <div className="min-w-0">
        <div className="truncate font-bold">{m.displayName}</div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <VerifiedBadge verified={m.verified} t={t} />
          <Rating ratingSum={m.ratingSum} ratingCount={m.ratingCount} t={t} />
          <span className="sub">{t("master.years", { n: m.yearsExperience })}</span>
        </div>
      </div>
    </div>
  );
  return link ? (
    <Link href={`/${lang}/masters/${m.id}`} className="min-w-0 rounded-xl">
      {body}
    </Link>
  ) : (
    body
  );
}

const FLOW: JobState[] = ["OPEN", "PENDING_AGREEMENT", "LOCKED", "AWAITING_CONFIRMATION", "AWAITING_PAYMENT", "COMPLETED"];

export function Stepper({ state, t }: { state: JobState; t: TFunction }) {
  if (state === "CANCELLED") return null;
  const idx = FLOW.indexOf(state);
  return (
    <div className="flex flex-col gap-2">
      <ol className="stepper" aria-label={t("stage.of", { n: idx + 1, total: FLOW.length })}>
        {FLOW.map((s, i) => (
          <li key={s} className={i < idx ? "done" : i === idx ? "cur" : ""} aria-current={i === idx ? "step" : undefined}>
            <span className="dot" title={t(`stage.${s}` as "stage.OPEN")}>
              {i < idx ? <Icon name="check" size={14} /> : i === 2 && idx === 2 ? <Icon name="lock" size={14} /> : i + 1}
            </span>
          </li>
        ))}
      </ol>
      <div className="text-[13px] text-muted">
        {t("stage.of", { n: idx + 1, total: FLOW.length })} · <b className="font-semibold text-ink">{t(`stage.${state}` as "stage.OPEN")}</b>
      </div>
    </div>
  );
}

export function NextBox({
  kind,
  icon,
  title,
  text,
  t,
  action,
}: {
  kind: "act" | "wait" | "done";
  icon: IconName;
  title: string;
  text: string;
  t: TFunction;
  action?: { href: string; label: string };
}) {
  return (
    <section className={`next next-${kind}`}>
      <span className="n-ic">
        <Icon name={icon} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="n-k">{t(kind === "act" ? "nx.yourTurn" : kind === "done" ? "nx.allDone" : "nx.waiting")}</span>
        <b className="text-[16px] leading-snug">{title}</b>
        <p className="text-[14px] text-muted">{text}</p>
        {action && (
          <a href={action.href} className="btn btn-cta btn-sm mt-1 self-start">
            {action.label}
          </a>
        )}
      </div>
    </section>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mt-2 flex items-baseline justify-between gap-2">
      <h2 className="eyebrow">{children}</h2>
      {right}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[18px] border border-dashed border-line p-5 text-center text-[14px] text-muted">{children}</div>;
}

export interface JobCardData {
  id: string;
  category: string;
  areaType: string;
  location: string;
  sizeText: string | null;
  timing: string;
  preferredDate: Date | null;
  state: JobState;
  photo: string | null;
  masterName: string | null;
  bidsCount: number;
  total: number | null;
  flagged: boolean;
  hidden: boolean;
  todo: TodoKey | null;
  myBid?: boolean;
}

export function whenText(j: { timing: string; preferredDate: Date | null }, t: TFunction, lang: Locale) {
  return j.timing === "SPECIFIC_DATE" && j.preferredDate ? fmtDate(j.preferredDate, lang) : t(`timing.${j.timing}` as "timing.ASAP");
}

export function JobCard({ j, t, lang }: { j: JobCardData; t: TFunction; lang: Locale }) {
  return (
    <Link href={`/${lang}/jobs/${j.id}`} className="card card-link !grid grid-cols-[64px_minmax(0,1fr)] !gap-3 !p-3">
      <div className="h-16 w-16 overflow-hidden rounded-xl">
        <PhotoTile src={j.photo} category={j.category} />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        {/* wraps: long Armenian/Russian status labels drop below the title instead of overflowing */}
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <span className="min-w-[55%] flex-1 font-bold leading-snug">
            {t(`cat.${j.category}` as "cat.TILING")} · {t(`area.${j.areaType}` as "area.BATHROOM")}
          </span>
          <StatePill state={j.state} t={t} />
        </div>
        <div className="text-[13px] text-muted">
          {t(`loc.${j.location}` as "loc.kentron")}
          {j.sizeText ? ` · ${j.sizeText}` : ""} · {whenText(j, t, lang)}
        </div>
        {j.todo && (
          <div className="flex items-center gap-1.5 text-[13px] font-bold text-accent-text">
            <span className="h-2 w-2 rounded-full bg-accent shadow-[0_0_0_3px_var(--accent-soft)]" />
            {t(`todo.${j.todo}` as const)}
          </div>
        )}
        {j.myBid && <div className="text-[13px] font-bold text-sealed">{t("mh.bidSent")}</div>}
        <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
          {j.masterName ? (
            <>
              <Icon name="user" size={15} />
              <span className="truncate">{j.masterName}</span>
            </>
          ) : (
            <span className="sub">{t("jobs.bidsN", { n: j.bidsCount })}</span>
          )}
          {j.flagged && <span className="pill pill-flag">{t("job.flagged")}</span>}
          {j.hidden && <span className="pill pill-CANCELLED">{t("jobs.hidden")}</span>}
          {j.total !== null && <span className="money-d ml-auto text-[19px]">{money(j.total)}</span>}
        </div>
      </div>
    </Link>
  );
}

// ─── agreement terms ────────────────────────────────────────────────────────
export interface TermsData {
  price: number;
  days: number;
  startDate: string; // YYYY-MM-DD
  scope: string;
  materialsBy: "CLIENT" | "MASTER" | "SHARED";
  materialsNote: string;
}
export interface TermChange {
  field: keyof TermsData;
  from: string | number;
  to: string | number;
}

export function TermsList({ d, t, lang, highlight }: { d: TermsData; t: TFunction; lang: Locale; highlight?: Set<string> | null }) {
  const c = (f: string) => (highlight?.has(f) ? "chg" : "");
  return (
    <dl className="terms">
      <dt>{t("agreement.price")}</dt>
      <dd className={`money-d !text-[25px] ${c("price")}`}>{money(d.price)}</dd>
      <dt>{t("agreement.days")}</dt>
      <dd className={c("days")}>{t("master.days", { n: d.days })}</dd>
      <dt>{t("agreement.startDate")}</dt>
      <dd className={`num ${c("startDate")}`}>{fmtDate(d.startDate, lang)}</dd>
      <dt>{t("agreement.scope")}</dt>
      <dd className={c("scope")}>{d.scope}</dd>
      <dt>{t("agreement.materialsBy")}</dt>
      <dd className={c("materialsBy") || c("materialsNote")}>
        {t(`materials.${d.materialsBy}`)}
        {d.materialsNote && <small>{d.materialsNote}</small>}
      </dd>
    </dl>
  );
}

function fmtField(field: keyof TermsData, v: string | number, t: TFunction, lang: Locale) {
  if (field === "price") return money(Number(v));
  if (field === "days") return t("master.days", { n: v });
  if (field === "startDate") return fmtDate(String(v), lang);
  if (field === "materialsBy") return t(`materials.${v}` as "materials.CLIENT");
  const s = String(v || "—");
  return s.length > 70 ? `${s.slice(0, 70)}…` : s;
}

const FIELD_LABEL: Record<keyof TermsData, "agreement.price" | "agreement.days" | "agreement.startDate" | "agreement.scope" | "agreement.materialsBy" | "agreement.materialsNote"> = {
  price: "agreement.price",
  days: "agreement.days",
  startDate: "agreement.startDate",
  scope: "agreement.scope",
  materialsBy: "agreement.materialsBy",
  materialsNote: "agreement.materialsNote",
};

export function DiffList({ changes, t, lang }: { changes: TermChange[]; t: TFunction; lang: Locale }) {
  return (
    <ul className="diff">
      {changes.map((c) => (
        <li key={c.field}>
          <span>{t(FIELD_LABEL[c.field])}: </span>
          {c.field === "scope" || c.field === "materialsNote" ? (
            <b>{fmtField(c.field, c.to, t, lang)}</b>
          ) : (
            <>
              <s>{fmtField(c.field, c.from, t, lang)}</s> → <b>{fmtField(c.field, c.to, t, lang)}</b>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Signature({ name, ok, at, t, lang }: { name: string; ok: boolean; at: Date | string | null; t: TFunction; lang: Locale }) {
  return (
    <div className={`sig ${ok ? "ok" : ""}`}>
      <span className="sig-ic">{ok ? <Icon name="check" size={16} /> : <Icon name="clock" size={16} />}</span>
      <div className="min-w-0 text-[13px] leading-tight">
        <b className="block truncate">{name}</b>
        <span className="sig-sub text-[12px] text-muted">{ok && at ? `${t("agreement.signed")} · ${fmtDate(at, lang)}` : t("agreement.notSignedYet")}</span>
      </div>
    </div>
  );
}

export function PageTitle({ title, sub, back }: { title: string; sub?: string; back?: { href: string; label: string } }) {
  return (
    <div className="flex items-center gap-3">
      {back && (
        <Link href={back.href} aria-label={back.label} className="grid h-11 w-11 flex-none place-items-center rounded-xl border border-line bg-surface shadow-[var(--shadow)]">
          <Icon name="back" />
        </Link>
      )}
      <div className="min-w-0 flex-1">
        <h1 className="h1">{title}</h1>
        {sub && <p className="sub mt-1">{sub}</p>}
      </div>
    </div>
  );
}
