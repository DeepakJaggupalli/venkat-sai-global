import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";

export type LinkNotice = "expired" | "stopped" | "closed" | "busy" | "preview";

const COPY: Record<LinkNotice, { title: string; body: string; message: string }> = {
  expired: {
    title: "This shortlist link has expired",
    body: "Links to candidate shortlists work for a limited time. Message us and we will send you a new link.",
    message: "Hello Venkat Sai, my link to the candidate shortlist has expired. Please send me a new link.",
  },
  stopped: {
    title: "This shortlist link no longer works",
    body: "Venkat Sai Global replaced or stopped this link. If you still need the shortlist, message us and we will send you the current link.",
    message: "Hello Venkat Sai, my link to the candidate shortlist no longer works. Please send me the current link.",
  },
  closed: {
    title: "This requirement is closed",
    body: "The candidates for this requirement are no longer available through this link. Message us if you need workers again.",
    message: "Hello Venkat Sai, I would like to talk about workers for a new requirement.",
  },
  busy: {
    title: "Please try again later",
    body: "This page was opened many times from your network in the last hour. Please try again later, or message us.",
    message: "Hello Venkat Sai, I could not open the candidate shortlist.",
  },
  preview: {
    title: "Candidate shortlist from Venkat Sai Global",
    body: "This is a private link. Open it in your web browser to see the candidates.",
    message: "Hello Venkat Sai, I have a question about the candidate shortlist.",
  },
};

/**
 * What an employer sees when the shortlist cannot be shown (expired, stopped, requirement closed, too many visits) and
 * what link previews get: never a candidate, a name or the shortlist's title.
 */
export function LinkProblem({ notice }: { notice: LinkNotice }) {
  const copy = COPY[notice];
  return (
    <div className="container-page max-w-xl space-y-6 py-10 sm:py-14" data-testid={`shortlist-notice-${notice}`}>
      <header className="space-y-2">
        <p className="label-dot">Venkat Sai Global · candidate shortlist</p>
        <h1 className="font-display text-3xl text-foreground">{copy.title}</h1>
        <p className="text-muted-foreground">{copy.body}</p>
      </header>
      <WhatsAppButton message={copy.message} label="Message us on WhatsApp" className="min-h-12" />
    </div>
  );
}
