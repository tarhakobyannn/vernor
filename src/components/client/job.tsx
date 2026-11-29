"use client";
import { useState } from "react";
import {
  addAddendumAction,
  adminTryEditPriceAction,
  editAgreementAction,
  placeBidAction,
  proposeExtraAction,
  raiseIssueAction,
  resolveFlagAction,
  leaveReviewAction,
  signAgreementAction,
  updateDetailsAction,
} from "@/app/actions";
import { useI18n } from "@/i18n/client";
import { groupDigits, money } from "@/lib/format";
import { Icon } from "../icons";
import { DiffList, Signature, TermsList, type TermChange, type TermsData } from "../ui";
import { ConfirmSheet, useAction } from "./feedback";
import { digitsOf, MoneyInput, PhotoButton } from "./inputs";

// ─── master's offer ─────────────────────────────────────────────────────────
export function BidForm({ jobId, existing, othersCount }: { jobId: string; existing: { priceMin: number; priceMax: number; days: number; note: string | null } | null; othersCount: number }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [editing, setEditing] = useState(!existing);
  const [min, setMin] = useState(existing ? groupDigits(existing.priceMin) : "");
  const [max, setMax] = useState(existing && existing.priceMax !== existing.priceMin ? groupDigits(existing.priceMax) : "");
  const [days, setDays] = useState(existing ? String(existing.days) : "");
  const [note, setNote] = useState(existing?.note ?? "");

  if (existing && !editing) {
    return (
      <section className="card" id="sec-bid">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">{t("bid.yours")}</h2>
          <span className="pill pill-OPEN">{t("mh.bidSent")}</span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="money-d text-[25px]">{existing.priceMin === existing.priceMax ? money(existing.priceMin) : `${money(existing.priceMin)} – ${money(existing.priceMax)}`}</span>
          <span className="sub inline-flex items-center gap-1">
            <Icon name="clock" size={15} />
            {t("master.days", { n: existing.days })}
          </span>
        </div>
        {existing.note && <p>{existing.note}</p>}
        <p className="fine">{t("bid.editable")}</p>
        <button type="button" className="btn btn-sec" onClick={() => setEditing(true)}>
          <Icon name="edit" size={16} />
          {t("bid.edit")}
        </button>
      </section>
    );
  }

  return (
    <form
      className="card"
      id="sec-bid"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => placeBidAction(jobId, { priceMin: digitsOf(min), priceMax: digitsOf(max), days: Number(days), note }), {
          success: t("bid.sent"),
          onOk: () => setEditing(false),
        });
      }}
    >
      <h2 className="h2">{t("bid.yours")}</h2>
      {othersCount > 0 && <p className="fine">{t("bid.others", { n: othersCount })}</p>}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="field">
          <label className="label" htmlFor="bidMin">{t("bid.price")}</label>
          <MoneyInput id="bidMin" value={min} onChange={setMin} placeholder="80 000" />
        </div>
        <div className="field">
          <label className="label" htmlFor="bidMax">
            {t("bid.priceTo")} <small className="font-medium">({t("common.optional")})</small>
          </label>
          <MoneyInput id="bidMax" value={max} onChange={setMax} />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor="bidDays">{t("bid.days")}</label>
        <input id="bidDays" className="input num" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="3" />
      </div>
      <div className="field">
        <label className="label" htmlFor="bidNote">
          {t("bid.note")} <small className="font-medium">({t("common.optional")})</small>
        </label>
        <textarea id="bidNote" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("bid.notePh")} maxLength={500} />
      </div>
      <div className={`grid gap-2 ${existing ? "grid-cols-2" : "grid-cols-1"}`}>
        {existing && (
          <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
            {t("common.cancel")}
          </button>
        )}
        <button className="btn btn-cta" disabled={pending}>
          {existing ? t("bid.save") : t("bid.send")}
        </button>
      </div>
    </form>
  );
}

