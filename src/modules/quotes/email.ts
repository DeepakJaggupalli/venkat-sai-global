import { BRAND } from "@/config/site";
import { buildEmail, type BuiltEmail, type EmailLook } from "@/modules/notifications/email-layout";
import { renderTemplate } from "@/modules/notifications/render";

import { WORKERS_NEVER_PAY } from "./rules";

/**
 * Emails to the employer's contact, who may have no account (pure: values are HTML-escaped by renderTemplate and the
 * branded layout wraps them; `look` null = the previous layout). The code email carries the code only, never a link,
 * so a forwarded code is useless without the private link.
 */

type Common = { appUrl: string; look: EmailLook | null; timeZone: string };

function wrap(subject: string, body: string, values: Record<string, unknown>, common: Common, extra: { preheader: string; cta: { label: string; url: string } | null; reason: string }): BuiltEmail {
  const rendered = renderTemplate({ subject, body }, values, { timeZone: common.timeZone, locale: "en", appUrl: common.appUrl });
  return buildEmail({
    locale: "en",
    subject: rendered.subject,
    preheader: extra.preheader,
    bodyHtml: rendered.html,
    bodyText: rendered.text,
    cta: extra.cta,
    brand: { name: BRAND.name, legalEntity: BRAND.legalEntity, address: BRAND.headquarters, homeUrl: `${common.appUrl}/` },
    footer: { reason: extra.reason },
    look: common.look,
  });
}

export type QuoteLinkEmailInput = Common & { recipientName: string | null; quoteCode: string; title: string; total: string; validUntil: string; url: string };

export function buildQuoteLinkEmail(input: QuoteLinkEmailInput): BuiltEmail {
  return wrap(
    "Quote {{quoteCode}} from {{brand}}",
    [
      "Hello{{#recipientName}} {{recipientName}}{{/recipientName}},",
      "Here is our quote **{{title}}** ({{quoteCode}}) for {{total}}. It is valid until {{validUntil}}.",
      "Open the link to read the fees and terms. You can accept it online with your name and a code we email to this address, or tell us why it does not suit you.",
      "This link is private to your company. Please do not share it outside your team.",
      WORKERS_NEVER_PAY,
    ].join("\n\n"),
    { brand: BRAND.name, recipientName: input.recipientName ?? "", quoteCode: input.quoteCode, title: input.title, total: input.total, validUntil: input.validUntil },
    input,
    { preheader: `Quote ${input.quoteCode}, valid until ${input.validUntil}.`, cta: { label: "Open the quote", url: input.url }, reason: `You get this email because ${BRAND.name} sent you a quote for a workforce requirement.` },
  );
}

export type QuoteCodeEmailInput = Common & { quoteCode: string; code: string; minutes: number };

export function buildQuoteCodeEmail(input: QuoteCodeEmailInput): BuiltEmail {
  return wrap(
    "Your code to accept quote {{quoteCode}}",
    [
      "Your code to accept quote {{quoteCode}} is **{{code}}**.",
      "Type it on the quote page. It works for {{minutes}} minutes.",
      "If you did not ask for this code, you can ignore this email: the quote is not accepted without it.",
    ].join("\n\n"),
    { quoteCode: input.quoteCode, code: input.code, minutes: input.minutes },
    input,
    { preheader: `Your code works for ${input.minutes} minutes.`, cta: null, reason: `You get this email because someone asked to accept quote ${input.quoteCode} from ${BRAND.name} with this address.` },
  );
}
