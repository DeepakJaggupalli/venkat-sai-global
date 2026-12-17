import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/db";
import { PUBLIC_TEXT_LOCALES, publicTextHistory, publicTextOverrides, users, type PublicTextAction, type PublicTextLocale } from "@/db/schema";

import { codeText, scopeKeys } from "./catalogue";
import { EDITABLE_SCOPES, keySection, type EditableScope } from "./scopes";

/** Reads of /admin/content/text (callers check content.view and the switch). */

export type ScopeSummary = { entry: EditableScope; changed: number; drafts: number };

/** Every editable page with the number of texts changed (live override in any language) and drafts waiting. */
export async function listScopeSummaries(): Promise<ScopeSummary[]> {
  const rows = await db
    .select({
      scope: publicTextOverrides.scope,
      changed: sql<number>`count(distinct ${publicTextOverrides.key}) filter (where ${publicTextOverrides.value} is not null)`.mapWith(Number),
      drafts: sql<number>`count(*) filter (where ${publicTextOverrides.draftValue} is not null)`.mapWith(Number),
    })
    .from(publicTextOverrides)
    .groupBy(publicTextOverrides.scope);
  const byScope = new Map(rows.map((r) => [r.scope, r]));
  return EDITABLE_SCOPES.map((entry) => ({ entry, changed: byScope.get(entry.scope)?.changed ?? 0, drafts: byScope.get(entry.scope)?.drafts ?? 0 }));
}

export type LocaleText = {
  locale: PublicTextLocale;
  /** Code text in this language (null: the page shows the English code text). */
  code: string | null;
  /** Live override (null: the code text shows). */
  live: string | null;
  draft: string | null;
  draftUpdatedAt: Date | null;
  publishedAt: Date | null;
};

export type KeyTexts = { key: string; section: string; changed: boolean; hasDraft: boolean; locales: LocaleText[] };

/** Every key of a page with its code text, live override and draft in English, Hindi and Telugu (catalogue order). */
export async function loadScopeTexts(entry: EditableScope): Promise<KeyTexts[]> {
  const rows = await db
    .select({
      key: publicTextOverrides.key,
      locale: publicTextOverrides.locale,
      value: publicTextOverrides.value,
      draftValue: publicTextOverrides.draftValue,
      draftUpdatedAt: publicTextOverrides.draftUpdatedAt,
      publishedAt: publicTextOverrides.publishedAt,
    })
    .from(publicTextOverrides)
    .where(eq(publicTextOverrides.scope, entry.scope));
  const saved = new Map(rows.map((r) => [`${r.key}\u0000${r.locale}`, r]));
  return scopeKeys(entry).map((key) => {
    const locales = PUBLIC_TEXT_LOCALES.map((locale): LocaleText => {
      const row = saved.get(`${key}\u0000${locale}`);
      return {
        locale,
        code: codeText(entry, key, locale),
        live: row?.value ?? null,
        draft: row?.draftValue ?? null,
        draftUpdatedAt: row?.draftUpdatedAt ?? null,
        publishedAt: row && row.value !== null ? row.publishedAt : null,
      };
    });
    return { key, section: keySection(key), changed: locales.some((l) => l.live !== null), hasDraft: locales.some((l) => l.draft !== null), locales };
  });
}

export type HistoryItem = {
  id: string;
  key: string;
  locale: PublicTextLocale;
  action: PublicTextAction;
  value: string | null;
  previousValue: string | null;
  actorName: string | null;
  createdAt: Date;
};

export const HISTORY_LIMIT = 200;

/** Newest first: the changes of one key (all languages), or of the whole page. */
export async function loadTextHistory(scope: string, key?: string): Promise<HistoryItem[]> {
  const actor = alias(users, "public_text_actor");
  return db
    .select({
      id: publicTextHistory.id,
      key: publicTextOverrides.key,
      locale: publicTextOverrides.locale,
      action: publicTextHistory.action,
      value: publicTextHistory.value,
      previousValue: publicTextHistory.previousValue,
      actorName: actor.displayName,
      createdAt: publicTextHistory.createdAt,
    })
    .from(publicTextHistory)
    .innerJoin(publicTextOverrides, eq(publicTextOverrides.id, publicTextHistory.overrideId))
    .leftJoin(actor, eq(actor.id, publicTextHistory.actorUserId))
    .where(key ? and(eq(publicTextOverrides.scope, scope), eq(publicTextOverrides.key, key)) : eq(publicTextOverrides.scope, scope))
    .orderBy(desc(publicTextHistory.createdAt))
    .limit(HISTORY_LIMIT);
}
