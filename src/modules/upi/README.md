# UPI payments (`src/modules/upi`)

Payments by UPI QR without a gateway: `service.ts` (payment links, payer view with QR, UTR submission, staff confirm / reject / cancel, receipt PDF, linking to resume requests and training fees), `content.ts` (client-safe labels, `formatInr`, `upiDeepLink`). Table `upi_payments`. Admin: /admin/payments (commercial.payments). Payer: /pay/<code>. Never for placement fees.
