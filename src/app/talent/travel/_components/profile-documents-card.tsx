import { FolderOpen } from "lucide-react";

import { ActionLink } from "@/components/shared/action-link";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import type { CandidateVerificationStatus } from "@/db/schema/candidates";
import type { TFunction } from "@/i18n/server";
import type { TravelProfileDocument } from "@/modules/travel-documents/types";

const VERIFICATION_TONE: Record<CandidateVerificationStatus, Tone> = { verified: "success", pending: "info", unverified: "neutral", rejected: "danger" };

/**
 * The travel-related documents on the worker's own profile (passport, photo, certificates, experience letters, police
 * clearance, medical, visa): type, verification state and expiry, with a link to manage them on the profile. Expiry
 * reminders stay on the home documents card.
 */
export function ProfileDocumentsCard({
  documents,
  today,
  t,
  tProfile,
  formatIsoDate,
}: {
  documents: TravelProfileDocument[];
  today: string;
  /** worker-travel */
  t: TFunction;
  /** talent-profile (document type and verification words). */
  tProfile: TFunction;
  formatIsoDate: (iso: string) => string;
}) {
  return (
    <SectionCard
      icon={<FolderOpen aria-hidden="true" />}
      title={t("profile.title")}
      description={t("profile.text")}
    >
      <div className="space-y-3" data-testid="travel-profile-documents">
        {documents.length ? (
          <ul className="divide-y rounded-lg border text-sm">
            {documents.map((d) => (
              <li key={d.id} className="space-y-1 px-3 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-foreground">
                    {tProfile(`enum.documentType.${d.type}`)}
                    {d.title ? <span className="font-normal text-muted-foreground"> · {d.title}</span> : null}
                  </span>
                  <StatusBadge tone={VERIFICATION_TONE[d.status]} size="sm">
                    {tProfile(`verification.${d.status}`)}
                  </StatusBadge>
                </div>
                {d.expiresOn ? (
                  <p className={d.expiresOn < today ? "text-xs font-medium text-danger-strong" : "text-xs text-muted-foreground"}>
                    {t(d.expiresOn < today ? "profile.expired" : "profile.expires", { date: formatIsoDate(d.expiresOn) })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">{t("profile.empty")}</p>
        )}
        <p className="text-xs text-muted-foreground">{t("profile.extra")}</p>
        {/* In the body, not the header: in the narrow side column a header button squeezes the title to one word a line. */}
        <ActionLink label={t("profile.manage")} href="/talent/profile#documents" variant="outline" size="sm" />
      </div>
    </SectionCard>
  );
}
