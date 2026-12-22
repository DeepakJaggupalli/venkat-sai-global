import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PrintButton } from "@/components/public/seo-landing/print-button";
import { DateText } from "@/components/shared/date-text";
import { PageHeader } from "@/components/shared/page-header";
import { requireStaff } from "@/modules/identity/authz";
import { campusDriveAdminHref } from "@/modules/campus-drives/labels";
import { getSignInSheet } from "@/modules/campus-drives/queries";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Campus drive sign-in sheet" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only the sheet is printed (the Command Centre shell and these controls are hidden on paper). */
const PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #campus-sheet, #campus-sheet * { visibility: visible !important; }
  #campus-sheet { position: absolute; left: 0; top: 0; width: 100%; border: 0 !important; box-shadow: none !important; }
}`;

/**
 * Printable sign-in sheet for the day of the drive: the students who signed up by link (name, trade, course) with a
 * blank signature column, and blank rows for walk-ins. No phone numbers on paper.
 */
export default async function CampusDriveSheetPage({ params }: { params: Promise<{ driveId: string }> }) {
  const ctx = await requireStaff("training.view");
  await requireFeature("ops.campus_drives");
  const { driveId } = await params;
  if (!UUID.test(driveId)) notFound();
  const sheet = await getSignInSheet(ctx, driveId);
  if (!sheet) notFound();
  const { drive } = sheet;
  const blanks = Array.from({ length: Math.max(5, 20 - sheet.rows.length) }, (_, i) => i);

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <style>{PRINT_CSS}</style>
      <PageHeader
        title="Sign-in sheet"
        backLink={{ href: campusDriveAdminHref(drive.id), label: "Back to the drive" }}
        description="Print it for the day of the drive. Students sign next to their name; walk-ins write theirs in the empty rows."
        actions={<PrintButton label="Print the sheet" />}
      />
      <section id="campus-sheet" className="space-y-4 rounded-2xl border border-border bg-white p-6" data-testid="campus-sheet">
        <header className="space-y-1">
          <p className="font-heading text-sm font-semibold tracking-wide text-muted-foreground uppercase">Venkat Sai Global · Campus drive</p>
          <h2 className="font-heading text-2xl font-bold text-foreground">{drive.title}</h2>
          <p className="text-sm text-foreground">
            {[sheet.institutionName, drive.employerName, drive.code].filter(Boolean).join(" · ")}
            {drive.driveDate ? (
              <>
                {" · "}
                <DateText value={drive.driveDate} dateOnly />
              </>
            ) : null}
          </p>
        </header>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">Students signed up for {drive.title}</caption>
          <thead>
            <tr className="border-b-2 border-foreground text-left">
              <th scope="col" className="w-10 py-2 pr-2">
                #
              </th>
              <th scope="col" className="py-2 pr-2">
                Name
              </th>
              <th scope="col" className="py-2 pr-2">
                Trade
              </th>
              <th scope="col" className="py-2 pr-2">
                Course and year
              </th>
              <th scope="col" className="w-48 py-2">
                Signature
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, i) => (
              <tr key={row.id} className="h-11 border-b border-border">
                <td className="pr-2 text-muted-foreground">{i + 1}</td>
                <td className="pr-2 font-medium text-foreground">{row.fullName}</td>
                <td className="pr-2">{row.tradeLabel}</td>
                <td className="pr-2">{row.course ?? ""}</td>
                <td />
              </tr>
            ))}
            {blanks.map((i) => (
              <tr key={`blank-${i}`} className="h-11 border-b border-border">
                <td className="pr-2 text-muted-foreground">{sheet.rows.length + i + 1}</td>
                <td />
                <td />
                <td />
                <td />
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground">Students never pay any fee to attend or be selected.</p>
      </section>
    </div>
  );
}
