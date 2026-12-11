"use client";

import { Printer } from "lucide-react";

import { Button } from "@/components/ui/button";

/** Opens the browser print dialog for the report (only the report is printed). Hidden on paper. */
export function PrintReportButton() {
  return (
    <Button type="button" variant="outline" className="min-h-11 md:min-h-9 print:hidden" onClick={() => window.print()} data-testid="report-print">
      <Printer aria-hidden="true" />
      Print
    </Button>
  );
}
