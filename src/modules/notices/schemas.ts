/**
 * Notice board input (client-safe). The staff announcement form posts one `notice:json` field while `notices.board`
 * is on: `{ kind, hi?: { title, body, linkLabel }, te?: { … } }`. Field errors come back as `notice.hi.title` etc.
 * No field = the form had no notice fields (switch off): the stored kind and wording are kept.
 */
import { z } from "zod";

import { NOTICE_BODY_MAX, NOTICE_KINDS, NOTICE_LINK_LABEL_MAX, NOTICE_TITLE_MAX, NOTICE_TRANSLATION_LOCALES, type NoticeTranslations } from "@/db/schema/content";
import { f } from "@/lib/validation";

const noticeWordingSchema = z
  .object({
    title: f.optionalText(NOTICE_TITLE_MAX),
    body: f.optionalText(NOTICE_BODY_MAX),
    linkLabel: f.optionalText(NOTICE_LINK_LABEL_MAX),
  })
  .superRefine((v, ctx) => {
    if (!v.title && (v.body || v.linkLabel)) ctx.addIssue({ code: "custom", path: ["title"], message: "Add the title in this language too, or clear this language" });
  });

export const noticeInputSchema = z.object({
  kind: f.enumOf(NOTICE_KINDS, "Choose the type of notice"),
  hi: noticeWordingSchema.optional(),
  te: noticeWordingSchema.optional(),
});
export type NoticeInput = z.output<typeof noticeInputSchema>;

/**
 * The stored wording: a language is kept only with its title; empty fields are left out (they show the English text).
 * A link label is kept only while the notice has a link (the same rule as the English label).
 */
export function toNoticeTranslations(input: NoticeInput, hasLink: boolean): NoticeTranslations {
  const out: NoticeTranslations = {};
  for (const locale of NOTICE_TRANSLATION_LOCALES) {
    const w = input[locale];
    if (!w?.title) continue;
    out[locale] = { title: w.title, ...(w.body ? { body: w.body } : {}), ...(hasLink && w.linkLabel ? { linkLabel: w.linkLabel } : {}) };
  }
  return out;
}
