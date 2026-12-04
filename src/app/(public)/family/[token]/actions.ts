"use server";

import { revalidatePath } from "next/cache";

import { intlLocale } from "@/components/jobs/labels";
import { ok } from "@/lib/actions";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { getRequestMeta } from "@/lib/request";
import { familyFormAction } from "@/modules/family-contacts/form-action";
import { familyLocale } from "@/modules/family-contacts/i18n";
import { familyMessagesSwitchSchema, familyReportSchema } from "@/modules/family-contacts/schemas";
import { assertFamilyOn, openFamilyReport, setFamilyMessagesStopped } from "@/modules/family-contacts/service";

/**
 * The family page's two buttons. No account: the signed link (sent in a hidden field) is the permission, limited to
 * its one contact. Answers in the page language (?lang or the contact's language), which the form sends along.
 */
const pageLocale = (raw: Record<string, unknown>) => familyLocale(raw.lang);

export const reportCannotReachAction = familyFormAction(
  familyReportSchema,
  async ({ token, lang, message }, t) => {
    await assertFamilyOn();
    const meta = await getRequestMeta();
    const result = await openFamilyReport(token, { message, locale: lang }, { ipHash: meta.ipHash });
    if (result.alreadyReportedAt) {
      const date = formatDate(result.alreadyReportedAt, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(lang) });
      return ok({ already: true }, t("family.report.already", { date }));
    }
    return ok({ already: false }, t("family.report.done"));
  },
  pageLocale,
);

export const setFamilyMessagesAction = familyFormAction(
  familyMessagesSwitchSchema,
  async ({ token, stop }) => {
    await assertFamilyOn();
    const meta = await getRequestMeta();
    const result = await setFamilyMessagesStopped(token, stop, { ipHash: meta.ipHash });
    revalidatePath("/family/[token]", "page");
    return ok(result);
  },
  pageLocale,
);
