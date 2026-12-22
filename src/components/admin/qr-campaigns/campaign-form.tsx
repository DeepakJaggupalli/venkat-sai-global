import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import type { SelectOption } from "@/components/shared/types";
import { QR_CAMPAIGN_LANDING_MAX, QR_CAMPAIGN_NAME_MAX, QR_CAMPAIGN_NOTES_MAX, QR_CAMPAIGN_PLACE_MAX, type QrCampaignRow } from "@/db/schema/qr-campaigns";
import { formatMinorPlain, minorUnitsFor } from "@/modules/commercial/money";
import { saveCampaignAction } from "@/modules/qr-campaigns/actions";
import { campaignAdminPath, QR_CAMPAIGN_KIND_OPTIONS } from "@/modules/qr-campaigns/labels";

/**
 * New or edit form of a QR campaign (Server Action saveCampaignAction). The code is optional when creating (made
 * from the name) and read-only once the short link has been opened, so printed QR codes keep working.
 */
export function CampaignForm({ campaign, currencies, codeLocked = false }: { campaign?: QrCampaignRow; currencies: SelectOption[]; codeLocked?: boolean }) {
  const cost = campaign?.costMinor != null && campaign.costCurrency ? formatMinorPlain(campaign.costMinor, minorUnitsFor(campaign.costCurrency)) : null;
  const fields: AdminFieldSpec[] = [
    { name: "name", label: "Name", required: true, defaultValue: campaign?.name ?? null, placeholder: "Anakapalli village posters, March", hint: `Staff only. Up to ${QR_CAMPAIGN_NAME_MAX} characters.` },
    { name: "kind", label: "Where it runs", kind: "select", required: true, options: QR_CAMPAIGN_KIND_OPTIONS, defaultValue: campaign?.kind ?? "village_poster" },
    { name: "place", label: "Place", optional: true, defaultValue: campaign?.place ?? null, hint: `Village, town, newspaper or institute. Up to ${QR_CAMPAIGN_PLACE_MAX} characters.` },
    {
      name: "landingPath",
      label: "Page the link opens",
      defaultValue: campaign?.landingPath ?? "/",
      placeholder: "/send-cv",
      hint: `A page of this website starting with /, such as / (home), /send-cv or /requirements/<name>. Up to ${QR_CAMPAIGN_LANDING_MAX} characters. If that page is switched off, the link opens the home page.`,
    },
    ...(codeLocked
      ? []
      : [
          {
            name: "code",
            label: "Short link code",
            optional: true,
            defaultValue: campaign?.code ?? null,
            placeholder: "anakapalli-poster",
            hint: campaign
              ? "Change it only before printing: it cannot change once the link has been opened."
              : "The end of the short link /q/<code>. Leave blank to make one from the name. Small letters, digits and hyphens.",
          } satisfies AdminFieldSpec,
        ]),
    { name: "startsOn", label: "Starts on", kind: "date", optional: true, defaultValue: campaign?.startsOn ?? null },
    { name: "endsOn", label: "Ends on", kind: "date", optional: true, defaultValue: campaign?.endsOn ?? null },
    { name: "cost", label: "Cost", optional: true, defaultValue: cost, placeholder: "5000", hint: "What the campaign cost, such as a newspaper ad. Used for the cost per CV in this currency only." },
    { name: "costCurrency", label: "Currency of the cost", kind: "search-select", optional: true, allowClear: true, options: currencies, defaultValue: campaign?.costCurrency ?? null },
    { name: "notes", label: "Notes", kind: "textarea", optional: true, rows: 3, defaultValue: campaign?.notes ?? null, hint: `Staff only. Up to ${QR_CAMPAIGN_NOTES_MAX} characters. Do not write names or phone numbers.` },
  ];

  return (
    <ActionForm
      action={saveCampaignAction}
      fields={fields}
      hidden={{ id: campaign?.id }}
      columns={2}
      submitLabel={campaign ? "Save campaign" : "Create campaign"}
      successHref={campaign ? undefined : campaignAdminPath("{id}")}
      testId="qr-campaign-form"
    />
  );
}
