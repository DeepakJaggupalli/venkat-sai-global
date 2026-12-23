import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { TradeTile } from "@/components/brand/trade-icons/trade-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { WorkWord } from "@/modules/work-english/content";
import type { WordTableLabels } from "@/modules/work-english/types";

const HEAD = "text-sm text-muted-foreground";
const CELL = "py-3 align-top whitespace-normal";

function WordRow({ word }: { word: WorkWord }) {
  return (
    <TableRow>
      <TableHead scope="row" lang="en" className={cn(CELL, "h-auto font-normal")}>
        <span className="font-semibold">{word.english}</span>
        {word.note ? <span className="mt-1 block text-sm text-muted-foreground">{word.note}</span> : null}
      </TableHead>
      <TableCell className={CELL} lang="hi">
        {word.hi}
      </TableCell>
      <TableCell className={CELL} lang="te">
        {word.te}
      </TableCell>
      <TableCell className={cn(CELL, "text-muted-foreground")}>
        {word.sayHi ? (
          <span lang="hi" className="block">
            {word.sayHi}
          </span>
        ) : null}
        {word.sayTe ? (
          <span lang="te" className="block">
            {word.sayTe}
          </span>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

/**
 * One word group: heading, a line of context, the word table (English as the row header, then the Hindi and Telugu
 * meaning and the English sound in Hindi and Telugu letters; it scrolls inside its own box on narrow screens) and, for
 * a trade, an optional link to that trade's jobs page.
 */
export function WordGroupSection({
  id,
  title,
  text,
  words,
  labels,
  link,
  tradeSlug,
}: {
  id: string;
  title: string;
  text: string;
  words: readonly WorkWord[];
  labels: WordTableLabels;
  link?: { href: string; label: string } | null;
  /** The trade's icon beside the heading (switch site.trade_icons_english); left out = no icon, as before. */
  tradeSlug?: string | null;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-24" data-testid={`work-english-group-${id}`}>
      <h2 id={headingId} className={cn("font-heading text-2xl font-semibold text-navy", tradeSlug && "flex items-center gap-3")}>
        {tradeSlug ? <TradeTile slug={tradeSlug} className="print:hidden" /> : null}
        {title}
      </h2>
      <p className="mt-2 max-w-3xl leading-relaxed text-foreground/85">{text}</p>
      <div className="mt-5 rounded-3xl border border-border bg-white px-3 py-2 sm:px-5">
        <Table aria-labelledby={headingId} className="min-w-[40rem] table-fixed text-base print:min-w-0">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className={cn(HEAD, "w-[30%]")}>
                {labels.english}
              </TableHead>
              <TableHead scope="col" className={HEAD}>
                {labels.hindi}
              </TableHead>
              <TableHead scope="col" className={HEAD}>
                {labels.telugu}
              </TableHead>
              <TableHead scope="col" className={cn(HEAD, "w-[22%]")}>
                {labels.say}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {words.map((w) => (
              <WordRow key={w.id} word={w} />
            ))}
          </TableBody>
        </Table>
      </div>
      {link ? (
        <Link href={link.href} className="mt-3 inline-flex min-h-11 items-center gap-1.5 font-medium text-teal-strong underline-offset-4 hover:underline" data-print="hide">
          {link.label}
          <ArrowRight aria-hidden="true" className="size-4" />
        </Link>
      ) : null}
    </section>
  );
}
