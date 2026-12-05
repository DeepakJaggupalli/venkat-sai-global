import { FileDown } from "lucide-react";

import { VideoEmbed } from "@/components/shared/video-embed";
import type { EmployerShortlistDetailLevel } from "@/db/schema/employer-shortlists";
import { TRADE_TEST_DISCLAIMER } from "@/modules/documents/templates";
import { DECISION_LABELS, DECISION_VALUES, SHORTLIST_LIMITS } from "@/modules/employer-shortlists/constants";
import type { ShortlistViewItem } from "@/modules/employer-shortlists/view";

/**
 * One person on the employer's page: "Candidate N" with initials or the full name, trade, experience, the Venkat Sai
 * assessment (with its disclaimer when there is one), approved skill videos, the PDF and the answer (radios and a note, posted by the
 * surrounding AnswerForm). Never contact details, codes or a photo.
 */
export function CandidateCard({ item, level, requirementCode, pdfHref }: { item: ShortlistViewItem; level: EmployerShortlistDetailLevel; requirementCode: string; pdfHref: string | null }) {
  const titleId = `candidate-${item.number}-title`;
  return (
    <article aria-labelledby={titleId} className="space-y-5 rounded-3xl border border-border bg-white p-5 sm:p-6" data-testid={`shortlist-candidate-${item.number}`}>
      <header className="space-y-1">
        <h2 id={titleId} className="font-heading text-xl font-bold text-foreground">
          {item.title}
        </h2>
        <p className="text-muted-foreground">{item.trade}</p>
      </header>

      <dl className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <dt className="text-sm font-semibold text-foreground">Experience</dt>
          <dd className="whitespace-pre-line text-foreground">{item.experienceSummary ?? <span className="text-muted-foreground">Ask us for the details.</span>}</dd>
        </div>
        <div className="space-y-1">
          <dt className="text-sm font-semibold text-foreground">Venkat Sai assessment</dt>
          <dd className="space-y-1">
            <span className="block whitespace-pre-line text-foreground">{item.assessmentNote ?? <span className="text-muted-foreground">No assessment recorded yet.</span>}</span>
            {item.assessmentNote ? <span className="block text-xs text-muted-foreground">{TRADE_TEST_DISCLAIMER}</span> : null}
          </dd>
        </div>
      </dl>

      {item.videos.length ? (
        <section aria-label={`Skill videos of Candidate ${item.number}`} className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Skill videos</h3>
          <ul className="grid gap-4 md:grid-cols-2">
            {item.videos.map((v) => (
              <li key={v.id} className="space-y-2">
                <VideoEmbed url={v.url} title={v.title} />
                <p className="text-sm font-medium text-foreground">{v.title}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {pdfHref ? (
        <a
          href={pdfHref}
          download
          rel="nofollow"
          className="inline-flex min-h-11 items-center gap-2 font-semibold text-teal-strong underline-offset-4 hover:underline"
          data-testid={`shortlist-pdf-${item.number}`}
        >
          <FileDown aria-hidden="true" className="size-4" />
          {level === "full" ? "Download the CV pack (PDF)" : "Download the profile sheet (PDF)"}
          <span className="sr-only"> for Candidate {item.number}</span>
        </a>
      ) : null}

      <fieldset className="space-y-3 rounded-2xl border border-border p-4">
        <legend className="px-1 font-semibold text-foreground">Your answer for Candidate {item.number}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {DECISION_VALUES.map((d) => (
            <label
              key={d}
              className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-border px-3 text-base font-semibold text-foreground has-checked:border-teal has-checked:bg-teal-soft"
            >
              <input type="radio" name={`decision_${item.number}`} value={d} defaultChecked={item.decision === d} className="size-4 accent-[var(--brand-teal)]" data-testid={`shortlist-${d}-${item.number}`} />
              {DECISION_LABELS[d]}
            </label>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-foreground">Note (optional, only Venkat Sai Global sees it)</span>
          <textarea
            name={`note_${item.number}`}
            rows={2}
            maxLength={SHORTLIST_LIMITS.note}
            defaultValue={item.employerNote ?? ""}
            className="w-full rounded-xl border border-input px-3 py-2 text-base"
          />
        </label>
      </fieldset>

      <p className="text-xs text-muted-foreground">Shared in confidence for {requirementCode}. Please do not forward.</p>
    </article>
  );
}
