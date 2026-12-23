import "server-only";

import ExcelJS from "exceljs";

import { SALARY_PERIODS } from "@/db/schema/_constants";
import { EXPORT_COMPANY_NAME, neutraliseFormula } from "@/lib/xlsx-export";
import { REQUIREMENT_KIND_LABELS } from "@/modules/operations/constants";

import { IMPORT_EXAMPLE_MARK, importColumns, IMPORT_KIND_LABELS, LEAD_IMPORT_TYPES, type DataImportKind, type ImportField } from "./fields";

/**
 * The blank workbook staff download for each kind (like the CV import template). Sheet 1: the header row and one
 * example row marked "Example, delete this row" (never imported, even when left in). Sheet 2 "How to fill". Sheet 3
 * "Lists": the values the dropdowns offer (typing another value is still allowed; the check says what is wrong).
 * The example uses obviously made-up names, never a real company or person.
 */

const THIN = { style: "thin" as const, color: { argb: "FFD1D5DB" } };

const EXAMPLES: Record<DataImportKind, Partial<Record<ImportField, string | number>>> = {
  leads: {
    type: "employer",
    company: "Example Company",
    name: "Example Person",
    designation: "HR manager",
    phone: "+971 50 000 0000",
    email: "hr@example.com",
    country: "United Arab Emirates",
    city: "Dubai",
    interest: "Welders and fitters",
    notes: IMPORT_EXAMPLE_MARK,
  },
  requirements: {
    company: "Example Company",
    contactName: "Example Person",
    designation: "HR manager",
    phone: "+971 50 000 0000",
    email: "hr@example.com",
    title: "Shutdown project team",
    kind: "project",
    trade: "",
    role: "Pipe fitter",
    positions: 10,
    country: "United Arab Emirates",
    location: "Abu Dhabi",
    salaryMin: 1500,
    salaryMax: 1800,
    currency: "AED",
    period: "month",
    experienceMin: 3,
    experienceMax: 8,
    joiningBy: "",
    notes: IMPORT_EXAMPLE_MARK,
  },
};

const INSTRUCTIONS: Record<DataImportKind, readonly string[]> = {
  leads: [
    "How to fill the Employers and contacts sheet",
    "",
    "1. One company or contact per row, under the column names in row 1 (do not change them). Delete the example row in row 2: it is never imported, even if left in.",
    "2. Company or Contact name is needed. Everything else is optional: leave it blank if you do not know it.",
    "3. Type: employer, partner (recruitment partner or agent), institution (ITI, college, training centre) or other. Blank means employer.",
    "4. Phone: a 10-digit Indian mobile number, or the number with its country code for other countries (for example +971 50 123 4567).",
    "5. Country: pick one from the list, or type the country name or its 2-letter code.",
    "6. Each row becomes a lead in Leads and enquiries with source Import. No employer account is made and nobody gets a message.",
    "7. Only add business contacts the office has a reason to contact. Imported leads are not marked as having agreed to marketing.",
    "8. Rows with the same phone, email, or company and contact name as an existing lead are shown as possible duplicates: they are added only if you tick them.",
  ],
  requirements: [
    "How to fill the Requirements sheet",
    "",
    "1. One role per row, under the column names in row 1 (do not change them). Delete the example row in row 2: it is never imported, even if left in.",
    "2. Company, Contact name and Positions are needed, and Role title or Trade.",
    "3. Each row becomes one requirement (status Submitted, source Import) for staff to review. Nothing is approved or published.",
    "4. Positions: a whole number from 1 to 10,000.",
    "5. Salary: put the amount in Salary from and/or Salary to, the currency code in Currency (for example AED, SAR, QAR, INR) and the Salary period. Amounts are kept in that currency: a salary without a currency is not imported.",
    "6. Trade: pick one from the list so CV matching works, or leave it blank and type the role in Role title.",
    "7. Kind: individual, bulk, project, temporary, contract, internship, training or campus. Blank means bulk.",
    "8. Joining by: day-month-year, for example 15-03-2027.",
    "9. Rows with the same company, title and country as an open requirement are shown as possible duplicates: they are added only if you tick them.",
  ],
};

