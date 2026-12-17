import "server-only";

import { createElement, type ReactElement } from "react";

import { CustomFields } from "@/components/forms/custom-fields";
import type { CustomFieldForm } from "@/db/schema/form-custom-fields";
import { DEFAULT_LOCALE } from "@/i18n/config";

import { customFieldsFor } from "./read";

/**
 * The questions block ready to place in a form that takes it as a slot (the call-back form), or null while switched
 * off or when the form has no questions. Kept apart from read.ts so route handlers and actions never load the block.
 */
export async function customFieldsSlot(form: CustomFieldForm, locale: string = DEFAULT_LOCALE): Promise<ReactElement | null> {
  const props = await customFieldsFor(form, locale);
  return props ? createElement(CustomFields, props) : null;
}
