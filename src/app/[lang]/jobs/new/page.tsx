import { PostJobWizard } from "@/components/client/wizard";
import { langOf, requireViewer, type LangParams } from "../../shared";

export default async function NewJob({ params }: LangParams) {
  const { lang } = await langOf(params);
  await requireViewer(lang, `/${lang}/jobs/new`);
  return <PostJobWizard />;
}
