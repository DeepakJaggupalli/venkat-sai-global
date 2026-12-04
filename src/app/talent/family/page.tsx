import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { FamilyContactForm } from "@/components/family/family-contact-form";
import { FamilyContactList } from "@/components/family/family-contact-list";
import { familyFormLabels, familyFormOptions, removeFamilyContactLabels } from "@/components/family/labels";
import { RemoveFamilyContactButton } from "@/components/family/remove-family-contact-button";
import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { findTravellingCvs, linkedCvIds, listOwnFamilyContacts } from "@/modules/family-contacts/queries";
import { MAX_FAMILY_CONTACTS } from "@/modules/family-contacts/rules";
import { featureOff } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";
import { addMyFamilyContactAction, removeMyFamilyContactAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-family");
  return { title: t("page.title") };
}

/**
 * People Portal "Family contacts": a worker whose CV (found through the account's verified phone number) is at Visa,
 * Ticket or Departed names up to two family members. Reached from the dashboard card; no menu item, so job seekers'
 * menus stay unchanged. Adults only. Contacts on every CV linked by that number are listed with Remove, whatever the
 * CV's stage; while a switch is off the page only offers that (withdrawing consent always works) and is not found
 * for workers with nothing stored.
 */
export default async function TalentFamilyPage() {
  const off = await featureOff("ops.worker_checkins", "ops.family_contacts");
  const { user, gate } = await requireOnboardedCandidate();
  const verified = Boolean(user.phone && user.phoneVerifiedAt);
  const contacts = gate.minor || !verified ? [] : await listOwnFamilyContacts(await linkedCvIds(user));
  if (off && !contacts.length) notFound();
  const [t, locale] = await Promise.all([getT("worker-family"), getLocale()]);
  const header = <PageHeader title={t("page.title")} description={t("page.description")} />;

  if (gate.minor) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="info">{t("page.minor")}</Callout>
      </div>
    );
  }
  if (!verified) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="info" action={{ label: t("page.verifyPhoneLink"), href: "/account#contact" }}>
          <span data-testid="family-verify-phone">{t("page.verifyPhone")}</span>
        </Callout>
      </div>
    );
  }

  const [newest] = off ? [] : await findTravellingCvs(user);
  const canAdd = newest ? contacts.filter((c) => c.cvSubmissionId === newest.id).length < MAX_FAMILY_CONTACTS : false;
  const date = (d: Date) => formatDate(d, { timeZone: user.timezone ?? env().DEFAULT_TIMEZONE, locale: intlLocale(locale) });

  return (
    <div className="space-y-6">
      {header}
      <section aria-labelledby="family-list-title" className="max-w-3xl space-y-3">
        <h2 id="family-list-title" className="font-heading text-lg font-semibold text-foreground">
          {t("list.title")}
        </h2>
        <FamilyContactList
          testId="my-family-contacts"
          emptyText={t("list.empty")}
          items={contacts.map((c) => ({
            id: c.id,
            name: c.name,
            relation: t(`relation.${c.relation}`),
            // The worker typed these numbers: shown in full on their own page.
            phone: c.phone,
            meta: [t("list.messagesBy", { channel: t(`channel.${c.channel}`) }), t("list.messagesIn", { language: t(`language.${c.language}`) }), t("list.addedOn", { date: date(c.createdAt) })],
            note: c.messagesStoppedAt ? t("list.stopped", { date: date(c.messagesStoppedAt) }) : null,
            actions: <RemoveFamilyContactButton action={removeMyFamilyContactAction.bind(null, { id: c.id })} labels={removeFamilyContactLabels(t, c.name)} testId="remove-family-contact" />,
          }))}
        />
      </section>
      {off ? (
        <Callout tone="info" className="max-w-3xl">
          <span data-testid="family-switched-off">{t("list.offNote")}</span>
        </Callout>
      ) : !newest ? (
        <Callout tone="info" className="max-w-3xl" action={{ label: t("page.statusLink"), href: "/status" }}>
          <span data-testid="family-not-travelling">{t("page.notTravelling")}</span>
        </Callout>
      ) : (
        <section aria-labelledby="family-form-title" className="max-w-3xl space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-6">
          <h2 id="family-form-title" className="font-heading text-lg font-semibold text-foreground">
            {t("form.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("page.forCv", { code: newest.code })}</p>
          {canAdd ? (
            <FamilyContactForm action={addMyFamilyContactAction} labels={familyFormLabels(t)} options={familyFormOptions(t)} defaultLanguage={locale} testId="my-family-form" />
          ) : (
            <p className="text-sm text-foreground">{t("list.full")}</p>
          )}
        </section>
      )}
    </div>
  );
}
