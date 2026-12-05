import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import type { ActionResult, ActionState } from "@/lib/actions";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import type { ShortlistView as ShortlistViewModel } from "@/modules/employer-shortlists/view";

import { AnswerForm } from "./answer-form";
import { CandidateCard } from "./candidate-card";

type Props = {
  view: ShortlistViewModel;
  /** employer: the private page (answers post with the token); preview: staff see the same page, form disabled. */
  mode: "employer" | "preview";
  token?: string;
  answerAction?: (prev: ActionState<undefined>, formData: FormData) => Promise<ActionResult<undefined>>;
  /** The PDF link for a candidate number (null hides it). */
  pdfHref: (number: number) => string | null;
};

/** The shortlist as the employer sees it: header, staff message, the confidentiality note, the cards and the answers. */
export function ShortlistView({ view, mode, token, answerAction, pdfHref }: Props) {
  const { shortlist, requirement, items, level } = view;
  const until = shortlist.expiresAt ? formatDate(shortlist.expiresAt, { timeZone: env().DEFAULT_TIMEZONE }) : null;
  return (
    <div className="container-page max-w-5xl space-y-8 py-10 sm:py-14" data-testid="shortlist-view">
      <header className="space-y-4">
        <div className="space-y-2">
          <p className="label-dot">Venkat Sai Global · candidate shortlist</p>
          <h1 className="font-display text-3xl text-foreground sm:text-4xl">{shortlist.title}</h1>
          <p className="text-muted-foreground">
            For {requirement.title} ({requirement.code}) · Reference {shortlist.code}
          </p>
        </div>
        {shortlist.messageToEmployer ? <p className="whitespace-pre-line rounded-2xl bg-surface-subtle p-4 text-foreground">{shortlist.messageToEmployer}</p> : null}
        <Callout tone="info" title="Shared in confidence">
          This page is for {requirement.employerName}, for requirement {requirement.code} only. Please do not forward it or the PDFs. We share contact details when you choose to interview.
          {until && mode === "employer" ? ` The link works until ${until}.` : null}
        </Callout>
      </header>

      {items.length ? (
        <AnswerForm
          action={mode === "employer" ? (answerAction ?? null) : null}
          token={mode === "employer" ? (token ?? null) : null}
          numbers={items.map((i) => i.number)}
          respondentName={shortlist.respondentName}
          respondentRole={shortlist.respondentRole}
        >
          {items.map((item) => (
            <CandidateCard key={item.id} item={item} level={level} requirementCode={requirement.code} pdfHref={pdfHref(item.number)} />
          ))}
        </AnswerForm>
      ) : (
        <EmptyState title="No candidates to show yet" description="Venkat Sai Global will add candidates to this shortlist. Message us if you have questions." />
      )}

      <section aria-labelledby="shortlist-contact" className="space-y-3 rounded-3xl bg-surface-subtle p-5 sm:p-6">
        <h2 id="shortlist-contact" className="font-heading text-xl font-bold text-foreground">
          Questions or interview dates?
        </h2>
        <p className="text-muted-foreground">Message us with the reference {shortlist.code}. Venkat Sai Global never charges workers a placement fee.</p>
        <WhatsAppButton message={`Hello Venkat Sai, I have a question about the candidate shortlist ${shortlist.code}.`} label="Message us on WhatsApp" className="min-h-12" />
      </section>
    </div>
  );
}
