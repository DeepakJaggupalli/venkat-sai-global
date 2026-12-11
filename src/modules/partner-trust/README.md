# Sourcing partner trust (`ops.partner_trust`)

Candidates meet our sourcing partners (recruitment partner agencies and their field agents) before they meet us.
This feature lets a candidate check that a partner is real, report a partner who asks for money, and gives staff
each partner's outcomes and reports in one place. Partners accept a code of conduct before they submit candidates.

Switch: `ops.partner_trust` (on by default, category Recruitment). The public parts also need `site.staff_check`.
With the switch off: the public check never answers "partner", the partner report kind is hidden and links are
not made, the conduct gate is open, the trust pages return 404 and their links and nav items are hidden.

## What it does

- **Public check** (`/verify-staff`): a phone number, email or partner ID card number on a partner's check list
  answers "{name} is a sourcing partner of Venkat Sai Global" with its public area. Order: team members first, then
  partners, then office contacts. Only a listed entry of a non-deleted recruitment partner whose verification is
  current is confirmed (`partnerCheckState`); suspended, expired or deleted partners fall back to "not found"
  without anyone hiding them.
- **Money reports**: the report form has the kind `partner_asked_money`. A signed-in candidate may pick one of the
  partners that submitted their own profile in the last 24 months. The report stays a `fraud_report` ticket
  (high, urgent once money was paid) with `relatedType: "organization"` and `relatedId` = the partner organisation
  (never `organizationId`, which would show it in the partner's own ticket list). It is also linked when the number,
  email or ID used is on a partner's check list (hidden or unverified partners included), but only for the money
  kinds (`PARTNER_MONEY_REPORT_KINDS`: `partner_asked_money` and `asked_money`); a fake website or job ad that copied
  a partner's contact is not linked, and a partner can be picked only with `partner_asked_money`. Staff get a staff-only
  note (how it was linked, the public check state, earlier reports) and staff with `partners.manage` get the
  `partner_trust.money_reported` notification. The reporter's subject and messages never name the partner, and
  the partner is never told.
- **People Portal card**: candidates submitted by a partner see "Our partners must never ask you for money" with
  the partners that sent their profile and the check and report links (`PartnerSafetyHomeCard`, hidden for minors and when either switch is off).
- **Code of conduct** (`/recruiter/conduct`): each partner member accepts the current `PARTNER_CONDUCT` version
  (typed full name and a tick). Stored: version, SHA-256 of `conductText()`, name, time, hashed IP and user agent.
  `submitCandidateByPartner` refuses with `conduct_not_accepted` until the member accepted the current version.
  Changing a word of the code is a legal change: raise `version` ("YYYY.N"); everyone accepts again.
- **Command Centre** (`/admin/partners/trust`, `partners.view` to read, `partners.manage` to change): every partner
  with its public check state, conduct acceptances, referred and departed candidates, money reports and
  complaints; the detail page has the referral funnel and table (outcome per submission), reports and complaints,
  the public check entry (add, edit, hide, show, remove) and the acceptances. The organisation page shows a summary
  card. Partner performance complaints now include money reports.

## Rules

- One contact confirms one thing: a value on a partner's list cannot be on the staff list or another partner's list,
  and office contacts are never added (checked in both services, with a unique index per kind and value).
- Partner IDs share the staff ID format; start them with `VSP` so they never look like staff IDs.
- Referral outcomes (`deriveReferralOutcome`): departed > selected (placement not cancelled or hired application) >
  withdrawn > not accepted (rejected or duplicate) > submitted (submitted or under review) > not selected
  (application rejected, withdrawn or closed) > interviewed > applied. The funnel is cumulative counts, no rates.
- Candidate names on the referral table only for staff with `candidates.view`; never contact details or documents.

## Public API

- `conduct.ts`: `PARTNER_CONDUCT`, `conductText()` (client-safe).
- `links.ts`: `partnerMoneyReportHref(locale?)`, `partnerTrustHref()`, `recruiterConductHref()` (client-safe).
- `rules.ts`, `labels.ts`, `schemas.ts`, `types.ts`: pure, client-safe.
- `conduct-gate.ts`: `assertPartnerConductAccepted(ctx, tx?)` (used by recruitment).
- `queries.ts`: `findConfirmingPartner`, `findPartnerIdentifierOwner`, `listReporterPartners`, the Command Centre
  reads and `getConductStatus`.
- `service.ts`: check list writes, `assertNotPartnerIdentifiers` (staff list), `acceptPartnerConduct`,
  `resolvePartnerReportLink`, `notifyPartnerMoneyReport` (used by staff-check).

## Privacy (DPDP)

- A partner is listed only with its agreement (ticked when adding, recorded in the audit log); field agents' own
  numbers only with theirs.
- The report form shows only partners that already submitted the reporter, which the candidate was told about.
- Conduct acceptances are a legal record of the partner member's agreement: kept while the partnership lasts and for
  the contract retention period; if the member's account row is deleted the user link becomes null and the typed
  name stays.
- Text for candidates is in `staff-check.json` (en, hi, te). The Hindi and Telugu copy needs a native speaker's review
  before launch. The Command Centre and Partner Portal are English.

## Tests

- Unit: `rules.test.ts`, `schemas.test.ts`, `src/components/partner-trust/partner-safety-card.test.tsx`,
  `src/app/(public)/verify-staff/_lib/i18n.test.ts`.
- Integration: `partner-trust.integration.test.ts` (own database, see the file header); the recruitment integration
  test accepts the code for its partner members and checks the gate.

## Docs to add

- DATA_MODEL (layer 42): `partner_check_entries` (one per partner organisation: public name, area, listed flag),
  `partner_check_identifiers` (kind phone / email / partner_id, canonical value, unique per kind and value),
  `partner_conduct_acceptances` (organisation, member, version, text SHA-256, typed name, IP hash, user agent, time;
  unique per organisation, member and version).
- ADMIN_GUIDE, Partners → Trust: adding a partner to the public check (agreement first, the partner's own contacts
  only, VSP partner IDs), hiding while a report is looked into, reading the referral funnel, handling a money report
  (call the candidate back on an office number before contacting the partner; never say who reported), and the code
  of conduct (new versions mean everyone accepts again).
- DPDP data map: `partner_conduct_acceptances` is a legal record (purpose: proof of the partner's agreement; kept for
  the contract retention period); partner check contacts are business contacts published with the partner's
  agreement.
- Settings reference: `ops.partner_trust` (needs `site.staff_check` for the public parts).
