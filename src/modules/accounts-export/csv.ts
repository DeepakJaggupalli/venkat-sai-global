import "server-only";

import type { XlsxColumn } from "@/lib/xlsx-export";
import { buildCsv } from "@/modules/exports/csv";

import type { VoucherRow } from "./rules";

/**
 * Tally-friendly CSV: one voucher row per entry (Date DD-MM-YYYY, Voucher Type, Voucher No, Party, Ledger, Amount,
 * Currency, Narration), written with the staff exports' CSV helper (UTF-8 with a byte order mark, CRLF, formula
 * neutralising, S.No first). Amounts are plain decimals in the currency's own decimals; the Currency column is kept
 * so a file with two currencies is never read as one. Ledgers are the names typed in Settings, blank when not set.
 */
const VOUCHER_COLUMNS: XlsxColumn<VoucherRow>[] = [
  { header: "Date", value: (r) => r.date },
  { header: "Voucher Type", value: (r) => r.voucherType },
  { header: "Voucher No", value: (r) => r.voucherNo },
  { header: "Party", value: (r) => r.party },
  { header: "Ledger", value: (r) => r.ledger },
  { header: "Amount", value: (r) => r.amount },
  { header: "Currency", value: (r) => r.currency },
  { header: "Narration", value: (r) => r.narration },
];

export function tallyCsv(rows: readonly VoucherRow[]): Uint8Array {
  return buildCsv({ rows, columns: VOUCHER_COLUMNS, maxRows: rows.length });
}
