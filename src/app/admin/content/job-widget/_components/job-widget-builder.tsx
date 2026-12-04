"use client";

import { ExternalLink } from "lucide-react";
import { useId, useState } from "react";

import { CopyButton } from "@/components/shared/copy-button";
import { FormField } from "@/components/shared/form";
import { SectionCard } from "@/components/shared/section-card";
import { SimpleSelect } from "@/components/shared/selects";
import type { SelectOption } from "@/components/shared/types";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { EMBED_HEIGHT, embedPath, embedSnippet } from "@/modules/job-widget/links";
import { sanitizePartnerRef, WIDGET_LIMIT, WIDGET_THEMES, type WidgetOptions, type WidgetTheme } from "@/modules/job-widget/schemas";

const LIMIT_OPTIONS: SelectOption[] = Array.from({ length: WIDGET_LIMIT.max - WIDGET_LIMIT.min + 1 }, (_, i) => {
  const value = String(WIDGET_LIMIT.min + i);
  return { value, label: value };
});

const THEME_LABELS: Record<WidgetTheme, string> = { light: "Light (white box)", dark: "Dark (black box)" };

type JobWidgetBuilderProps = {
  /** Public website address: the code is pasted on other sites, so its link is absolute. */
  siteUrl: string;
  trades: SelectOption[];
  countries: SelectOption[];
};

/**
 * The job widget for one partner: options, the real widget as a live preview, and the code to send the partner with a
 * copy button. Nothing is saved: the code carries the options.
 */
export function JobWidgetBuilder({ siteUrl, trades, countries }: JobWidgetBuilderProps) {
  const [trade, setTrade] = useState("");
  const [country, setCountry] = useState("");
  const [limit, setLimit] = useState(String(WIDGET_LIMIT.default));
  const [theme, setTheme] = useState<WidgetTheme>("light");
  const [partner, setPartner] = useState("");
  const themeId = useId();

  const ref = sanitizePartnerRef(partner);
  const options: WidgetOptions = { limit: Number(limit), trade: trade || null, country: country || null, theme, ref };
  const snippet = embedSnippet(new URL(embedPath(options), siteUrl).toString());
  // The preview leaves the partner out, so clicks while checking it never count as the partner's visits.
  const previewPath = embedPath({ ...options, ref: null });

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
        <SectionCard title="Options" description="What the partner's visitors see. Openings come from the published requirement posters.">
          <div className="grid gap-4">
            <FormField label="Trade" hint="Only openings for this trade.">
              <SimpleSelect options={trades} value={trade} onValueChange={setTrade} allowClear clearLabel="Any trade" placeholder="Any trade" />
            </FormField>
            <FormField label="Country" hint="Only openings in this country.">
              <SimpleSelect options={countries} value={country} onValueChange={setCountry} allowClear clearLabel="Any country" placeholder="Any country" />
            </FormField>
            <FormField label="Number of openings" hint="The newest ones first. Longer lists scroll inside the box.">
              <SimpleSelect options={LIMIT_OPTIONS} value={limit} onValueChange={setLimit} />
            </FormField>
            <fieldset className="space-y-2">
              <legend id={themeId} className="text-sm font-medium text-foreground">
                Colours
              </legend>
              <RadioGroup aria-labelledby={themeId} value={theme} onValueChange={(next) => setTheme(next === "dark" ? "dark" : "light")} className="flex flex-wrap gap-x-6 gap-y-2">
                {WIDGET_THEMES.map((value) => (
                  <Label key={value} htmlFor={`${themeId}-${value}`} className="flex cursor-pointer items-center gap-2 font-normal">
                    <RadioGroupItem id={`${themeId}-${value}`} value={value} />
                    {THEME_LABELS[value]}
                  </Label>
                ))}
              </RadioGroup>
            </fieldset>
            <FormField
              label="Partner name for reports"
              optional
              hint={
                ref && ref !== partner.trim()
                  ? `Used as "${ref}". Visits from the partner's page show under this campaign in Analytics, Traffic sources.`
                  : "For example govt-iti-vizag. Visits from the partner's page show under this campaign in Analytics, Traffic sources."
              }
            >
              <Input value={partner} onChange={(event) => setPartner(event.target.value)} maxLength={80} autoComplete="off" spellCheck={false} placeholder="govt-iti-vizag" />
            </FormField>
          </div>
        </SectionCard>

        <SectionCard
          title="Preview"
          description="The real widget, as visitors to the partner's page see it. It reads well from 300 to 600 pixels wide."
          action={
            <a href={previewPath} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm font-medium text-teal-strong underline underline-offset-4">
              Open in a new tab
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
          }
        >
          <iframe src={previewPath} title="Preview of the job widget" height={EMBED_HEIGHT} className="block w-full max-w-[600px] rounded-2xl border-0" data-testid="job-widget-preview" />
        </SectionCard>
      </div>

      <SectionCard title="Code for the partner's website" description="Send this to the person who looks after the partner's website.">
        <pre className="rounded-xl border border-border bg-surface-subtle p-4 font-mono text-xs break-all whitespace-pre-wrap" data-testid="job-widget-code">
          <code>{snippet}</code>
        </pre>
        <div className="mt-3">
          <CopyButton value={snippet} label="code" showLabel size="sm" variant="outline" />
        </div>
        <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
          <li>They paste the code where the box should appear: in WordPress, add a Custom HTML block; in Google Sites, choose Insert, Embed, then Embed code.</li>
          <li>The box updates by itself within about 10 minutes of a change to the requirement posters.</li>
          <li>Each opening opens on our website in a new tab. The box says we never charge candidates to apply.</li>
        </ol>
      </SectionCard>
    </div>
  );
}
