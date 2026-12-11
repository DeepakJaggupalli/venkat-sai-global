import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";

export type SheetNotice = "expired" | "stopped" | "cancelled" | "busy" | "preview";

const COPY: Record<SheetNotice, { title: string; body: string; message: string }> = {
  expired: {
    title: "This score sheet link has expired",
    body: "Score sheet links work for a few days after the interview. Message us if you still need to send scores.",
    message: "Hello Venkat Sai, my link to the interview score sheet has expired. Please send me a new link.",
  },
  stopped: {
    title: "This score sheet link no longer works",
    body: "Venkat Sai Global replaced or stopped this link. Message us and we will send you the current link.",
    message: "Hello Venkat Sai, my link to the interview score sheet no longer works. Please send me the current link.",
  },
  cancelled: {
    title: "This interview day was cancelled",
    body: "The score sheet for this day is closed. Message us to arrange another interview day.",
    message: "Hello Venkat Sai, I would like to arrange another interview day.",
  },
  busy: {
    title: "Please try again later",
    body: "This page was opened many times from your network in the last few minutes. Please try again later, or message us.",
    message: "Hello Venkat Sai, I could not open the interview score sheet.",
  },
  preview: {
    title: "Interview score sheet from Venkat Sai Global",
    body: "This is a private link. Open it in your web browser to score the people on the interview day.",
    message: "Hello Venkat Sai, I have a question about the interview score sheet.",
  },
};

/**
 * What an interviewer sees when the score sheet cannot be shown (expired, stopped, day cancelled, too many visits) and
 * what link previews get: never a name, a score or the day's details.
 */
export function SheetLinkProblem({ notice }: { notice: SheetNotice }) {
  const copy = COPY[notice];
  return (
    <div className="container-page max-w-xl space-y-6 py-10 sm:py-14" data-testid={`score-sheet-notice-${notice}`}>
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai Global · interview score sheet</p>
        <h1 className="font-display text-3xl text-foreground">{copy.title}</h1>
        <p className="text-muted-foreground">{copy.body}</p>
      </header>
      <WhatsAppButton message={copy.message} label="Message us on WhatsApp" className="min-h-12" />
    </div>
  );
}
