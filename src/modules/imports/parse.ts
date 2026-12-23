import "server-only";

import ExcelJS from "exceljs";

import { SALARY_PERIODS, type SalaryPeriod } from "@/db/schema/_constants";
import { REQUIREMENT_KINDS, type RequirementKind } from "@/db/schema/operations";
import { ActionError } from "@/lib/actions";
import { MAX_AMOUNT } from "@/lib/validation";
import { LEAD_TYPE_LABELS, REQUIREMENT_KIND_LABELS } from "@/modules/operations/constants";
import {
  buildCountryMatcher,
  buildTradeMatcher,
  cellText,
  excelSerialToIso,
  inspectZip,
  parseDateText,
  parseEmailCell,
  parsePhoneCell,
  parseYearsCell,
  plainCellValue,
  type CellPlain,
  type CvImportCountry,
  type CvImportTrade,
} from "@/modules/operations/cv-import-parse";

import {
  headerKey,
  IMPORT_EXAMPLE_MARK,
  IMPORT_MAX_BYTES,
  IMPORT_NEEDS_ONE_OF,
  importColumns,
  LEAD_IMPORT_TYPES,
  type DataImportKind,
  type ImportCounts,
  type ImportField,
  type ImportRowStatus,
  type ImportRowView,
  type LeadImportType,
} from "./fields";

/**
 * Reading and checking an import file (pure: no database). The service adds the lookups (trades, countries,
 * currencies), the matches already in the database (queries.ts) and the insert.
 *
 * Cells are read with the CV import's helpers (rich text, formulas, Excel dates, the apostrophe our own downloads add,
 * zip-bomb guard), phones with the same rule as the CV import and createLead (E.164, Indian numbers without +91) and
 * emails lower-cased. Amounts are kept in the currency typed next to them: a salary without a currency is a problem,
 * never an assumed currency.
 */

// ---------------------------------------------------------------------------
// Text helpers
// ---------------------------------------------------------------------------

