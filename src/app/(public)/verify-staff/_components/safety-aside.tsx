import { BadgeCheck, Mail, Phone, ShieldCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { WhatsAppIcon, type ResolvedContact } from "@/components/public/contact-links";
import { mailtoHref, telHref, whatsappHref } from "@/config/contact";
import type { Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";

const LINK = "inline-flex min-h-11 items-center gap-2 font-medium text-foreground underline underline-offset-4 hover:no-underline";

/**
 * The safety side panel of /verify-staff: our promise and the main warning signs (the /safe-recruitment strings,
 * reused from public-safety, never copied), the official website address, and the office numbers and emails as
 * the rest of the public site shows them.
 */
export function SafetyAside({ t, tSafety, locale, contact, domain }: { t: TFunction; tSafety: TFunction; locale: Locale; contact: ResolvedContact; domain: string | null }) {
  const promises = (["free", "noTestFee", "noCourseCondition"] as const).map((key) => tSafety(`promise.${key}`));
  if (domain) promises.push(tSafety("promise.domain", { domain }));
  const signs = (["fee", "pressure", "passport", "visitVisa", "unregistered"] as const).map((key) => tSafety(`signs.${key}`));

  return (
    <aside className="space-y-6" aria-label={t("safety.title")}>
      <section aria-labelledby="safety-title" className="space-y-4 rounded-2xl border border-border bg-card p-5">
        <h2 id="safety-title" className="flex items-center gap-2 font-heading text-lg font-semibold text-foreground">
          <ShieldCheck aria-hidden="true" className="size-5 text-teal-strong" />
          {t("safety.title")}
        </h2>
        <p className="text-sm leading-6 text-foreground">{t("safety.number")}</p>
        <p className="text-sm leading-6 text-foreground">{t("safety.callBack")}</p>
        <h3 className="font-semibold text-foreground">{tSafety("promise.title")}</h3>
        <ul className="space-y-2 text-sm leading-6">
          {promises.map((text) => (
            <li key={text} className="flex gap-2">
              <BadgeCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success-strong" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <h3 className="font-semibold text-foreground">{tSafety("signs.title")}</h3>
        <ul className="space-y-2 text-sm leading-6">
          {signs.map((text) => (
            <li key={text} className="flex gap-2 rounded-lg bg-warning-soft/60 p-2.5">
              <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warning-strong" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <Link href={`/safe-recruitment?lang=${locale}`} hrefLang={locale} className="inline-block text-sm font-semibold text-teal-strong underline underline-offset-4 hover:no-underline">
          {t("safety.more")}
        </Link>
      </section>

      <section id="office-numbers" aria-labelledby="office-title" className="scroll-mt-24 space-y-3 rounded-2xl border border-border bg-card p-5" data-testid="office-numbers">
        <h2 id="office-title" className="font-heading text-lg font-semibold text-foreground">
          {t("office.title")}
        </h2>
        <p className="text-sm leading-6 text-muted-foreground">{t("office.intro")}</p>
        <ul className="space-y-1 text-sm">
          {contact.phones.map((phone) => (
            <li key={phone.e164}>
              <a href={telHref(phone.e164)} className={LINK}>
                <Phone aria-hidden="true" className="size-4 shrink-0 text-teal-strong" />
                {t("office.call", { number: phone.display })}
              </a>
            </li>
          ))}
          <li>
            <a href={whatsappHref(t("office.whatsappMessage"), contact.whatsapp.e164)} target="_blank" rel="noopener noreferrer" className={LINK}>
              <WhatsAppIcon className="size-4 shrink-0 text-green-strong" />
              {t("office.whatsapp", { number: contact.whatsapp.display })}
              <span className="sr-only"> {t("office.opensWhatsApp")}</span>
            </a>
          </li>
          {contact.emails.map((email) => (
            <li key={email}>
              <a href={mailtoHref(email)} className={`${LINK} break-all`}>
                <Mail aria-hidden="true" className="size-4 shrink-0 text-teal-strong" />
                {t("office.email", { email })}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </aside>
  );
}
