import { MessageCircle, Phone } from "lucide-react";
import Link from "next/link";

import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { whatsappHref } from "@/config/contact";
import { isLocale, LOCALE_LABELS } from "@/i18n/config";
import { humanize, maskPhone } from "@/lib/format";
import { HELP_KIND_LABELS } from "@/modules/help-requests/labels";
import type { HelpRequestDetail } from "@/modules/help-requests/queries";

import { LastCheckin } from "./last-checkin";

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/** Who the worker is, how to reach them now, what they wrote and their latest check-in (staff only). */
export function RequestPanel({ detail, canSeeFamilyPhone }: { detail: HelpRequestDetail; canSeeFamilyPhone: boolean }) {
  const { request: r, worker, account, employer, family } = detail;
  const name = worker?.name ?? account?.name ?? null;
  const firstName = name?.trim().split(/\s+/)[0];
  const whatsapp = r.whatsappPhone ?? r.contactPhone;
  const language = r.locale && isLocale(r.locale) ? LOCALE_LABELS[r.locale].english : null;
  const message = `Hello${firstName ? ` ${firstName}` : ""}, this is Venkat Sai Global. We received your help request ${r.code}. We are here to help you.`;

  return (
    <>
      <SectionCard title="Contact the worker" description="Call first. If the call does not go through, send a WhatsApp message.">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <a href={`tel:${r.contactPhone}`} data-testid="help-call">
                <Phone aria-hidden="true" />
                Call {r.contactPhone}
              </a>
            </Button>
            <Button asChild variant="outline">
              <a href={whatsappHref(message, whatsapp)} target="_blank" rel="noopener noreferrer">
                <MessageCircle aria-hidden="true" />
                WhatsApp {whatsapp}
                <span className="sr-only"> (opens WhatsApp)</span>
              </a>
            </Button>
          </div>
          <KeyValueList
            columns={2}
            dense
            items={[
              { label: "Number to call", value: r.contactPhone },
              { label: "WhatsApp", value: r.whatsappPhone ?? "Same number" },
              {
                label: "Number on the CV",
                value: !worker ? null : worker.phone === r.contactPhone ? "Same number" : <a className={LINK} href={`tel:${worker.phone}`}>{worker.phone}</a>,
              },
              { label: "Language of the page used", value: language },
            ]}
          />
        </div>
      </SectionCard>

      {family ? (
        <SectionCard title="Reported by the family" description="A family member pressed We cannot reach them on their private page.">
          <KeyValueList
            columns={2}
            dense
            items={[
              { label: "Name", value: family.name },
              { label: "Relation", value: humanize(family.relation) },
              { label: "Language", value: isLocale(family.language) ? LOCALE_LABELS[family.language].english : family.language },
              {
                label: "Phone",
                value: canSeeFamilyPhone ? (
                  <a className={LINK} href={whatsappHref(undefined, family.phone)} target="_blank" rel="noopener noreferrer">
                    WhatsApp {family.phone}
                    <span className="sr-only"> (opens WhatsApp)</span>
                  </a>
                ) : (
                  maskPhone(family.phone)
                ),
              },
            ]}
          />
        </SectionCard>
      ) : null}

      <SectionCard title="What happened">
        <div className="space-y-4">
          <p className="font-medium text-foreground">Problem: {HELP_KIND_LABELS[r.kind]}</p>
          {r.message ? (
            <p className="rounded-lg bg-danger-soft p-3 text-sm whitespace-pre-line text-foreground" data-testid="help-message">
              {r.message}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No message. Later presses and their messages are in the timeline.</p>
          )}
        </div>
      </SectionCard>

      <SectionCard title="Worker">
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "Name", value: name },
            { label: "Trade", value: worker?.trade },
            { label: "CV", value: worker ? <Link className={LINK} href={`/admin/cv-submissions/${worker.id}`}>{worker.code}</Link> : "Not linked (People Portal account without a CV)" },
            { label: "Employer", value: employer ? <Link className={LINK} href={`/admin/organizations/${employer.id}`}>{employer.name}</Link> : null },
            { label: "Country", value: detail.countryName },
            { label: "Travelled on", value: worker?.travelledAt ? <DateText value={worker.travelledAt} /> : null },
            { label: "People Portal account", value: account ? [account.name, account.email].filter(Boolean).join(" · ") : null },
            { label: "Latest check-in", value: detail.lastCheckin ? <LastCheckin checkin={detail.lastCheckin} /> : "No check-in yet", fullWidth: true },
          ]}
        />
      </SectionCard>
    </>
  );
}