function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function multiLine(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Lower-case words only, for comparing with word lists ("Per Month" → "per month"). */
function wordKey(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** A value quoted in a message (kept short; it is the staff member's own file). */
function quote(value: string): string {
  const v = oneLine(value);
  return `“${v.length > 40 ? `${v.slice(0, 39)}…` : v}”`;
}

/** Company and person names compared case- and space-insensitively (the queries use the same rule in SQL). */
export function nameKey(value: string): string {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

const BLANK_WORDS = new Set(["", "na", "n a", "nil", "nill", "none", "not applicable", "null", "nan"]);

function textOf(value: CellPlain | undefined): string {
  return oneLine(cellText(value ?? null));
}

function isBlank(text: string): boolean {
  return !text || /^-+$/.test(text) || BLANK_WORDS.has(wordKey(text));
}

/** Clip to a column's limit; long text is noted, never silently lost without a note. */
function clip(text: string, max: number, label: string, notes: string[]): string {
  if (text.length <= max) return text;
  notes.push(`${label} shortened to ${max.toLocaleString("en-IN")} letters`);
  return `${text.slice(0, max - 1)}…`;
}

const LETTER = new RegExp("\\p{L}", "u");

// ---------------------------------------------------------------------------
// Workbook
// ---------------------------------------------------------------------------

export type ImportRawRow = { row: number; values: Partial<Record<ImportField, CellPlain>> };

export type ImportSheet = {
  sheetName: string;
  headerRow: number;
  columns: { col: number; header: string; field: ImportField }[];
  columnsNotUsed: string[];
  rows: ImportRawRow[];
  /** Workbook uses the 1904 date system (old Mac files). */
  date1904: boolean;
};

const HEADER_SCAN_ROWS = 30;
const MAX_UNZIPPED_BYTES = 120 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 5000;
const IGNORED_NODES = ["dataValidations", "conditionalFormatting", "hyperlinks", "drawing", "picture", "legacyDrawing", "extLst", "tableParts", "autoFilter", "pageSetup", "headerFooter", "rowBreaks", "printOptions", "pageMargins", "sheetProtection"];
const INVISIBLE = /[\u200b-\u200d\u2060\ufeff]/g;
const EXAMPLE_KEY = wordKey(IMPORT_EXAMPLE_MARK);

function fileError(message: string): never {
  throw new ActionError(message, { code: "invalid_file", fieldErrors: { file: [message] } });
}

function startsWith(bytes: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((b, i) => bytes[i] === b);
}

function aliasMap(kind: DataImportKind): Map<string, ImportField> {
  const map = new Map<string, ImportField>();
  for (const column of importColumns(kind)) {
    for (const alias of [column.header, column.label, ...column.aliases].map(headerKey)) if (alias && !map.has(alias)) map.set(alias, column.field);
  }
  return map;
}

type HeaderCell = { col: number; header: string; field: ImportField | null };

function findHeader(sheet: ExcelJS.Worksheet, aliases: Map<string, ImportField>, kind: DataImportKind): { row: number; cells: HeaderCell[] } | null {
  const needed = new Set<ImportField>([...importColumns(kind).filter((c) => c.required).map((c) => c.field), ...IMPORT_NEEDS_ONE_OF[kind]]);
  const last = Math.min(sheet.rowCount, HEADER_SCAN_ROWS);
  for (let r = 1; r <= last; r++) {
    const row = sheet.findRow(r);
    if (!row) continue;
    const cells: HeaderCell[] = [];
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      const header = oneLine(cellText(plainCellValue(cell.value)));
      if (header) cells.push({ col, header, field: aliases.get(headerKey(header)) ?? null });
    });
    const fields = new Set(cells.flatMap((c) => (c.field ? [c.field] : [])));
    if (fields.size >= 2 && [...fields].some((f) => needed.has(f))) return { row: r, cells };
  }
  return null;
}

/**
 * Read the first visible sheet with a header row (within its first 30 rows) that has this kind's columns. Blank rows
 * and the template's example row are skipped. Throws ActionError (code invalid_file) with a message for staff when
 * the file cannot be used. The bytes are only read in memory.
 */
export async function readImportWorkbook(bytes: Uint8Array, kind: DataImportKind, maxRows: number): Promise<ImportSheet> {
  if (!bytes.byteLength) fileError("The file is empty. Choose your Excel file again.");
  if (bytes.byteLength > IMPORT_MAX_BYTES) fileError("The file is larger than 4 MB. Split it into smaller files.");
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) {
    fileError("This is an old Excel file (.xls) or a file locked with a password. Open it in Excel, remove the password if it has one, choose Save As, pick Excel Workbook (.xlsx), then upload the new file.");
  }
  if (!startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) fileError("This is not an Excel file. Upload an Excel Workbook (.xlsx), for example our template.");
  const zip = inspectZip(bytes);
  if (!zip || zip.entries > MAX_ZIP_ENTRIES || zip.uncompressedBytes > MAX_UNZIPPED_BYTES) {
    fileError("We could not open this file safely. Copy your rows into our template and upload that instead.");
  }

  const workbook = new ExcelJS.Workbook();
  // maxRows / maxCols are read options exceljs supports but does not declare.
  const options = { ignoreNodes: IGNORED_NODES, maxRows: 50_000, maxCols: 300 };
  try {
    await workbook.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer, options);
  } catch (error) {
    if (error instanceof Error && /^Max \w+ count/.test(error.message)) fileError("This sheet is too big. Split it into smaller files and delete empty rows and columns at the end.");
    fileError("We could not open this file. Open it in Excel, choose Save As, pick Excel Workbook (.xlsx), and try again.");
  }

  const aliases = aliasMap(kind);
  const columnsOfKind = importColumns(kind);
  const visible = workbook.worksheets.filter((sheet) => !sheet.state || sheet.state === "visible");
  for (const sheet of visible) {
    const header = findHeader(sheet, aliases, kind);
    if (!header) continue;

    const columns: ImportSheet["columns"] = [];
    const columnsNotUsed: string[] = [];
    const taken = new Set<ImportField>();
    for (const c of header.cells) {
      if (c.field === null) columnsNotUsed.push(c.header);
      else if (taken.has(c.field)) columnsNotUsed.push(`${c.header} (second column for the same thing)`);
      else {
        taken.add(c.field);
        columns.push({ col: c.col, header: c.header, field: c.field });
      }
    }
    const missing = columnsOfKind.filter((c) => c.required && !taken.has(c.field)).map((c) => c.label);
    const oneOf = IMPORT_NEEDS_ONE_OF[kind];
    if (!oneOf.some((f) => taken.has(f))) missing.push(oneOf.map((f) => columnsOfKind.find((c) => c.field === f)?.label ?? f).join(" or "));
    if (missing.length) fileError(`These columns are missing: ${missing.join(", ")}. Add them as in our template, then upload again.`);

    const rows: ImportRawRow[] = [];
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber <= header.row) return;
      const values: ImportRawRow["values"] = {};
      let filled = false;
      let example = false;
      for (const c of columns) {
        const value = plainCellValue(row.getCell(c.col).value);
        if (value === null || (typeof value === "string" && !value.replace(INVISIBLE, "").trim())) continue;
        if (typeof value === "string" && wordKey(value) === EXAMPLE_KEY) example = true;
        values[c.field] = value;
        filled = true;
      }
      if (filled && !example) rows.push({ row: rowNumber, values });
    });
    if (!rows.length) fileError("We found the column names but no rows under them. Fill one row per line (and delete the example row), then upload the file again.");
    if (rows.length > maxRows) {
      fileError(`This file has ${rows.length.toLocaleString("en-IN")} rows. The limit is ${maxRows.toLocaleString("en-IN")} per file: split it into smaller files.`);
    }
    return { sheetName: sheet.name, headerRow: header.row, columns, columnsNotUsed, rows, date1904: Boolean(workbook.properties?.date1904) };
  }
  return fileError("We could not find the column names. Row 1 should hold the column names of our template. Download the template and copy your rows into it.");
}

