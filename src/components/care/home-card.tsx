import { HeartHandshake } from "lucide-react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";

import { SectionCard } from "@/components/dashboard";
import { getLocale } from "@/i18n/server";
import { logger } from "@/lib/logger";
import { careCheckinForUser, type CareCheckinForUser } from "@/modules/checkins/care";
import { careTranslator } from "@/modules/checkins/i18n";
import { checkinPath } from "@/modules/checkins/labels";
import type { SessionUser } from "@/modules/identity/session";

import { CARE_CONTACTS_ID } from "./labels";

/**
 * People Portal home: "Your arrival check-in" (or month 1, 3, 6) while a care check-in waits for an answer on the
 * Departed CV with the account's verified phone, with "Answer now" (the private check-in page) and a link to the
 * help contacts there. Nothing for minors, while care.portal_card is off, when nothing waits, or on failure. The
 * page renders it for adults only. Kept out of analytics; never shows the employer.
 */
export async function CareCheckinHomeCard({ user }: { user: SessionUser }) {
  let due: CareCheckinForUser | null;
  try {
    due = await careCheckinForUser(user);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Care check-in home card failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
  if (!due) return null;
  const locale = await getLocale();
  const t = careTranslator(locale);
  const href = `${checkinPath(due.code)}?lang=${locale}`;
  return (
    <div id="care-checkin" className="scroll-mt-24" data-testid="talent-care-card" data-analytics-ignore>
      <SectionCard icon={HeartHandshake} title={t(`kind.${due.kind}`)} description={t("home.text")}>
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href={href}
            className="inline-flex min-h-12 items-center justify-center rounded-full bg-foreground px-6 font-semibold text-white hover:bg-[#26262b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            {t("home.answer")}
          </Link>
          <Link href={`${href}#${CARE_CONTACTS_ID}`} className="text-sm font-medium text-teal-strong underline underline-offset-4">
            {t("home.contacts")}
          </Link>
        </div>
      </SectionCard>
    </div>
  );
}
