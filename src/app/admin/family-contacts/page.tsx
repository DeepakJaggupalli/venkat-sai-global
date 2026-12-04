import { MessageCircle, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionButton } from "@/components/admin/action-button";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { LOCALE_LABELS } from "@/i18n/config";
import { sp, type SearchParams } from "@/lib/http";
import { requireStaff } from "@/modules/identity/authz";
import { staffFamilyT } from "@/modules/family-contacts/i18n";
import { countFamilyMessagesByStatus, listFamilyMessages, type FamilyMessageItem, type FamilyQueueTab } from "@/modules/family-contacts/queries";
import { FAMILY_QUEUE_PATH } from "@/modules/family-contacts/rules";
import { syncFamilyMessagesQuietly } from "@/modules/family-contacts/service";
import { featureOff } from "@/modules/settings/feature-gate";

import { markFamilyMessageDoneAction } from "./actions";

export const metadata: Metadata = { title: "Family contacts" };

const TABS: { key: FamilyQueueTab; label: string }[] = [
  { key: "to_send", label: "To send" },
  { key: "sent", label: "Sent" },
];

/**
 * Messages for the families of workers abroad: a welcome when a contact is added, and one after each safe check-in.
 * WhatsApp messages (and SMS ones while automatic SMS is off) wait under To send: one click opens WhatsApp with the
 * text in the family's language and their private link, and moves the message to Sent. While a switch is off the
 * list stays readable but nothing can be sent.
 */
export default async function FamilyContactsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  await syncFamilyMessagesQuietly();
  const params = await searchParams;
  const tab = TABS.find((t) => t.key === sp(params, "tab")) ?? TABS[0]!;
  const [counts, items, off] = await Promise.all([countFamilyMessagesByStatus(), listFamilyMessages(ctx, tab.key), featureOff("ops.worker_checkins", "ops.family_contacts")]);
  const en = staffFamilyT();

  /** Why a message cannot be sent (again), shown instead of the buttons. */
  const blocked = (m: FamilyMessageItem) =>
    m.contact.messagesStoppedAt ? (
      <>
        Stopped by the family on <DateText value={m.contact.messagesStoppedAt} />
      </>
    ) : m.kind === "checkin_safe" && !m.checkinStillSafe ? (
      "The worker's latest check-in no longer says they are safe."
    ) : null;

  const row = (m: FamilyMessageItem) => {
    const reason = blocked(m);
    return (
      <li key={m.id} className="space-y-3 p-4" data-testid="family-message-row">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-navy">
              {m.contact.name} ({en(`relation.${m.contact.relation}`)}) · family of {m.cv.name}
            </p>
            <p className="text-sm text-muted-foreground">
              <span dir="ltr">{m.contact.phoneMasked}</span> · {LOCALE_LABELS[m.contact.language].english} · prefers {en(`channel.${m.contact.channel}`)} ·{" "}
              <Link href={`/admin/cv-submissions/${m.cv.id}`} className="underline underline-offset-4">
                {m.cv.code}
              </Link>
            </p>
            {m.sentAt ? (
              <p className="text-sm text-muted-foreground">
                {m.route === "sms_auto" ? "Sent automatically by SMS" : "Sent"} <DateText value={m.sentAt} mode="datetime" />
                {m.sentByName ? ` by ${m.sentByName}` : ""}
              </p>
            ) : null}
          </div>
          <StatusBadge size="sm" tone={m.kind === "welcome" ? "info" : "success"}>
            {m.kind === "welcome" ? (
              "Welcome message"
            ) : (
              <>
                Safe check-in{m.checkinAnsweredAt ? <> on <DateText value={m.checkinAnsweredAt} /></> : null}
              </>
            )}
          </StatusBadge>
        </div>
        {off ? null : reason ? (
          <p className="text-sm text-muted-foreground" data-testid="family-message-blocked">
            {reason}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button asChild size="sm" variant={m.status === "to_send" ? "default" : "outline"}>
              <a href={`${FAMILY_QUEUE_PATH}/messages/${m.id}/whatsapp`} target="_blank" rel="noopener noreferrer" data-testid="send-family-message">
                <MessageCircle aria-hidden="true" />
                {m.status === "to_send" ? "Send on WhatsApp" : "Send again"}
              </a>
            </Button>
            {m.status === "to_send" ? (
              <ActionButton action={markFamilyMessageDoneAction.bind(null, { id: m.id })} testId="family-message-done">
                Done another way
              </ActionButton>
            ) : null}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="ops.family_contacts" />
      <FeatureOffNotice feature="ops.worker_checkins" />
      <PageHeader
        title="Family contacts"
        description="Workers at the Visa, Ticket or Departed stage can name up to two family members. Each gets a welcome message with a private page, then a short message every time the worker checks in safely. Press Send on WhatsApp: WhatsApp opens with the text in the family's language. SMS goes out automatically when SMS is switched on."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Family contacts" }]}
      />
      <nav aria-label="Family messages" className="-mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-2">
          {TABS.map((t) => (
            <li key={t.key}>
              <a
                href={`${FAMILY_QUEUE_PATH}?tab=${t.key}`}
                aria-current={tab.key === t.key ? "page" : undefined}
                className="flex min-w-32 flex-col rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40 aria-[current=page]:border-teal aria-[current=page]:bg-teal-soft"
              >
                <span className="text-xs font-medium text-muted-foreground">{t.label}</span>
                <span className="font-heading text-xl font-semibold text-foreground">{counts[t.key]}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>
      {items.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="family-message-list">
          {items.map(row)}
        </ul>
      ) : (
        <EmptyState
          icon={<Users />}
          title={tab.key === "to_send" ? "Nothing to send" : "Nothing sent yet"}
          description="Messages appear when a family contact is added on a CV, on a check-in page or in the People Portal, and after each safe check-in."
        />
      )}
    </div>
  );
}
