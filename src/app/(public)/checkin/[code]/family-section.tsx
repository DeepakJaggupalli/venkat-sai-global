import { Users } from "lucide-react";

import { FamilyContactForm } from "@/components/family/family-contact-form";
import { FamilyContactList } from "@/components/family/family-contact-list";
import { familyFormLabels, familyFormOptions, removeFamilyContactLabels } from "@/components/family/labels";
import { RemoveFamilyContactButton } from "@/components/family/remove-family-contact-button";
import { intlLocale } from "@/components/jobs/labels";
import type { Locale } from "@/i18n/config";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { familyT } from "@/modules/family-contacts/i18n";
import { getCheckinFamily } from "@/modules/family-contacts/queries";
import { MAX_FAMILY_CONTACTS } from "@/modules/family-contacts/rules";
import { featureOff } from "@/modules/settings/feature-gate";

import { addFamilyContactFromCheckinAction, removeFamilyContactFromCheckinAction } from "./family-actions";

/**
 * "Your family" below the check-in questions: the worker names up to two family members who get a short message when
 * they check in safely. Numbers are masked (anyone holding the link sees this section). In the language of the
 * check-in page, so the consent wording is readable; the forms send that language so answers use it too. While a
 * switch is off, contacts already stored are still listed with Remove only (withdrawing consent always works).
 */
export async function CheckinFamilySection({ code, locale }: { code: string; locale: Locale }) {
  const off = await featureOff("ops.worker_checkins", "ops.family_contacts");
  const ref = { code: code.toUpperCase(), lang: locale };
  const family = await getCheckinFamily(ref.code);
  if (!family || (off && !family.contacts.length) || (!family.canAdd && !family.contacts.length)) return null;
  const t = familyT(locale);
  const date = (d: Date) => formatDate(d, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(locale) });

  return (
    <section lang={locale} aria-labelledby="checkin-family-title" className="space-y-4 rounded-3xl border border-border bg-white p-5 sm:p-6" data-testid="checkin-family">
      <div className="space-y-1">
        <h2 id="checkin-family-title" className="flex items-center gap-2 font-heading text-xl font-semibold text-foreground">
          <Users aria-hidden="true" className="size-5 text-teal-strong" />
          {t("checkin.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t(off ? "list.offNote" : "checkin.text")}</p>
      </div>
      <FamilyContactList
        testId="checkin-family-list"
        items={family.contacts.map((c) => ({
          id: c.id,
          name: c.name,
          relation: t(`relation.${c.relation}`),
          phone: c.phoneMasked,
          meta: [t("list.messagesBy", { channel: t(`channel.${c.channel}`) }), t("list.messagesIn", { language: t(`language.${c.language}`) })],
          note: c.messagesStoppedAt ? t("list.stopped", { date: date(c.messagesStoppedAt) }) : null,
          actions: <RemoveFamilyContactButton action={removeFamilyContactFromCheckinAction.bind(null, { ...ref, id: c.id })} labels={removeFamilyContactLabels(t, c.name)} testId="remove-family-contact" />,
        }))}
      />
      {off ? null : family.canAdd ? (
        <div className="space-y-3 border-t border-border pt-4">
          <h3 className="font-semibold text-foreground">{t("form.title")}</h3>
          <FamilyContactForm action={addFamilyContactFromCheckinAction} hidden={ref} labels={familyFormLabels(t)} options={familyFormOptions(t)} defaultLanguage={locale} testId="checkin-family-form" />
        </div>
      ) : family.contacts.length >= MAX_FAMILY_CONTACTS ? (
        <p className="text-sm text-muted-foreground">{t("list.full")}</p>
      ) : null}
    </section>
  );
}
