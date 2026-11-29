"use client";
import { useRef, useState } from "react";
import { useI18n } from "@/i18n/client";
import { groupDigits } from "@/lib/format";
import { Icon } from "../icons";
import { useToast } from "./feedback";

/** Number field that shows "80 000" while typing and keeps the caret after the same digit. */
export function MoneyInput({ id, value, onChange, placeholder, invalid }: { id: string; value: string; onChange: (v: string) => void; placeholder?: string; invalid?: boolean }) {
  return (
    <input
      id={id}
      className="input num"
      inputMode="numeric"
      autoComplete="off"
      value={value}
      placeholder={placeholder}
      aria-invalid={invalid || undefined}
      onChange={(e) => {
        const el = e.target;
        const pos = el.selectionStart ?? el.value.length;
        const before = el.value.slice(0, pos).replace(/\D/g, "").length;
        const digits = el.value.replace(/\D/g, "").slice(0, 10);
        const f = digits ? groupDigits(Number(digits)) : "";
        onChange(f);
        requestAnimationFrame(() => {
          let i = 0;
          let c = 0;
          while (i < f.length && c < before) {
            if (/\d/.test(f[i])) c++;
            i++;
          }
          try {
            el.setSelectionRange(i, i);
          } catch {}
        });
      }}
    />
  );
}

export const digitsOf = (s: string) => Number(s.replace(/\D/g, "")) || 0;

/** Shrinks a photo in the browser (max 1600px, JPEG) and uploads it. Returns the stored URL. */
export async function uploadPhoto(file: File): Promise<string> {
  const blob = await shrink(file).catch(() => file);
  const fd = new FormData();
  fd.append("file", blob, "photo.jpg");
  const res = await fetch("/api/upload", { method: "POST", body: fd });
  if (!res.ok) throw new Error(`upload ${res.status}`);
  const { url } = (await res.json()) as { url: string };
  return url;
}

async function shrink(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.82));
}

/** "Photo" button that uploads one image and reports its URL. */
export function PhotoButton({ value, onChange, label }: { value: string | null; onChange: (url: string | null) => void; label?: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="inline-flex items-center gap-2">
      <label className={`btn btn-sm ${value ? "btn-sealed" : "btn-ghost"} relative cursor-pointer`}>
        <Icon name={value ? "check" : "camera"} size={16} />
        {busy ? t("wiz.uploading") : value ? t("common.photoAttached") : (label ?? t("common.photo"))}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="absolute h-px w-px opacity-0"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setBusy(true);
            try {
              onChange(await uploadPhoto(f));
            } catch {
              toast(t("wiz.photoError"), "error");
            } finally {
              setBusy(false);
              if (input.current) input.current.value = "";
            }
          }}
        />
      </label>
      {value && (
        <button type="button" className="btn-link !min-h-0 text-[13px]" onClick={() => onChange(null)}>
          {t("common.remove")}
        </button>
      )}
    </span>
  );
}

/** Shows the number as selectable text plus Call / Viber / Copy. Links may do nothing on desktop. */
export function ContactButtons({ phone }: { phone: string }) {
  const { t } = useI18n();
  const toast = useToast();
  const raw = phone.replace(/\s/g, "");
  return (
    <div className="flex flex-col gap-2.5">
      <div id="phoneNum" className="num select-all text-[18px] font-bold">
        {phone}
      </div>
      <div className="grid grid-cols-[1fr_1fr_48px] gap-2">
        <a className="btn btn-pri !px-2" href={`tel:${raw}`}>
          <Icon name="phone" size={16} />
          {t("contact.call")}
        </a>
        <a className="btn btn-viber !px-2" href={`viber://chat?number=${encodeURIComponent(raw)}`}>
          <Icon name="chat" size={16} />
          Viber
        </a>
        <button
          type="button"
          className="btn btn-ghost !px-0"
          aria-label={t("contact.copy")}
          title={t("contact.copy")}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(phone);
              toast(t("contact.copied"));
            } catch {
              const el = document.getElementById("phoneNum");
              if (el) {
                const r = document.createRange();
                r.selectNodeContents(el);
                const s = getSelection();
                s?.removeAllRanges();
                s?.addRange(r);
              }
            }
          }}
        >
          <Icon name="copy" size={16} />
        </button>
      </div>
    </div>
  );
}