// ─── agreement while negotiating ────────────────────────────────────────────
export interface DraftView extends TermsData {
  version: number;
  clientApprovedVersion: number | null;
  clientApprovedAt: string | null;
  masterApprovedVersion: number | null;
  masterApprovedAt: string | null;
  lastEditedBy: "CLIENT" | "MASTER" | null;
  lastChanges: TermChange[] | null;
}

export function AgreementPanel({ jobId, d, role, clientName, masterName }: { jobId: string; d: DraftView; role: "CLIENT" | "MASTER" | "ADMIN"; clientName: string; masterName: string }) {
  const { t, locale } = useI18n();
  const { call, pending } = useAction();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const party = role !== "ADMIN";
  const okC = d.clientApprovedVersion === d.version;
  const okM = d.masterApprovedVersion === d.version;
  const mineOk = role === "CLIENT" ? okC : role === "MASTER" ? okM : false;
  const otherName = role === "CLIENT" ? masterName : clientName;
  const showChg = party && !!d.lastEditedBy && d.lastEditedBy !== role && !mineOk && !!d.lastChanges?.length;

  const [f, setF] = useState({
    price: groupDigits(d.price),
    days: String(d.days),
    startDate: d.startDate,
    scope: d.scope,
    materialsBy: d.materialsBy,
    materialsNote: d.materialsNote,
  });

  const sign = () =>
    call(() => signAgreementAction(jobId, d.version), {
      success: (r) => (r.locked ? t("agreement.lockedToast") : t("agreement.signedToast")),
      onOk: () => setConfirming(false),
    });

  return (
    <>
      <section className="card agree-pending" id="sec-agree">
        <div className="flex items-center justify-between gap-2">
          <h2 className="h2">{t("agreement.title")}</h2>
          <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[12px] font-bold text-muted">{t("agreement.edition", { n: d.version })}</span>
        </div>

        {editing ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              call(() => editAgreementAction(jobId, { ...f, price: digitsOf(f.price), days: Number(f.days) }), {
                success: t("common.saved"),
                onOk: () => setEditing(false),
              });
            }}
          >
            <div className="grid grid-cols-2 gap-2.5">
              <div className="field">
                <label className="label" htmlFor="agPrice">{t("agreement.price")}, ֏</label>
                <MoneyInput id="agPrice" value={f.price} onChange={(v) => setF({ ...f, price: v })} />
              </div>
              <div className="field">
                <label className="label" htmlFor="agDays">{t("agreement.days")}</label>
                <input id="agDays" className="input num" inputMode="numeric" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value.replace(/\D/g, "").slice(0, 3) })} />
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="agStart">{t("agreement.startDate")}</label>
              <input id="agStart" type="date" className="input" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
            </div>
            <div className="field">
              <label className="label" htmlFor="agScope">{t("agreement.scope")}</label>
              <textarea id="agScope" className="input" value={f.scope} onChange={(e) => setF({ ...f, scope: e.target.value })} maxLength={4000} />
            </div>
            <div className="field">
              <span className="label">{t("agreement.materialsBy")}</span>
              <div className="flex flex-wrap gap-2">
                {(["CLIENT", "MASTER", "SHARED"] as const).map((m) => (
                  <button key={m} type="button" className="chip" aria-pressed={f.materialsBy === m} onClick={() => setF({ ...f, materialsBy: m })}>
                    {t(`materials.${m}`)}
                  </button>
                ))}
              </div>
            </div>
            <div className="field">
              <label className="label" htmlFor="agNote">
                {t("agreement.materialsNote")} <small className="font-medium">({t("common.optional")})</small>
              </label>
              <input id="agNote" className="input" value={f.materialsNote} onChange={(e) => setF({ ...f, materialsNote: e.target.value })} maxLength={1000} />
            </div>
            <div className="banner banner-warn">
              <Icon name="alert" />
              <div>{t("agreement.editResets")}</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
                {t("common.cancel")}
              </button>
              <button className="btn btn-pri" disabled={pending}>
                {t("common.save")}
              </button>
            </div>
          </form>
        ) : (
          <>
            {showChg && (
              <div className="banner banner-warn">
                <Icon name="edit" />
                <div className="min-w-0">
                  <b>{t("agreement.changedBy", { who: t(`actor.${d.lastEditedBy!}`) }).replace(/^./, (c) => c.toUpperCase())}</b>
                  <DiffList changes={d.lastChanges!} t={t} lang={locale} />
                  <span>{t("agreement.signAgain")}</span>
                </div>
              </div>
            )}
            <TermsList d={d} t={t} lang={locale} highlight={showChg ? new Set(d.lastChanges!.map((c) => c.field)) : null} />
            <div className="grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
              <Signature name={clientName} ok={okC} at={d.clientApprovedAt} t={t} lang={locale} />
              <Signature name={masterName} ok={okM} at={d.masterApprovedAt} t={t} lang={locale} />
            </div>
            {party &&
              (mineOk ? (
                <>
                  <button type="button" className="btn btn-sealed btn-block" disabled>
                    <Icon name="check" />
                    {t("agreement.youSigned")}
                  </button>
                  <p className="fine text-center">{t("agreement.waitFor", { name: otherName })}</p>
                </>
              ) : (
                <button type="button" className="btn btn-cta btn-block" onClick={() => setConfirming(true)}>
                  <Icon name="edit" />
                  {t("agreement.sign")}
                </button>
              ))}
            {party && (
              <button type="button" className="btn btn-ghost btn-block" onClick={() => setEditing(true)}>
                <Icon name="edit" size={16} />
                {t("agreement.edit")}
              </button>
            )}
          </>
        )}
      </section>
      {!editing && <p className="fine">{t("agreement.editResets")}</p>}
      {confirming && (
        <ConfirmSheet
          pending={pending}
          onClose={() => setConfirming(false)}
          onOk={sign}
          spec={{
            title: t("confirm.sign.title"),
            warn: t("confirm.sign.warn"),
            ok: t("confirm.sign.ok"),
            rows: [
              [t("agreement.price"), money(d.price)],
              [t("agreement.days"), t("master.days", { n: d.days })],
              [t("agreement.startDate"), d.startDate.split("-").reverse().join(".")],
              [t("agreement.materialsBy"), t(`materials.${d.materialsBy}`)],
            ],
          }}
        />
      )}
    </>
  );
}

