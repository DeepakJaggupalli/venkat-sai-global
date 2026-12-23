import type { Metadata } from "next";
import { cache } from "react";

import { DocumentRequestView } from "@/components/document-requests/request-view";
import { DocumentsLanguageSwitch } from "@/components/document-requests/language-switch";
import { DocumentsTrustNote } from "@/components/document-requests/trust-note";
import { intlLocale } from "@/components/jobs/labels";
import { CallButton, WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { documentsLocale, documentsT, travelT } from "@/modules/document-requests/i18n";
import { getRequestByToken } from "@/modules/document-requests/queries";
import { PUBLIC_UPLOAD_PATH } from "@/modules/document-requests/rules";
import { recordOpened } from "@/modules/document-requests/service";
import { scannerFor } from "@/modules/doc-scanner/config";
import { requireFeature } from "@/modules/settings/feature-gate";

type PageProps = { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> };

/** One lookup per request for the metadata and the page. */
const loadRequest = cache((token: string) => getRequestByToken(token));

/** ?lang= (en, hi, te), else the language staff chose for the request. */
async function pageContext({ params, searchParams }: PageProps) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const view = await loadRequest(token);
  const locale = documentsLocale(sp(query, "lang"), view?.language ?? "en");
  return { token, view, locale, t: documentsT(locale) };
}

// A private link sent to one person: never indexed, and the token is not passed on to other sites.
export async function generateMetadata(props: PageProps): Promise<Metadata> {
  const { t } = await pageContext(props);
  return { title: t("page.metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const CARD = "space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-6";

/**
 * /documents/<signed token>: the private page of one person asked for documents. Lists the items with their status,
 * the reason when one is asked again and the link's end date, and takes one file at a time (no account). A link that
 * is forged, expired, stopped or replaced shows one message that leaks nothing. In the request's language or ?lang=.
 */
export default async function DocumentRequestPage(props: PageProps) {
  await requireFeature("ops.document_requests");
  const { token, view, locale, t } = await pageContext(props);
  const help = (
    <div className="space-y-3" data-testid="document-request-help">
      <p className="font-heading text-base font-semibold text-foreground">{t("page.help")}</p>
      <p className="text-sm text-muted-foreground">{t("page.helpText")}</p>
      <div className="flex flex-wrap gap-3">
        <WhatsAppButton message={view ? t("page.whatsappText", { code: view.code }) : undefined} label={t("page.whatsapp")} className="min-h-12" />
        <CallButton label={t("page.call")} className="min-h-12" />
      </div>
    </div>
  );

  if (!view) {
    return (
      <div lang={locale} className="container-page max-w-2xl space-y-6 py-10 sm:py-14">
        <DocumentsLanguageSwitch current={locale} label={t("page.languages")} />
        <div role="status" className={CARD} data-testid="document-request-invalid">
          <h1 className="font-heading text-2xl font-bold text-foreground">{t("page.invalid.title")}</h1>
          <p className="text-base text-foreground">{t("page.invalid.text")}</p>
          <DocumentsTrustNote t={t} />
          {help}
        </div>
      </div>
    );
  }

  await recordOpened(view.requestId, view.lastOpenedAt);
  const expiresText = formatDate(view.expiresAt, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(locale) });

  return (
    <div lang={locale} className="container-page max-w-2xl space-y-6 py-10 sm:py-14" data-testid="document-request-page">
      <header className="space-y-3">
        <DocumentsLanguageSwitch current={locale} label={t("page.languages")} />
        <p className="label-dot">{t("page.eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("page.title")}</h1>
        <p className="text-muted-foreground">{view.firstName ? t("page.intro", { name: view.firstName, code: view.code }) : t("page.introNoName", { code: view.code })}</p>
      </header>
      <div className={CARD}>
        <DocumentRequestView view={view} t={t} tTravel={travelT(locale)} expiresText={expiresText} upload={{ endpoint: `${PUBLIC_UPLOAD_PATH}?lang=${locale}`, fields: { token }, scanner: await scannerFor("site", locale) }} />
      </div>
      <div className={CARD}>{help}</div>
    </div>
  );
}