function styleHeader(row: ExcelJS.Row): void {
  row.font = { bold: true };
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
    cell.border = { top: THIN, left: THIN, bottom: THIN, right: THIN };
    cell.alignment = { vertical: "middle", wrapText: true };
  });
  row.height = 32;
}

function columnLetter(index: number): string {
  let n = index;
  let out = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    out = String.fromCharCode(65 + r) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export type ImportTemplateLists = { trades: readonly string[]; countries: readonly string[]; currencies: readonly string[] };

/** Build the template for one kind. `lists` are the live names (active trades, destination countries, currencies). */
export async function buildImportTemplate(kind: DataImportKind, lists: ImportTemplateLists, maxRows: number): Promise<Uint8Array> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = EXPORT_COMPANY_NAME;
  workbook.created = new Date();
  const columns = importColumns(kind);

  const sheet = workbook.addWorksheet(IMPORT_KIND_LABELS[kind], { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeader(sheet.addRow(columns.map((c) => c.header)));
  const example = sheet.addRow(columns.map((c) => EXAMPLES[kind][c.field] ?? null));
  example.font = { italic: true, color: { argb: "FF6B7280" } };
  columns.forEach((c, i) => {
    const column = sheet.getColumn(i + 1);
    column.width = c.width;
    if (c.text) column.numFmt = "@";
  });

  // Lists sheet: one column per dropdown.
  const listColumns: { title: string; values: readonly string[]; field: ImportField }[] =
    kind === "leads"
      ? [
          { title: "Types", values: LEAD_IMPORT_TYPES, field: "type" },
          { title: "Countries", values: lists.countries, field: "country" },
        ]
      : [
          { title: "Kinds", values: Object.keys(REQUIREMENT_KIND_LABELS), field: "kind" },
          { title: "Trades", values: lists.trades, field: "trade" },
          { title: "Countries", values: lists.countries, field: "country" },
          { title: "Currencies", values: lists.currencies, field: "currency" },
          { title: "Salary periods", values: SALARY_PERIODS, field: "period" },
        ];

  const lastRow = maxRows + 2;
  // exceljs supports range validations but does not declare `dataValidations` on Worksheet.
  const validations = (sheet as unknown as { dataValidations: { add(address: string, validation: ExcelJS.DataValidation): void } }).dataValidations;
  listColumns.forEach((list, i) => {
    const target = columns.findIndex((c) => c.field === list.field);
    if (target < 0 || !list.values.length) return;
    const letter = columnLetter(i + 1);
    const address = `${columnLetter(target + 1)}2:${columnLetter(target + 1)}${lastRow}`;
    validations.add(address, { type: "list", allowBlank: true, formulae: [`'Lists'!$${letter}$2:$${letter}$${list.values.length + 1}`], showErrorMessage: false });
  });

  const help = workbook.addWorksheet("How to fill");
  help.getColumn(1).width = 110;
  [...INSTRUCTIONS[kind], `${INSTRUCTIONS[kind].length - 1}. Up to ${maxRows.toLocaleString("en-IN")} rows per file. Save the file as an Excel Workbook (.xlsx).`].forEach((line, i) => {
    const row = help.addRow([line]);
    row.alignment = { wrapText: true, vertical: "top" };
    if (i === 0) row.font = { bold: true, size: 14 };
  });

  const listSheet = workbook.addWorksheet("Lists");
  styleHeader(listSheet.addRow(listColumns.map((l) => l.title)));
  listColumns.forEach((_, i) => {
    listSheet.getColumn(i + 1).width = 32;
  });
  const longest = Math.max(...listColumns.map((l) => l.values.length));
  // Names typed by staff in Settings are neutralised like every other text we write to a workbook.
  for (let r = 0; r < longest; r++) listSheet.addRow(listColumns.map((l) => (l.values[r] === undefined ? null : neutraliseFormula(l.values[r]!))));

  const buffer = await workbook.xlsx.writeBuffer();
  return new Uint8Array(buffer as ArrayBuffer);
}
