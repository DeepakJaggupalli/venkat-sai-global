import type { Metadata } from "next";

import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { env } from "@/lib/env";
import { safeReturnTo, sp, type SearchParams } from "@/lib/http";
import { requireOrgMember } from "@/modules/identity/authz";
import { PARTNER_CONDUCT } from "@/modules/partner-trust/conduct";
import { getConductStatus } from "@/modules/partner-trust/queries";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { VERIFY_STAFF_PATH } from "@/modules/staff-check/links";

import { AcceptConductForm } from "./_components/accept-conduct-form";

export const metadata: Metadata = { title: "Code of conduct" };

/**
 * Code of conduct (ops.partner_trust, partner.candidates.submit): the text, the signed-in member's own acceptance of
 * the current version (or the form), and the agency's contacts candidates can check on Verify our staff (only while
 * site.staff_check is on; the contacts only while the public check confirms them). Each member accepts for
 * themselves before their next submission.
 */
export default async function ConductPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireOrgMember("recruitment_partner", "partner.candidates.submit");
  await requireFeature("ops.partner_trust");
  const query = await searchParams;
  const nextParam = safeReturnTo(sp(query, "next"), "");
  const next = nextParam.startsWith("/recruiter/") ? nextParam : null;
  const [status, publicCheckOn] = await Promise.all([getConductStatus(ctx), featureOn("site.staff_check")]);
  const timeZone = ctx.user.timezone ?? env().DEFAULT_TIMEZONE;
  const contacts = status.publicCheck;
  const list = (values: string[]) => (values.length ? values.join(", ") : null);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHeader
        title="Code of conduct"
        description="Candidates trust you because of the Venkat Sai Global name. Every member who submits candidates reads and accepts this code for themselves. When the code changes, you accept the new version before your next submission."
      />

      {status.accepted ? (
        <Callout tone="success" title={`You accepted version ${status.version}`}>
          On <DateText value={status.accepted.acceptedAt} mode="datetime" timeZone={timeZone} />, as {status.accepted.acceptedByName}. Thank you.
        </Callout>
      ) : next ? (
        <Callout tone="warning" title="Accept the code of conduct to continue">
          You can submit candidates once you have accepted the current version below.
        </Callout>
      ) : null}

      <SectionCard title={PARTNER_CONDUCT.title} description={`Version ${PARTNER_CONDUCT.version}`}>
        <div className="space-y-4 text-sm leading-6 text-foreground" data-testid="conduct-text">
          <p>{PARTNER_CONDUCT.intro}</p>
          <ol className="list-decimal space-y-2 pl-5">
            {PARTNER_CONDUCT.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ol>
          <p className="font-medium">{PARTNER_CONDUCT.closing}</p>
        </div>
      </SectionCard>

      {status.accepted ? null : (
        <SectionCard title="Accept the code of conduct">
          <AcceptConductForm version={PARTNER_CONDUCT.version} defaultName={ctx.user.displayName} next={next} />
        </SectionCard>
      )}

      {publicCheckOn ? (
        <SectionCard title="How candidates can check you" description={`Candidates can type a phone number, email or partner ID card number on our public Verify our staff page (${VERIFY_STAFF_PATH}).`}>
          {contacts ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">The page confirms your agency for these contacts only. It shows the name and area below.</p>
              <KeyValueList
                items={[
                  { label: "Name shown", value: contacts.publicName },
                  { label: "Area shown", value: contacts.publicArea },
                  { label: "Phone numbers", value: list(contacts.identifiers.phone) },
                  { label: "Email addresses", value: list(contacts.identifiers.email) },
                  { label: "Partner ID card numbers", value: list(contacts.identifiers.partner_id) },
                ]}
                emptyText="None"
              />
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              The page does not confirm your agency yet. Ask your Venkat Sai Global account manager to add your official phone numbers, emails and partner ID cards, so candidates can check you.
            </p>
          )}
        </SectionCard>
      ) : null}
    </div>
  );
}
