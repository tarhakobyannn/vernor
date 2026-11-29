"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  addPortfolioPhotoAction,
  adminLoginAction,
  adminLogoutAction,
  logoutAction,
  requestLoginCode,
  saveMasterProfileAction,
  saveName,
  verifyLoginCode,
} from "@/app/actions";
import { CATEGORIES, OTHER_CITIES, YEREVAN_DISTRICTS, type Category } from "@/domain/types";
import { useI18n } from "@/i18n/client";
import { Icon } from "../icons";
import { useAction, useToast } from "./feedback";
import { PhotoButton } from "./inputs";

/** Phone → SMS code → session. New users are sent to the name step. */
export function LoginFlow({ next }: { next: string }) {
  const { t, locale, err } = useI18n();
  const router = useRouter();
  const { call, pending } = useAction();
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState<{ phone: string; devCode?: string } | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    setError(null);
    const r = await call(() => requestLoginCode(phone, locale), { refresh: false });
    if (r.ok) setSent(r.data);
    else setError(r.code === "VALIDATION" ? t("auth.badPhone") : err(r.code));
  };

  if (!sent) {
    return (
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <div className="field">
          <label className="label" htmlFor="phone">{t("auth.phone")}</label>
          <input id="phone" className="input num" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={t("auth.phonePh")} autoFocus />
          {error && <p className="err-t">{error}</p>}
        </div>
        <button className="btn btn-cta btn-block" disabled={pending || phone.replace(/\D/g, "").length < 8}>
          {t("auth.sendCode")}
        </button>
      </form>
    );
  }

  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        const r = await call(() => verifyLoginCode(sent.phone, code, locale), { refresh: false });
        if (r.ok) {
          router.replace(r.data.needsName ? `/${locale}/welcome?next=${encodeURIComponent(next)}` : next);
          router.refresh();
        } else setError(r.code === "VALIDATION" ? t("auth.wrongCode") : err(r.code));
      }}
    >
      <p className="text-[14px]">{t("auth.codeSent", { phone: sent.phone.replace(/^\+374(\d{2})(\d{2})(\d{2})(\d{2})$/, "+374 $1 $2 $3 $4") })}</p>
      {sent.devCode && (
        <div className="banner banner-info">
          <Icon name="note" />
          <div>{t("auth.devCode", { code: sent.devCode })}</div>
        </div>
      )}
      <div className="field">
        <label className="label" htmlFor="code">{t("auth.code")}</label>
        <input
          id="code"
          className="input num text-center !text-[22px] tracking-[.4em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          autoFocus
        />
        {error && <p className="err-t">{error}</p>}
      </div>
      <button className="btn btn-cta btn-block" disabled={pending || code.length !== 6}>
        {t("auth.verify")}
      </button>
      <div className="flex justify-between">
        <button type="button" className="btn-link" onClick={() => (setSent(null), setCode(""))}>
          {t("auth.changePhone")}
        </button>
        <button type="button" className="btn-link" onClick={send} disabled={pending}>
          {t("auth.resend")}
        </button>
      </div>
    </form>
  );
}

export function NameForm({ next, initial = "" }: { next: string; initial?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const { call, pending } = useAction();
  const [name, setName] = useState(initial);
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        call(() => saveName(name), { onOk: () => router.replace(next) });
      }}
    >
      <div className="field">
        <label className="label" htmlFor="name">{t("onb.name")}</label>
        <input id="name" className="input" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />
      </div>
      <button className="btn btn-cta btn-block" disabled={pending || name.trim().length < 2}>
        {t("onb.continue")}
      </button>
    </form>
  );
}

export function LogoutButton() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { call, pending } = useAction();
  return (
    <button type="button" className="btn btn-ghost btn-block" disabled={pending} onClick={() => call(() => logoutAction(), { onOk: () => router.replace(`/${locale}`) })}>
      <Icon name="logout" size={18} />
      {t("auth.logout")}
    </button>
  );
}

