/**
 * Worker-facing wording of the travel checklist (pure; the caller passes a translator for the worker-travel
 * namespace). Standard checklist items are translated by template key; items staff added by hand keep the staff's
 * words. Client components get the results as props.
 */
import type { DocumentKindOption, DocumentUploaderLabels } from "@/components/documents/document-uploader";
import type { CvSubmissionDocumentKind } from "@/db/schema/cv-submissions";
import type { EmigrationClearanceStatus, MobilisationMedicalStatus, MobilisationResponsibleParty, MobilisationStatus, MobilisationVisaStatus } from "@/db/schema/recruitment";
import type { TFunction } from "@/i18n/server";
import { CV_DOCUMENT_KIND_HINTS, CV_DOCUMENT_KIND_VALUES } from "@/modules/operations/cv-submission-schemas";

import { isTravelItemKey } from "./rules";

type ItemText = { key: string | null; item: string; description: string | null };

/** Name of a checklist item in the worker's language (staff's own words for an item added by hand). */
export function travelItemName(t: TFunction, item: Pick<ItemText, "key" | "item">): string {
  return isTravelItemKey(item.key) ? t(`item.${item.key}.name`) : item.item;
}

/** Short explanation of a checklist item (staff's own words, or none, for an item added by hand). */
export function travelItemText(t: TFunction, item: Pick<ItemText, "key" | "description">): string | null {
  return isTravelItemKey(item.key) ? t(`item.${item.key}.text`) : item.description;
}

export function partyLabel(t: TFunction, party: MobilisationResponsibleParty): string {
  return t(`party.${party}`);
}

export function mobilisationStatusLabel(t: TFunction, status: MobilisationStatus): string {
  return t(`status.${status}`);
}

export function visaStatusLabel(t: TFunction, status: MobilisationVisaStatus): string {
  return t(`visa.${status}`);
}

export function medicalStatusLabel(t: TFunction, status: MobilisationMedicalStatus): string {
  return t(`medical.${status}`);
}

export function emigrationStatusLabel(t: TFunction, status: EmigrationClearanceStatus): string {
  return t(`emigration.${status}`);
}

export function cvKindName(t: TFunction, kind: CvSubmissionDocumentKind): string {
  return t(`cvDoc.${kind}.name`);
}

/** Uploader choices in the worker's language; `first` (e.g. the kinds still needed) come first, the rest keep their order. */
export function cvKindOptions(t: TFunction, opts: { first?: readonly CvSubmissionDocumentKind[] } = {}): DocumentKindOption[] {
  const first = opts.first ?? [];
  const ordered = [...first, ...CV_DOCUMENT_KIND_VALUES.filter((k) => !first.includes(k))];
  return ordered.map((kind) => ({ value: kind, label: cvKindName(t, kind), hint: kind in CV_DOCUMENT_KIND_HINTS ? t(`cvDoc.${kind}.hint`) : undefined }));
}

/** DocumentUploader text in the worker's language (placeholders are filled by the uploader). */
export function uploaderLabels(t: TFunction): DocumentUploaderLabels {
  return {
    kind: t("upload.kind"),
    file: t("upload.file"),
    hint: t("upload.hint"),
    submit: t("upload.submit"),
    busy: t("upload.busy"),
    chooseFile: t("upload.chooseFile"),
    tooLargePhoto: t("upload.tooLargePhoto"),
    tooLarge: t("upload.tooLarge"),
    failed: t("upload.failed"),
    offline: t("upload.offline"),
    uploaded: t("upload.uploaded"),
    expired: t("upload.expired"),
  };
}
