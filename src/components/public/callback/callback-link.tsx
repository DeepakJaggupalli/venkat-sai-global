import { PhoneCall } from "lucide-react";
import Link from "next/link";

import type { CallbackTopic } from "@/db/schema/callback-requests";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";
import { cn } from "@/lib/utils";
import { callbackT } from "@/modules/callbacks/i18n";
import { callbackHref } from "@/modules/callbacks/rules";

const PILL =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-white px-5 text-sm font-semibold text-foreground transition-colors hover:border-[#c9cdd5] hover:bg-surface-subtle";

/**
 * "Request a call back" pill to /call-back with the page it is on (`?from=`) and an optional topic. The `prompt`
 * variant adds a one-line question above it (job pages). Text in the page language (worker-callback: English, Hindi,
 * Telugu; other languages get English). Callers wrap it in `<IfFeature feature="site.callbacks">`.
 */
export function CallbackLink({
  from,
  topic,
  locale = DEFAULT_LOCALE,
  variant = "pill",
  className,
}: {
  from: string;
  topic?: CallbackTopic;
  locale?: string;
  variant?: "pill" | "prompt";
  className?: string;
}) {
  const lang = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = callbackT(lang);
  const link = (
    <Link href={callbackHref({ from, topic })} className={cn(PILL, variant === "pill" && className)} data-testid="callback-link">
      <PhoneCall aria-hidden="true" className="size-4" />
      {t("link.label")}
    </Link>
  );
  if (variant === "pill") return link;
  return (
    <div
      lang={lang === locale ? undefined : lang}
      className={cn("flex flex-col gap-3 rounded-2xl border border-border bg-white p-4 sm:flex-row sm:items-center sm:justify-between", className)}
      data-testid="callback-prompt"
    >
      <p className="text-base font-medium text-foreground">{t("link.prompt")}</p>
      {link}
    </div>
  );
}
