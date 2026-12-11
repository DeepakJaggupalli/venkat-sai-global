import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { BulkRequestForm } from "@/components/admin/document-requests/bulk-request-form";
import { NewPersonRequestForm } from "@/components/admin/document-requests/request-form";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { isUuid } from "@/app/admin/pipeline/_shared/server";
import { sp, type SearchParams } from "@/lib/http";
import { getBulkSource, getPersonToAsk } from "@/modules/document-requests/queries";
import { ADMIN_PATH } from "@/modules/document-requests/rules";
import type { Subject } from "@/modules/document-requests/schemas";
import { requireStaff } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Ask for documents" };

const BLOCKED: Record<"minor" | "closed", string> = {
  minor: "This person is under 18. Document requests are only for adults applying for jobs abroad.",
  closed: "This profile has been closed, so the person cannot be asked for documents.",
};

/**
 * /admin/document-requests/new: ask one person (?cv=<id> or ?candidate=<id>; candidates.manage), the target of
 * newRequestHref() for other pages, or the people on a requirement's employer shortlists (?requirement=<id>
 * [&shortlist=<id>]; also requirements.view). Unknown or malformed ids: 404.
 */
export default async function NewDocumentRequestsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await searchParams;
  const cv = sp(query, "cv");
  const candidate = sp(query, "candidate");
  if (cv !== undefined) return <PersonRequestPage kind="cv" id={cv} />;
  if (candidate !== undefined) return <PersonRequestPage kind="candidate" id={candidate} />;
  return <BulkRequestPage requirementId={sp(query, "requirement")} shortlist={sp(query, "shortlist")} />;
}

async function PersonRequestPage({ kind, id }: { kind: Subject["kind"]; id: string }) {
  await requireFeature("ops.document_requests");
  const ctx = await requireStaff(["candidates.view", "candidates.manage"]);
  if (!isUuid(id)) notFound();
  const person = await getPersonToAsk(ctx, { kind, id: id.toLowerCase() });
  if (!person) notFound();
  const who = person.ref ? `${person.name} (CV ${person.ref})` : `${person.name} (People Portal profile)`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ask for documents"
        description={`For ${who}. The person gets one private link (no account needed) in the language you choose. After saving, send it on WhatsApp from the request page.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Document requests", href: ADMIN_PATH }, { label: person.name, href: person.href }, { label: "Ask for documents" }]}
      />
      {person.blocked ? (
        <Callout tone="warning" action={{ label: "Open the person's page", href: person.href }}>
          <span data-testid="drq-new-blocked">{BLOCKED[person.blocked]}</span>
        </Callout>
      ) : (
        <SectionCard>
          <NewPersonRequestForm subject={person.subject} openCode={person.openCode} />
        </SectionCard>
      )}
    </div>
  );
}

async function BulkRequestPage({ requirementId, shortlist }: { requirementId: string | undefined; shortlist: string | undefined }) {
  await requireFeature("ops.document_requests", "ops.employer_shortlists");
  const ctx = await requireStaff(["requirements.view", "candidates.view", "candidates.manage"]);
  if (!isUuid(requirementId)) notFound();
  const source = await getBulkSource(ctx, requirementId.toLowerCase());
  if (!source) notFound();
  const shortlistId = isUuid(shortlist) && source.shortlists.some((s) => s.id === shortlist.toLowerCase()) ? shortlist.toLowerCase() : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ask shortlisted people for documents"
        description={`${source.requirement.code} ${source.requirement.title}. Each person gets their own private link; send the links from the queue that opens next.`}
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Document requests", href: ADMIN_PATH },
          { label: source.requirement.code, href: `/admin/requirements/${source.requirement.id}` },
          { label: "Ask for documents" },
        ]}
      />
      {source.shortlists.length ? (
        <SectionCard>
          <BulkRequestForm source={source} shortlistId={shortlistId} />
        </SectionCard>
      ) : (
        <Callout tone="info" action={{ label: "Open the requirement", href: `/admin/requirements/${source.requirement.id}` }}>
          This requirement has no employer shortlists yet. Build one on the requirement page first.
        </Callout>
      )}
    </div>
  );
}
