import { redirect } from "next/navigation";
import { LoginFlow } from "@/components/client/forms";
import { PageTitle } from "@/components/ui";
import { getViewer } from "@/server/auth/session";
import { langOf, safeNext } from "../shared";

export default async function Login({ params, searchParams }: { params: Promise<{ lang: string }>; searchParams: Promise<{ next?: string }> }) {
  const { lang, t } = await langOf(params);
  const next = safeNext((await searchParams).next, lang);
  if (await getViewer()) redirect(next);
  return (
    <>
      <PageTitle title={t("auth.title")} sub={t("auth.sub")} />
      <LoginFlow next={next} />
    </>
  );
}
