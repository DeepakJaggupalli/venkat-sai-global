import type { Metadata } from "next";

import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { LinkAnswerPanel } from "@/components/quotes/answer-forms";
import { QuoteLinkProblem } from "@/components/quotes/link-problem";
import { QuoteDocument } from "@/components/quotes/quote-document";
import { Callout } from "@/components/shared/callout";
import { env } from "@/lib/env";
import { loadQuoteLinkPage } from "@/modules/quotes/public";
import { QUOTE_LINK_FEATURES } from "@/modules/quotes/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

/** Generic on purpose: link previews and browser history carry no company name or amount. */
export const metadata: Metadata = { title: "Quote", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * /quote/<signed token>: the quote Venkat Sai Global sent an employer (no login). They read it and accept it with their
 * name and a code emailed to the quote's address, or decline it with a reason. Forged links 404; expired, stopped and
 * withdrawn links say so in plain words; link previews get a page without data.
 */
export default async function QuoteLinkPage({ params }: { params: Promise<{ token: string }> }) {
  await requireFeature(...QUOTE_LINK_FEATURES);
  const { token } = await params;
  const page = await loadQuoteLinkPage(token);
  if (page.kind === "notice") return <QuoteLinkProblem notice={page.notice} />;
  const { view, codeSent } = page;
  const timeZone = env().DEFAULT_TIMEZONE;

  return (
    <div className="container-page max-w-3xl space-y-8 py-10 sm:py-14">
      <QuoteDocument view={view} timeZone={timeZone} />
      {view.shownStatus === "sent" && view.recipientEmailMasked ? (
        <LinkAnswerPanel token={token} sentToMasked={view.recipientEmailMasked} codeSent={codeSent} />
      ) : view.shownStatus === "expired" ? (
        <Callout tone="warning" title="This quote is past its validity date">
          It can no longer be accepted online. Message us and we will send you a current quote.
        </Callout>
      ) : null}
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Questions about this quote? Message us and mention {view.code}.</p>
        <WhatsAppButton message={`Hello Venkat Sai, I have a question about quote ${view.code}.`} label="Message us on WhatsApp" className="min-h-12" />
      </div>
    </div>
  );
}
