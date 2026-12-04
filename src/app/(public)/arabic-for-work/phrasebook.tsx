import { BookOpen } from "lucide-react";

import { publicLocaleProps } from "@/components/public/public-locale";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { ArabicPhrase, PhraseGroup } from "@/modules/seo-landing/content/arabic-phrases";

/** Language, direction and the Arabic script font (Inter and Figtree have no Arabic letters). */
const AR = publicLocaleProps("ar");

function Arabic({ text, className }: { text: string; className?: string }) {
  return (
    <span lang={AR.lang} dir={AR.dir} className={cn(AR.className, className)}>
      {text}
    </span>
  );
}

const HEAD = "text-sm text-muted-foreground";
const CELL = "py-3 align-top whitespace-normal";
/** The Arabic column is right-aligned; extra end padding keeps it clear of the left-aligned "Say it" column. */
const ARABIC_COL = "pe-6 text-right";

function PhraseRow({ phrase, showDigits }: { phrase: ArabicPhrase; showDigits: boolean }) {
  return (
    <TableRow>
      {showDigits ? (
        <TableCell className={cn(CELL, "text-lg")}>
          {phrase.digits ? (
            <span className="inline-flex items-baseline gap-3">
              <span className="tabular-nums">{phrase.digits.western}</span>
              <Arabic text={phrase.digits.eastern} className="text-2xl" />
            </span>
          ) : null}
        </TableCell>
      ) : null}
      <TableHead scope="row" className={cn(CELL, "h-auto font-normal")}>
        <span className="font-semibold">{phrase.english}</span>
        {phrase.note ? <span className="mt-1 block text-sm text-muted-foreground">{phrase.note}</span> : null}
      </TableHead>
      <TableCell className={cn(CELL, ARABIC_COL)}>
        <Arabic text={phrase.arabic} className="text-xl leading-relaxed" />
      </TableCell>
      <TableCell className={cn(CELL, "font-medium")}>{phrase.latin}</TableCell>
      <TableCell className={CELL} lang="te">
        {phrase.telugu}
      </TableCell>
      <TableCell className={CELL} lang="hi">
        {phrase.hindi}
      </TableCell>
    </TableRow>
  );
}

/** One topic: heading, a line of context and the phrase table (scrolls inside its own box on narrow screens). */
export function PhraseGroupSection({ group }: { group: PhraseGroup }) {
  const headingId = `${group.id}-heading`;
  const showDigits = group.phrases.some((p) => p.digits);
  return (
    <section id={group.id} aria-labelledby={headingId} className="scroll-mt-24" data-testid={`arabic-group-${group.id}`}>
      <h2 id={headingId} className="font-heading text-2xl font-semibold text-navy">
        {group.title}
      </h2>
      <p className="mt-2 max-w-3xl leading-relaxed text-foreground/85">{group.intro}</p>
      <div className="mt-5 rounded-3xl border border-border bg-white px-3 py-2 sm:px-5">
        <Table aria-labelledby={headingId} className="min-w-[48rem] table-fixed text-base print:min-w-0">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {showDigits ? (
                <TableHead scope="col" className={cn(HEAD, "w-28")}>
                  Digits
                </TableHead>
              ) : null}
              <TableHead scope="col" className={cn(HEAD, "w-[26%]")}>
                Meaning
              </TableHead>
              <TableHead scope="col" className={cn(HEAD, ARABIC_COL)}>
                Arabic
              </TableHead>
              <TableHead scope="col" className={HEAD}>
                Say it
              </TableHead>
              <TableHead scope="col" className={HEAD}>
                Telugu
              </TableHead>
              <TableHead scope="col" className={HEAD}>
                Hindi
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {group.phrases.map((p) => (
              <PhraseRow key={p.id} phrase={p} showDigits={showDigits} />
            ))}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

export function HowToRead({ points }: { points: readonly string[] }) {
  return (
    <section aria-labelledby="how-to-read" className="rounded-3xl border border-border bg-white p-6 sm:p-8" data-testid="arabic-how-to-read">
      <h2 id="how-to-read" className="flex items-center gap-2 font-heading text-xl font-semibold text-navy">
        <BookOpen aria-hidden="true" className="size-5 text-teal-strong" />
        How to read the sound guide
      </h2>
      <ul className="mt-4 grid list-disc gap-x-10 gap-y-2 ps-5 leading-relaxed text-foreground/85 lg:grid-cols-2">
        {points.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </section>
  );
}

/** Hero card with a few phrases from the tables below (hidden from screen readers and on paper: it repeats them). */
export function SamplePhrases({ phrases }: { phrases: readonly ArabicPhrase[] }) {
  return (
    <div aria-hidden="true" className="rounded-3xl border border-border bg-white p-6 shadow-card sm:p-8 print:hidden">
      <ul className="divide-y divide-border">
        {phrases.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-6 py-5 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="font-heading text-xl font-semibold text-foreground">{p.latin}</p>
              <p className="mt-1 text-sm text-muted-foreground">{p.english}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                <span lang="te">{p.telugu}</span> · <span lang="hi">{p.hindi}</span>
              </p>
            </div>
            <Arabic text={p.arabic} className="shrink-0 text-3xl text-foreground" />
          </li>
        ))}
      </ul>
    </div>
  );
}