// ---------------------------------------------------------------------------
// Lookups and shared cell rules
// ---------------------------------------------------------------------------

export type ImportCurrency = { code: string; name: string };
export type ImportLookups = {
  trades: readonly CvImportTrade[];
  countries: readonly CvImportCountry[];
  currencies: readonly ImportCurrency[];
  /** YYYY-MM-DD today in India ("joining date has passed" notes). */
  today: string;
};

type Matchers = {
  trade: ReturnType<typeof buildTradeMatcher>;
  country: ReturnType<typeof buildCountryMatcher>;
  countryName: Map<string, string>;
  currency: (typed: string) => string | null;
  today: string;
  date1904: boolean;
};

function buildMatchers(lookups: ImportLookups, date1904: boolean): Matchers {
  const currencies = new Map<string, string>();
  for (const c of lookups.currencies) {
    currencies.set(c.code.toUpperCase(), c.code);
    currencies.set(wordKey(c.name), c.code);
  }
  return {
    trade: buildTradeMatcher(lookups.trades),
    country: buildCountryMatcher(lookups.countries),
    countryName: new Map(lookups.countries.map((c) => [c.code, c.name])),
    currency: (typed) => currencies.get(typed.trim().toUpperCase()) ?? currencies.get(wordKey(typed)) ?? null,
    today: lookups.today,
    date1904,
  };
}

/** Raw texts per column (for the problem-rows download: the row as it was in the file). */
export type ImportRowTexts = Partial<Record<ImportField, string>>;

function textsOf(raw: ImportRawRow): ImportRowTexts {
  const out: ImportRowTexts = {};
  for (const [field, value] of Object.entries(raw.values) as [ImportField, CellPlain][]) out[field] = cellText(value);
  return out;
}

function phoneOf(value: CellPlain | undefined, problems: string[], notes: string[]): string | null {
  const text = textOf(value);
  if (isBlank(text)) return null;
  const parsed = parsePhoneCell(value ?? null);
  if ("problem" in parsed) {
    problems.push(parsed.problem);
    return null;
  }
  if (parsed.note) notes.push(parsed.note);
  return parsed.phone;
}

function emailOf(value: CellPlain | undefined, problems: string[]): string | null {
  const text = textOf(value).replace(/^mailto:/i, "");
  if (isBlank(text)) return null;
  const parsed = parseEmailCell(value ?? null);
  if (parsed.email) return parsed.email;
  if (parsed.note) problems.push(`Email ${quote(text)} is not valid`);
  return null;
}

function countryOf(value: CellPlain | undefined, m: Matchers, problems: string[]): string | null {
  const text = textOf(value);
  if (!text) return null;
  const match = m.country(text);
  if (match === null) {
    problems.push(`Country ${quote(text)} not found. Use the country name or its 2-letter code, for example AE`);
    return null;
  }
  return match === "any" ? null : match.code;
}

