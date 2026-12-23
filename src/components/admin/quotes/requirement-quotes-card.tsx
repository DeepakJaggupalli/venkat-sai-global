import Link from "next/link";

import { MoneyText } from "@/components/shared/money-text";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { listRequirementQuotes } from "@/modules/quotes/queries";
import { QUOTE_STATUS_LABELS, QUOTE_STATUS_TONE, QUOTES_ADMIN_PATH, QUOTES_FEATURE, quoteAdminPath } from "@/modules/quotes/rules";
import { featureOff } from "@/modules/settings/feature-gate";

/**
 * "Quotes" card in the sidebar of /admin/requirements/[id], above the simple Quotation card: this requirement's quotes
 * with their status and total, and "New quote". Renders nothing while commercial.quotes is off or without
 * commercial.view (the page is then exactly as before).
 */
export async function RequirementQuotesCard({ ctx, requirement }: { ctx: StaffContext; requirement: { id: string } }) {
  if (!staffCan(ctx, "commercial.view") || (await featureOff(QUOTES_FEATURE))) return null;
  const quotes = await listRequirementQuotes(ctx, requirement.id);
  const canWrite = staffCan(ctx, "commercial.invoices");

  return (
    <SectionCard title="Quotes" description="Formal quotes to the employer: fee per worker, terms and online acceptance.">
      <div className="space-y-4" data-testid="requirement-quotes">
        {quotes.length ? (
          <ul className="divide-y divide-border">
            {quotes.map((q) => (
              <li key={q.id} className="space-y-1 py-2 first:pt-0">
                <Link href={quoteAdminPath(q.id)} className="font-medium text-teal-strong underline underline-offset-4">
                  {q.code}
                </Link>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <MoneyText amountMinor={q.totalMinor} currency={q.currency} />
                  <StatusBadge size="sm" tone={QUOTE_STATUS_TONE[q.shownStatus]} srPrefix="Quote:">
                    {QUOTE_STATUS_LABELS[q.shownStatus]}
                  </StatusBadge>
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No quotes yet.</p>
        )}
        {canWrite ? (
          <Button asChild size="sm" variant="outline" className="w-full">
            <Link href={`${QUOTES_ADMIN_PATH}/new?requirement=${requirement.id}`} data-testid="requirement-new-quote">
              New quote
            </Link>
          </Button>
        ) : null}
      </div>
    </SectionCard>
  );
}
