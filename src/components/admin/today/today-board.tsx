import {
  CalendarClock,
  ChevronRight,
  CircleCheck,
  ClipboardCheck,
  FileCheck,
  HeartHandshake,
  PhoneCall,
  Plane,
  Printer,
  Siren,
  Ticket,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";

import { SectionLink } from "@/components/dashboard";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import type { TodayBlock, TodayBlockKey, TodayBoard as TodayBoardData, TodayItem } from "@/modules/today-board/queries";

const BLOCK_ICONS: Record<TodayBlockKey, LucideIcon> = {
  help: Siren,
  tasks: ClipboardCheck,
  schedule: CalendarClock,
  queue: Ticket,
  callbacks: PhoneCall,
  problems: HeartHandshake,
  documents: FileCheck,
  travel: Plane,
};

/** Chips that mean "act now": they and the block count turn amber while above zero (always with words, never colour only). */
const URGENT_CHIPS: ReadonlySet<string> = new Set(["overdue", "open"]);

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Today board (Command Centre home, switch ops.today_board): one card per block the viewer may see, most urgent
 * first. Each card: title, count in words, count chips that open filtered lists, up to five rows that each open
 * their page, "Open all", and an honest empty or "could not load" state. Server component.
 */
export function TodayBoard({ board }: { board: TodayBoardData }) {
  return (
    <section aria-labelledby="dash-today" data-testid="today-board" className="space-y-3">
      <div className="space-y-1">
        <h2 id="dash-today" className="font-heading text-foreground text-lg font-bold">
          Today
        </h2>
        <p className="text-muted-foreground text-sm text-pretty">Work waiting for you and the office today. Each line opens the page where it is done.</p>
      </div>
      {board.blocks.length ? (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {board.blocks.map((b) => (
            <TodayBlockCard key={b.key} block={b} />
          ))}
        </div>
      ) : (
        <p className="border-border bg-surface-subtle text-muted-foreground rounded-[20px] border border-dashed px-4 py-5 text-sm">
          Nothing on your Today board: your role does not include the lists it shows, or they are switched off in Settings, Modules.
        </p>
      )}
    </section>
  );
}

function TodayBlockCard({ block }: { block: TodayBlock }) {
  const Icon = BLOCK_ICONS[block.key];
  const titleId = `today-${block.key}`;
  const urgent = block.chips.some((c) => URGENT_CHIPS.has(c.key));
  const count = block.count;
  const rows = block.rowTotal ?? count;
  return (
    <section aria-labelledby={titleId} data-testid={titleId} className="border-border shadow-card flex min-w-0 flex-col rounded-[20px] border bg-white">
      <div className="flex items-start gap-3 px-4 pt-4">
        <span aria-hidden="true" className="bg-accent-soft text-accent-text flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[18px]">
          <Icon />
        </span>
        <h3 id={titleId} className="font-heading text-foreground min-w-0 flex-1 pt-1.5 text-base leading-snug font-bold">
          {block.title}
        </h3>
        {count !== null ? (
          <span
            className={cn(
              "inline-flex h-7 shrink-0 items-center rounded-full px-2.5 text-[13px] font-semibold whitespace-nowrap tabular-nums",
              count === 0 ? "bg-surface-subtle text-muted-foreground" : urgent ? "bg-warning-soft text-warning-strong" : "bg-accent-soft text-accent-text",
            )}
          >
            {count} {block.countLabel}
          </span>
        ) : null}
      </div>

      {block.chips.length ? (
        <ul aria-label={`${block.title}: counts`} className="flex flex-wrap gap-x-2 px-4 pt-1">
          {block.chips.map((c) => (
            <li key={c.key}>
              <Link href={c.href} className={cn("group/chip inline-flex min-h-11 items-center rounded-full", FOCUS)}>
                <span
                  className={cn(
                    "inline-flex h-7 items-center rounded-full border px-2.5 text-[13px] font-medium tabular-nums transition-colors group-hover/chip:border-foreground/30",
                    URGENT_CHIPS.has(c.key) ? "border-[color:color-mix(in_oklab,var(--warning),white_55%)] text-warning-strong" : "border-border text-foreground/80",
                  )}
                >
                  {c.count} {c.label}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {block.failed ? (
        <BlockMessage icon={TriangleAlert} tone="warning" title="This list did not load" description="The rest of the page is up to date. Open the list, or refresh to try again." />
      ) : block.items.length === 0 ? (
        <BlockMessage icon={CircleCheck} tone="calm" title={block.empty.title} description={block.empty.description} action={block.empty.action} />
      ) : (
        <ul className="divide-border border-border mt-3 divide-y border-t">
          {block.items.map((item) => (
            <li key={item.id}>
              <TodayRow item={item} />
            </li>
          ))}
        </ul>
      )}

      {block.note ? <p className="text-warning-strong px-4 pt-2 text-xs">{block.note}</p> : null}

      <div className="mt-auto flex items-center justify-between gap-3 px-4 pt-1 pb-1">
        <span className="text-muted-foreground text-xs">{rows !== null && rows > block.items.length && block.items.length > 0 ? `Showing ${block.items.length} of ${rows}` : null}</span>
        <SectionLink link={block.openAll} />
      </div>
    </section>
  );
}

function TodayRow({ item }: { item: TodayItem }) {
  return (
    <div className="flex items-center">
      <Link href={item.href} className={cn("hover:bg-surface-subtle flex min-h-14 min-w-0 flex-1 items-center gap-3 px-4 py-2.5", "focus-visible:outline-ring focus-visible:outline-2 focus-visible:-outline-offset-2")}>
        <span className="min-w-0 flex-1">
          <span className="text-foreground block truncate text-sm leading-snug font-semibold">{item.title}</span>
          {item.meta ? <span className="text-muted-foreground mt-0.5 block truncate text-[13px]">{item.meta}</span> : null}
        </span>
        {item.status ? (
          <StatusBadge tone={item.status.tone} size="sm" className="shrink-0">
            {item.status.label}
          </StatusBadge>
        ) : null}
        <ChevronRight aria-hidden="true" className="text-muted-foreground/60 size-4 shrink-0" />
      </Link>
      {item.extra ? (
        // A PDF from a route handler: a plain link, so it is never prefetched (every print is logged).
        <a
          href={item.extra.href}
          aria-label={item.extra.srLabel}
          className={cn("text-accent-text hover:text-foreground mr-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold", FOCUS)}
        >
          <Printer aria-hidden="true" className="size-4" />
          {item.extra.label}
        </a>
      ) : null}
    </div>
  );
}

function BlockMessage({
  icon: Icon,
  tone,
  title,
  description,
  action,
}: {
  icon: LucideIcon;
  tone: "calm" | "warning";
  title: string;
  description: string;
  action?: { label: string; href: string };
}) {
  return (
    <div className={cn("mx-4 mt-3 flex items-start gap-3 rounded-2xl px-3 py-3", tone === "warning" ? "bg-warning-soft" : "bg-surface-subtle")}>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", tone === "warning" ? "text-warning-strong" : "text-success-strong")} />
      <div className="min-w-0 space-y-0.5">
        <p className="text-foreground text-sm font-semibold">{title}</p>
        <p className="text-muted-foreground text-[13px] text-pretty">{description}</p>
        {action ? (
          <Link href={action.href} className={cn("text-accent-text hover:text-foreground -ml-1 inline-flex min-h-11 items-center rounded-full px-1 text-[13px] font-semibold underline-offset-2 hover:underline", FOCUS)}>
            {action.label}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
