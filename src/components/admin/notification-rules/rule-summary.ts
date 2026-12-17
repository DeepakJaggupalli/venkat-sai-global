import { CHANNEL_LABELS } from "@/modules/notifications/catalog";
import type { EventRuleView, RuleChannel } from "@/modules/notifications/rules-service";

const SHORT: Record<RuleChannel, string> = { ...CHANNEL_LABELS, push: "Phone push" };
const ORDER: readonly RuleChannel[] = ["in_app", "email", "sms", "whatsapp", "push"];

/**
 * Short facts of an event's rule for its row ("Email off", "SMS on", "2 roles", "Sent at night"). Empty = the
 * standard settings. Only the parts whose switch is on are described.
 */
export function ruleSummary(rule: EventRuleView, roleNames: ReadonlyMap<string, string>, opts: { quiet: boolean; push: boolean }): string[] {
  const out: string[] = [];
  for (const channel of ORDER) {
    if (channel === "push" && (!opts.push || !rule.pushEvent)) continue;
    const choice = rule.choices[channel];
    if (choice !== "default") out.push(`${SHORT[channel]} ${choice}`);
  }
  if (rule.staffRoleKeys.length) {
    const names = rule.staffRoleKeys.map((k) => roleNames.get(k) ?? k);
    out.push(names.length > 2 ? `${names.length} roles` : `Only ${names.join(" and ")}`);
  }
  if (opts.quiet && !rule.mandatory && !rule.respectQuietHours) out.push("Sent in quiet hours");
  return out;
}
