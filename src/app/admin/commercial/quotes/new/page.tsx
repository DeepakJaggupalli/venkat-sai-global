import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { QuoteForm } from "@/components/admin/quotes/quote-form";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { humanize } from "@/lib/format";
import type { SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { getRequirementForQuote, listRequirementsForNewQuote, officeToday, quoteConfig } from "@/modules/quotes/queries";
import { addDaysIso, QUOTES_ADMIN_PATH, QUOTES_FEATURE } from "@/modules/quotes/rules";
import { requireFeature } from "@/modules/settings/feature-gate";
import { currencyOptions } from "@/modules/taxonomy/queries";

import { COMMERCIAL_CRUMB } from "../../_lib/nav";

export const metadata: Metadata = { title: "New quote" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const crumbs = (last: string) => [COMMERCIAL_CRUMB, { label: "Quotes", href: QUOTES_ADMIN_PATH }, { label: last }];

/**
 * /admin/commercial/quotes/new?requirement=<id>: a draft quote for a requirement, with one line per trade (workers from
 * the requirement, fee to fill in), the requirement's contact and the standard terms. Without a requirement: pick one.
 */
export default async function NewQuotePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const staff = await requireStaff(["commercial.view", "commercial.invoices"]);
  await requireFeature(QUOTES_FEATURE);
  const sp = await searchParams;
  const requirementId = typeof sp.requirement === "string" ? sp.requirement : null;

  if (!requirementId) {
    const open = await listRequirementsForNewQuote(staff);
    return (
      <div className="space-y-6">
        <PageHeader title="New quote" description="A quote is always for a requirement. Choose the requirement." breadcrumbs={crumbs("New quote")} />
        <SectionCard title="Open requirements" description="Newest first.">
          {open.length ? (
            <ul className="divide-y divide-border">
              {open.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0">
                  <span className="min-w-0">
                    <span className="block font-medium text-foreground">
                      {r.code}: {r.title}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {r.organizationName ?? "No organisation"} · {humanize(r.status)}
                    </span>
                  </span>
                  <Link href={`${QUOTES_ADMIN_PATH}/new?requirement=${r.id}`} className="font-medium text-teal-strong underline underline-offset-4">
                    Write a quote<span className="sr-only"> for {r.code}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState title="No open requirements" description="Quotes are written for a workforce requirement. Add or approve one first." size="sm" variant="plain" />
          )}
        </SectionCard>
      </div>
    );
  }

  if (!UUID.test(requirementId)) notFound();
  const [requirement, config, currencies] = await Promise.all([getRequirementForQuote(staff, requirementId), quoteConfig(), currencyOptions()]);
  if (!requirement) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="New quote"
        description={`For ${requirement.code}: ${requirement.title}${requirement.organizationName ? ` (${requirement.organizationName})` : ""}. It is saved as a draft; the employer sees it only after you send it.`}
        breadcrumbs={crumbs("New quote")}
      />
      <SectionCard>
        <QuoteForm
          requirementId={requirement.id}
          currencies={currencies}
          defaults={{
            title: `Recruitment services: ${requirement.title}`.slice(0, 160),
            currency: requirement.quotedFeeCurrency,
            validUntil: addDaysIso(officeToday(), config.validDays),
            paymentTermsDays: null,
            advancePercent: null,
            replacementDays: null,
            recipientName: requirement.contactName,
            recipientEmail: requirement.contactEmail,
            terms: config.standardTerms || null,
            taxNote: null,
            internalNote: null,
            lines: requirement.lines.length
              ? requirement.lines.map((l) => ({ key: l.id, kind: "per_worker" as const, label: `${l.roleTitle}: service fee`.slice(0, 160), workers: String(l.positions), unitAmount: "", requirementLineId: l.id }))
              : [{ key: "line-1", kind: "per_worker" as const, label: "Service fee", workers: "", unitAmount: "", requirementLineId: null }],
          }}
        />
      </SectionCard>
    </div>
  );
}
