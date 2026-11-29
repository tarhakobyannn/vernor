"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { sendMessageAction } from "@/app/actions";
import { useI18n } from "@/i18n/client";
import { Icon } from "../icons";
import { useAction } from "./feedback";
import { PhotoButton } from "./inputs";

/** Re-fetches the server-rendered page every few seconds while visible (simple live chat). */
export function AutoRefresh({ ms = 5000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, ms);
    return () => clearInterval(id);
  }, [router, ms]);
  return null;
}

export function ScrollToEnd({ dep }: { dep: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "end" });
  }, [dep]);
  return <span ref={ref} />;
}

export function ChatComposer({ jobId }: { jobId: string }) {
  const { t } = useI18n();
  const { call, pending } = useAction();
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const send = () => {
    if (!text.trim() && !photo) return;
    call(() => sendMessageAction(jobId, text, photo), {
      onOk: () => {
        setText("");
        setPhoto(null);
      },
    });
  };
  return (
    <form
      className="sticky bottom-[calc(70px+env(safe-area-inset-bottom,0px))] flex flex-col gap-2 rounded-[18px] border border-line bg-surface p-3 shadow-[var(--shadow)]"
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
    >
      <div className="flex items-end gap-2">
        <textarea
          className="input !min-h-12 !py-3"
          rows={1}
          aria-label={t("chat.ph")}
          placeholder={t("chat.ph")}
          value={text}
          maxLength={4000}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="btn btn-pri !px-4" aria-label={t("common.send")} disabled={pending || (!text.trim() && !photo)}>
          <Icon name="send" />
        </button>
      </div>
      <PhotoButton value={photo} onChange={setPhoto} />
    </form>
  );
}
