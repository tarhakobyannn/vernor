import { notFound, redirect } from "next/navigation";
import { AutoRefresh, ChatComposer, ScrollToEnd } from "@/components/client/chat";
import { ContactButtons } from "@/components/client/inputs";
import { Icon } from "@/components/icons";
import { DiffList, PageTitle, PhotoTile, type TermChange } from "@/components/ui";
import { formatArmenianPhone } from "@/domain/phone";
import { getT, isLocale, type Locale } from "@/i18n";
import { fmtDateTime } from "@/lib/format";
import { getViewer, isAdmin } from "@/server/auth/session";
import { getChat } from "@/server/queries";

export default async function Chat({ params }: { params: Promise<{ lang: string; id: string }> }) {
  const { lang: l, id } = await params;
  if (!isLocale(l)) notFound();
  const lang = l as Locale;
  const t = getT(lang);
  const [viewer, admin] = await Promise.all([getViewer(), isAdmin()]);
  if (!viewer && !admin) redirect(`/${lang}/login?next=${encodeURIComponent(`/${lang}/jobs/${id}/chat`)}`);
  const c = await getChat(id, viewer, admin);
  if (!c) notFound();
  const party = c.role !== "ADMIN";
  const canWrite = party && c.job.state !== "OPEN" && c.job.state !== "CANCELLED";
  const nameOf = (s: string) => (s === "CLIENT" ? c.clientName : s === "MASTER" ? c.masterName : t("role.ADMIN"));

  return (
    <>
      <PageTitle
        title={t("chat.title")}
        sub={`${t(`cat.${c.job.category}`)} · ${party ? nameOf(c.role === "CLIENT" ? "MASTER" : "CLIENT") : `${c.clientName} · ${c.masterName}`}`}
        back={{ href: `/${lang}/jobs/${id}`, label: t("common.back") }}
      />
      {c.otherPhone && (
        <section className="card">
          <ContactButtons phone={formatArmenianPhone(c.otherPhone)} />
        </section>
      )}

      <section className="card">
        <div className="flex flex-col gap-2">
          {c.messages.length === 0 && <p className="fine">{t("chat.none")}</p>}
          {c.messages.map((m) => {
            if (m.kind === "TERMS_CHANGED") {
              const p = m.payload as { changes?: TermChange[] } | null;
              return (
                <div key={m.id} className="sysmsg">
                  <b className="flex items-center gap-1.5 text-accent-text">
                    <Icon name="edit" size={15} />
                    {t("chat.changed", { who: t(`actor.${m.senderType}`) })}
                  </b>
                  {p?.changes && <DiffList changes={p.changes} t={t} lang={lang} />}
                  <small className="num text-muted">{fmtDateTime(m.createdAt, lang)}</small>
                </div>
              );
            }
            const me = m.senderType === c.role;
            return (
              <div key={m.id} className={`bubble ${me ? "me" : ""}`}>
                {!me && <small className="text-[11px] font-bold opacity-80">{nameOf(m.senderType)}</small>}
                {m.photoUrl && (
                  <a href={m.photoUrl} target="_blank" className="block h-[130px] w-[180px] max-w-full overflow-hidden rounded-lg">
                    <PhotoTile src={m.photoUrl} category={c.job.category} />
                  </a>
                )}
                {m.text && <span className="whitespace-pre-line">{m.text}</span>}
                <small className="num text-[11px] opacity-75">{fmtDateTime(m.createdAt, lang)}</small>
              </div>
            );
          })}
          <ScrollToEnd dep={c.messages.length} />
        </div>
        <p className="fine flex items-center gap-1.5">
          <Icon name="lock" size={14} />
          {t("chat.appendOnly")}
        </p>
      </section>
      {canWrite && <ChatComposer jobId={id} />}
      <AutoRefresh />
    </>
  );
}