// ---------------------------------------------------------------------------
// Employers and contacts → leads
// ---------------------------------------------------------------------------

const LEAD_TYPE_WORDS: Record<string, LeadImportType> = {
  employer: "employer",
  company: "employer",
  client: "employer",
  partner: "partner",
  "recruitment partner": "partner",
  agent: "partner",
  agency: "partner",
  "sub agent": "partner",
  institution: "institution",
  institute: "institution",
  college: "institution",
  iti: "institution",
  "training centre": "institution",
  "training center": "institution",
  school: "institution",
  other: "other",
  others: "other",
};

/** Everything needed to insert one leads row (organisation match is added by the classification). */
export type LeadDraft = {
  type: LeadImportType;
  organizationName: string | null;
  name: string;
  designation: string | null;
  email: string | null;
  phone: string | null;
  countryCode: string | null;
  city: string | null;
  interest: string | null;
  notes: string | null;
};

export type CheckedRow<D> = {
  row: number;
  view: Omit<ImportRowView, "status" | "reasons">;
  problems: string[];
  /** Null when the row has problems. */
  draft: D | null;
  texts: ImportRowTexts;
};

function checkLeadRow(raw: ImportRawRow, m: Matchers): CheckedRow<LeadDraft> {
  const v = raw.values;
  const problems: string[] = [];
  const notes: string[] = [];

  const typeText = textOf(v.type);
  let type: LeadImportType = "employer";
  if (typeText) {
    const key = wordKey(typeText);
    const found = LEAD_TYPE_WORDS[key] ?? LEAD_IMPORT_TYPES.find((t) => t === key);
    if (found) type = found;
    else problems.push(`Type ${quote(typeText)} is not one of: employer, partner, institution, other`);
  }

  const companyText = textOf(v.company);
  const nameText = textOf(v.name);
  const company = isBlank(companyText) ? "" : clip(companyText, 200, "Company", notes);
  let name = isBlank(nameText) ? "" : nameText;
  if (!company && !name) problems.push("Company and contact name are both missing");
  else if (name && !LETTER.test(name)) problems.push(`Contact name ${quote(name)} has no letters`);
  else if (name.length > 120) problems.push("Contact name is too long (120 letters at most)");
  if (!name && company) {
    name = company.slice(0, 120);
    notes.push("No contact name: the company name is used as the lead name");
  }

  const phone = phoneOf(v.phone, problems, notes);
  const email = emailOf(v.email, problems);
  if (!phone && !email && !problems.length) notes.push("No phone or email");
  const countryCode = countryOf(v.country, m, problems);

  const designation = textOf(v.designation);
  const city = textOf(v.city);
  const interest = multiLine(cellText(v.interest ?? null));
  const leadNotes = multiLine(cellText(v.notes ?? null));

  const view: CheckedRow<LeadDraft>["view"] = {
    row: raw.row,
    title: (company || companyText || "No company").slice(0, 200),
    subtitle: (nameText || "No contact name").slice(0, 120),
    details: [type === "employer" ? null : LEAD_TYPE_LABELS[type], phone ?? (textOf(v.phone) || null), email ?? (textOf(v.email) || null), countryCode ? (m.countryName.get(countryCode) ?? countryCode) : null, city || null].filter((d): d is string => Boolean(d)).map((d) => d.slice(0, 80)),
    notes,
  };
  if (problems.length) return { row: raw.row, view, problems, draft: null, texts: textsOf(raw) };
  return {
    row: raw.row,
    view,
    problems,
    texts: textsOf(raw),
    draft: {
      type,
      organizationName: company || null,
      name,
      designation: designation ? clip(designation, 120, "Designation", notes) : null,
      email,
      phone,
      countryCode,
      city: city ? clip(city, 120, "City", notes) : null,
      interest: interest ? clip(interest, 2000, "Interested in", notes) : null,
      notes: leadNotes ? clip(leadNotes, 5000, "Notes", notes) : null,
    },
  };
}

export function checkLeadRows(sheet: ImportSheet, lookups: ImportLookups): CheckedRow<LeadDraft>[] {
  const m = buildMatchers(lookups, sheet.date1904);
  return sheet.rows.map((raw) => checkLeadRow(raw, m));
}

// ---------------------------------------------------------------------------
// Requirements → requirement_requests + one requirement_lines row
// ---------------------------------------------------------------------------

