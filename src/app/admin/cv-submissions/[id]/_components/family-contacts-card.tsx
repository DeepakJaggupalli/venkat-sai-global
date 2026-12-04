import { MessageCircle } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { FamilyContactForm } from "@/components/family/family-contact-form";
import { FamilyContactList } from "@/components/family/family-contact-list";
import { familyFormLabels, familyFormOptions } from "@/components/family/labels";
import { DateText } from "@/components/shared/date-text";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { LOCALE_LABELS } from "@/i18n/config";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { staffFamilyT } from "@/modules/family-contacts/i18n";
import { getFamilyCard, type FamilyCardContact } from "@/modules/family-contacts/queries";
import { FAMILY_CONSENT_SOURCE_LABELS, FAMILY_QUEUE_PATH, MAX_FAMILY_CONTACTS } from "@/modules/family-contacts/rules";
import { featureOff } from "@/modules/settings/feature-gate";

import { addFamilyContactForCvAction, removeFamilyContactAction } from "@/app/admin/family-contacts/actions";

/**
 * "Family contacts (n/2)" on the CV page: who gets the safe check-in messages, the consent on record, the welcome
 * message, Remove, and the staff add form (staff read the consent wording to the worker and tick the box only when
 * the worker agrees). Numbers in full only with candidates.view_contact (each one logged). Checks its own switches
 * and permissions. While a switch is off, contacts already stored are still listed with Remove only: a worker can
 * always withdraw consent.
 */
export async function FamilyContactsCard({ cvSubmissionId }: { cvSubmissionId: string }) {
  const off = await featureOff("ops.worker_checkins", "ops.family_contacts");
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, "candidates.view")) return null;
  const card = await getFamilyCard(ctx, cvSubmissionId);
  if (!card || (off && !card.contacts.length)) return null;
  const canManage = staffCan(ctx, "candidates.manage");
  const en = staffFamilyT();

  const welcomeButton = (c: FamilyCardContact) => {
    if (off || !canManage || c.messagesStoppedAt || !c.welcome || c.welcome.status === "cancelled") return null;
    const first = c.welcome.status === "to_send";
    return (
      <Button asChild size="sm" variant={first ? "default" : "outline"} className="min-h-11 md:min-h-8">
        <a href={`${FAMILY_QUEUE_PATH}/messages/${c.welcome.id}/whatsapp`} target="_blank" rel="noopener noreferrer" data-testid="family-welcome-whatsapp">
          <MessageCircle aria-hidden="true" />
          {first ? "Send welcome on WhatsApp" : "Send the private link again"}
        </a>
      </Button>
    );
  };

  return (
    <SectionCard
      title={`Family contacts (${card.contacts.length}/${MAX_FAMILY_CONTACTS})`}
      description="Up to two family members get a short message when the worker checks in safely, and a private page where they can tell us if they cannot reach the worker."
    >
      <div className="space-y-4" data-testid="cv-family-contacts">
        <FamilyContactList
          items={card.contacts.map((c) => ({
            id: c.id,
            name: c.name,
            relation: en(`relation.${c.relation}`),
            phone: c.phone,
            meta: [
              `${en(`channel.${c.channel}`)}, ${LOCALE_LABELS[c.language].english}`,
              <span key="consent">
                Consent given <DateText value={c.consentedAt} /> {FAMILY_CONSENT_SOURCE_LABELS[c.consentSource]}
                {c.addedByName && c.consentSource === "staff" ? ` (recorded by ${c.addedByName})` : ""}, wording of {c.consentVersion}
              </span>,
            ],
            note: c.messagesStoppedAt ? (
              <>
                Stopped by the family on <DateText value={c.messagesStoppedAt} />
              </>
            ) : null,
            actions: (
              <>
                {welcomeButton(c)}
                {canManage ? (
                  <ActionButton
                    action={removeFamilyContactAction.bind(null, { id: c.id })}
                    confirm={{ title: `Remove ${c.name}?`, description: "Their messages stop and their private page stops working. Do this when the worker asks.", destructive: true, confirmLabel: "Remove" }}
                    testId="cv-remove-family-contact"
                  >
                    Remove
                  </ActionButton>
                ) : null}
              </>
            ),
          }))}
        />
        {off ? (
          <p className="text-sm text-muted-foreground">Family contacts are switched off. You can still remove a contact when the worker asks.</p>
        ) : !card.travelling ? (
          <p className="text-sm text-muted-foreground">Available from the Visa stage.</p>
        ) : !card.canAdd ? (
          <p className="text-sm text-muted-foreground">Two family contacts added, the most allowed. Remove one to add someone else.</p>
        ) : canManage ? (
          <FamilyContactForm
            action={addFamilyContactForCvAction}
            hidden={{ cvSubmissionId: card.cvSubmissionId }}
            labels={familyFormLabels(en)}
            consentText={`Read this to the worker and tick the box only if they agree: "${en("form.consent")}"`}
            options={familyFormOptions(en)}
            variant="staff"
            testId="cv-family-form"
          />
        ) : null}
      </div>
    </SectionCard>
  );
}