// ─── after signing ──────────────────────────────────────────────────────────
export function ExtraProposeForm({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("");
  if (!open)
    return (
      <button type="button" className="btn btn-sec btn-block" onClick={() => setOpen(true)}>
        <Icon name="plus" size={16} />
        {t("extras.propose")}
      </button>
    );
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => proposeExtraAction(jobId, desc, digitsOf(price)), {
          success: t("common.saved"),
          onOk: () => {
            setOpen(false);
            setDesc("");
            setPrice("");
          },
        });
      }}
    >
      <div className="field">
        <label className="label" htmlFor="xDesc">{t("extras.desc")}</label>
        <input id="xDesc" className="input" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t("extras.descPh")} maxLength={500} autoFocus />
      </div>
      <div className="field">
        <label className="label" htmlFor="xPrice">{t("extras.price")}</label>
        <MoneyInput id="xPrice" value={price} onChange={setPrice} />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          {t("common.cancel")}
        </button>
        <button className="btn btn-pri" disabled={pending}>
          {t("extras.send")}
        </button>
      </div>
    </form>
  );
}

export function AddendumForm({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => addAddendumAction(jobId, text, photo), {
          onOk: () => {
            setText("");
            setPhoto(null);
          },
        });
      }}
    >
      <textarea className="input" aria-label={t("add.title")} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("add.ph")} maxLength={2000} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PhotoButton value={photo} onChange={setPhoto} />
        <button className="btn btn-pri btn-sm" disabled={pending || (!text.trim() && !photo)}>
          <Icon name="plus" size={16} />
          {t("add.send")}
        </button>
      </div>
    </form>
  );
}

