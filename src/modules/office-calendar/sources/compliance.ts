import "server-only";

import { and, asc, eq, gte, isNull, lte } from "drizzle-orm";

import { db } from "@/db";
import { complianceItems, users } from "@/db/schema";
import { COMPLIANCE_KIND_LABELS } from "@/modules/compliance/labels";

import { itemHref } from "../rules";
import type { SourceQuery, SourceResult } from "../types";
import { capped, todayOf } from "./shared";

/**
 * Open company compliance dates (ops.compliance_calendar_dates; settings.view, the compliance page's rule). Never
 * selected: references, amounts, links, notes or files. The calendar link says only the kind.
 */
export async function loadComplianceItems(q: SourceQuery): Promise<SourceResult> {
  const found = await db
    .select({ id: complianceItems.id, kind: complianceItems.kind, title: complianceItems.title, dueOn: complianceItems.dueOn, owner: users.displayName })
    .from(complianceItems)
    .leftJoin(users, eq(users.id, complianceItems.ownerUserId))
    .where(and(isNull(complianceItems.deletedAt), eq(complianceItems.status, "open"), gte(complianceItems.dueOn, q.from), lte(complianceItems.dueOn, q.to)))
    .orderBy(asc(complianceItems.dueOn), asc(complianceItems.id))
    .limit(q.limit + 1);
  const { rows, truncated } = capped(found, q.limit);
  const today = todayOf(q);
  return {
    truncated,
    items: rows.map((r) => ({
      key: `compliance_item:${r.id}`,
      source: "compliance_item" as const,
      type: "follow_up" as const,
      id: r.id,
      href: itemHref("compliance_item", {}),
      title: `Compliance: ${r.title}`,
      feedTitle: `Compliance: ${COMPLIANCE_KIND_LABELS[r.kind]}`,
      detail: r.owner ? `${COMPLIANCE_KIND_LABELS[r.kind]}, in charge: ${r.owner}` : COMPLIANCE_KIND_LABELS[r.kind],
      location: null,
      allDay: true,
      date: r.dueOn,
      start: null,
      end: null,
      ownTimeZone: null,
      status: r.dueOn < today ? { label: "Overdue", tone: "danger" as const } : { label: "Due", tone: "warning" as const },
    })),
  };
}
