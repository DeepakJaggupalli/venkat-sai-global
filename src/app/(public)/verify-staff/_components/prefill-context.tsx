"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import type { FraudReportKind } from "@/modules/staff-check/rules";

/**
 * The value handed from a check result to the report form, and the report kind to choose when the result says which
 * (a confirmed sourcing partner); `nonce` changes on every hand-over.
 */
export type ReportPrefill = { value: string; nonce: number; kind?: FraudReportKind };

type PrefillContextValue = { prefill: ReportPrefill; requestReport: (value: string, kind?: FraudReportKind) => void };

const PrefillContext = createContext<PrefillContextValue | null>(null);

/**
 * "Report this number" on a check result passes the checked value to the report form in memory only (never through
 * the address bar, where it would reach history, logs and analytics). Wraps both forms on /verify-staff.
 */
export function ReportPrefillProvider({ children }: { children: ReactNode }) {
  const [prefill, setPrefill] = useState<ReportPrefill>({ value: "", nonce: 0 });
  const requestReport = useCallback((value: string, kind?: FraudReportKind) => setPrefill((p) => ({ value, kind, nonce: p.nonce + 1 })), []);
  const value = useMemo(() => ({ prefill, requestReport }), [prefill, requestReport]);
  return <PrefillContext value={value}>{children}</PrefillContext>;
}

export function useReportPrefill(): PrefillContextValue {
  const ctx = useContext(PrefillContext);
  if (!ctx) throw new Error("useReportPrefill needs <ReportPrefillProvider>");
  return ctx;
}
