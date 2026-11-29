import { redirect } from "next/navigation";
import { NameForm } from "@/components/client/forms";
import { PageTitle } from "@/components/ui";
import { getViewer } from "@/server/auth/session";
import { langOf, safeNext } from "../shared";

export default async function Welcome({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ next?: string }> }) {
  const { lang, t } = await langOf(params);
  const next = safeNext((await searchParams).next, lang);
  const v = await getViewer();
  if (!v) redirect(`/${lang}/login?next=${encodeURIComponent(next)}`);
  return (
    <>
      <PageTitle title={t("onb.title")} sub={t("onb.sub")} />
      <NameForm next={next} initial={v.name ?? ""} />
    </>
  );
}
