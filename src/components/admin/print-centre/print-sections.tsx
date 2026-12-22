import { CalendarDays, ChartLine, FileText, GraduationCap, Image as ImageIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { formatDate } from "@/lib/format";
import { BOOKING_KIND_LABELS } from "@/modules/bookings/schemas";
import { formatClock } from "@/modules/bookings/rules";
import type { PrintCentreData, PrintCentreSection, RowSet } from "@/modules/print-centre/queries";
import { availableFor, itemsOfKind, PRINT_ROWS_MAX, type PrintFilters, type PrintItem, type PrintSectionKey, type PrintSingleContext } from "@/modules/print-centre/registry";

import { PaperLinks } from "./paper-links";
import { PrintRowsTable } from "./print-rows-table";

const SECTION_ICONS: Record<PrintSectionKey, ReactNode> = {
  day_papers: <CalendarDays aria-hidden="true" className="size-5" />,
  training_papers: <GraduationCap aria-hidden="true" className="size-5" />,
  posters: <ImageIcon aria-hidden="true" className="size-5" />,
  letters: <FileText aria-hidden="true" className="size-5" />,
  reports: <ChartLine aria-hidden="true" className="size-5" />,
};

/** A calendar day ("17 Dec 2026"), never shifted by a time zone. */
const day = (value: string) => formatDate(value, { timeZone: "UTC" });

function CappedNote({ set }: { set: RowSet<unknown> | null }) {
  if (!set?.capped) return null;
  return (
    <Callout tone="info" title={`Showing the first ${PRINT_ROWS_MAX}`} className="mx-4 sm:mx-5">
      Choose fewer dates or search for a code or title to see the rest.
    </Callout>
  );
}

/** One-off papers of a section (posters for the office, links to the pages where other papers are made). */
function SinglePapers({ items, context, filters }: { items: readonly PrintItem[]; context: PrintSingleContext; filters: PrintFilters }) {
  const singles = availableFor(itemsOfKind(items, "single"), context);
  if (!singles.length) return null;
  return (
    <ul className="grid gap-3 border-t border-border px-4 py-4 sm:px-5">
      {singles.map((item) => (
        <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <PaperLinks items={[item]} row={context} filters={filters} />
          <p className="text-sm text-muted-foreground">{item.description}</p>
        </li>
      ))}
    </ul>
  );
}

/** What each paper of a section is (the buttons stay short). */
function PaperGuide({ items }: { items: readonly PrintItem[] }) {
  const listed = items.filter((i) => i.kind !== "single");
  if (!listed.length) return null;
  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-2 font-medium sm:min-h-0">What each paper is</summary>
      <dl className="mt-2 grid gap-2">
        {listed.map((item) => (
          <div key={item.id}>
            <dt className="font-medium">{item.label}</dt>
            <dd className="text-muted-foreground">{item.description}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function SectionBody({ section, data, filters }: { section: PrintCentreSection; data: PrintCentreData; filters: PrintFilters }) {
  const { items } = section;
  switch (section.section.key) {
    case "day_papers":
      return data.slots ? (
        <>
          <CappedNote set={data.slots} />
          <PrintRowsTable
            caption="Test, training and interview dates"
            rows={data.slots.rows}
            items={itemsOfKind(items, "per_slot")}
            filters={filters}
            facts={(r) => ({
              id: r.id,
              name: r.code,
              when: `${day(r.date)}, ${formatClock(r.startTime)}`,
              code: r.code,
              title: r.title,
              detail: `${BOOKING_KIND_LABELS[r.kind]} · ${r.booked} booked${r.cancelled ? " · Cancelled" : ""}`,
            })}
            nothingYet="Nothing to print yet."
            empty={{ title: "No dates in this range", description: "Trade test, training and interview dates in the chosen dates appear here." }}
          />
        </>
      ) : null;
    case "training_papers":
      return data.batches ? (
        <>
          <CappedNote set={data.batches} />
          <PrintRowsTable
            caption="Training batches"
            rows={data.batches.rows}
            items={itemsOfKind(items, "per_batch")}
            filters={filters}
            whenHeader="Dates"
            facts={(r) => ({
              id: r.id,
              name: r.code,
              when: r.endsOn ? `${day(r.startsOn)} to ${day(r.endsOn)}` : `From ${day(r.startsOn)}`,
              code: r.code,
              title: r.title,
              detail: r.courseTitle,
            })}
            nothingYet="Nothing to print yet."
            empty={{ title: "No batches in this range", description: "Batches with class days in the chosen dates appear here (cancelled batches are left out)." }}
          />
        </>
      ) : null;
    case "posters":
      return (
        <>
          {data.queueDays ? (
            <>
              <CappedNote set={data.queueDays} />
              <PrintRowsTable
                caption="Open token queues"
                rows={data.queueDays.rows}
                items={itemsOfKind(items, "per_queue_day")}
                filters={filters}
                facts={(r) => ({ id: r.id, name: `${r.title ?? "Token queue"}, ${day(r.date)}`, when: day(r.date), code: null, title: r.title ?? "Token queue", detail: r.venue })}
                showCode={false}
                nothingYet="The door QR is off. Turn it on at the desk to print the poster."
                empty={{ title: "No open token queues in this range", description: "Open queues of the chosen dates appear here." }}
              />
            </>
          ) : null}
          {data.posters ? (
            <>
              <CappedNote set={data.posters} />
              <PrintRowsTable
                caption="Live requirement posters"
                rows={data.posters.rows}
                items={itemsOfKind(items, "per_poster")}
                filters={filters}
                whenHeader="Published"
                facts={(r) => ({ id: r.id, name: r.title, when: r.publishedOn ? day(r.publishedOn) : "—", code: r.slug, title: r.title })}
                nothingYet="Nothing to print yet."
                empty={{ title: "No live requirement posters", description: "Published requirement posters appear here." }}
              />
            </>
          ) : null}
        </>
      );
    case "letters":
      return data.documentKinds ? (
        <PrintRowsTable
          caption="Approved certificates and letters"
          rows={data.documentKinds}
          items={itemsOfKind(items, "per_document_kind")}
          filters={filters}
          whenHeader="Approved"
          showCode={false}
          facts={(r) => ({ id: r.kind, name: r.label, when: String(r.approved), code: null, title: r.label })}
          nothingYet="Nothing approved to print."
          empty={{ title: "No documents", description: "Approved certificates and letters appear here." }}
        />
      ) : null;
    case "reports":
      return data.periods ? (
        <PrintRowsTable
          caption="Owner report periods"
          rows={data.periods}
          items={itemsOfKind(items, "per_period")}
          filters={filters}
          whenHeader="Period"
          showCode={false}
          facts={(r) => ({
            id: `${r.period}-${r.start}`,
            name: r.label,
            when: r.period === "week" ? "Week" : "Month",
            code: null,
            title: r.label,
            detail: r.soFar ? "So far: the period is not over yet." : undefined,
          })}
          nothingYet="Nothing to print yet."
          empty={{ title: "No reports for these dates", description: "Reports cover weeks and months up to today. Choose dates in the past." }}
        />
      ) : null;
  }
}

/** One card per section: its rows and papers, the one-off papers and what each paper is. */
export function PrintSectionCard({ section, data, filters }: { section: PrintCentreSection; data: PrintCentreData; filters: PrintFilters }) {
  // A section of one-off papers only (for example just the Google review poster) can have nothing to print yet.
  const onlySingles = section.items.every((i) => i.kind === "single");
  const nothing = onlySingles && !availableFor(itemsOfKind(section.items, "single"), data.singles).length;
  return (
    <SectionCard
      id={`print-${section.section.key}`}
      title={section.section.title}
      description={section.section.description}
      icon={SECTION_ICONS[section.section.key]}
      flush
      footer={<PaperGuide items={section.items} />}
    >
      <div className="grid gap-3">
        <SectionBody section={section} data={data} filters={filters} />
      </div>
      {nothing ? (
        <EmptyState title="Nothing to print yet" description="The papers of this section appear here once there is something to print (for example a saved Google review link)." size="sm" variant="plain" />
      ) : null}
      <SinglePapers items={section.items} context={data.singles} filters={filters} />
    </SectionCard>
  );
}
