import "server-only";

import { and, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { files, supportTickets, ticketMessages } from "@/db/schema";
import type { SupportTicketPriority } from "@/db/schema/operations";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { softDeleteFile } from "@/modules/files";

import { notifyBusinessInbox } from "./business-inbox";
import { TICKET_CATEGORY_LABELS, TICKET_PRIORITY_LABELS } from "./constants";
import { loadSlaSettings } from "./internal";
import { staffTicketHref } from "./links";
import { acknowledge, announceNewTicket, insertTicket } from "./support";

/**
 * Fake job, agent or message reports from /verify-staff (src/modules/staff-check) as support tickets in category
 * `fraud_report`: SLA, assignment, replies, escalation and the grievance upgrade work as for every ticket. What is
 * special: the reporter may stay anonymous (no name, email or phone), a guest may attach a screenshot
 * (`ticket_attachment`, metadata `{ source: "fraud_report" }`), and a staff-only note can say who the number used
 * belongs to. Closed reports lose their contact details and screenshots after the retention period
 * (`purgeOldFraudReports`, run daily by staff_check.purge_reports).
 */

export const FRAUD_REPORT_FILE_SOURCE = "fraud_report";

export type FraudReportTicketInput = {
  /** Signed-in reporter (the ticket shows in their support list), otherwise what a guest typed (all optional). */
  requester: { userId: string | null; name: string | null; email: string | null; phone: string | null };
  subject: string;
  message: string;
  priority: SupportTicketPriority;
  locale: string;
  attachmentFileIds: string[];
  /** Staff-only note (never shown to the reporter). */
  staffNote: string | null;
  ipHash: string | null;
  /**
   * The organisation the report is about (a sourcing partner, ops.partner_trust), as relatedType / relatedId: never
   * organizationId, which would put the report in that organisation's own ticket list.
   */
  related?: { type: "organization"; id: string } | null;
};

/**
 * Insert the report ticket in the caller's transaction, then: acknowledge the reporter (account or email only),
 * tell the support team in-app and copy the business inbox.
 */
export async function createFraudReportTicket(input: FraudReportTicketInput, tx: DbOrTx): Promise<{ id: string; code: string }> {
  const sla = await loadSlaSettings();
  const r = input.requester;
  const ticket = await insertTicket(
    tx,
    {
      requesterUserId: r.userId,
      requesterName: r.name,
      requesterEmail: r.email,
      requesterPhone: r.phone,
      portal: "public",
      channel: "web",
      category: "fraud_report",
      priority: input.priority,
      subject: input.subject,
      message: input.message,
      firstMessageBy: { type: "requester", userId: r.userId, name: r.name },
      attachmentFileIds: input.attachmentFileIds,
      locale: input.locale,
      ipHash: input.ipHash,
      relatedType: input.related?.type ?? null,
      relatedId: input.related?.id ?? null,
    },
    sla,
  );
  if (input.staffNote) {
    // Just after the first message, so the thread reads in order (insertTicket stamps the message in JavaScript time).
    await tx.insert(ticketMessages).values({ ticketId: ticket.id, authorType: "system", authorName: "Verify our staff", body: input.staffNote, isInternal: true, createdAt: new Date(ticket.createdAt.getTime() + 1) });
  }
  await audit({
    action: "ticket.created",
    entityType: "support_ticket",
    entityId: ticket.id,
    metadata: { code: ticket.code, category: ticket.category, fraudReport: true, guest: !r.userId, attachments: input.attachmentFileIds.length, staffNote: Boolean(input.staffNote), partnerLinked: Boolean(input.related) },
    actorUserId: r.userId,
    actorType: r.userId ? "user" : "anonymous",
    tx,
  });
  await acknowledge(ticket, tx);
  await announceNewTicket(ticket, tx);
  await notifyBusinessInbox(
    {
      event: "support.ticket_created",
      data: {
        code: ticket.code,
        subject: ticket.subject,
        categoryLabel: TICKET_CATEGORY_LABELS[ticket.category],
        priorityLabel: TICKET_PRIORITY_LABELS[ticket.priority],
        firstResponseDue: ticket.firstResponseDueAt?.toISOString() ?? null,
      },
      link: staffTicketHref(ticket.id),
    },
    tx,
  );
  return { id: ticket.id, code: ticket.code };
}

/** The ticket still has screenshots from the public form that are not deleted yet. */
const hasLiveScreenshots = sql`exists (
  select 1 from ${ticketMessages} m join ${files} f on f.id = any(m.attachment_file_ids)
  where m.ticket_id = ${supportTickets.id} and f.deleted_at is null and f.metadata->>'source' = ${FRAUD_REPORT_FILE_SOURCE}
)`;

/** A fake job report that is resolved or closed, and was so before `before`. */
function doneBefore(before: Date) {
  return and(eq(supportTickets.category, "fraud_report"), inArray(supportTickets.status, ["resolved", "closed"]), lt(sql`coalesce(${supportTickets.closedAt}, ${supportTickets.resolvedAt})`, before));
}

/**
 * Retention of resolved and closed fake job reports (resolved or closed before `before`): clear the reporter's name,
 * email, phone and network hash (ticket and message snapshots) and delete the public form's screenshots. The report
 * itself stays for the fraud record, still linked to a signed-in reporter's account (account erasure handles that).
 * A report that was reopened is open again and kept, also when that happens while this runs: each ticket is locked and
 * checked again before it is cleared (a reopen locks the same row). Idempotent: done reports no longer match.
 */
export async function purgeOldFraudReports(before: Date): Promise<{ tickets: number; files: number }> {
  const due = await db
    .select({ id: supportTickets.id, code: supportTickets.code })
    .from(supportTickets)
    .where(
      and(
        doneBefore(before),
        or(isNotNull(supportTickets.requesterName), isNotNull(supportTickets.requesterEmail), isNotNull(supportTickets.requesterPhone), isNotNull(supportTickets.ipHash), hasLiveScreenshots),
      ),
    )
    .limit(500);

  const summary = { tickets: 0, files: 0 };
  for (const ticket of due) {
    try {
      const removed = await db.transaction(async (tx) => {
        const [still] = await tx
          .select({ id: supportTickets.id })
          .from(supportTickets)
          .where(and(eq(supportTickets.id, ticket.id), doneBefore(before)))
          .for("update")
          .limit(1);
        if (!still) return null;
        await tx.update(supportTickets).set({ requesterName: null, requesterEmail: null, requesterPhone: null, ipHash: null }).where(eq(supportTickets.id, ticket.id));
        await tx.update(ticketMessages).set({ authorName: null }).where(and(eq(ticketMessages.ticketId, ticket.id), eq(ticketMessages.authorType, "requester")));
        const screenshots = await tx
          .select({ id: files.id })
          .from(files)
          .where(
            and(
              isNull(files.deletedAt),
              sql`${files.metadata}->>'source' = ${FRAUD_REPORT_FILE_SOURCE}`,
              sql`${files.id} in (select unnest(${ticketMessages.attachmentFileIds}) from ${ticketMessages} where ${ticketMessages.ticketId} = ${ticket.id})`,
            ),
          );
        let count = 0;
        for (const f of screenshots) {
          if (await softDeleteFile(f.id, { actorUserId: null, reason: "Fake job report retention", tx })) count += 1;
        }
        await audit({ action: "fraud_report.purged", entityType: "support_ticket", entityId: ticket.id, metadata: { code: ticket.code, files: count }, actorType: "system", tx });
        return count;
      });
      if (removed === null) continue;
      summary.tickets += 1;
      summary.files += removed;
    } catch (error) {
      logger.error("Fake job report retention failed for a ticket", { ticketId: ticket.id, error });
    }
  }
  return summary;
}