const PERIOD_WORDS: Record<string, SalaryPeriod> = {
  hour: "hour",
  hourly: "hour",
  "per hour": "hour",
  hr: "hour",
  day: "day",
  daily: "day",
  "per day": "day",
  week: "week",
  weekly: "week",
  "per week": "week",
  month: "month",
  monthly: "month",
  "per month": "month",
  pm: "month",
  "p m": "month",
  year: "year",
  yearly: "year",
  annual: "year",
  annually: "year",
  "per year": "year",
  "per annum": "year",
  pa: "year",
  "p a": "year",
  project: "project",
  "per project": "project",
  "lump sum": "project",
};

const KIND_WORDS: Record<string, RequirementKind> = Object.fromEntries([
  ...REQUIREMENT_KINDS.map((k) => [k, k] as const),
  ...(Object.entries(REQUIREMENT_KIND_LABELS) as [RequirementKind, string][]).map(([k, label]) => [wordKey(label), k] as const),
]);

export type RequirementDraft = {
  kind: RequirementKind;
  title: string;
  organizationName: string;
  contactName: string;
  contactDesignation: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  countryCode: string | null;
  locations: string | null;
  joiningBy: string | null;
  description: string | null;
  line: {
    jobCategoryId: string | null;
    roleTitle: string;
    positions: number;
    experienceMinYears: number | null;
    experienceMaxYears: number | null;
    /** In the currency's own units as typed (converted to minor units on insert, never to another currency). */
    salaryMin: number | null;
    salaryMax: number | null;
    salaryCurrency: string | null;
    salaryPeriod: SalaryPeriod | null;
  };
};

function amountOf(value: CellPlain | undefined, label: string, problems: string[]): number | null {
  if (value === undefined || value === null) return null;
  const text = textOf(value);
  if (isBlank(text)) return null;
  const n = typeof value === "number" ? value : /^\d[\d,\s]*(\.\d+)?$/.test(text) ? Number(text.replace(/[,\s]/g, "")) : Number.NaN;
  if (!Number.isFinite(n) || n < 0 || n > MAX_AMOUNT) {
    problems.push(`${label} ${quote(text)} is not an amount. Put the number in ${label} and the currency in the Currency column`);
    return null;
  }
  return n;
}

function positionsOf(value: CellPlain | undefined, problems: string[]): number | null {
  const text = textOf(value);
  if (!text) {
    problems.push("Positions is missing");
    return null;
  }
  const n = typeof value === "number" ? value : /^\d[\d,]*$/.test(text) ? Number(text.replace(/,/g, "")) : Number.NaN;
  if (!Number.isInteger(n) || n < 1 || n > 10_000) {
    problems.push(`Positions ${quote(text)} must be a whole number from 1 to 10,000`);
    return null;
  }
  return n;
}

function yearsOf(value: CellPlain | undefined, label: string, problems: string[]): number | null {
  const parsed = parseYearsCell(value ?? null);
  if (!parsed.ok) problems.push(`${label} ${quote(textOf(value))} is not a number of years`);
  return parsed.years;
}

function dateOf(value: CellPlain | undefined, m: Matchers, problems: string[], notes: string[]): string | null {
  if (value === undefined || value === null) return null;
  const text = textOf(value);
  if (isBlank(text)) return null;
  const iso = value instanceof Date ? text : typeof value === "number" ? excelSerialToIso(value, m.date1904) : parseDateText(text);
  if (!iso || iso < "2000-01-01" || iso > "2100-12-31") {
    problems.push(`Joining by ${quote(text)} is not a valid date. Write day-month-year, for example 15-03-2027`);
    return null;
  }
  if (iso < m.today) notes.push(`Joining date ${iso} has passed`);
  return iso;
}

function salaryText(min: number | null, max: number | null, currency: string, period: SalaryPeriod): string {
  const n = (x: number) => x.toLocaleString("en-IN", { maximumFractionDigits: 4 });
  const range = min !== null && max !== null ? `${n(min)} to ${n(max)}` : min !== null ? `from ${n(min)}` : `up to ${n(max!)}`;
  return `${range} ${currency} per ${period}`;
}

