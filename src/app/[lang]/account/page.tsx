import Link from "next/link";
import { LogoutButton, NameForm } from "@/components/client/forms";
import { Icon } from "@/components/icons";
import { PageTitle } from "@/components/ui";
import { formatArmenianPhone } from "@/domain/phone";
import { langOf, requireViewer, type LangParams } from "../shared";

export default async function Account({ params }: LangParams) {
  const { lang, t } = await langOf(params);
  const v = await requireViewer(lang, `/${lang}/account`);
  return (
    <>
      <PageTitle title={t("account.title")} />
      <section className="card">
        <div className="flex items-center justify-between gap-2">
          <span className="label">{t("account.phone")}</span>
          <span className="num font-semibold">{formatArmenianPhone(v.phone)}</span>
        </div>
      </section>
      <NameForm next={`/${lang}/account`} initial={v.name ?? ""} />
      <Link href={`/${lang}/master${v.masterId ? "?tab=profile" : ""}`} className="btn btn-sec">
        <Icon name="brief" size={18} />
        {v.masterId ? t("account.masterProfile") : t("account.becomeMaster")}
      </Link>
      <LogoutButton />
    </>
  );
}
