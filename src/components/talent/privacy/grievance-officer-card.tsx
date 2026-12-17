import { Mail, MapPin, Phone, UserRound } from "lucide-react";

import { telHref } from "@/config/contact";
import type { CollectionData } from "@/modules/content/collections";

export type GrievanceOfficer = NonNullable<CollectionData<"site_settings">>["grievanceOfficer"] | null | undefined;

export type GrievanceOfficerLabels = {
  title: string;
  /** Shown while the officer's details are not published in site settings. */
  notPublished: string;
  name: string;
  email: string;
  phone: string;
  address: string;
};

/**
 * The grievance officer published in site settings (CMS), for the People Portal privacy page. Labels come from the
 * server (worker-privacy). Honest "not published yet" state: never a placeholder name or number.
 */
export function GrievanceOfficerCard({ officer, labels }: { officer: GrievanceOfficer; labels: GrievanceOfficerLabels }) {
  const hasOfficer = Boolean(officer?.name || officer?.email || officer?.phone);
  return (
    <section aria-labelledby="talent-grievance-officer" className="rounded-lg border p-4" data-testid="talent-grievance-officer">
      <h3 id="talent-grievance-officer" className="flex items-center gap-2 text-sm font-semibold">
        <UserRound aria-hidden="true" className="size-4 text-muted-foreground" />
        {labels.title}
      </h3>
      {hasOfficer && officer ? (
        <dl className="mt-3 space-y-2 text-sm">
          {officer.name ? (
            <div>
              <dt className="sr-only">{labels.name}</dt>
              <dd className="font-medium">{officer.name}</dd>
              {officer.designation ? <dd className="text-muted-foreground">{officer.designation}</dd> : null}
            </div>
          ) : null}
          {officer.email ? (
            <div>
              <dt className="sr-only">{labels.email}</dt>
              <dd className="flex items-start gap-2">
                <Mail aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <a href={`mailto:${officer.email}`} className="font-medium break-all text-teal-strong underline-offset-4 hover:underline">
                  {officer.email}
                </a>
              </dd>
            </div>
          ) : null}
          {officer.phone ? (
            <div>
              <dt className="sr-only">{labels.phone}</dt>
              <dd className="flex items-start gap-2">
                <Phone aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <a href={telHref(officer.phone.replace(/[^\d+]/g, ""))} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                  {officer.phone}
                </a>
              </dd>
            </div>
          ) : null}
          {officer.address ? (
            <div>
              <dt className="sr-only">{labels.address}</dt>
              <dd className="flex items-start gap-2">
                <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <span className="whitespace-pre-line">{officer.address}</span>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">{labels.notPublished}</p>
      )}
    </section>
  );
}