function checkRequirementRow(raw: ImportRawRow, m: Matchers): CheckedRow<RequirementDraft> {
  const v = raw.values;
  const problems: string[] = [];
  const notes: string[] = [];

  const companyText = textOf(v.company);
  if (isBlank(companyText)) problems.push("Company is missing");
  else if (companyText.length > 200) problems.push("Company is too long (200 letters at most)");
  const contactText = textOf(v.contactName);
  if (isBlank(contactText)) problems.push("Contact name is missing");
  else if (!LETTER.test(contactText)) problems.push(`Contact name ${quote(contactText)} has no letters`);
  else if (contactText.length > 120) problems.push("Contact name is too long (120 letters at most)");

  const phone = phoneOf(v.phone, problems, notes);
  const email = emailOf(v.email, problems);
  if (!phone && !email) notes.push("No phone or email for the contact");

  const kindText = textOf(v.kind);
  let kind: RequirementKind = "bulk";
  if (kindText) {
    const found = KIND_WORDS[wordKey(kindText)];
    if (found) kind = found;
    else problems.push(`Kind ${quote(kindText)} is not one of: ${Object.values(REQUIREMENT_KIND_LABELS).join(", ")}`);
  }

  const tradeText = textOf(v.trade);
  let trade: CvImportTrade | null = null;
  if (tradeText) {
    trade = m.trade(tradeText);
    if (!trade) problems.push(`Trade ${quote(tradeText)} is not in our list. Pick one from the list, or leave Trade blank and type the role in Role title`);
  }
  const roleText = textOf(v.role);
  const role = roleText || trade?.name || "";
  if (!role && !tradeText) problems.push("Role title is missing (or pick a Trade)");
  else if (role.length > 160) problems.push("Role title is too long (160 letters at most)");

  const positions = positionsOf(v.positions, problems);
  const countryCode = countryOf(v.country, m, problems);

  const salaryMin = amountOf(v.salaryMin, "Salary from", problems);
  const salaryMax = amountOf(v.salaryMax, "Salary to", problems);
  const hasSalary = salaryMin !== null || salaryMax !== null;
  const currencyText = textOf(v.currency);
  let currency: string | null = null;
  if (currencyText && !isBlank(currencyText)) {
    currency = m.currency(currencyText);
    if (!currency) problems.push(`Currency ${quote(currencyText)} not found. Use the 3-letter code, for example AED, SAR or INR`);
  }
  const periodText = textOf(v.period);
  let period: SalaryPeriod | null = null;
  if (periodText && !isBlank(periodText)) {
    period = PERIOD_WORDS[wordKey(periodText)] ?? SALARY_PERIODS.find((p) => p === wordKey(periodText)) ?? null;
    if (!period) problems.push(`Salary period ${quote(periodText)} is not one of: hour, day, week, month, year, project`);
  }
  if (hasSalary) {
    if (!currencyText) problems.push("Salary has no currency. Add the currency, for example AED: we never assume one");
    if (!periodText) problems.push("Salary period is missing (hour, day, week, month, year or project)");
    if (salaryMin !== null && salaryMax !== null && salaryMin > salaryMax) problems.push("Salary from is more than Salary to");
  } else if (currency || period) notes.push("Currency or salary period given without a salary: left out");

  const experienceMin = yearsOf(v.experienceMin, "Experience from", problems);
  const experienceMax = yearsOf(v.experienceMax, "Experience to", problems);
  if (experienceMin !== null && experienceMax !== null && experienceMax < experienceMin) problems.push("Experience to is less than Experience from");

  const joiningBy = dateOf(v.joiningBy, m, problems, notes);
  const titleText = textOf(v.title);
  const title = titleText || role;
  if (title.length > 200) problems.push("Requirement title is too long (200 letters at most)");
  const designation = textOf(v.designation);
  const location = textOf(v.location);
  const description = multiLine(cellText(v.notes ?? null));

  const view: CheckedRow<RequirementDraft>["view"] = {
    row: raw.row,
    title: (companyText || "No company").slice(0, 200),
    subtitle: `${(role || tradeText || "No role").slice(0, 160)}${positions ? ` × ${positions.toLocaleString("en-IN")}` : ""}`,
    details: [
      titleText && titleText !== role ? titleText : null,
      countryCode ? (m.countryName.get(countryCode) ?? countryCode) : null,
      hasSalary && currency && period ? salaryText(salaryMin, salaryMax, currency, period) : null,
      contactText || null,
      phone ?? (textOf(v.phone) || null),
      email ?? (textOf(v.email) || null),
    ]
      .filter((d): d is string => Boolean(d))
      .map((d) => d.slice(0, 80)),
    notes,
  };
  if (problems.length || positions === null) return { row: raw.row, view, problems, draft: null, texts: textsOf(raw) };
  return {
    row: raw.row,
    view,
    problems,
    texts: textsOf(raw),
    draft: {
      kind,
      title,
      organizationName: companyText,
      contactName: contactText,
      contactDesignation: designation ? clip(designation, 120, "Contact designation", notes) : null,
      contactEmail: email,
      contactPhone: phone,
      countryCode,
      locations: location ? clip(location, 500, "Work location", notes) : null,
      joiningBy,
      description: description ? clip(description, 10_000, "Notes", notes) : null,
      line: {
        jobCategoryId: trade?.id ?? null,
        roleTitle: role,
        positions,
        experienceMinYears: experienceMin,
        experienceMaxYears: experienceMax,
        salaryMin: hasSalary ? salaryMin : null,
        salaryMax: hasSalary ? salaryMax : null,
        salaryCurrency: hasSalary ? currency : null,
        salaryPeriod: hasSalary ? period : null,
      },
    },
  };
}

