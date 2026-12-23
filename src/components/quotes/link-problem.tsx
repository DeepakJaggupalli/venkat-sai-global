import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import type { QuoteLinkNotice } from "@/modules/quotes/public";

const COPY: Record<QuoteLinkNotice, { title: string; body: string; message: string }> = {
  expired: {
    title: "This quote link has expired",
    body: "Quote links work for a limited time. Message us and we will send you the current quote.",
    message: "Hello Venkat Sai, my link to your quote has expired. Please send me the current quote.",
  },
  stopped: {
    title: "This quote link no longer works",
    body: "Venkat Sai Global replaced or stopped this link. Message us and we will send you the current link.",
    message: "Hello Venkat Sai, my link to your quote no longer works. Please send me the current link.",
  },
  withdrawn: {
    title: "This quote was withdrawn",
    body: "Venkat Sai Global withdrew this quote, usually because a revised quote replaces it. Message us for the current one.",
    message: "Hello Venkat Sai, the quote you sent me was withdrawn. Please send me the current quote.",
  },
  busy: {
    title: "Please try again later",
    body: "This page was opened many times from your network in the last few minutes. Please try again later, or message us.",
    message: "Hello Venkat Sai, I could not open the quote you sent me.",
  },
  preview: {
    title: "Quote from Venkat Sai Global",
    body: "This is a private link. Open it in your web browser to read the quote and accept it.",
    message: "Hello Venkat Sai, I have a question about your quote.",
  },
};

/** What the employer sees when the quote cannot be shown, and what link previews get: never a name or an amount. */
export function QuoteLinkProblem({ notice }: { notice: QuoteLinkNotice }) {
  const copy = COPY[notice];
  return (
    <div className="container-page max-w-xl space-y-6 py-10 sm:py-14" data-testid={`quote-notice-${notice}`}>
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai Global · quote</p>
        <h1 className="font-display text-3xl text-foreground">{copy.title}</h1>
        <p className="text-muted-foreground">{copy.body}</p>
      </header>
      <WhatsAppButton message={copy.message} label="Message us on WhatsApp" className="min-h-12" />
    </div>
  );
}
