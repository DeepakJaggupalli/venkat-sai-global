import "server-only";

import type { NoticeKind, NoticeTranslations } from "@/db/schema/content";
import { isFeatureEnabled } from "@/modules/settings";

import { toNoticeTranslations, type NoticeInput } from "./schemas";

/**
 * The notice columns a staff save writes (called by saveAnnouncement): kind and Hindi / Telugu wording, only while
 * `notices.board` is on and the form carried the notice fields. Otherwise nothing, so the stored values are kept.
 */
export async function noticeColumns(input: { notice?: NoticeInput; linkUrl?: string }): Promise<{ kind?: NoticeKind; translations?: NoticeTranslations }> {
  if (!input.notice || !(await isFeatureEnabled("notices.board"))) return {};
  return { kind: input.notice.kind, translations: toNoticeTranslations(input.notice, Boolean(input.linkUrl)) };
}
