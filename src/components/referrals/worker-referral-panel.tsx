import { Gift, Info, ShieldCheck } from "lucide-react";
import Link from "next/link";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { Callout } from "@/components/shared/callout";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import type { ActionResult, ActionState } from "@/lib/actions";
import type { WorkerLinkResult, WorkerReferralView } from "@/modules/referrals/attribution";
import { getLinkLabels, shareHref, shareLinkLabels } from "@/modules/referrals/i18n";

import { FriendsList } from "./friends-list";
import { GetLinkForm } from "./get-link-form";
import { ShareLinkBox } from "./share-link-box";

/**
 * The body of both worker refer pages (People Portal and check-in link): the personal link (or one button to get
 * it), the friends who counted, the rules and the note that friends never pay. No reward wording.
 */
export function WorkerReferralPanel({
  view,
  t,
  locale,
  action,
  hidden,
  checkin = false,
  safeLink,
  moneyLink,
}: {
  view: WorkerReferralView;
  t: TFunction;
  locale: Locale;
  action: (prev: ActionState<WorkerLinkResult>, formData: FormData) => Promise<ActionResult<WorkerLinkResult>>;
  hidden?: Record<string, string>;
  /** The check-in page's button wording. */
  checkin?: boolean;
  /** "How to stay safe" link, while that page is on. */
  safeLink: string | null;
  /** The public report form for a sourcing partner or agent who asked for money, while that form is on. */
  moneyLink: string | null;
}) {
  const { link } = view;
  return (
    <div className="space-y-6" data-testid="worker-referral-panel">
      <section aria-labelledby="worker-referral-link-title" className="space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-6">
        <h2 id="worker-referral-link-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Gift aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
          {link ? t("link.title") : t("getLink.title")}
        </h2>
        {!link ? (
          <>
            <p className="text-sm text-muted-foreground">{t("getLink.text")}</p>
            <GetLinkForm action={action} hidden={hidden} labels={getLinkLabels(t, { checkin })} idPrefix="worker-referral" />
          </>
        ) : link.active ? (
          <ShareLinkBox url={link.url} code={link.code} whatsappHref={shareHref(t, link.url)} labels={shareLinkLabels(t)} idPrefix="worker-referral" />
        ) : (
          <Callout tone="warning">
            <span data-testid="worker-referral-paused">{t("page.paused")}</span>
          </Callout>
        )}
      </section>

      {link ? <FriendsList view={view} t={t} locale={locale} /> : null}

      <section aria-labelledby="worker-referral-rules-title" className="space-y-3 rounded-3xl border border-border bg-surface-subtle p-5 sm:p-6">
        <h2 id="worker-referral-rules-title" className="flex items-center gap-2 text-lg font-semibold text-foreground">
          <Info aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
          {t("rules.title")}
        </h2>
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-foreground">
          <li>{t("rules.limit", { limit: view.monthlyLimit, count: view.counts.thisMonth })}</li>
          <li>{t("rules.own")}</li>
          <li>{t("rules.other")}</li>
        </ul>
        <WhatsAppButton label={t("whatsapp")} message={link ? `Refer a friend, code ${link.code}` : undefined} />
      </section>

      <p className="flex items-start gap-2 text-sm text-foreground" data-testid="worker-referral-free">
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-strong" />
        <span>
          {t("page.free")}
          {safeLink ? (
            <>
              {" "}
              <Link href={safeLink} className="font-semibold text-foreground underline underline-offset-4">
                {t("page.safeLink")}
              </Link>
            </>
          ) : null}
        </span>
      </p>
      {moneyLink ? (
        <p className="text-sm">
          <Link href={moneyLink} className="font-semibold text-foreground underline underline-offset-4" data-testid="worker-referral-money-report">
            {t("page.moneyLink")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}
