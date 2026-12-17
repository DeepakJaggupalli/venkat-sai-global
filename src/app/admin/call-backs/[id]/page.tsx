import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { CALLBACK_TAB_TONE, CallbackDue } from "@/components/admin/callbacks/callbacks-list";
import { CallbackWork } from "@/components/admin/callbacks/callback-work";
import { DateText } from "@/components/shared/date-text";
import { MaskedValue } from "@/components/shared/masked-value";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { CustomAnswersCard } from "@/components/admin/form-fields/custom-answers-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { revealCallbackPhoneAction } from "@/modules/callbacks/actions";
import { getCallbackDetail } from "@/modules/callbacks/queries";
import {
  CALLBACK_ADMIN_PATH,
  CALLBACK_LANGUAGE_LABELS,
  CALLBACK_OUTCOME_LABELS,
  CALLBACK_PERMISSION,
  CALLBACK_TAB_LABELS,
  CALLBACK_TIME_ZONE,
  CALLBACK_TOPIC_LABELS,
  CALLBACK_WINDOW_LABELS,
  queueTab,
} from "@/modules/callbacks/rules";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Call-back request" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FORM_LANGUAGES: Record<string, string> = { en: "English", hi: "Hindi", te: "Telugu" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_minmax(0,1fr)]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  );
}

/** One call-back request: the number (masked until a logged reveal), what the person asked for, and the work on it. */
export default async function CallBackPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("site.callbacks");
  const ctx = await requireStaff(CALLBACK_PERMISSION);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const detail = await getCallbackDetail(ctx, id);
  if (!detail) notFound();
  const now = new Date();
  const tab = queueTab(detail, now);
  const canReveal = staffCan(ctx, "candidates.view_contact");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`${detail.code} · ${CALLBACK_TOPIC_LABELS[detail.topic]}`}
        title={detail.name}
        status={<StatusBadge tone={CALLBACK_TAB_TONE[tab]}>{CALLBACK_TAB_LABELS[tab]}</StatusBadge>}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Call-backs", href: CALLBACK_ADMIN_PATH }, { label: detail.code }]}
        meta={detail.status === "open" ? <span className="text-sm text-muted-foreground">{detail.assignedToMe ? "Assigned to you" : detail.assigneeName ? `Assigned to ${detail.assigneeName}` : "Not assigned"}</span> : null}
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 space-y-6">
          <SectionCard title="Request">
            <dl className="space-y-3">
              <Row label="Mobile number">
                {canReveal ? (
                  <MaskedValue masked={detail.phoneMasked} label="mobile number" kind="phone" onReveal={revealCallbackPhoneAction.bind(null, { id: detail.id })} />
                ) : (
                  <>
                    {detail.phoneMasked} <span className="text-muted-foreground">(seeing the number needs the contact details permission)</span>
                  </>
                )}
              </Row>
              <Row label="About">{CALLBACK_TOPIC_LABELS[detail.topic]}</Row>
              <Row label="Speak">{CALLBACK_LANGUAGE_LABELS[detail.language]}</Row>
              <Row label="Best time">{CALLBACK_WINDOW_LABELS[detail.timeWindow]}, India time</Row>
              <Row label={detail.status === "open" ? "Next call" : "Closed"}>
                <CallbackDue item={detail} now={now} />
                {detail.closedByName ? ` by ${detail.closedByName}` : ""}
              </Row>
              <Row label="Calls logged">
                {detail.attempts ? (
                  <>
                    {detail.attempts}. Last: {detail.lastOutcome ? CALLBACK_OUTCOME_LABELS[detail.lastOutcome] : "not recorded"}
                    {detail.lastCalledAt ? (
                      <>
                        {" "}
                        on <DateText value={detail.lastCalledAt} mode="datetime" timeZone={CALLBACK_TIME_ZONE} />
                      </>
                    ) : null}
                    {detail.lastCalledByName ? ` by ${detail.lastCalledByName}` : ""}
                  </>
                ) : (
                  "Nobody has called yet"
                )}
              </Row>
              {detail.staffNote ? <Row label="Team note">{detail.staffNote}</Row> : null}
              <Row label="Received">
                <DateText value={detail.createdAt} mode="datetime" timeZone={CALLBACK_TIME_ZONE} /> (India time)
              </Row>
              <Row label="Sent from">{detail.sourcePage ?? "The call-back page"}</Row>
              <Row label="Form language">{(detail.locale && FORM_LANGUAGES[detail.locale]) ?? "Not recorded"}</Row>
              <Row label="Consent">Agreed to one call about this request (privacy notice {detail.privacyNoticeVersion ?? "version not recorded"})</Row>
            </dl>
          </SectionCard>
        </div>
        <aside className="space-y-6" aria-label="Work on this request">
          <CustomAnswersCard form="callback" recordId={detail.id} />
          <CallbackWork detail={detail} canSeeLeads={staffCan(ctx, "leads.manage")} />
        </aside>
      </div>
    </div>
  );
}
