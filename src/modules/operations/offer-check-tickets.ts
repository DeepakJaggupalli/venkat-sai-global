import "server-only";

import { and, eq, inArray, isNotNull, lt, ne, or, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { supportTickets, ticketMessages } from "@/db/schema";
import type { SupportTicketPriority } from "@/db/schema/operations";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";

import { notifyBusinessInbox } from "./business-inbox";
import { TICKET_CATEGORY_LABELS, TICKET_PRIORITY_LABELS } from "./constants";
import { loadSlaSettings } from "./internal";
import { staffTicketHref } from "./links";
import { acknowledge, announceNewTicket, insertTicket } from "./support";

/**
 * Offer letter checks sent from /check-my-offer (src/modules/offer-check) as support tickets in category
 * `offer_check`: SLA, assignment, replies, escalation and the grievance upgrade work as for every ticket. Closed
 * checks lose the worker's contact details and their own text after the keep period (`purgeOldOfferCheckTickets`,
 * run daily by offer_check.purge). Same pattern as fraud-reports.ts.
 */

/** What replaces the worker's own message text after the keep period. */
export const OFFER_CHECK_REMOVED_TEXT = "Removed after the keep period.";

export type OfferCheckTicketInput = {
  /** Signed-in worker (the ticket shows in their support list), otherwise the guest's phone and optional name. */
  requester: { userId: string | null; name: string | null; email: string | null; phone: string | null };
  subject: string;
  message: string;
  priority: SupportTicketPriority;
  locale: string;
  ipHash: string | null;
};

/**
 * Insert the check in the caller's transaction, then: acknowledge the worker (account or email only), tell the
 * support team in-app and copy the business inbox. The audit holds no answers and no phone number.
 */
export async function createOfferCheckTicket(input: OfferCheckTicketInput, tx: DbOrTx): Promise<{ id: string; code: string }> {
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
      category: "offer_check",
      priority: input.priority,
      subject: input.subject,
      message: input.message,
      firstMessageBy: { type: "requester", userId: r.userId, name: r.name },
      locale: input.locale,
      ipHash: input.ipHash,
    },
    sla,
  );
  await audit({
    action: "ticket.created",
    entityType: "support_ticket",
    entityId: ticket.id,
    metadata: { code: ticket.code, category: ticket.category, offerCheck: true, guest: !r.userId, priority: ticket.priority, consent: true },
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

/** An offer check that is resolved or closed, and was so before `before`. */
function doneBefore(before: Date) {
  return and(eq(supportTickets.category, "offer_check"), inArray(supportTickets.status, ["resolved", "closed"]), lt(sql`coalesce(${supportTickets.closedAt}, ${supportTickets.resolvedAt})`, before));
}

/** The worker still has a message on the ticket whose text is not removed yet. */
const hasRequesterText = sql`exists (
  select 1 from ${ticketMessages} m
  where m.ticket_id = ${supportTickets.id} and m.author_type = 'requester' and m.body <> ${OFFER_CHECK_REMOVED_TEXT}
)`;

/**
 * Retention of resolved and closed offer checks (resolved or closed before `before`): clear the worker's name,
 * email, phone and network hash, the author name on their messages, and replace the text of their messages. Staff
 * replies, internal notes, the subject and the code stay. A check that was reopened is open again and kept, also
 * when that happens while this runs: each ticket is locked and checked again before it is cleared. Idempotent, at
 * most 500 tickets per run.
 */
export async function purgeOldOfferCheckTickets(before: Date): Promise<{ tickets: number }> {
  const due = await db
    .select({ id: supportTickets.id, code: supportTickets.code })
    .from(supportTickets)
    .where(
      and(
        doneBefore(before),
        or(isNotNull(supportTickets.requesterName), isNotNull(supportTickets.requesterEmail), isNotNull(supportTickets.requesterPhone), isNotNull(supportTickets.ipHash), hasRequesterText),
      ),
    )
    .limit(500);

  let tickets = 0;
  for (const ticket of due) {
    try {
      const cleared = await db.transaction(async (tx) => {
        const [still] = await tx
          .select({ id: supportTickets.id })
          .from(supportTickets)
          .where(and(eq(supportTickets.id, ticket.id), doneBefore(before)))
          .for("update")
          .limit(1);
        if (!still) return false;
        await tx.update(supportTickets).set({ requesterName: null, requesterEmail: null, requesterPhone: null, ipHash: null }).where(eq(supportTickets.id, ticket.id));
        const messages = await tx
          .update(ticketMessages)
          .set({ authorName: null, body: OFFER_CHECK_REMOVED_TEXT })
          .where(and(eq(ticketMessages.ticketId, ticket.id), eq(ticketMessages.authorType, "requester"), or(ne(ticketMessages.body, OFFER_CHECK_REMOVED_TEXT), isNotNull(ticketMessages.authorName))))
          .returning({ id: ticketMessages.id });
        await audit({ action: "offer_check.purged", entityType: "support_ticket", entityId: ticket.id, metadata: { code: ticket.code, messages: messages.length }, actorType: "system", tx });
        return true;
      });
      if (cleared) tickets += 1;
    } catch (error) {
      logger.error("Offer check retention failed for a ticket", { ticketId: ticket.id, error });
    }
  }
  return { tickets };
}