export function checkRequirementRows(sheet: ImportSheet, lookups: ImportLookups): CheckedRow<RequirementDraft>[] {
  const m = buildMatchers(lookups, sheet.date1904);
  return sheet.rows.map((raw) => checkRequirementRow(raw, m));
}

// ---------------------------------------------------------------------------
// Duplicates
// ---------------------------------------------------------------------------

/** Organisations whose name matches a company in the file (by nameKey). */
export type OrgMatch = { id: string; name: string; type: "employer" | "recruitment_partner" | "institution" };
export type OrgsByName = ReadonlyMap<string, readonly OrgMatch[]>;

const ORG_TYPE_LABEL: Record<OrgMatch["type"], string> = { employer: "employer", recruitment_partner: "recruitment partner", institution: "institution" };
const LEAD_ORG_TYPE: Partial<Record<LeadImportType, OrgMatch["type"]>> = { employer: "employer", partner: "recruitment_partner", institution: "institution" };

export type ClassifiedRow<D> = CheckedRow<D> & { status: ImportRowStatus; reasons: string[]; organizationId: string | null };

/** One organisation of the right type with this exact name → linked (noted); several → not linked (noted). */
function matchOrganization(company: string | null, type: OrgMatch["type"] | undefined, orgs: OrgsByName, notes: string[]): string | null {
  if (!company || !type) return null;
  const found = (orgs.get(nameKey(company)) ?? []).filter((o) => o.type === type);
  if (found.length === 1) {
    notes.push(`Matches ${ORG_TYPE_LABEL[type]} ${found[0]!.name}`);
    return found[0]!.id;
  }
  if (found.length > 1) notes.push(`${found.length} ${ORG_TYPE_LABEL[type]}s are named ${company}: not linked to one`);
  return null;
}

/** Leads already in Leads and enquiries: phone / email / "company|contact name" → lead code. */
export type LeadExisting = {
  byPhone: ReadonlyMap<string, string>;
  byEmail: ReadonlyMap<string, string>;
  byCompanyAndName: ReadonlyMap<string, string>;
  orgs: OrgsByName;
};

export const companyAndNameKey = (company: string | null, name: string): string => `${nameKey(company ?? "")}|${nameKey(name)}`;

/**
 * Final status of each lead row, in file order: problems; then possibly already in Leads (same phone, email, or
 * company and contact name); then the same contact higher up in the file. Duplicates are added only when ticked.
 */