export function MasterProfileForm({
  initial,
  isNew,
}: {
  initial: { displayName: string; bio: string; yearsExperience: number; categories: Category[]; districts: string[]; photoUrl: string | null };
  isNew: boolean;
}) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const { call, pending } = useAction();
  const [f, setF] = useState({ ...initial, years: initial.yearsExperience ? String(initial.yearsExperience) : "" });
  const [error, setError] = useState(false);
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!f.displayName.trim() || !f.categories.length || !f.districts.length) return setError(true);
        call(() => saveMasterProfileAction({ displayName: f.displayName, bio: f.bio, yearsExperience: Number(f.years || 0), categories: f.categories, districts: f.districts, photoUrl: f.photoUrl }), {
          success: t("mp.saved"),
          onOk: () => isNew && router.replace(`/${locale}/master`),
        });
      }}
    >
      <section className="card">
        <div className="field">
          <label className="label" htmlFor="mpName">{t("mp.name")}</label>
          <input id="mpName" className="input" value={f.displayName} maxLength={80} onChange={(e) => setF({ ...f, displayName: e.target.value })} />
        </div>
        <div className="field">
          <span className="label">{t("common.photo")}</span>
          <PhotoButton value={f.photoUrl} onChange={(u) => setF({ ...f, photoUrl: u })} />
        </div>
        <div className="field">
          <label className="label" htmlFor="mpYears">{t("mp.years")}</label>
          <input id="mpYears" className="input num" inputMode="numeric" value={f.years} onChange={(e) => setF({ ...f, years: e.target.value.replace(/\D/g, "").slice(0, 2) })} />
        </div>
        <div className="field">
          <label className="label" htmlFor="mpBio">
            {t("mp.bio")} <small className="font-medium">({t("common.optional")})</small>
          </label>
          <textarea id="mpBio" className="input" value={f.bio} maxLength={1500} onChange={(e) => setF({ ...f, bio: e.target.value })} placeholder={t("mp.bioPh")} />
        </div>
      </section>
      <section className="card">
        <span className="label">{t("mp.cats")}</span>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button key={c} type="button" className="chip" aria-pressed={f.categories.includes(c)} onClick={() => setF({ ...f, categories: toggle(f.categories, c) })}>
              {t(`cat.${c}`)}
            </button>
          ))}
        </div>
      </section>
      <section className="card">
        <span className="label">{t("mp.districts")}</span>
        <div className="flex flex-wrap gap-2">
          {[...YEREVAN_DISTRICTS, ...OTHER_CITIES].map((l) => (
            <button key={l} type="button" className="chip" aria-pressed={f.districts.includes(l)} onClick={() => setF({ ...f, districts: toggle(f.districts, l) })}>
              {t(`loc.${l}`)}
            </button>
          ))}
        </div>
      </section>
      {error && <p className="err-t">{t("err.VALIDATION")}</p>}
      <button className="btn btn-cta btn-block" disabled={pending}>
        {t("mp.save")}
      </button>
    </form>
  );
}

export function PortfolioAdder() {
  const { t } = useI18n();
  const { call } = useAction();
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  return (
    <PhotoButton
      value={url}
      label={t("mp.addPhoto")}
      onChange={(u) => {
        setUrl(null);
        if (u) call(() => addPortfolioPhotoAction(u), { success: t("common.saved") }).catch(() => toast(t("err.UNKNOWN"), "error"));
      }}
    />
  );
}

export function AdminLoginForm() {
  const { t } = useI18n();
  const router = useRouter();
  const { call, pending } = useAction();
  const [pw, setPw] = useState("");
  const [bad, setBad] = useState(false);
  return (
    <form
      className="card"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await call(() => adminLoginAction(pw), { refresh: false });
        if (r.ok) router.refresh();
        else setBad(true);
      }}
    >
      <div className="field">
        <label className="label" htmlFor="pw">{t("adm.password")}</label>
        <input id="pw" type="password" className="input" autoComplete="current-password" value={pw} onChange={(e) => (setPw(e.target.value), setBad(false))} autoFocus />
        {bad && <p className="err-t">{t("adm.wrong")}</p>}
      </div>
      <button className="btn btn-pri btn-block" disabled={pending || !pw}>
        {t("adm.login")}
      </button>
    </form>
  );
}

export function AdminLogoutButton() {
  const { t } = useI18n();
  const { call, pending } = useAction();
  return (
    <button type="button" className="btn-link" disabled={pending} onClick={() => call(() => adminLogoutAction())}>
      <Icon name="logout" size={16} />
      {t("adm.logout")}
    </button>
  );
}
