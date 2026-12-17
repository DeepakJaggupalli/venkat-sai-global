import { Callout } from "@/components/shared/callout";
import { BLOCKED_FIELD_WORDS } from "@/modules/form-fields/schemas";

/** What a public form must never ask (shown wherever questions are written). */
export function SensitiveQuestionsNote() {
  return (
    <Callout tone="warning" title="Never ask for fees or sensitive details">
      Candidates never pay us, so no question may ask about fees or payments. Do not ask for passport or Aadhaar numbers, or
      about health, religion or caste. Questions and options with the words {BLOCKED_FIELD_WORDS.map((w) => `"${w}"`).join(", ")} are
      refused. Answers are personal data: ask only what the office needs.
    </Callout>
  );
}