export function IssueForm({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  if (!open)
    return (
      <button type="button" className="btn btn-ghost btn-block" onClick={() => setOpen(true)}>
        <Icon name="flag" size={16} />
        {t("work.issue")}
      </button>
    );
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => raiseIssueAction(jobId, text), { success: t("work.issueSent"), onOk: () => setOpen(false) });
      }}
    >
      <label className="label" htmlFor="issue">{t("work.issue")}</label>
      <textarea id="issue" className="input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("work.issuePh")} autoFocus maxLength={2000} />
      <button className="btn btn-danger btn-block" disabled={pending || text.trim().length < 3}>
        <Icon name="flag" size={16} />
        {t("work.issueSend")}
      </button>
    </form>
  );
}

export function ReviewForm({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [stars, setStars] = useState(0);
  const [text, setText] = useState("");
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => leaveReviewAction(jobId, stars, text), { success: t("rev.thanks") });
      }}
    >
      <span className="label">{t("rev.title")}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={t("rev.title")}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={stars === i}
            aria-label={t("rev.stars", { n: i })}
            onClick={() => setStars(i)}
            className={`grid h-11 w-11 place-items-center ${i <= stars ? "text-accent" : "text-line"}`}
          >
            <Icon name="star" size={30} fill />
          </button>
        ))}
      </div>
      <textarea className="input" aria-label={t("rev.label")} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("rev.ph")} maxLength={2000} />
      <button className="btn btn-cta btn-block" disabled={pending || !stars}>
        {t("rev.send")}
      </button>
    </form>
  );
}

export function DetailsForm({ jobId, initial }: { jobId: string; initial: { brandNotes: string; quantityNotes: string; materialNotes: string } }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [f, setF] = useState(initial);
  return (
    <details className="card">
      <summary className="cursor-pointer font-bold">{t("job.extraDetails")}</summary>
      <form
        className="mt-3 flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          call(() => updateDetailsAction(jobId, f), { success: t("common.saved") });
        }}
      >
        {(["brandNotes", "quantityNotes", "materialNotes"] as const).map((k) => (
          <div className="field" key={k}>
            <label className="label" htmlFor={k}>{t(`job.${k}`)}</label>
            <input id={k} className="input" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} maxLength={1000} />
          </div>
        ))}
        <button className="btn btn-sec" disabled={pending}>
          {t("job.saveDetails")}
        </button>
      </form>
    </details>
  );
}

// ─── admin ──────────────────────────────────────────────────────────────────
export function ResolveForm({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [note, setNote] = useState("");
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => resolveFlagAction(jobId, note), { success: t("common.done") });
      }}
    >
      <label className="label" htmlFor="resNote">{t("adm.resolveNote")}</label>
      <textarea id="resNote" className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("adm.resolveNotePh")} />
      <button className="btn btn-pri btn-block" disabled={pending}>
        {t("adm.resolve")}
      </button>
    </form>
  );
}

export function AdminTryEdit({ jobId }: { jobId: string }) {
  const { t, err } = useI18n();
  const { call, pending } = useAction();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        className="btn btn-danger btn-block"
        disabled={pending}
        onClick={async () => {
          const r = await call(() => adminTryEditPriceAction(jobId), { refresh: false });
          setResult(r.ok ? "UPDATED" : r.code);
        }}
      >
        <Icon name="edit" size={16} />
        {t("adm.tryEdit")}
      </button>
      <p className="fine">{t("adm.tryEditNote")}</p>
      {result && (
        <p className="fine">
          {t("adm.result")} <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[12px] text-ink">{result}</code> {result !== "UPDATED" && `· ${err(result)}`}
        </p>
      )}
    </div>
  );
}
