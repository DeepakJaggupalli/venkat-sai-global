import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { Button } from "@/components/ui/button";
import type { SalaryCheckItem } from "@/modules/salary-checks/queries";
import { monthLabel, SALARY_CHECKS_PATH } from "@/modules/salary-checks/rules";

/** Why a row offers no "Send on WhatsApp" button. */
export const SEND_BLOCKED_TEXT = {
  no_contact: "Staff who can see contact details send this.",
  switched_off: "Paused while salary checks are switched off.",
} as const;
export type SendBlocked = keyof typeof SEND_BLOCKED_TEXT;

/**
 * One month waiting for an answer (To send and Sent tabs). "Send on WhatsApp" opens the logged route, which reveals
 * the number, marks the month sent and opens WhatsApp with the private link; it needs candidates.view_contact and
 * both switches on (the route and the worker's link are not found while switched off). The number stays masked here.
 */
export function SalarySendRow({ item, blocked }: { item: SalaryCheckItem; blocked: SendBlocked | null }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 p-4" data-testid="salary-send-row">
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-navy">
          {item.name} · {item.trade}
        </p>
        <p className="text-sm text-muted-foreground">
          {[item.employer ?? "Employer not recorded", item.country, item.phoneMasked].filter(Boolean).join(" · ")} ·{" "}
          <Link href={`/admin/cv-submissions/${item.cvSubmissionId}`} className="underline underline-offset-4">
            {item.cvCode}
          </Link>
        </p>
        <p className="text-sm text-foreground">
          Salary for {monthLabel(item.month)}
          {item.sentAt ? (
            <>
              {" "}
              · sent <DateText value={item.sentAt} mode="datetime" />
            </>
          ) : null}
        </p>
      </div>
      {blocked ? (
        <p className="max-w-60 text-sm text-muted-foreground">{SEND_BLOCKED_TEXT[blocked]}</p>
      ) : (
        <Button asChild size="sm" variant={item.sentAt ? "outline" : "default"}>
          <a href={`${SALARY_CHECKS_PATH}/${item.id}/whatsapp`} target="_blank" rel="noopener noreferrer">
            <MessageCircle aria-hidden="true" />
            {item.sentAt ? "Send again" : "Send on WhatsApp"}
            <span className="sr-only"> to {item.name} (opens WhatsApp)</span>
          </a>
        </Button>
      )}
    </li>
  );
}
