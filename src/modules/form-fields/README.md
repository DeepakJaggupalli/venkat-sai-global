# form-fields: extra questions on public forms

Staff with `settings.manage` add questions (text, number, choice, date, yes/no; required or optional) to three
public forms: Send your CV (`cv`, /send-cv), Request workers (`requirement`, /employers/request) and Request a call
back (`callback`, /call-back, English, Hindi and Telugu). Table `form_custom_fields`; answers are stored on the
submission itself (`customAnswers` jsonb on cv_submissions, requirement_requests, callback_requests), keyed by the
question key, so they are deleted with the record (DPDP). Admin page: `/admin/settings/forms` (settings.view).

## Switches and settings

- `forms.custom_fields` (master: page, actions), `forms.custom_fields_cv`, `forms.custom_fields_requirement`,
  `forms.custom_fields_callback` (each also needs its form's own switch: parents), `forms.custom_fields_export`
  (answer columns in Excel downloads and the answers download).
- Off: the form shows and reads its standard questions only. Earlier answers stay on each record; the staff answers card
  shows them while `forms.custom_fields` is on.
- `custom_fields.max_per_form` (group "Form fields"): active questions per form; archived ones do not count.

## Rules

- A question's key (made from its English wording) and kind never change; questions are archived, never deleted.
- Questions and options containing passport, aadhaar/aadhar, religion or caste are refused (`BLOCKED_FIELD_WORDS`).
- Answers are shown only to staff (each record's own permission) and in downloads; never to the sender, never in
  notifications.

## Public API

| File | Exports |
|---|---|
| `schemas.ts` (client-safe) | `answerSchemaFor(fields, words)`, `customFieldName(key)` (`cf_<key>`), `CustomFieldView`, `CustomFieldWords`, `CustomFieldsProps`, labels, `CUSTOM_FIELD_SWITCHES`, admin schemas |
| `labels.ts` (client-safe) | `pickLabel`, `pickHelp`, `pickOptionLabel`, `fieldView(row, locale)`, `answerText(field, value)` (English) |
| `queries.ts` | `activeFields(form)`, `allFields(form)`, `getField(id)`, `countActiveFields(form)`, `customAnswersFor(form, refs, by)`, `answeredRecords(form, limit)`, `customAnswerColumns(form, rows, answersOf)`, `answerColumnsByCode(form, rows, codeOf)` |
| `read.ts` | `customFieldsFor(form, locale)` (props for `<CustomFields>`; null when off or none), `checkCustomAnswers(form, formData, locale)` (`{ answers, fieldErrors }`), `readCustomAnswers(form, formData, locale)` (null when off; throws ActionError with `cf_<key>` field errors), `formFieldWords(locale)` |
| `slot.ts` | `customFieldsSlot(form, locale)`: the rendered block for forms that take it as a slot (call-back) |
| `service.ts` | `createField`, `updateField`, `archiveField`, `restoreField`, `moveField` (audit `form_field.*`) |
| `actions.ts` | `createFieldAction`, `updateFieldAction`, `archiveFieldAction`, `restoreFieldAction`, `moveFieldAction` |

Components: `@/components/forms/custom-fields` (`CustomFields`, client: inputs named `cf_<key>`, checked in the browser
before sending, server errors through `errors`) and `@/components/admin/form-fields/custom-answers-card`
(`CustomAnswersCard`, server: the answers on a staff record page).
