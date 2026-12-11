"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";

import { FormErrorAlert, FormField, SubmitButton, useActionToast } from "@/components/shared/form";
import { keepFormValues } from "@/components/shared/form/keep-values";
import { StatusBadge } from "@/components/shared/status-badge";
import { Input } from "@/components/ui/input";
import { currencyMinorUnits, formatMoney } from "@/lib/format";
import { approxInrMinor, parseRateInput } from "@/modules/offer-check/rules";
import type { GulfCurrency } from "@/modules/offer-check/types";

import { saveOfferCheckRatesAction } from "../actions";

export type RateFieldRow = { currency: GulfCurrency; value: string; setOn: string | null; old: boolean };

const PREVIEW_UNITS = 1000;

/** "1,000 AED is about ₹22,800" for what is typed now (rounded like the public converter), or nothing. */
function preview(currency: GulfCurrency, raw: string): string | null {
  const rateE4 = raw.trim() ? parseRateInput(raw) : null;
  if (rateE4 === null) return null;
  const inr = approxInrMinor(PREVIEW_UNITS * 10 ** currencyMinorUnits(currency), currency, rateE4);
  return inr === null ? null : `${PREVIEW_UNITS.toLocaleString("en-IN")} ${currency} is about ${formatMoney(inr, "INR")}`;
}

/**
 * The six exchange rates of the take-home converter: rupees for one unit, typed by the owner (never fetched). Blank
 * removes a currency from the public page. Read-only without settings.manage.
 */
export function RatesForm({ rows, canManage }: { rows: RateFieldRow[]; canManage: boolean }) {
  const router = useRouter();
  const [state, formAction] = useActionState(saveOfferCheckRatesAction, null);
  const [values, setValues] = useState<Record<GulfCurrency, string>>(() => Object.fromEntries(rows.map((r) => [r.currency, r.value])) as Record<GulfCurrency, string>);
  useActionToast(state, { onSuccess: () => router.refresh() });

  return (
    <form action={formAction} onResetCapture={keepFormValues} noValidate className="space-y-4" data-testid="offer-rates-form">
      <FormErrorAlert state={state} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => {
          const line = preview(row.currency, values[row.currency]);
          return (
            <FormField
              key={row.currency}
              label={`Rupees for 1 ${row.currency}`}
              name={row.currency}
              state={state}
              hint={
                <span className="flex flex-wrap items-center gap-2">
                  <span data-testid={`rate-set-on-${row.currency}`}>{row.setOn ? `Set on ${row.setOn}` : "Not set: not offered on the public page"}</span>
                  {row.old ? (
                    <StatusBadge size="sm" tone="warning">
                      Old
                    </StatusBadge>
                  ) : null}
                  {line ? <span className="w-full text-foreground">{line}</span> : null}
                </span>
              }
            >
              <Input
                inputMode="decimal"
                autoComplete="off"
                placeholder="e.g. 22.75"
                value={values[row.currency]}
                onChange={(event) => setValues((v) => ({ ...v, [row.currency]: event.target.value }))}
                disabled={!canManage}
                maxLength={9}
                data-testid={`rate-${row.currency}`}
              />
            </FormField>
          );
        })}
      </div>
      {canManage ? (
        <SubmitButton pendingLabel="Saving…" data-testid="offer-rates-save">
          Save rates
        </SubmitButton>
      ) : (
        <p className="text-sm text-muted-foreground">You can view the rates. Changing them needs the permission to manage settings.</p>
      )}
    </form>
  );
}
