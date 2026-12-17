import type { PlatformPermission } from "@/config/permissions";
import type { CustomFieldForm } from "@/db/schema/form-custom-fields";

/** The list of one form's questions on Settings, Form fields. */
export function formFieldsHref(form: CustomFieldForm): string {
  return `/admin/settings/forms/${form}`;
}

/** Downloading answers follows the records' own permission (CV answers are in the CV submissions download). */
export const FORM_DOWNLOAD_PERMISSION: Record<Exclude<CustomFieldForm, "cv">, PlatformPermission> = {
  requirement: "requirements.view",
  callback: "candidates.manage",
};

/** The Form fields page with one form's tab open. */
export function formFieldsListHref(form: CustomFieldForm): string {
  return `/admin/settings/forms?form=${form}`;
}
