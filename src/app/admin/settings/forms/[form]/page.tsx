import { notFound, redirect } from "next/navigation";

import { isCustomFieldForm } from "@/modules/form-fields/schemas";

import { formFieldsListHref } from "../_components/paths";

/** /admin/settings/forms/<form> opens that form's tab of Settings, Form fields (which checks access). */
export default async function FormFieldsFormPage({ params }: { params: Promise<{ form: string }> }) {
  const { form } = await params;
  if (!isCustomFieldForm(form)) notFound();
  redirect(formFieldsListHref(form));
}
