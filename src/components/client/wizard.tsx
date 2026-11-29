"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postJobAction } from "@/app/actions";
import { AREA_TYPES, CATEGORIES, MAX_JOB_PHOTOS, OTHER_CITIES, TIMINGS, YEREVAN_DISTRICTS, type AreaType, type Category, type Timing } from "@/domain/types";
import { useI18n } from "@/i18n/client";
import { ymd } from "@/lib/format";
import { Icon } from "../icons";
import { PhotoTile } from "../ui";
import { useAction, useToast } from "./feedback";
import { uploadPhoto } from "./inputs";

type Draft = {
  category: Category | null;
  areaType: AreaType | null;
  sizeText: string;
  timing: Timing | null;
  preferredDate: string;
  photos: string[];
  description: string;
  location: string | null;
};

const STEPS = 5;

/** The five quick steps. Nothing else is asked: brands, quantities and materials are for the chat. */
export function PostJobWizard() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const toast = useToast();
  const { call, pending } = useAction();
  const [step, setStep] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState(0);
  const [d, setD] = useState<Draft>({ category: null, areaType: null, sizeText: "", timing: null, preferredDate: "", photos: [], description: "", location: null });
  const set = (p: Partial<Draft>) => {
    setD((x) => ({ ...x, ...p }));
    setErr(null);
  };

  const next = () => {
    const need = ({ 1: "category", 2: "areaType", 3: "timing", 5: "location" } as Record<number, keyof Draft>)[step];
    if (need && !d[need]) return setErr(need);
    if (step === 3 && d.timing === "SPECIFIC_DATE" && !d.preferredDate) return setErr("preferredDate");
    if (step === 4 && d.description.trim().length < 3) return setErr("description");
    if (step < STEPS) {
      setStep(step + 1);
      window.scrollTo({ top: 0 });
      return;
    }
    call(
      () =>
        postJobAction({
          category: d.category!,
          areaType: d.areaType!,
          sizeText: d.sizeText,
          timing: d.timing!,
          preferredDate: d.timing === "SPECIFIC_DATE" ? d.preferredDate : "",
          description: d.description,
          location: d.location!,
          photoUrls: d.photos,
        }),
      { success: t("wiz.posted"), refresh: false, onOk: (r) => router.push(`/${locale}/jobs/${r.id}`) },
    );
  };

  const errLine = (k: string) =>
    err === k ? (
      <p className="err-t" role="alert">
        {t("wiz.required")}
      </p>
    ) : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step}>
          <span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${(step / STEPS) * 100}%`, background: "var(--cta-grad)" }} />
        </div>
        <span className="sub num whitespace-nowrap">
          {t("wiz.stepOf", { n: step, total: STEPS })} · {t("wiz.time")}
        </span>
      </div>
      <h1 className="h1">{t(`wiz.step${step}` as "wiz.step1")}</h1>

      {step === 1 && (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={d.category === c}
                onClick={() => {
                  set({ category: c });
                  setStep(2);
                }}
                className="flex min-h-16 items-center gap-2.5 rounded-xl border-[1.5px] border-line bg-surface p-2.5 text-left text-[14px] font-semibold leading-tight aria-pressed:border-ink aria-pressed:bg-surface-2"
              >
                <span className="h-10 w-10 flex-none overflow-hidden rounded-lg">
                  <PhotoTile category={c} />
                </span>
                {t(`cat.${c}`)}
              </button>
            ))}
          </div>
          {errLine("category")}
        </>
      )}

      {step === 2 && (
        <>
          <div className="field">
            <span className="label">{t("wiz.area")}</span>
            <div className="flex flex-wrap gap-2">
              {AREA_TYPES.map((a) => (
                <button key={a} type="button" className="chip" aria-pressed={d.areaType === a} onClick={() => set({ areaType: a })}>
                  {t(`area.${a}`)}
                </button>
              ))}
            </div>
            {errLine("areaType")}
          </div>
          <div className="field">
            <label className="label" htmlFor="size">
              {t("wiz.size")} <small className="font-medium">({t("common.optional")})</small>
            </label>
            <input id="size" className="input" value={d.sizeText} maxLength={60} onChange={(e) => set({ sizeText: e.target.value })} placeholder={t("wiz.sizePh")} />
          </div>
        </>
      )}

      {step === 3 && (
        <>
          <div className="flex flex-col gap-2">
            {TIMINGS.map((o) => (
              <button key={o} type="button" className="opt" aria-pressed={d.timing === o} onClick={() => set({ timing: o })}>
                <span className="radio" />
                {t(`timing.${o}`)}
              </button>
            ))}
          </div>
          {errLine("timing")}
          {d.timing === "SPECIFIC_DATE" && (
            <div className="field">
              <label className="label" htmlFor="date">{t("wiz.date")}</label>
              <input id="date" type="date" className="input" min={ymd(new Date())} value={d.preferredDate} onChange={(e) => set({ preferredDate: e.target.value })} />
              {errLine("preferredDate")}
            </div>
          )}
        </>
      )}

      {step === 4 && (
        <>
          <div className="field">
            <span className="label">
              {t("wiz.photos")} · {d.photos.length}/{MAX_JOB_PHOTOS}
            </span>
            <div className="flex gap-2 overflow-x-auto pb-1">
              {d.photos.map((p, i) => (
                <div key={p} className="relative h-24 w-24 flex-none overflow-hidden rounded-xl">
                  <PhotoTile src={p} category={d.category ?? "TILING"} />
                  <button
                    type="button"
                    aria-label={t("common.remove")}
                    onClick={() => set({ photos: d.photos.filter((_, k) => k !== i) })}
                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              ))}
              {d.photos.length + uploading < MAX_JOB_PHOTOS && (
                <label className="relative grid h-24 w-24 flex-none cursor-pointer place-items-center rounded-xl border-[1.5px] border-dashed border-line bg-surface text-center text-[12px] font-bold text-accent-text">
                  <span className="flex flex-col items-center gap-1">
                    <Icon name="camera" />
                    {uploading ? t("wiz.uploading") : t("wiz.addPhotos")}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="absolute h-px w-px opacity-0"
                    onChange={async (e) => {
                      const files = [...(e.target.files ?? [])].slice(0, MAX_JOB_PHOTOS - d.photos.length);
                      e.target.value = "";
                      setUploading(files.length);
                      for (const f of files) {
                        try {
                          const url = await uploadPhoto(f);
                          setD((x) => ({ ...x, photos: [...x.photos, url].slice(0, MAX_JOB_PHOTOS) }));
                        } catch {
                          toast(t("wiz.photoError"), "error");
                        }
                        setUploading((n) => n - 1);
                      }
                    }}
                  />
                </label>
              )}
            </div>
          </div>
          <div className="field">
            <label className="label" htmlFor="desc">{t("wiz.desc")}</label>
            <textarea id="desc" className="input" value={d.description} maxLength={2000} onChange={(e) => set({ description: e.target.value })} placeholder={t("wiz.descPh")} />
            {errLine("description")}
          </div>
          <div className="banner banner-info">
            <Icon name="note" />
            <div>{t("wiz.matHint")}</div>
          </div>
        </>
      )}

      {step === 5 && (
        <>
          <div className="field">
            <span className="label">{t("loc.yerevan")}</span>
            <div className="flex flex-wrap gap-2">
              {YEREVAN_DISTRICTS.map((l) => (
                <button key={l} type="button" className="chip" aria-pressed={d.location === l} onClick={() => set({ location: l })}>
                  {t(`loc.${l}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span className="label">{t("loc.otherCity")}</span>
            <div className="flex flex-wrap gap-2">
              {OTHER_CITIES.map((l) => (
                <button key={l} type="button" className="chip" aria-pressed={d.location === l} onClick={() => set({ location: l })}>
                  {t(`loc.${l}`)}
                </button>
              ))}
            </div>
          </div>
          {errLine("location")}
        </>
      )}

      <div className={`grid gap-2 ${step > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {step > 1 && (
          <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>
            {t("wiz.back")}
          </button>
        )}
        <button type="button" className={`btn ${step === STEPS ? "btn-cta" : "btn-pri"}`} onClick={next} disabled={pending || uploading > 0}>
          {step === STEPS ? t("wiz.publish") : t("wiz.next")}
        </button>
      </div>
    </div>
  );
}