export function classifyLeadRows(rows: readonly CheckedRow<LeadDraft>[], existing: LeadExisting): ClassifiedRow<LeadDraft>[] {
  const seenPhone = new Map<string, number>();
  const seenEmail = new Map<string, number>();
  const seenPair = new Map<string, number>();
  return rows.map((r): ClassifiedRow<LeadDraft> => {
    const d = r.draft;
    if (!d || r.problems.length) return { ...r, status: "problem", reasons: r.problems, organizationId: null };
    const notes = [...r.view.notes];
    const organizationId = matchOrganization(d.organizationName, LEAD_ORG_TYPE[d.type], existing.orgs, notes);
    const view = { ...r.view, notes };
    const pair = d.organizationName ? companyAndNameKey(d.organizationName, d.name) : null;
    const reasons: string[] = [];
    const phoneRef = d.phone ? existing.byPhone.get(d.phone) : undefined;
    if (phoneRef) reasons.push(`Already in Leads as ${phoneRef} (same phone)`);
    const emailRef = d.email ? existing.byEmail.get(d.email) : undefined;
    if (emailRef) reasons.push(`Already in Leads as ${emailRef} (same email)`);
    const pairRef = pair ? existing.byCompanyAndName.get(pair) : undefined;
    if (pairRef) reasons.push(`Already in Leads as ${pairRef} (same company and contact name)`);
    const phoneRow = d.phone ? seenPhone.get(d.phone) : undefined;
    if (phoneRow) reasons.push(`Same phone as row ${phoneRow} of this file`);
    const emailRow = d.email ? seenEmail.get(d.email) : undefined;
    if (emailRow) reasons.push(`Same email as row ${emailRow} of this file`);
    const pairRow = pair ? seenPair.get(pair) : undefined;
    if (pairRow) reasons.push(`Same company and contact name as row ${pairRow} of this file`);
    if (d.phone && !seenPhone.has(d.phone)) seenPhone.set(d.phone, r.row);
    if (d.email && !seenEmail.has(d.email)) seenEmail.set(d.email, r.row);
    if (pair && !seenPair.has(pair)) seenPair.set(pair, r.row);
    return { ...r, view, status: reasons.length ? "duplicate" : "ready", reasons, organizationId };
  });
}

/** Open requirements (not cancelled or closed, recent) of the companies in the file. */
export type OpenRequirement = { code: string; companyKey: string; organizationId: string | null; titleKey: string; countryCode: string | null };
export type RequirementExisting = { open: readonly OpenRequirement[]; orgs: OrgsByName };

/**
 * Final status of each requirement row: problems; then possibly already there (same company or employer, same title
 * and country among open requirements); then the same requirement higher up in the file.
 */
export function classifyRequirementRows(rows: readonly CheckedRow<RequirementDraft>[], existing: RequirementExisting): ClassifiedRow<RequirementDraft>[] {
  const seen = new Map<string, number>();
  return rows.map((r): ClassifiedRow<RequirementDraft> => {
    const d = r.draft;
    if (!d || r.problems.length) return { ...r, status: "problem", reasons: r.problems, organizationId: null };
    const notes = [...r.view.notes];
    const organizationId = matchOrganization(d.organizationName, "employer", existing.orgs, notes);
    const view = { ...r.view, notes };
    const companyKey = nameKey(d.organizationName);
    const titleKey = nameKey(d.title);
    const reasons: string[] = [];
    const same = existing.open.find(
      (o) => (o.companyKey === companyKey || (organizationId !== null && o.organizationId === organizationId)) && o.titleKey === titleKey && o.countryCode === d.countryCode,
    );
    if (same) reasons.push(`Already in Requirements as ${same.code} (same company, title and country)`);
    const key = `${organizationId ?? companyKey}|${titleKey}|${d.countryCode ?? ""}`;
    const earlier = seen.get(key);
    if (earlier) reasons.push(`Same company, title and country as row ${earlier} of this file`);
    else seen.set(key, r.row);
    return { ...r, view, status: reasons.length ? "duplicate" : "ready", reasons, organizationId };
  });
}

export function countImportRows(rows: readonly { status: ImportRowStatus }[]): ImportCounts {
  const counts: ImportCounts = { ready: 0, duplicate: 0, problem: 0 };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

export function toImportRowView<D>(r: ClassifiedRow<D>): ImportRowView {
  return { ...r.view, status: r.status, reasons: r.reasons };
}

/** Rows that will be inserted: ready rows, plus the possible duplicates staff ticked (by Excel row number). */
export function rowsToImport<D>(rows: readonly ClassifiedRow<D>[], keepRows: ReadonlySet<number>): (ClassifiedRow<D> & { draft: D })[] {
  return rows.filter((r): r is ClassifiedRow<D> & { draft: D } => r.draft !== null && (r.status === "ready" || (r.status === "duplicate" && keepRows.has(r.row))));
}
