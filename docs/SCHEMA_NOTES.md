# Venkat Sai Global — Schema notes

Companion to `docs/DATA_MODEL.md` (the brief) and the code in `src/db/schema/*.ts` (the source of truth).
This file records what was actually built, how the domains connect, the state machines, the constraints
services should rely on, and every deliberate deviation from the brief. Written during schema integration
(November 2026); keep it current when you change a schema file.

## 1. Status

| Check | Result |
|---|---|
| `npx tsc --noEmit` (whole project) | 0 errors |
| Layering (a file imports only earlier layers + `_shared` / `_constants`) | no violations |
| Duplicate export names across schema files (`export *` in the barrel) | none |
| Spine exports (DATA_MODEL §3) | all present |
| Identifier length (≤ 63 bytes; longer names are silently truncated) | all within limit |
| Index / constraint relation names (global per schema) | all unique |
| Every FK column indexed | yes, schema-wide (foundation gaps closed in migration 0001, §8) |
| `node scripts/test-db.mjs vsg_schema_integration` (fresh `drizzle-kit push`) | succeeds |
| `npm run db:migrate` (0000 + 0001) on a blank database, then `drizzle-kit push --force` twice | "No changes detected" both times — migrations and schema are in sync and push is idempotent |
| `npm run db:seed` twice on an isolated database | idempotent (reference data, roles, Super Admin, module seeds) |

Database objects created by the full schema (PostgreSQL 17): **145 tables, 440 foreign keys, 256 CHECK
constraints, 33 unique constraints, 774 indexes** (including primary-key and unique-constraint indexes) and
7 generated `tsvector` columns.

| Layer | File | Tables | Columns |
|---|---|---|---|
| 1 | taxonomy.ts | 9 | 77 |
| 2 | core.ts | 3 | 74 |
| 3 | identity.ts | 7 | 64 |
| 4 | organizations.ts | 4 | 52 |
| 5 | system.ts | 13 | 130 |
| 6 | employers.ts | 3 | 55 |
| 7 | partners.ts | 4 | 68 |
| 8 | candidates.ts | 10 | 191 |
| 9 | operations.ts | 11 | 220 |
| 10 | jobs.ts | 7 | 117 |
| 11 | training.ts | 17 | 315 |
| 12 | recruitment.ts | 20 | 331 |
| 13 | commercial.ts | 17 | 284 |
| 14 | notifications.ts | 4 | 56 |
| 15 | content.ts | 8 | 149 |
| 16 | analytics.ts | 8 | 82 |
| | **total** | **145** | |

There are no SQL migrations yet (`drizzle/` does not exist). The first `npm run db:generate` captures this
schema; `npm run db:push` is for local and test databases only.

## 2. Rules every schema file follows (beyond DATA_MODEL §2)

These come from making `drizzle-kit push` idempotent with drizzle-kit 0.31 and from the integration review.
Follow them when you add tables, or the next push will re-create objects on every run.

1. **Empty-array defaults are insert-time defaults.** Array columns that default to empty use
   `.notNull().$defaultFn(() => [])` — Drizzle fills `[]` when an insert omits the column. There is no database
   default: drizzle-kit 0.31 reads an empty-array default back as `'{""}'` and would re-issue
   `ALTER COLUMN … SET DEFAULT` on every push. Consequence: **raw SQL inserts must supply these columns**
   (they fail with `23502 not_null_violation` otherwise). Do not use `emptyTextArray` from `_shared.ts` for new
   columns. Non-empty array defaults are written as JS arrays (`.default(["email", "in_app"])`), which round-trip.
2. **No `unique(...).nullsNotDistinct()`.** drizzle-kit 0.31 introspects every unique constraint as NULLS
   DISTINCT, so such constraints are dropped and re-added on every push. Where a nullable column must count as
   one value, use a unique **expression index** with `coalesce(col, sentinel)` (`''` for text,
   `'00000000-0000-0000-0000-000000000000'::uuid` for uuid). The index keeps the constraint-style `_uq` name, so
   unique violations still report it (`error.constraint`).
3. **Expression indexes are all-SQL.** drizzle-kit marks every column of an index that contains an expression as
   an expression, so write plain columns of such an index as `sql\`${t.col}\`` too. PostgreSQL still stores them as
   plain key columns (the leading column of such an index serves an FK on that column).
4. **Operator classes via `.op()`**: `index("x").using("gin", t.name.op("gin_trgm_ops"))`, never
   `sql\`${t.name} gin_trgm_ops\`` (seen as an expression → re-created on every push).
5. **Column order of composite keys.** drizzle-kit's FK introspection returns composite-FK columns either in
   table column (attnum) order or in alphabetical order, depending on the catalog query plan (observed:
   alphabetical right after the tables are created, attnum once statistics exist). A composite FK is stable only when its column
   lists follow **both** orders on **both** tables. That is why `applications.currentStageId` is declared before
   `workflowId` (→ `workflow_stages (id, workflow_id)`), and why `currency` is declared before the id columns in
   invoices, invoice_lines, payments, coupon_redemptions, refunds, partner_settlements and partner_settlement_lines
   (FKs reference `(currency, id)`). Unique constraints and composite primary keys are read back in table column
   order: declare their columns in that order (`invoices_currency_id_uq` on `(currency, id)`).
6. **Name an FK explicitly** (`foreignKey({ name: "<table>_<what>_fk", … })`) when the generated name
   `<table>_<cols>_<target>_<cols>_fk` would exceed 63 bytes.
7. **Money**: `*Minor` bigint + an ISO-4217 currency column that references `currencies.code` (and is indexed,
   like every FK). Ranges keep min ≤ max by CHECK; amount and currency come together by CHECK.
8. **Codes**: every human code column has a unique index (`<table>_code_uq`).
9. **Search**: generated `tsvector` columns use only IMMUTABLE expressions — `setweight(to_tsvector('simple'::regconfig,
   coalesce(col, '')), 'A') || …` over text columns. Arrays and joined names are denormalised into text columns
   the owning service maintains (`skillsText`, `categoryNameCache`, `preferredRolesText`, `searchText`).

### Upserts against the coalesce unique indexes

PostgreSQL cannot infer an expression index from a column list, so `onConflictDoNothing({ target: [cols] })` /
`onConflictDoUpdate({ target })` do **not** work for: `job_locations_place_uq`, `candidate_preferred_locations_place_uq`,
`partner_territories_org_area_uq`, `application_workflows_org_key_uq`, `tax_rates_definition_uq`,
`media_folders_parent_name_uq`, `partner_assignments_open_uq`, `application_workflows_default_uq`,
`duplicate_flags_pair_uq`. Use `onConflictDoNothing()` without a target (any unique violation), or
select-then-insert/update inside a transaction, or replace child lists (delete + insert) in one transaction.

## 3. Spine and cross-domain relationships

```
users ─1:1─ candidate_profiles ──< applications >── jobs >── organizations (nullable: Venkat Sai-managed)
  │               │                    │   │            └── requirement_requests >── organizations / leads
  │               │                    │   └── workflow (application_workflows) + current stage (workflow_stages, composite FK)
  │               │                    ├──< interviews ──< interview_participants / interview_feedback
  │               │                    ├──< offers ── placements (1 per application) ── mobilisation_records ──< checklist items
  │               │                    └──< application_stage_history / answers / notes
  │               ├──< enrolments >── batches >── courses (org nullable = Venkat Sai course)
  │               ├──< skill_assessments >── assessment_centres ;  certificates >── course / batch / enrolment / skill_assessment
  │               └──< partner_submissions >── partner_assignments >── requirement_requests | jobs ;  candidate_attributions
organizations ─1:1─ company_profiles | partner_profiles | institution_profiles | billing_profiles
organizations ──< subscriptions >── plans ;  credit_ledger ;  invoices ──< invoice_lines / payments ──< refunds
```

Soft references (uuid without FK, because the target is in a later layer or polymorphic) — services validate them:

| Column | Points at | Why soft |
|---|---|---|
| `candidate_credentials.certificateId` (unique) | `certificates.id` | later layer (training) |
| `candidate_skills.skillAssessmentId` (indexed) | `skill_assessments.id` | later layer |
| `requirement_lines.jobId` (indexed) | `jobs.id` | later layer |
| `jobs.workflowId` | `application_workflows.id` | later layer (null = org default, else platform default) |
| `job_promotions.referenceId` | subscription / credit_ledger / invoice | later layer |
| `skill_assessments.applicationId`, `campus_drive_registrations.applicationId` (indexed) | `applications.id` | later layer |
| `placement_outcomes.placementId` (partial unique) | `placements.id` | later layer |
| `profile_unlocks.creditLedgerId` | `credit_ledger.id` | later layer |
| `placements.invoiceId` | `invoices.id` | later layer |
| `organization_members.branchId` | `company_branches.id` | later layer |
| `*Ids` arrays (`preferredCategoryIds`, `blockedOrganizationIds`, `mediaFileIds`, `attachmentFileIds`, `jobIds`, `skillIds`, `planIds`, …) | various | arrays cannot carry FKs |
| `internal_notes.entityId`, `media_usages.entityId`, `support_tickets.relatedId`, `tasks.relatedId`, `message_threads.contextId` | any entity | polymorphic |

## 4. Domains

Format per domain: tables (one line each) · key relationships · state machines · notable constraints ·
deviations from DATA_MODEL and why. "Business record" = deletion of the parent is blocked (`restrict`) instead of
silently cascading.

### 4.1 Foundation (layers 1–5, owned by the foundation team)

- **taxonomy**: currencies, countries, states, languages, industries, job_categories, skills (trigram index on
  name), education_levels, qualification_types.
- **core**: users (every person), organizations (`type` employer | recruitment_partner | institution; soft delete),
  files (all binaries; storage driver + scan status).
- **identity**: sessions, oauth_accounts, verification_tokens, user_two_factor, roles (`roles_scope_key_org_uq`:
  unique expression index over scope, key, coalesce(organization_id, nil uuid)), user_roles, consent_records
  (append-only ledger).
- **organizations**: organization_members, organization_invitations, organization_verifications, organization_documents.
- **system**: file_access_grants, background_jobs, code_sequences, platform_settings, feature_flags,
  rate_limit_buckets, audit_logs, security_events, data_access_logs, data_requests, approval_requests
  (`approval_requests_open_uq`: one open request per type + entity), approval_events, dev_outbox.
  Switch history (Modules, Change history) has no table of its own: it reads `audit_logs` rows with
  `entity_type = 'feature_flag'` (never purged) plus `feature_flags.updated_by_user_id` / `updated_at`. Switch
  areas, descriptions and parents live in code (`src/config/feature-meta.ts`), not in the database.

### 4.2 employers.ts (layer 6) — 3 tables

| Table | Purpose |
|---|---|
| company_profiles | Employer-specific public profile, 1:1 `organizations` (PK = organizationId, cascade). Self-declared; shown only while the org is public and verified. |
| company_branches | Offices, plants, project sites and camps (job locations, interview venues, member assignment). Deactivate with `isActive`. |
| employer_contracts | Commercial agreements with Venkat Sai (subscription, managed recruitment, RPO, bulk supply, enterprise, testing, training). Business record. |

- Relationships: all three hang off `organizations`; `company_profiles.defaultCurrency` → currencies;
  `employer_contracts.accountManagerUserId` → users (staff).
- State machine: `employer_contracts.status` draft → active → expired | terminated (`terminatedAt` required).
- Constraints: `company_branches_org_name_uq`, `company_branches_org_hq_uq` (one headquarters),
  `employer_contracts_start_required_chk` (non-draft needs `startsOn`), `employer_contracts_dates_chk`.
- Deviations: `headquartersCountry` → `headquartersCountryCode` (FK); added `publicContactPhone`, typed
  `socialLinks`; branches gained address, timezone, `isActive`; contract types add `testing_services` and
  `training_services` (the business also sells welding tests and training); contract `terms` is a typed JSON
  (fees in minor units + currency, SLA).

### 4.3 partners.ts (layer 7) — 4 tables

| Table | Purpose |
|---|---|
| partner_profiles | Recruitment-partner profile, 1:1 `organizations`. Self-declared claims are internal; `qualityScore` is computed from outcomes. |
| partner_licences | Licences / registrations (India Recruiting Agent under the Emigration Act 1983, foreign licences, …) with Venkat Sai verification. Soft delete. |
| partner_agreements | Versioned, immutable agreement snapshots (SHA-256) + acceptance evidence. Business record. |
| partner_territories | Sourcing / placement territories; `isAuthorised` set by staff. |

- State machines: licence `verificationStatus` pending → verified | rejected → expired (task);
  agreement `status` pending → active → superseded | expired | terminated.
- Constraints: `partner_licences_org_number_uq` (one live record per licence), `partner_licences_verified_chk`
  (verified needs file + `verifiedAt`), `partner_licences_india_ra_country_chk` / `_foreign_country_chk`,
  `partner_agreements_one_active_uq`, `partner_agreements_active_accepted_chk`,
  `partner_territories_org_area_uq` (coalesce index: one whole-country row per partner and country).
- Deviations: country columns named `*CountryCode` (FK); licence types add `travel_agency_licence`; agreements add
  `termsSha256`, issuer, typed acceptance name and supersession chain; status adds `expired`; territories add
  staff authorisation. Partner fees are paid by Venkat Sai (no candidate charges).

### 4.4 candidates.ts (layer 8) — 10 tables

| Table | Purpose |
|---|---|
| candidate_profiles | One profile per person (1:1 users, cascade). Career data, preferences, overseas readiness, discovery settings, search vector. |
| candidate_education | Education history with per-row staff verification. |
| candidate_experience | Work history; reference contacts are private (staff only, logged). |
| candidate_credentials | Certificates / licences / qualifications; Venkat Sai credentials must link a platform certificate. Soft delete. |
| candidate_skills | Skills from the taxonomy; `verified` only via assessment or credential. |
| candidate_languages | Working languages and proficiency. |
| candidate_documents | Identity, education, experience, medical, travel documents (private files; numbers encrypted + last 4). Soft delete. |
| candidate_portfolio_items | Work samples; videos limited to YouTube / Vimeo https URLs. Soft delete. |
| candidate_privacy_settings | Candidate-controlled disclosure (PK = candidateId); protective defaults. |
| candidate_preferred_locations | Preferred work locations in priority order. |

- Relationships: children cascade from `candidate_profiles`; `sourcedByPartnerOrgId` → organizations (set null);
  profiles referenced by applications, submissions, enrolments, assessments or certificates cannot be hard-deleted —
  erasure anonymises (privacy module).
- State machines: item `verificationStatus` unverified → pending → verified | rejected; profile
  `verificationLevel` none → basic → documents_verified → skills_assessed (staff / services only);
  `visibility` public_to_employers | verified_employers | venkat_sai_only (default) | hidden.
- Constraints: `candidate_profiles_user_uq`, `candidate_profiles_expected_salary_chk`,
  `candidate_credentials_issuer_chk`, `candidate_credentials_certificate_uq`, `candidate_skills_verified_chk`,
  `candidate_skills_candidate_skill_uq`, `candidate_languages_candidate_language_uq`,
  `candidate_portfolio_items_video_url_chk`, `candidate_preferred_locations_place_uq` (coalesce index).
- Privacy: gender, date of birth, legal name and nationality are never indexed or in the search vector; the
  passport number is encrypted with a keyed blind index (`passportNumberHash`) for duplicate detection only.
  Search vector: headline + current title (A), roles + skills (B), city + region (C).
- Services maintain: `skillNamesCache`, `skillsText`, `preferredRolesText`, `profileCompleteness`,
  `passportNumberHash = hmacToken(normalised, "passport")`, `*Encrypted` + `*Last4`.
- Deviations: added `legalName`, `currentEmployerName`, `genderSelfDescription`, `emigrationCheckStatus`
  (ECR / ECNR / not_applicable — India eMigrate), `passportNumberHash`, `createdByUserId`, denormalised search
  text columns; `sourcedByPartnerOrgId` is a real FK (organizations is an earlier layer); visibility defaults to
  `venkat_sai_only` (privacy by default); `expectedSalaryCurrency` references currencies (integration).

### 4.5 operations.ts (layer 9) — 11 tables

| Table | Purpose |
|---|---|
| leads | CRM pipeline for prospective employers, partners, institutions, candidates (code LEAD). Trigram search on name / organisation. |
| requirement_requests | Workforce / bulk manpower requirement header (code REQ); public submissions have no organisation. Search vector. |
| requirement_lines | One trade / role per requirement (positions, experience, salary range + currency + period). |
| support_tickets | Helpdesk incl. formal grievances (code TKT, grievance code GRV), SLA timestamps. Search vector. |
| ticket_messages | Append-only ticket conversation; `isInternal` = staff-only note. |
| enquiries | Public contact-form submissions (code ENQ) → leads or tickets. |
| tasks | Internal staff to-dos linked to any entity. |
| internal_notes | Staff-only or organisation-internal notes on any entity. Soft delete. |
| message_threads | Staff ↔ organisation / candidate conversations with a context. |
| message_thread_participants | Who can read / post; read position (PK thread + user). |
| messages | Append-only thread messages; moderation hides via `deletedAt`. |

- State machines: lead new → contacted → qualified → proposal → won | lost (nurturing aside);
  requirement draft → submitted → under_review → approved → sourcing → in_progress → partially_filled → filled →
  closed (on_hold, cancelled); ticket open → pending_staff ⇄ pending_requester → on_hold → resolved → closed;
  enquiry new → in_progress → responded → closed (spam); task todo → in_progress → done | cancelled;
  thread open → closed.
- Constraints: `requirement_requests_submitted_chk` (non-draft needs `submittedAt`), `_quote_chk` (amount ⇔
  currency), `requirement_lines_salary_chk`, `support_tickets_grievance_chk` (grievance ⇔ grievance type; GRV code
  only on grievances), `support_tickets_grievance_code_uq`, `ticket_messages_internal_chk` (requesters cannot post
  internal notes), `enquiries_contact_chk` (email or phone), `internal_notes_scope_chk`.
- Deviations: requirement status adds `draft` (Employer Portal drafts); requirement `source`, contact consent and
  privacy-notice version, attachments and approval link added; tickets add channel, tags, locale, grievance type
  and register code, SLA breach / escalation stamps, data-request link; tasks add organisation scope.

### 4.6 jobs.ts (layer 10) — 7 tables

| Table | Purpose |
|---|---|
| jobs | Job postings (code JOB, unique slug); `organizationId` null = Venkat Sai-managed confidential job. Search vector + trigram on title. Soft delete. |
| job_skills | Skills a job asks for (PK job + skill). |
| job_locations | Extra locations with openings for multi-location postings. |
| job_screening_questions | Application-time questions; knockout rules only flag, never auto-reject. |
| saved_jobs | Bookmarks (PK user + job). |
| job_alerts | Saved searches sending daily / weekly digests. |
| job_promotions | Featured / boosted / homepage windows paid by subscription, purchase or admin grant. |

- Relationships: jobs → organizations (restrict), requirement_requests (set null), job_categories, industries,
  education_levels, currencies; children cascade from jobs.
- State machine: draft → pending_approval → published ⇄ paused → closed → archived; pending_approval →
  changes_requested | rejected. `closedReason` filled | cancelled | expired | duplicate | other.
- Constraints: `jobs_owner_chk` (no organisation ⇒ Venkat Sai-managed), `jobs_salary_range_chk`,
  `jobs_salary_currency_chk`, `jobs_experience_range_chk`, `jobs_external_apply_chk`,
  `job_screening_questions_options_chk`, `job_locations_place_uq` (coalesce index), `job_promotions_window_chk`.
- Fairness: no age, gender, religion, caste or marital-status columns by design; the search vector contains no
  employer name (confidential jobs).
- Services maintain: `skillsText`, `categoryNameCache`, `isOverseas`, `viewCount`, `applicationCount`,
  `verifiedEmployer` (snapshot at publication).
- Recruiting agent (CONVENTIONS §15.2, overseas job ads must show the recruiting agent's licence):
  `recruitingAgentLicenceId` (FK partner_licences, set null), `recruitingAgentName`,
  `recruitingAgentCertificateNumber`, `recruitingAgentCertificateValidUntil` (date),
  `recruitingAgentVerifiedAt`, `recruitingAgentVerifiedByUserId` (FK users, set null); indexes
  `jobs_recruiting_agent_licence_idx`, `jobs_recruiting_agent_verified_by_idx`; check `jobs_recruiting_agent_chk`
  (verified ⇒ name and certificate number present). Added in migration 0001.
- Deviations: added `isConfidential`, `employerReference`, `moderationNote`, `closedReason`, soft `workflowId`;
  accommodation / food / transport are tri-state (null = not stated); alert `lastRunAt` watermark; promotion
  `cancelledAt`; `salaryCurrency` references currencies (integration).

### 4.7 training.ts (layer 11) — 17 tables

| Table | Purpose |
|---|---|
| institution_profiles | Institution profile, 1:1 organizations; `isAuthorisedCertificateIssuer` set only by staff. |
| courses | Training programmes (code CRS); organisation null = Venkat Sai course; explicit fee type. Search vector. Soft delete. |
| course_modules | Syllabus units. |
| batches | Scheduled runs of a course (code BAT). |
| batch_instructors | Instructors (platform users or external names). |
| enrolments | A candidate's place in a batch (one per candidate + batch); fee snapshot. |
| attendance_sessions / attendance_records | Sessions and per-enrolment attendance. |
| course_assessments / assessment_scores | Tests within a batch and learner scores. |
| assessment_centres | Venkat Sai testing facilities (capabilities are equipment, not accreditation). |
| skill_assessments | Venkat Sai trade / welding / practical tests (code ASM); retests chain to the earlier attempt. |
| certificates | Issued credentials (code CRT) with explicit issuer type and an unguessable public verification code. Never deleted — revoke or replace. |
| campus_drives / campus_drive_registrations | Hiring drives (code DRV) and candidate registrations. |
| internship_programmes | Internships with explicit stipend type. |
| placement_outcomes | Learner employment outcomes; self-reported until verified. |

- Relationships: enrolments, skill_assessments, certificates and placement_outcomes reference candidate_profiles
  with restrict (business records); certificates link course / batch / enrolment / skill_assessment.
- State machines: course draft → pending_approval → published | changes_requested | rejected → archived;
  batch planned → open → full → in_progress → completed (cancelled); enrolment applied → confirmed | waitlisted |
  rejected → in_progress → completed | dropped | cancelled; skill assessment scheduled → completed | no_show |
  cancelled with result pending → pass | fail | retest; certificate active → revoked | expired; campus drive
  planned → open → completed | cancelled; internship draft → open → closed → completed (cancelled).
- Constraints: `courses_fee_chk` (fixed ⇔ amount + currency), `courses_accreditation_body_chk`,
  `certificates_issuer_chk` (venkat_sai ⇒ no issuer org; institution_completion ⇒ issuer org; accredited_external ⇒
  accreditation body), `certificates_active_assessment_uq` / `_active_enrolment_uq` (idempotent issuance),
  `skill_assessments_result_chk` (a result only when completed), `enrolments_batch_candidate_uq`,
  `internship_programmes_stipend_chk`, `placement_outcomes_verified_chk`.
- Honesty rules: Venkat Sai results are never presented as externally accredited; process / position / standard
  are free text that never implies an external certification; public outcome figures use verified rows only.
- Deviations: `skill_assessments.certificateId` from the brief is replaced by `certificates.skillAssessmentId`
  (the authoritative link, avoids two-way soft references); courses use `feeType` + `languageCodes`; status adds
  `changes_requested` / `rejected`; enrolment status adds `rejected`, result adds `not_applicable`; institution kinds
  add `polytechnic`, `other`; batches link requirement requests (training for an employer requirement).

### 4.8 recruitment.ts (layer 12) — 20 tables

| Table | Purpose |
|---|---|
| application_workflows | Configurable pipelines; organisation null = platform workflow, looked up by `key`. |
| workflow_stages | Ordered stages mapped onto fixed categories, with candidate labels (+ Hindi / Telugu translations). |
| applications | Candidate × job (code APP), unique per pair; frozen profile snapshot and consent. |
| application_stage_history | Append-only stage moves with internal and candidate-visible notes. |
| application_answers | Screening answers with a snapshot of the question. |
| application_notes | Internal notes with visibility staff_only / staff_and_employer / staff_and_partner. |
| talent_lists / talent_list_items | Shortlists, saved candidates, projects, talent pools. |
| profile_unlocks | Contact-detail access an organisation obtained (one row per org + candidate). |
| interviews / interview_participants / interview_feedback | Interview rounds and trade tests (code INT), panel, structured feedback. |
| offers | Employment offers (code OFR); at most one open offer per application. |
| placements | Confirmed hires (code PLC), one per application; replacement chain; fee. |
| mobilisation_records / mobilisation_checklist_items | Overseas deployment (code MOB): medical, visa, eMigrate clearance, PDOS, travel; checklist with responsible party. |
| partner_assignments | Requirement / job assigned to a partner with targets and commission terms. |
| partner_submissions | Candidates submitted by partners (code SUB); consent required to accept. |
| candidate_attributions | Which partner owns a candidate for commission (one active per candidate). |
| duplicate_flags | Possible duplicate profiles (one row per unordered pair). |

- Relationships: applications → jobs, candidate_profiles, workflow and current stage (composite FK guarantees the
  stage belongs to the workflow); offers / placements → applications (restrict); mobilisation → placement
  (cascade); submissions → assignment of the same partner (composite FK) → application once accepted.
- State machines: stage categories applied → screening → assessment → interview → decision → offer → pre_joining →
  joined, plus terminal closed / rejected / withdrawn; `applications.status` is derived (joined → hired,
  rejected → rejected, withdrawn → withdrawn, closed → closed, else active); interview scheduled ⇄ rescheduled →
  completed | cancelled | no_show, outcome pending → passed | failed | on_hold, candidate response pending →
  confirmed | declined | reschedule_requested; offer draft → issued → accepted | declined | withdrawn | expired;
  placement pending_joining → mobilising → joined → completed (replacement_required, cancelled); mobilisation
  not_started → documents_pending → medical → visa_processing → emigration_clearance → travel_booked → departed →
  arrived → completed (on_hold, cancelled); assignment active ⇄ paused → completed | revoked; submission submitted →
  under_review → accepted | rejected | duplicate (withdrawn); attribution active → expired | disputed | revoked;
  duplicate flag open → confirmed_duplicate | not_duplicate | merged.
- Constraints: see the catalogue in §5 (`applications_job_candidate_uq`, `applications_current_stage_fk`,
  `offers_application_open_uq`, `placements_application_uq`, `partner_submissions_consent_chk`, …). Note:
  `partner_submissions.consentRecordId` is `ON DELETE SET NULL`, but `partner_submissions_consent_chk` makes a
  consent record referenced by an *accepted* submission undeletable (evidence is kept).
- Privacy: rejection reasons are structured and job-related only (no personal characteristics); medical fields
  hold outcomes, never diagnoses; visa numbers encrypted + last 4.
- Deviations: interviews track `candidateResponse` + `candidateRespondedAt` instead of `candidateConfirmedAt`;
  added `rejectionReasonCode`, `sharedWithEmployerAt`, `consentRecordId`, offer supersession, placement
  replacement chain and partner copy, mobilisation dates / references, checklist responsible party; duplicate
  match fields add `passport_number` (keyed hash); `partner_submissions.consentRecordId` is a real FK (identity is an
  earlier layer); attribution status adds `revoked`; `application_workflows_org_key_uq` is a coalesce index (§2);
  salary / fee currencies reference currencies (integration).

### 4.9 commercial.ts (layer 13) — 17 tables

| Table | Purpose |
|---|---|
| plans / plan_prices / plan_features | Plans per audience (base or add-on), prices per currency + interval, entitlement limits. Nothing seeded. |
| subscriptions | An organisation's plan; at most one live base subscription; price snapshotted. |
| credit_ledger | Append-only entitlement / credit ledger with per-key sequence and idempotency key. |
| billing_profiles | Organisation billing details (1:1), copied into invoices at issue. |
| tax_rates | Tax definitions (GST CGST / SGST / IGST, VAT…) versioned by effective date. |
| invoices / invoice_lines | Invoices and credit notes in their own currency (code VSG-INV-YYYY-…, assigned at issue). |
| coupons / coupon_redemptions | Discount codes and their uses. |
| payments | Gateway and offline payments (code PAY); unique per provider payment id. |
| refunds | Refunds (code RFD) through the approval inbox; credit note link. |
| disputes | Billing disputes and chargebacks. |
| payment_webhook_events | Idempotent inbox of signature-verified gateway webhooks. |
| partner_settlements / partner_settlement_lines | Periodic partner payouts (code STL) with normalised lines. |

- Relationships: invoice lines, payments and coupon redemptions on an invoice are held to the invoice currency by
  composite FKs `(currency, invoice_id) → invoices (currency, id)` (lines also `ON UPDATE CASCADE`, so changing a
  draft's currency moves its lines); refunds to the payment currency; settlement lines to the settlement
  currency. Targets: `invoices_currency_id_uq`, `payments_currency_id_uq`, `partner_settlements_currency_id_uq`.
- State machines: subscription trialing → active ⇄ past_due / paused → cancelled | expired; invoice draft → issued →
  partially_paid → paid → refunded (overdue; void); payment pending → succeeded | failed → partially_refunded →
  refunded; refund requested → approved → processing → completed | failed (rejected); dispute open → under_review →
  resolved | rejected; settlement draft → pending_approval → approved → paid (disputed, cancelled); webhook
  received → processed | failed | ignored.
- Constraints: `subscriptions_live_base_uq`, `credit_ledger_org_key_seq_uq` (concurrent writers collide and retry),
  `credit_ledger_idempotency_uq`, `credit_ledger_delta_chk`, `invoices_totals_chk` (total = subtotal − discount +
  tax), `invoices_issued_chk` (issued ⇒ code + snapshots), `invoices_credit_note_chk`, `invoice_lines_amount_chk`,
  `coupons_redemptions_chk` (never over the cap), `payments_provider_ref_uq`, `payments_refund_status_chk`,
  `payment_webhook_events_provider_event_uq`, `partner_settlements_period_uq`,
  `partner_settlement_lines_placement_fee_uq` (a placement fee is settled once), `tax_rates_definition_uq` (coalesce index).
- Deviations: plans add `kind` (base | add_on), `isDefault`, `contactSalesOnly`; invoices add document type
  (credit notes), tax treatment, buyer / seller snapshots (instead of one `billingSnapshot`), refunded amount;
  invoice lines carry `currency` and frozen tax components; partner settlement `lineItems` JSON became the
  `partner_settlement_lines` table (each placement fee settled at most once, enforced); refunds add `failed`,
  settlements add `cancelled`. `plan_features.entitlementKey` and `credit_ledger.entitlementKey` are typed with
  `EntitlementKey` (type-only import from `src/modules/commercial/entitlements.ts`).

### 4.10 notifications.ts (layer 14) — 4 tables

| Table | Purpose |
|---|---|
| notification_templates | Admin overrides of code templates per event + channel + locale (WhatsApp / DLT template ids). |
| notifications | In-app notification centre entries (relative links only, CHECK). |
| notification_deliveries | One row per recipient × channel with status and skip reason; masked recipient + hash. |
| notification_preferences | Opt-in / opt-out per user, category and channel (PK of the three). |

- State machine: delivery queued → sent → delivered | failed, or skipped (with `skipReason`, CHECK).
- Constraints: `notification_templates_event_channel_locale_uq`, `notifications_user_dedupe_uq`,
  `notification_deliveries_dedupe_uq`, `notifications_link_chk`, `notification_deliveries_skip_chk`.
- Deviations: added organisation scope and dedupe keys, template version tracking, more skip reasons
  (`no_template`, `recipient_inactive`, `duplicate`) and preference `source`. Event keys / categories are typed from
  `src/modules/notifications/events.ts` (type-only import).

### 4.11 content.ts (layer 15) — 8 tables

| Table | Purpose |
|---|---|
| media_folders | Media library folders (sibling names unique, also at top level). |
| media_assets | Uploaded files or YouTube / Vimeo embeds with alt text and consent tracking. Search vector. Soft delete. |
| media_usages | Where each asset is used (for "where used", deletion guard, consent withdrawal). |
| logo_permissions | Evidence that an organisation allowed its logo to be shown, per location. |
| cms_entries | Generic typed CMS entries with drafts, scheduling, versions, consent. Search vector. Soft delete. |
| cms_entry_versions | Immutable snapshot per save (history, preview, rollback). |
| announcements | Banners, tickers and notification-centre posts targeted by portal. |
| public_metrics | Credibility counters: live (computed) or manual with approval snapshot; never invented. |

- State machines: CMS entry draft → scheduled → published → archived (versions: current ≥ published);
  announcement draft → scheduled → published → expired → archived; logo permission pending → approved → expired |
  revoked; media asset active | archived; public metric mode live | manual | hidden.
- Constraints (truthfulness and consent): `media_assets_public_chk` (public ⇒ people assessed, consent not
  outstanding, images have alt text), `media_assets_consent_evidence_chk`, `cms_entries_consent_required_chk`
  (testimonials, case studies, team members publish only with consent), `cms_entries_logo_permission_chk`,
  `logo_permissions_approved_chk`, `public_metrics_display_chk` (a visible manual figure needs evidence and an
  approval snapshot equal to the current value), `announcements_link_chk`, `media_folders_parent_name_uq`
  (coalesce index).
- Deviations: media assets add `embedProvider`, `showsIdentifiablePeople`, consent dates; CMS entries add
  `scheduledVersion`, consent fields, `logoPermissionId`, `searchText`; logo permissions add `relationship`
  (a partner is never shown as a client) and evidence reference; public metrics add approval snapshot, live-value
  cache and display threshold.

### 4.12 analytics.ts (layer 16) — 8 tables

| Table | Purpose |
|---|---|
| analytics_sessions | One visit; random client ids; coarse geography; consent level. |
| analytics_events | Append-only event stream (non-personal props ≤ 4 KB). |
| analytics_heatmap_points | Click positions (not linked to sessions). |
| analytics_scroll_depth | Deepest scroll per session + path. |
| analytics_campaigns | utm_campaign descriptions and manually entered cost (minor units + currency). |
| analytics_funnels | Funnel definitions (2–20 steps). |
| analytics_daily_metrics | Daily roll-ups (PK date + metric + dimension + value), kept after raw data is deleted. |
| analytics_consent_logs | Cookie-consent receipts (random anonymous id). |

- Personal data: none stored directly — ids must match `^[A-Za-z0-9_-]{16,64}$` (cannot hold an email or phone),
  no IP address or user-agent string, paths without query strings, UTM values containing "@" rejected, heatmap
  selectors without attribute values. The only link to a person is `analytics_sessions.userId` (signed-in sessions
  with analytics consent; restricted permission, access logged). Essential-consent sessions carry no visitor or
  user id (CHECK).
- Deviations: events add `source` (client | server); sessions add `locale`, `isNewVisitor`; daily metrics add
  additive `bounces` / `total_duration` and more dimensions; funnels add a seed `key`; consent logs add `method`.

## 5. Constraint catalogue for services

Catch these (`error.code` + `error.constraint`) and turn them into user-facing messages. `23505` unique,
`23503` foreign key, `23514` check, `23502` not null.

| Constraint | Meaning |
|---|---|
| applications_job_candidate_uq | The candidate has already applied to this job (re-open the existing application). |
| applications_current_stage_fk | The stage is not part of the application's workflow. |
| offers_application_open_uq | The application already has an open (draft / issued / accepted) offer. |
| placements_application_uq | The application already has a placement. |
| partner_submissions_assignment_partner_fk | The submitting partner does not own the assignment. |
| partner_submissions_assignment_candidate_uq | The partner already submitted this candidate to this assignment. |
| partner_submissions_consent_chk | A submission cannot be accepted without a consent record. |
| partner_assignments_open_uq | The partner already has an open assignment for this requirement / job. |
| candidate_attributions_active_uq | The candidate already has an active partner attribution. |
| duplicate_flags_pair_uq | These two profiles are already flagged as a pair. |
| profile_unlocks_org_candidate_uq | The organisation already has an unlock row for this candidate (a renewal updates it). |
| application_workflows_org_key_uq / application_workflows_default_uq | Workflow key already used / the scope already has a default workflow. |
| workflow_stages_terminal_chk | The terminal flag does not fit the stage category. |
| candidate_credentials_issuer_chk | A Venkat Sai credential needs a platform certificate. |
| candidate_skills_verified_chk | A self-declared skill cannot be marked verified. |
| candidate_preferred_locations_place_uq / job_locations_place_uq | This location is already listed. |
| jobs_owner_chk | A job without an organisation must be Venkat Sai-managed. |
| jobs_salary_range_chk / jobs_salary_currency_chk | Salary minimum above maximum / salary without currency and period. |
| jobs_slug_uq | The job URL slug is taken. |
| partner_licences_org_number_uq | This licence is already recorded for the partner. |
| partner_licences_verified_chk | A licence can be verified only with its scan and a verification date. |
| partner_agreements_one_active_uq | The partner already has an active agreement (supersede it first). |
| partner_territories_org_area_uq | This territory is already declared. |
| company_branches_org_hq_uq / company_branches_org_name_uq | Only one headquarters / branch name already used. |
| requirement_requests_submitted_chk | A non-draft requirement needs a submission time. |
| support_tickets_grievance_chk | Grievance fields are inconsistent (type, register code, category). |
| enquiries_contact_chk | An enquiry needs an email address or a phone number. |
| enrolments_batch_candidate_uq | The candidate is already enrolled in this batch. |
| certificates_active_assessment_uq / certificates_active_enrolment_uq | An active certificate already exists for this assessment / enrolment. |
| certificates_issuer_chk | Issuer type and issuer details do not match. |
| skill_assessments_result_chk | A pass / fail / retest result needs a completed assessment. |
| courses_fee_chk | A fixed fee needs an amount and currency; free / on-request courses carry none. |
| subscriptions_live_base_uq | The organisation already has a live base plan. |
| credit_ledger_org_key_seq_uq | Concurrent ledger write — retry with the new balance. |
| credit_ledger_idempotency_uq | This grant / consumption was already recorded (treat as success). |
| coupons_redemptions_chk | The coupon has reached its redemption limit. |
| payments_provider_ref_uq / payment_webhook_events_provider_event_uq | Payment / webhook already recorded (idempotent replay). |
| partner_settlement_lines_placement_fee_uq | This placement fee is already in a settlement. |
| cms_entries_collection_slug_locale_uq | The slug is taken in this collection and language. |
| cms_entries_consent_required_chk | Testimonials, case studies and team members need recorded consent to publish. |
| media_assets_public_chk | A public asset needs a people assessment, consent and (images) alt text. |
| public_metrics_display_chk | A visible manual figure needs a definition, evidence and a current approval. |
| media_folders_parent_name_uq | A folder with this name already exists here. |
| help_requests_open_cv_uq / help_requests_open_user_uq | The worker already has an unresolved help request: add an event to it instead (a family report adds `family_report`). |
| worker_family_contacts_cv_slot_uq / worker_family_contacts_cv_phone_uq | The CV already has two family contacts / this number is already a family contact of the CV. |
| worker_contract_checks_cv_uq | The CV already has a contract answer (escalate the existing row; never a second one). |
| employer_papers_file_uq | The scan is already linked to another employer paper. |
| requirement_invoices_invoice_uq | The invoice already counts for a requirement. |
| employer_watch_allowances_live_uq | This subject already has a live allowance for the flag (treat as success). |
| staff_verifications_user_uq | This team member is already listed: edit their entry. |
| staff_verification_identifiers_value_uq | This phone, email or staff ID already confirms another team member. |
| employer_shortlists_code_uq | Code collision: retry. |
| employer_shortlist_items_number_uq | Someone else changed the shortlist at the same time: reload and retry. |
| employer_shortlist_items_cv_uq / employer_shortlist_items_candidate_uq | This person is already on this shortlist. |
| worker_returns_cv_uq | The placement already has a return row: update it (`onConflictDoNothing({ target: cvSubmissionId })`, then lock it). |

## 6. Changes made during schema integration

Domain files (owned by the integrator after the domain schema work):

- All empty-array defaults (38 columns: employers 5, partners 3, candidates 8, operations 6, jobs 1,
  training 9, commercial 2, content 4) → `.$defaultFn(() => [])` (rule 1); the per-file `emptyUuidArray`
  helpers were removed.
- `job_alerts.channels` default → JS array `["email", "in_app"]` (round-trips).
- `unique().nullsNotDistinct()` → coalesce unique indexes with the same names (rule 2):
  `job_locations_place_uq`, `candidate_preferred_locations_place_uq`, `partner_territories_org_area_uq`,
  `application_workflows_org_key_uq`, `tax_rates_definition_uq`, `media_folders_parent_name_uq`; added
  `application_workflows_org_idx` and `media_folders_parent_idx` because the coalesce expression no longer
  indexes those FKs.
- `partner_assignments_open_uq`: plain column written as SQL (rule 3).
- `jobs_title_trgm_idx`, `leads_name_trgm_idx`, `leads_org_name_trgm_idx`: `.op("gin_trgm_ops")` (rule 4).
- `applications`: `currentStageId` declared before `workflowId` so `applications_current_stage_fk` round-trips (rule 5).
- Commercial composite currency FKs made plan-independent (rule 5): `currency` declared first in invoices, payments
  and partner_settlements and before the parent id in invoice_lines, coupon_redemptions, refunds and
  partner_settlement_lines; the five FKs now list `(currency, <parent>_id) → (currency, id)`; their targets were
  renamed `*_id_currency_uq` → `invoices_currency_id_uq`, `payments_currency_id_uq`,
  `partner_settlements_currency_id_uq` with columns `(currency, id)`; `partner_settlements_currency_idx` was
  dropped as redundant with the new unique constraint.
- Currency FKs + indexes added for consistency with the other domains: `candidate_profiles.expectedSalaryCurrency`,
  `jobs.salaryCurrency`, `applications.expectedSalaryCurrency`, `offers.salaryCurrency`,
  `placements.salaryCurrency`, `placements.feeCurrency`.
- Added `candidate_skills_skill_assessment_idx` (soft-reference lookup when an assessment result changes).

Foundation files (changed only where `drizzle-kit push` was not idempotent):

- `taxonomy.ts`: `skills.synonyms` → insert-time default; `skills_name_trgm_idx` → `.op("gin_trgm_ops")`.
- `core.ts`: `users_display_name_trgm_idx`, `organizations_name_trgm_idx` → `.op("gin_trgm_ops")`.
- `identity.ts`: `roles.permissions` → insert-time default.
- `organizations.ts`: the `organization_documents.verificationId` FK got the explicit name
  `organization_documents_verification_fk` (the generated 72-byte name was truncated by PostgreSQL).

Applying to an existing local database with `npm run db:push`: drops the database defaults of those array
columns, replaces the six unique constraints with unique indexes, renames one FK and three unique constraints,
re-creates six trigram indexes and the composite currency FKs, and adds six currency FKs. Nothing is
data-destructive, but column order in an existing table never changes — rule 5 only holds on databases created
from this schema (fresh test databases, and production once migrations are generated). On an older local
database, push still works but may keep re-creating the composite currency FKs; recreate that database to clear
it (`node scripts/test-db.mjs <name>` for test databases; note that `npm run db:reset` wipes the whole local
cluster, every database included).

## 7. Open items

Items 1–4 of the integration list are resolved (see §8). Remaining:

1. `_shared.ts` still exports `emptyTextArray`, used by `push_subscriptions` and `worker_returns` (§10), whose
   array defaults push re-issues on every run. Move them to insert-time `$defaultFn(() => [])` per rule 1 (a
   migration that drops the database defaults) and use that for every new column.
2. Composite-FK column order: local databases created before integration may keep re-creating the commercial
   composite FKs on push; recreate them (`node scripts/test-db.mjs <name>`).
3. Resolved `help_requests` (and their events) have no retention rule yet; add them to a retention task (§9).
4. `employer_shortlist_items` and `worker_returns` are not yet listed in the privacy export and erasure flows (§10).
5. `worker_salary_checks` and `whatsapp_batch_recipients` are not yet in the privacy export or listed in account
   erasure; today they go only when their CV, profile or booking is deleted (cascade) or by retention (§11).
6. `referral_attributions` and `partner_conduct_acceptances` are not yet in the privacy export (§12).
7. `document_requests`, `interview_scores`, `callback_requests` and `cv_travel_steps` are not yet in the privacy
   export (worker stories are); they go with their CV, profile or booking, or by retention (§13, §14).

## 8. Stage 1 service-layer changes (migration `0001_stage1_domain_services`)

Generated with `drizzle-kit generate`; applied with `npm run db:migrate`. Verified on a blank database:
0000 + 0001 apply cleanly, `drizzle-kit push --force` then reports "No changes detected" twice, and
`npm run db:seed` is idempotent (second run inserts nothing).

- **jobs**: recruiting-agent columns, indexes and check (§4.6).
- **commercial**: `subscriptions.startedAt` (timestamptz not null default now(), anchors monthly / yearly
  allowance windows); new `pending` subscription status (TS enum only: created and invoiced, not live until
  paid); `tax_rates.taxCode` (per SAC / HSN), `notes`, `confirmedAt`, `confirmedByUserId` (FK users, set null) +
  `tax_rates_confirmed_by_idx` — seeded rates stay unconfirmed until finance confirms them;
  `tax_rates_definition_uq` now includes `coalesce(tax_code, '')`. Invoice numbers come from
  `nextGstDocumentNumber` (`VSG/2627/000123`, credit notes `VSGC/2627/000045`).
- **identity**: `roles_scope_key_org_uq` converted from `unique().nullsNotDistinct()` to an all-SQL coalesce unique
  index (same name and semantics); the roles seed now uses `onConflictDoNothing()` without a target.
- **foundation FK indexes**: `_idx` indexes on every previously unindexed FK column (organizations, consent_records,
  user_roles, organization_documents / invitations / members / verifications, approval_requests / events,
  data_access_logs, data_requests, feature_flags, file_access_grants, platform_settings, countries, industries,
  job_categories).
- **TypeScript-only (no DDL)**: CMS singleton `footer` replaced by `about` (footer columns live in `navigation`,
  footer text in `site_settings`); media consent withdrawal makes the asset internal instead of unpublishing
  entries; announcements never fan out as notifications (`sendNotification` always false);
  `AnalyticsFunnelStep.match` accepts `props` (exact-match event properties).

## 9. Worker welfare and office tools (migration `0015_worker_welfare_and_office`)

Generated with `drizzle-kit generate`. Additive only: 10 new tables with 38 foreign keys, 51 indexes and 30 CHECK
constraints; no existing table is altered. Six schema files, layers 29–34 (DATA_MODEL §1 and §4):

| Layer | File | Tables | Switch |
|---|---|---|---|
| 29 | worker-family-contacts.ts | worker_family_contacts, worker_family_messages | `ops.family_contacts` |
| 30 | help-requests.ts | help_requests, help_request_events | `ops.help_requests` |
| 31 | contract-checks.ts | worker_contract_checks | `ops.contract_checks` |
| 32 | employer-papers.ts | employer_papers | `ops.employer_papers` |
| 33 | requirement-costs.ts | requirement_costs, requirement_invoices | `commercial.requirement_costs` |
| 34 | employer-watch.ts | employer_watch_flags, employer_watch_allowances | `ops.employer_watch` |

- **One urgent staff queue.** Family reports ("we cannot reach them") are `help_requests` rows with `source = family`
  and `kind = lost_contact`; `help_requests_owner_chk` requires the CV for them, and `contact_phone` is the worker's
  CV number (E.164; the family's own number stays on `worker_family_contacts`). The only foreign key between the new
  files is `help_requests.family_contact_id → worker_family_contacts.id` (ON DELETE SET NULL), which is why layer 29
  comes before layer 30.
- **URL links, not foreign keys.** Help requests and contract checks open the watch list with
  `/admin/employer-watch/new?cv=…&source=…`; nothing in the watch-list tables points back at them.
- **Partial and expression unique indexes** (rules 2 and 3 of §2): `worker_family_messages_welcome_uq`,
  `worker_family_messages_checkin_uq`, `help_requests_open_cv_uq`, `help_requests_open_user_uq` and
  `employer_watch_allowances_live_uq` (on `flag_id` and `coalesce(requirement_id, candidate_id, cv_submission_id)`).
  Insert with `onConflictDoNothing()` without a target; services map the unique violations listed in §5.
- **Named foreign keys:** the three subject FKs of `employer_watch_allowances` are named explicitly
  (`employer_watch_allowances_requirement_fk`, `_candidate_fk`, `_cv_fk`) because the generated names exceed 63 bytes.
- **Deletes:** family contacts, family messages, contract checks and employer papers cascade with their CV or
  requirement; `requirement_costs` keeps the default (restrict), so a requirement with costs cannot be deleted, and
  costs themselves are soft-deleted (`deleted_at`); watch flags are cleared and allowances revoked, never deleted.
- **New file purposes** (`FILE_PURPOSES`, no DDL): `employer_paper` and `cost_receipt`, both private and sensitive
  (see `src/modules/files/README.md`).
- **Retention:** `family_contacts.cleanup` deletes family contacts `family_contacts.keep_days` after travel. Resolved
  help requests are not purged automatically yet (open item).

## 10. Trust and redeployment (migration `0016_trust_and_redeploy`)

Generated with `drizzle-kit generate`. Additive only: 6 new tables with 20 foreign keys, 27 indexes (7 unique, 2 of
them partial; 2 partial plain indexes) and 23 CHECK constraints; no existing table is altered and no identifier is
longer than 63 bytes. Three schema files, layers 35–37 (DATA_MODEL §1 and §4), with no foreign keys between them or
to the wave-2 tables:

| Layer | File | Tables | Switch |
|---|---|---|---|
| 35 | staff-verifications.ts | staff_verifications, staff_verification_identifiers | `site.staff_check` |
| 36 | employer-shortlists.ts | employer_shortlists, employer_shortlist_items, employer_shortlist_events | `ops.employer_shortlists` |
| 37 | worker-returns.ts | worker_returns | `ops.returning_workers` |

- **No DDL for the rest of the wave.** `fraud_report` is a new value of the text enum
  `SUPPORT_TICKET_CATEGORIES` (not in the guest `/support` list or the People Portal list); `shortlist_cv` is a new
  `FILE_PURPOSES` value (private, sensitive; see `src/modules/files/README.md`). The travel documents checklist
  (`ops.travel_documents`) and the Hindi and Telugu practice tests (`site.practice_tests_languages`) add no tables.
- **Named foreign keys** (rule 6 of §2): `staff_verification_identifiers_verification_fk`,
  `employer_shortlist_events_shortlist_fk` and `employer_shortlist_events_item_fk`. The longest generated name is
  exactly 63 bytes (`employer_shortlist_items_shortlist_id_employer_shortlists_id_fk`).
- **Partial unique indexes:** `employer_shortlist_items_cv_uq` and `employer_shortlist_items_candidate_uq` (one of
  the two subject columns is null). Insert with `onConflictDoNothing()` without a target or catch 23505.
  `worker_returns_cv_uq` is a full unique index, so `onConflictDoNothing({ target: workerReturns.cvSubmissionId })`
  works.
- **Users are never deleted:** account erasure (`src/modules/privacy/erasure.ts`) deletes the person's
  `staff_verifications` row, and its identifiers go with it (cascade).
- **Deletes:** shortlists cascade with their requirement, items with their shortlist, CV or candidate profile;
  shortlist events go with their shortlist (cascade) and lose a removed person (`item_id` set null). `cv_copy_file_id`
  keeps the default (restrict), so a CV copy stays while an item uses it. Return rows cascade with their CV;
  `new_cv_submission_id` is set null.
- **Array defaults:** `worker_returns.country_codes` and `trades` use `emptyTextArray` (`'{}'::text[]`) as a
  database default, as `push_subscriptions` already does, instead of the insert-time default of rule 1. So
  `drizzle-kit push` re-issues `ALTER COLUMN … SET DEFAULT '{}'::text[]` for them on every run (harmless, same value;
  open item 1).
- **Retention:** `staff_check.purge_reports` clears the reporter's details and screenshots of closed fraud reports
  after `staff_check.report_keep_days`; `returning_workers.daily` closes return rows untouched for a year (outcome
  `expired`) and deletes closed rows a year after closing. Shortlist rows and return rows are not yet in the privacy
  export and erasure flows (open item).

## 11. Office messaging, welfare and calendar (migration `0017_messages_salary_calendar`)

Generated with `drizzle-kit generate`. Additive only: 6 new tables with 17 foreign keys, 26 indexes (6 unique, 1 of
them partial; 20 plain, 1 of them partial) and 23 CHECK constraints; no existing table is altered. No foreign key is
named explicitly; the longest generated names are exactly 63 bytes
(`whatsapp_batch_recipients_cv_submission_id_cv_submissions_id_fk`,
`whatsapp_batch_recipients_candidate_id_candidate_profiles_id_fk`). Three schema files, layers 38–40, with no foreign
keys between them or to the wave-2 and wave-3 tables:

| Layer | File | Tables | Switch |
|---|---|---|---|
| 38 | whatsapp-messages.ts | whatsapp_templates, whatsapp_batches, whatsapp_batch_recipients, whatsapp_opt_outs | `ops.whatsapp_batches` |
| 39 | salary-checks.ts | worker_salary_checks | `ops.salary_checks` (with `ops.worker_checkins`) |
| 40 | staff-calendar-feeds.ts | staff_calendar_feeds | `ops.office_calendar`, `ops.office_calendar_feed` |

- **No DDL for the rest of the wave.** The employer scorecard and the interview and trade test guide add no tables.
- **Unique indexes services rely on:** `whatsapp_templates_built_in_uq` is partial (`built_in_key is not null`):
  insert with `onConflictDoNothing()` without a target or catch 23505. Full ones, where a target works:
  `whatsapp_batch_recipients_position_uq` and `whatsapp_batch_recipients_phone_uq` (per batch),
  `whatsapp_opt_outs_phone_uq` (`onConflictDoUpdate({ target: whatsappOptOuts.phoneHash })`),
  `worker_salary_checks_cv_month_uq` (`onConflictDoNothing({ target: [cvSubmissionId, salaryMonth] })`) and
  `staff_calendar_feeds_user_uq` (`onConflictDoUpdate({ target: staffCalendarFeeds.userId })`).
- **CHECKs worth knowing:** a recipient points at exactly one of CV, profile or booking
  (`whatsapp_batch_recipients_person_chk` uses `num_nonnulls()`, PostgreSQL 12 or later); `salary_month` is the
  first of a month; a salary answer, its status, source and answered time are set together, and `on_time` is exactly
  status `ok`; resolved exactly when `resolved_at` and `outcome` are set; `staff_calendar_feeds.types` holds 1 to 20
  kinds.
- **Array column:** `staff_calendar_feeds.types` is `text[] not null` with no default on purpose (rule 1; the
  service always writes at least one kind), so push does not re-issue a default for it.
- **Phone hashes:** `whatsapp_batch_recipients.phone_hash` and `whatsapp_opt_outs.phone_hash` are
  `hmacToken(E.164, "whatsapp-phone")`, keyed with `SESSION_SECRET`. Rotating that secret makes every opt-out and the
  duplicate and repeat-gap checks stop matching until the opt-outs are re-keyed.
- **Deletes:** recipients cascade with their batch and with the CV, profile or booking they point at; batches lose a
  deleted template (`template_id` set null). Salary rows cascade with their CV; `organization_id` is set null. A
  calendar link cascades with its user, and account erasure (`src/modules/privacy/erasure.ts`) deletes it, since users
  are anonymised, never deleted. Every user reference is set null.
- **Retention:** `whatsapp_batches.daily` closes batches left open for 14 days and deletes batches (with their
  recipients) `whatsapp_batches.keep_days` after creation; opt-outs stay until removed. `salary_checks.daily` closes
  waiting months after 35 days and deletes rows 24 months after their salary month (open items stay until resolved).
  WhatsApp recipients and salary rows are not yet in the privacy export (open item 5).

## 12. Token queue, partner trust, worker referrals and batch timetables (migration `0018_queue_partners_training`)

Generated with `drizzle-kit generate`. Additive only: 6 new tables, 16 foreign keys (all on the new tables), 27
indexes (26 on the new tables, of which 9 are unique: 3 partial and 1 an expression index; 2 other partial indexes;
plus `referrers_source_idx`) and 28 CHECK constraints (23 on the new tables, 5 on `batches`). No DROP, RENAME, ALTER
COLUMN or data change. Two foreign keys are named explicitly (`partner_check_identifiers_entry_fk`,
`partner_conduct_acceptances_org_fk`); the longest generated name is 59 bytes. Three schema files, layers 41–43, with
no foreign keys between them:

| Layer | File | Tables | Switch |
|---|---|---|---|
| 41 | walkin-queue.ts | walkin_queue_days, walkin_queue_tokens | `ops.walkin_queue` (door QR also `ops.walkin_queue_self_service`) |
| 42 | partner-trust.ts | partner_check_entries, partner_check_identifiers, partner_conduct_acceptances | `ops.partner_trust` (public parts also `site.staff_check`) |
| 43 | referral-attributions.ts | referral_attributions | runs whenever `site.referrals` is on; worker pages `talent.refer_friend` |

- **Existing tables, ADD only:** `referrers.source` (text NOT NULL DEFAULT `'refer_page'`; existing rows correctly
  become `refer_page`) with `referrers_source_idx (source, created_at)`; `batches` gets five nullable columns
  (`trade`, `trade_slug`, `class_days`, `class_start_time`, `class_end_time`) and five CHECKs (trade at most 80,
  kebab-case slug, `HH:MM` times, an end time needs a start time and is later than it, 1 to 7 ISO weekdays).
- **No DDL for the rest of the wave.** The `offer_check` support ticket category (`site.offer_check`) and the
  `attendance_certificate` issued-document kind are text-enum values only (no database check, no SQL).
- **Array columns, no database default (rule 1):** `walkin_queue_days.counters` is `text[] not null` (the service
  always writes 1 to 12 entries); `batches.class_days` is `smallint[]` and nullable: null means "no fixed
  timetable", never `[]`.
- **Unique indexes services rely on:** `walkin_queue_days_date_venue_uq` is an expression index
  (`date, lower(btrim(venue))`): no conflict target, catch 23505. `walkin_queue_tokens_booking_uq` and
  `walkin_queue_tokens_phone_uq` are partial (not null and not cancelled): catch 23505.
  `referral_attributions_counted_phone_uq (phone_hash) where outcome = 'counted'` is partial: one counted referral
  per number, race-safe; on 23505 the row is recorded as `already_known`. Full ones, where a target works:
  `walkin_queue_tokens_number_uq`, `partner_check_entries_org_uq`, `partner_check_identifiers_value_uq`,
  `partner_conduct_acceptances_org_user_version_uq` and `referral_attributions_cv_submission_uq`.
- **Token numbers and locks:** numbers come from `last_number + 1 … returning` under the day row lock. Lock order is
  the day row first (`FOR NO KEY UPDATE`), then its tokens; "call next" takes the first waiting token `FOR UPDATE
  SKIP LOCKED`.
- **CHECKs worth knowing:** door tokens need `consent_to_contact = true`; `called` needs a counter and `called_at`;
  every token status except waiting and called needs `finished_at`; phones are E.164. Partner identifiers have a
  format check per kind; conduct versions match `^[0-9]{4}[.][0-9]{1,2}$` and `text_sha256` is 64 lower-case hex
  characters. `referral_attributions.decided_by_user_id` is set only with `by_staff`, and `phone_hash` is 16 to 128
  characters. A partner identifier may not also confirm a staff member: checked in code, not SQL.
- **Phone hashes:** `referral_attributions.phone_hash` is `hmacToken(E.164, "referral-phone")`, keyed with
  `SESSION_SECRET`. There is no backfill: CVs referred before 0018 have no row and stay counted through
  `cv_submissions.referral_code`. Rotating the secret makes the one-counted-referral-per-number check stop matching
  older rows.
- **Deletes:** queue tokens cascade with their day; a deleted booking or slot sets the token link to null.
  Partner check entries cascade with the organisation and identifiers with the entry; conduct acceptances are a
  legal record: the organisation FK has no cascade (organisations are soft-deleted) and the user is set null only if
  a user row is ever removed (users are anonymised). Referral attributions cascade with the CV and the referrer.
  Every user reference is set null.
- **Retention:** `walkin_queue.daily` closes queues left open after their day and clears first names, phone numbers
  and IP hashes of tokens older than `walkin_queue.keep_days` (default 30); numbers and statuses stay for the counts.
  `offer_check.purge` clears the contact details and the worker's text of closed `offer_check` tickets
  `offer_check.keep_days` (default 180) after close. Referral attributions live as long as their CV.
  `referral_attributions` and `partner_conduct_acceptances` are not yet in the privacy export (open item 6).

## 13. Document requests, interview score sheets, worker stories and staff tasks (migration `0019_docs_reports_tasks`)

Generated with `drizzle-kit generate`. Additive only: 5 new tables, 4 new columns on `tasks`, 26 foreign keys (3
named explicitly: `document_request_items_cv_document_fk`, `document_request_items_candidate_document_fk`,
`tasks_repeated_from_fk`), 37 indexes (10 unique, 8 partial) and 33 CHECK constraints. No DROP, RENAME or ALTER
COLUMN. The longest identifier is 59 bytes and every new foreign key column has an index.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 44 | document-requests.ts | document_requests, document_request_items | `ops.document_requests` |
| 45 | interview-scores.ts | interview_score_sheets, interview_scores | `ops.interview_scores` |
| 46 | worker-stories.ts | worker_stories | `site.worker_stories` |
| 9 | operations.ts (`tasks` columns) | — | `ops.staff_tasks`, `ops.staff_tasks_summary` |

- **`tasks`, ADD only:** `recurrence` (NOT NULL DEFAULT `'none'`), `snooze_count` (NOT NULL DEFAULT 0),
  `repeated_from_task_id` and `first_due_at` (nullable); safe on a table with rows. `tasks_recurrence_due_chk` (a
  repeating task needs `due_at`) and `tasks_snooze_count_chk`. The self FK `tasks_repeated_from_fk` (set null) with
  the unique index `tasks_repeated_from_uq` makes "done → next task" idempotent: a task makes at most one next task.
  `related_type` is text, so the new values `cv_submission`, `booking_slot` and `help_request` need no SQL.
- **Data statement:** 0019 ends with an idempotent grant of `tasks.team` ("See, reassign and close everyone's
  tasks") to the `administrator` and `operations_manager` platform roles (`array_append … where not … = any`).
- **Document requests:** `document_requests_person_chk` (exactly one of CV or profile), `_closed_chk` (status open ⇔
  `closed_at` null), partial unique `document_requests_open_cv_uq` / `_open_candidate_uq` (one open request per
  person: catch 23505). Items: `_position_chk` (1–20), `_file_chk` (uploaded or accepted needs a file),
  `_upload_count_chk` (0–20) and the expression unique index on (request, kind, `coalesce(lower(title), '')`).
- **Interview scores:** `interview_scores_scores_chk` uses `jsonb_path_exists` without vars (immutable) to require
  whole numbers 1 to 5; `interview_scores_scored_chk` sets `scored_at` and `source` together and a decision needs
  `scored_at`; `interview_scores_applied_chk` sets `applied_decision` and `applied_at` together. One sheet per slot
  (`interview_score_sheets_slot_uq`) and one score row per booking (`interview_scores_booking_uq`).
- **Worker stories:** `worker_stories_withdrawn_chk`: a withdrawn story has `withdrawn_at` and no name, text, photo,
  original text or page tick. `_consent_chk` (consent unless withdrawn), `_proposal_chk` (awaiting_worker ⇔
  `proposed_text`), `_photo_chk`, `_trade_page_chk`, `_country_page_chk`; partial unique `worker_stories_active_cv_uq`.
- **Deletes and retention:** requests, sheets, scores and stories cascade with their CV, profile, slot or booking;
  user references set null. `document_requests.daily` deletes closed requests after `document_requests.keep_days`
  (default 180) with their never-accepted uploads; `interview_scores.daily` deletes sheets after
  `interview_scores.keep_months` (default 24; the applied result stays on the booking); `worker_stories.daily` deletes
  rejected and withdrawn stories after `stories.closed_keep_days` (default 90) and unused story photos;
  `staff_tasks.cleanup` deletes finished and cancelled tasks after `staff_tasks.keep_done_days` (default 365). These
  run while the switches are off too. Account erasure deletes the person's document requests and withdraws their
  stories.

## 14. Call-backs and the medical and visa tracker (migration `0020_callbacks_tracker_tools`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 2 new tables, 8 foreign keys (all on the new tables), 14 indexes (2 unique, 2 partial) and 11 CHECK
constraints. Nothing touches an existing table.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 47 | callback-requests.ts | callback_requests | `site.callbacks` |
| 48 | travel-steps.ts | cv_travel_steps | `ops.medical_visa_tracker` |

- **Call-backs:** `callback_requests_consent_chk` (consent must be true), `_closed_chk` (closed ⇔ `closed_at`),
  `_due_chk` (`due_by` ≥ `due_at`), `_attempts_chk`, `_name_chk` (≤ 120), `_note_chk` (≤ 1000). Code unique
  (`callback_requests_code_uq`). The made CV, task and lead are set null when deleted. Stored on the call-back
  (`task_id`), so `RELATED_ENTITY_TYPES` did not change. `callbacks.daily` closes requests left open for more than 30
  days and deletes closed ones after `callbacks.keep_days` (default 90).
- **Travel steps:** one row per CV (`cv_travel_steps_cv_uq`, cascade with the CV). `mobilisation_records.placement_id`
  is NOT NULL, so website CVs get this twin table with the same vocabulary (`EMIGRATION_CLEARANCE_STATUSES`).
  `_visa_number_chk` sets the encrypted visa number and its last 4 together; date order checks for visa and
  stamping; `_text_chk` (notes ≤ 2000, centre ≤ 200).
- **Wave 8 (privacy self-service, Today board, People Portal home, day badges, employer guided form):** no schema
  change; they reuse `data_requests`, `data_access_logs` and `requirement_requests` (`status = 'draft'`).

## 15. Post everywhere and the share kit (migration `0021_post_everywhere`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 3 new tables, 1 new nullable column (`cv_submissions.share_site`), 4 foreign keys, 12 indexes (3
unique, 2 partial) and 11 CHECK constraints.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 49 | social-posts.ts | social_posts | `social.posting` |
| 50 | social-post-choices.ts | social_post_choices | `social.publish_ticks` |
| 51 | share-kit.ts | share_kit_visits | `social.share_kit_links` |

- **social_posts:** text enums from `SOCIAL_CHANNELS`, `SOCIAL_POST_ACTIONS`, `SOCIAL_POST_STATUSES`,
  `SOCIAL_SOURCE_TYPES` (validated in TS, not in SQL). Checks: `_source_chk` (source id null ⇔ test post),
  `_google_action_chk` (Google rows use url_updated / url_deleted, every other channel `post`), `_job_google_chk`
  (job rows go to Google only), `_title_chk` (not blank, ≤ 300), `_posted_chk` (posted ⇔ `posted_at`),
  `_attempts_chk`, `_error_chk` (≤ 1000). `social_posts_one_post_uq` (channel, source type, source id where action =
  post) makes "one post per item per channel"; Google notices may repeat. `source_id` is a soft reference (items live
  in several tables). Image and creator FKs set null. Indexes for the sender (`status, next_attempt_at`), the item card
  (`source_type, source_id`) and the 24-hour limits (`channel, posted_at`).
- **social_post_choices:** one row per item (`social_post_choices_source_uq`); `_type_chk` refuses test rows.
- **share_kit_visits:** one row per poster, site and India day (`share_kit_visits_entry_site_day_uq`), cascade with
  the CMS entry; `_site_chk` (`SHARE_SITE_KEY_RE`), `_visits_chk` (≥ 0).
- **cv_submissions.share_site:** `cv_submissions_share_site_chk` (null or a site key); partial index
  `cv_submissions_share_site_idx` (requirement entry, site) for CVs per site.
- **File purpose** `social_image` (public JPEG made by the system, ≤ 8 MB) is TypeScript only (`FILE_PURPOSES`,
  `FILE_POLICIES`); no SQL change.
- **Settings** (no SQL): encrypted account secrets in the group "Social account secrets" (refused by the generic
  settings form, `SECRET_GROUPS`), limits, captions, `social.default_channels`, `share_kit.sites`,
  `share_kit.link_days`.

## 16. Admin power tools (migration `0022_admin_power_tools`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 6 new tables, 3 new nullable columns (`custom_answers` jsonb on `cv_submissions`,
`requirement_requests`, `callback_requests`), 9 foreign keys, 13 indexes (2 unique) and 14 CHECK constraints. Nothing
dropped or altered.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 52 | public-text.ts | public_text_overrides, public_text_history | `site.text_overrides` |
| 53 | form-custom-fields.ts | form_custom_fields | `forms.custom_fields` |
| 54 | task-runs.ts | task_runs | `system.task_history` |
| 55 | notification-rules.ts | notification_event_rules, staff_push_choices | `notifications.event_rules`, `notifications.staff_push` |

- **public_text_overrides:** `public_text_overrides_scope_key_locale_uq`; `_scope_chk` (`PUBLIC_TEXT_SCOPE_RE`),
  `_key_chk` (`PUBLIC_TEXT_KEY_RE`), `_value_len_chk` and `_draft_len_chk` (≤ 2000). Staff FKs set null.
  **public_text_history:** cascade with the override; `_value_len_chk`, `_previous_len_chk` (≤ 2000).
- **form_custom_fields:** `form_custom_fields_form_key_uq`; `_key_chk`, `_label_chk` (1–120), `_options_chk` (an
  array; 1–20 options for choice). Text enums `CUSTOM_FIELD_FORMS`, `CUSTOM_FIELD_KINDS` (TS only). The answers live
  in the records' `custom_answers` (no FK; deleted with the record).
- **task_runs:** no FK to `background_jobs` (finished jobs are purged); `_type_len_chk`, `_duration_chk`,
  `_attempt_chk`, `_error_len_chk` (≤ 500); indexes (task type, started) and (started) for the history page and the
  daily cleanup.
- **notification_event_rules:** primary key `event_key`; `_key_chk` (3–100). **staff_push_choices:** primary key
  `user_id`, cascade with the user.
- **TypeScript only (no SQL):** `PUSH_TOPICS` adds `staff_alerts`; settings `public_text.preview_minutes`,
  `site.theme_preset`, `site.logo_media_id`, `site.logo_alt`, `site.home_layout`, `custom_fields.max_per_form`,
  `background_tasks.history_days`, `background_tasks.max_pause_days`, `background_tasks.paused`,
  `notifications.quiet_hours_start` / `_end`, `staff_push.max_devices`.

## 17. Worker guides and branding (migration `0023_worker_guides_branding`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 1 new table, 2 foreign keys (to `users`, set null), 3 indexes (1 unique) and 5 CHECK constraints.
Nothing dropped or altered.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 56 | office-hours.ts | office_holidays | `site.office_hours` (badge `site.open_now`) |

- **office_holidays:** `office_holidays_day_uq` (one row per date); `_name_len_chk` (trimmed 1–80), `_note_len_chk`
  (≤ 200), `_opens_fmt_chk` / `_closes_fmt_chk` (`OFFICE_TIME_RE`, "HH:MM" 24-hour), `_kind_hours_chk` (closed = no
  times; special_hours = both times, opening before closing). Text enum `OFFICE_HOLIDAY_KINDS` (TS only). Indexes on
  both staff FKs.
- **TypeScript only (no SQL):** settings `office.weekly_hours` (object, saved only by the office-hours action),
  `office.closing_soon_minutes`, `office.holidays_ahead_days`, `work_english.flashcards_per_round`,
  `time_tool.call_from_hour` / `_until_hour`, `letterhead.tagline`, `letterhead.registration_line`,
  `letterhead.footer_line`, `letterhead.show_contact`, `email_look.footer_line`, `email_look.show_contact`. English
  for work, the country guides, the time converter, the trade icons and the branded emails and PDFs store nothing.

## 18. Notices and the office expense book (migration `0024_notices_pipeline_expenses`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 1 new table, 2 new columns on `announcements`, 4 foreign keys (currencies, files, users x2 set null),
5 indexes and 5 CHECK constraints. Nothing dropped or altered.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 15 | content.ts | announcements (+ kind, translations) | `notices.board` (`site.notice_languages`, `talent.notices`, `partner.notices`) |
| 57 | office-expenses.ts | office_expenses | `commercial.office_expenses` (`_receipts`, `_export`) |

- **announcements:** `kind` text NOT NULL DEFAULT 'general' (text enum `NOTICE_KINDS`, TS only; every earlier row and
  every partner request is general); `translations` jsonb NOT NULL DEFAULT '{}' with `announcements_translations_chk`
  (`jsonb_typeof = 'object'`); field lengths (`NOTICE_TITLE_MAX` 160, `NOTICE_BODY_MAX` 600, `NOTICE_LINK_LABEL_MAX`
  60) are checked by zod.
- **office_expenses:** `_amount_chk` (amount_minor > 0), `_kind_fields_chk` (expense = category, method and paid_to
  set; petty_cash_in = no category or method), `_paid_to_chk` (trimmed 1–120), `_note_chk` (≤ 500). Text enums
  `OFFICE_EXPENSE_KINDS`, `OFFICE_EXPENSE_CATEGORIES`, `OFFICE_EXPENSE_METHODS` (TS only). Partial index on spent_on
  (not deleted); indexes on currency, receipt_file_id and both staff FKs. Soft removal via `deleted_at`.
- **TypeScript only (no SQL):** file purpose `office_expense_receipt` (policy in `src/modules/files/policies.ts`),
  permission `commercial.office_expenses`, settings `notices.portal_max`, `requirement_pipeline.max_cards`,
  `office_expenses.months_shown`, `photo_check.photo_min_px` / `_photo_max_kb` / `_scan_min_px` / `_scan_max_kb`. The
  pipeline board is a read model over existing tables; the savings planner, photo checker and how it works page store
  nothing.

## 19. Worker questions and Command Centre table views (migration `0025_offers_qa_social`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 2 new tables, 4 foreign keys to users (3 set null, 1 cascade), 6 indexes (1 partial) and 9 CHECK
constraints. Nothing dropped or altered.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 58 | worker-questions.ts | worker_questions | `ops.worker_questions` (`talent.worker_questions`, `site.worker_questions`, `ops.worker_questions_alerts`) |
| 59 | staff-table-views.ts | staff_table_views | `admin.table_tools` (`_sticky_headers`, `_columns`, `_density`, `_saved_filters`) |

- **worker_questions:** `_question_chk` (null or trimmed 1–600), `_answer_chk` (≤ 2000), `_answered_chk` (answered =
  answer set), `_public_question_chk` (≤ 300), `_public_answer_chk` (≤ 3000), `_published_chk` (published = answered
  with both public texts), `_translations_chk` (`jsonb_typeof = 'object'`). Text enums `WORKER_QUESTION_TOPICS`,
  `WORKER_QUESTION_STATUSES`, `WORKER_QUESTION_LOCALES` (TS only). Indexes on (status, created_at), each user FK, and a
  partial index on (topic, published_at) where published. The question column is nullable so Remove, erasure and the
  purge task can clear the worker's words while a published staff copy stays.
- **staff_table_views:** primary key (user_id, table_key); `_saved_filters_chk` (`jsonb_typeof = 'array'`),
  `_hidden_columns_chk` (cardinality ≤ 40). Text enums `STAFF_TABLE_KEYS`, `STAFF_TABLE_DENSITIES` (TS only); saved
  filter name ≤ 60 and query ≤ 1000 are checked by zod. Index on table_key.
- **TypeScript only (no SQL):** notification events `question.received` (staff) and `question.answered` (worker),
  scheduled task `worker_questions.purge`, settings `worker_questions.max_open` / `_keep_days`, `job_cards.max_trades`
  / `_footer_line`, `a11y.largest_text_percent` / `_remember_days`, `table_tools.saved_filters_max` /
  `_compact_default`. The offer comparison, job cards and accessibility bar store nothing in the database (the bar uses
  the `vsg_a11y` cookie on the device).

## 20. QR campaigns and the campus drive manager (migration `0026_campaigns_print_drives`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 6 new tables, 16 foreign keys (to qr_campaigns, cv_submissions, slot_bookings, callback_requests,
users, organizations, campus_drives and job_categories), 21 indexes (3 partial unique) and 26 CHECK constraints.
Nothing dropped or altered on existing tables.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 60 | qr-campaigns.ts | qr_campaigns, qr_campaign_visits, qr_campaign_results | `ops.qr_campaigns` (`_links`, `_results`, `_poster`) |
| 61 | campus-drive-requests.ts | campus_drive_requests, campus_drive_links, campus_drive_signups | `ops.campus_drives` (`institution.drive_requests`, `site.campus_drive_signup`, `ops.campus_drive_results`, `ops.campus_drive_alerts`) |

- **qr_campaigns:** `_code_chk` (`^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$`), `_name_chk` (trimmed 1–120), `_place_chk` (≤ 120),
  `_notes_chk` (≤ 1000), `_landing_chk` (starts with `/`, not `//`, ≤ 200), `_dates_chk` (ends on or after start),
  `_cost_chk` (cost and currency both set or both null, cost ≥ 0). Unique index on code; indexes on (status,
  created_at) and the staff FK. Text enums `QR_CAMPAIGN_KINDS`, `QR_CAMPAIGN_STATUSES` (TS only).
- **qr_campaign_visits:** unique (campaign_id, day, channel); `_visits_chk` (≥ 0); index on day. Text enum
  `QR_CAMPAIGN_CHANNELS` (TS only).
- **qr_campaign_results:** `_one_target_chk` (at most one record id), `_kind_chk` (the record id matches the kind);
  partial unique indexes on cv_submission_id, slot_booking_id and callback_request_id (where not null), index on
  (campaign_id, kind, created_at). Text enum `QR_CAMPAIGN_RESULT_KINDS` (TS only).
- **campus_drive_requests:** `_trades_chk` (trimmed 1–300), `_students_chk` (1–5000), `_dates_chk`, `_venue_chk`
  (≤ 300), `_notes_chk` (≤ 1000), `_reason_chk` (≤ 500), `_declined_chk` (declined = a reason). organization_id has no
  ON DELETE action (organisations are soft-deleted). Indexes on (organization_id, created_at), (status, created_at),
  drive_id and both staff FKs. Text enum `CAMPUS_DRIVE_REQUEST_STATUSES` (TS only).
- **campus_drive_links:** primary key drive_id (cascade); `_version_chk` (≥ 0); index on results_shared_by_user_id.
- **campus_drive_signups:** unique (drive_id, phone); `_name_chk` (trimmed 1–120), `_phone_chk` (E.164), `_trade_chk`
  (trimmed 1–120), `_course_chk` (≤ 120), `_adult_chk` and `_consent_chk` (must be true), `_locale_chk` (en|hi|te),
  `_result_note_chk` (≤ 500). Indexes on (drive_id, status), job_category_id, result_by_user_id, cv_submission_id and
  created_at. Text enum `CAMPUS_DRIVE_SIGNUP_STATUSES` (TS only).
- **TypeScript only (no SQL):** notification events `campus_drive.requested` (staff), `campus_drive.request_decided`
  and `campus_drive.results_shared` (institution), scheduled task `campus_drives.purge`, Website text scope
  `worker-offline`, i18n namespaces `worker-offline` and `campus-drive`, settings `qr_campaigns.cookie_days` /
  `_poster_line`, `offline_tools.refresh_days`, `pwa.short_name`, `print_centre.days_back` / `_days_ahead`,
  `campus_drives.keep_days` / `_request_lead_days`, `partner_portal.conduct_reminder_days` / `_tracker_months`. The
  print centre, offline tools (Cache Storage and `vsg_offline_saved_at` on the device) and the Partner Portal tracker
  store nothing new in the database.

## 21. Duplicate CVs, export centre, website chat and branches (migration `0027_search_chat_branches`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 8 new tables, 5 new nullable columns, 23 foreign keys, 33 indexes (5 unique, some partial) and 35 CHECK
constraints (one on the new cv_submissions columns). Nothing dropped or altered on existing columns.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 62 | branches.ts | branches, branch_members (+ `branch_id` on booking_slots, walkin_queue_days, cv_submissions) | `ops.branches` (`ops.branch_records`, `ops.branch_filters`, `site.branch_contact`, `reports.branch_summary`) |
| 63 | cv-merges.ts | cv_merges, cv_duplicate_dismissals (+ `merged_into_id`, `merged_at` on cv_submissions) | `ops.duplicate_finder` (`ops.duplicate_merge`, `ops.duplicate_cv_card`, `ops.duplicate_profiles`) |
| 64 | export-schedules.ts | export_schedules | `admin.export_centre` (`exports.schedules`) |
| 65 | live-chats.ts | live_chats, live_chat_messages, live_chat_agents | `site.live_chat` (`site.live_chat_offline_help`, `site.live_chat_hours`, `ops.live_chat_alerts`) |

- **branches:** unique `branches_code_uq`; partial unique `branches_main_uq` (one main office); `_code_chk`
  (`^[A-Z0-9]{2,8}$`), `_name_chk`, `_city_chk`, `_address_chk`, `_phone_chk` / `_whatsapp_chk` (E.164), `_email_chk`
  (lower-case, ≤ 254), `_map_url_chk` (https, ≤ 500), `_notes_chk`, `_sort_chk` (0–999), `_closed_chk` (closed =
  closed_at set), `_main_active_chk` (the main office is never closed). Text enum `BRANCH_STATUSES` (TS only).
- **branch_members:** primary key user_id (cascade); branch_id cascade. New `branch_id` columns on booking_slots,
  walkin_queue_days (indexed with date) and cv_submissions (partial index with created_at) are set null on delete.
- **cv_merges:** partial unique `cv_merges_live_merged_uq` (merged CV, status not undone); partial index on undo_until
  (status merged, for `duplicates.finalise`); `_distinct_chk`, `_matched_on_chk` (not empty), `_moved_rows_chk` /
  `_field_changes_chk` (jsonb objects), `_notes_chk`, `_undone_chk`, `_final_chk`. Text enums `CV_MERGE_STATUSES`,
  `CV_MERGE_MATCH_FIELDS` (TS only).
- **cv_duplicate_dismissals:** unique `cv_duplicate_dismissals_pair_uq` on (least, greatest) of the two CV ids;
  `_distinct_chk`, `_reason_chk` (≤ 300).
- **cv_submissions:** `cv_submissions_merged_into_fk` (self, set null), partial index on merged_into_id,
  `cv_submissions_merged_chk` (not merged into itself; merged_into_id and merged_at set together).
- **export_schedules:** partial index (weekday, hour) where enabled; `_name_chk`, `_list_key_chk`
  (`^[a-z][a-z0-9_]{1,39}$`), `_query_chk` (≤ 1000), `_columns_chk` (≤ 60), `_weekday_chk` (1–7), `_hour_chk` (0–23),
  `_recipients_chk` (1–20). Text enum `EXPORT_FORMATS` (TS only). recipient_user_ids has no FK (array).
- **live_chats:** unique code; partial index on closed_at (status closed, for `live_chat.purge`); `_name_chk`,
  `_phone_chk` (E.164), `_phone_consent_chk` (phone only with consent), `_page_chk` (starts with `/`, ≤ 200),
  `_closed_chk`. Text enums `LIVE_CHAT_STATUSES`, `LIVE_CHAT_LOCALES`, `LIVE_CHAT_CLOSE_REASONS` (TS only).
- **live_chat_messages:** chat_id cascade; `_body_chk` (trimmed 1–1000). Text enum `LIVE_CHAT_SENDERS` (TS only).
- **live_chat_agents:** primary key user_id (cascade).
- **TypeScript only (no SQL):** notification events `live_chat.started` (staff) and `export.schedule_ready` (chosen
  staff), scheduled tasks `duplicates.finalise`, `exports.weekly` and `live_chat.purge`, i18n namespace `worker-chat`,
  the `vsg_chat` cookie, settings `global_search.per_group` / `_min_chars`, `duplicates.undo_days`,
  `exports.max_schedules` / `_max_recipients`, `live_chat.greeting` / `_presence_minutes` / `_poll_seconds` /
  `_keep_days`, `branches.contact_heading` / `_summary_days`. Staff search stores nothing.

## 22. Quotes, compliance, worker welfare and online interviews (migration `0028_quotes_compliance_welfare`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 9 new tables, 41 foreign keys (all on the new tables, including the self references
`employer_quotes_replaces_fk` and `compliance_items_previous_fk`), 43 indexes, 7 unique indexes (some partial) and 53
CHECK constraints. No column added to or changed on an existing table; nothing dropped.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 66 | employer-quotes.ts | employer_quotes, employer_quote_lines | `commercial.quotes` (`commercial.quote_links`, `_agreements`, `_invoices`, `_alerts`, `employer.quotes`) |
| 67 | compliance.ts | emigrate_permissions, compliance_items | `ops.emigrate_permissions`, `ops.compliance` (`ops.compliance_reminders`, `ops.compliance_calendar_dates`, `ops.emigrate_reminders`) |
| 68 | worker-welfare.ts | worker_welfare, emergency_cases, emergency_case_updates | `ops.worker_welfare`, `ops.emergencies` (`ops.welfare_reminders`, `talent.welfare_card`, `ops.emergency_from_help`, `ops.emergency_alerts`) |
| 69 | online-interviews.ts | online_interviews, online_interview_times | `ops.online_interviews` (`ops.online_interview_reminders`, `_whatsapp`, `site.online_interview_pass`, `ops.online_interview_sheet`) |

- **employer_quotes:** unique code; partial unique `employer_quotes_one_accepted_uq` (one accepted quote per
  requirement); requirement_id has no delete action (a requirement with quotes cannot be deleted); `_replaces_chk`,
  `_title_chk`, `_total_chk`, `_payment_terms_chk` (0–365), `_advance_chk` (1–10000 basis points),
  `_replacement_chk` (1–730), `_email_chk` (lower-case), `_link_version_chk`, `_code_tries_chk`, `_code_chk` (hash and
  expiry together), `_sent_chk` (sent needs sent_at and a link), `_portal_chk`, `_declined_chk`, `_withdrawn_chk`.
  Text enums `EMPLOYER_QUOTE_STATUSES`, `EMPLOYER_QUOTE_ACCEPT_VIA` (TS only).
- **employer_quote_lines:** quote_id cascade, requirement_line_id set null; `_label_chk`, `_amount_chk` (≥ 0). Text
  enum `EMPLOYER_QUOTE_LINE_KINDS` (TS only).
- **emigrate_permissions:** partial index on valid_until (approved, not removed, for the expiry digest);
  `_demand_chk`, `_number_chk`, `_workers_chk` (1–10000), `_dates_chk`, `_valid_chk`, `_notes_chk`. Text enum
  `EMIGRATE_PERMISSION_STATUSES` (TS only).
- **compliance_items:** partial index on due_on (open, not removed); `_title_chk`, `_remind_chk` (0–365), `_done_chk`,
  `_amount_chk` (amount and currency together), `_url_chk` (https, ≤ 500), `_previous_chk`. Text enums
  `COMPLIANCE_ITEM_KINDS`, `COMPLIANCE_ITEM_STATUSES`, `COMPLIANCE_REPEATS` (TS only).
- **worker_welfare:** unique `worker_welfare_cv_uq` and `worker_welfare_mobilisation_uq`; partial index on
  policy_ends_on; `_subject_chk` (exactly one of CV or mobilisation), `_pdot_track_chk` (PDOT on the CV track only),
  `_policy_dates_chk`, `_policy_scheme_chk`. Text enums `WORKER_INSURANCE_SCHEMES`, `PDOT_STATUSES` (TS only).
- **emergency_cases:** unique code; `_name_chk` (≤ 120), `_checklist_chk` (jsonb object), `_closed_chk`. Text enums
  `EMERGENCY_CASE_KINDS`, `EMERGENCY_CASE_STATUSES` (TS only).
- **emergency_case_updates:** case_id cascade; `_body_chk` (≤ 2000), `_step_chk` (step key only on step rows),
  `_content_chk`. Text enum `EMERGENCY_UPDATE_KINDS` (TS only).
- **online_interviews:** unique `online_interviews_slot_uq`; `_url_chk` (https, ≤ 500), `_note_chk`, `_zone_chk`,
  `_contact_chk`, `_email_chk`, `_minutes_chk` (5–120). Text enum `ONLINE_INTERVIEW_WORKER_JOINS` (TS only).
- **online_interview_times:** unique `online_interview_times_booking_uq`; `_start_chk` ("HH:MM"), `_note_chk` (≤ 200).
  Text enum `ONLINE_INTERVIEW_JOIN_RESULTS` (TS only).
- **TypeScript only (no SQL):** file purpose `compliance_document`; codes `QTE` and `EMG`; notification events
  `quote.responded`, `compliance.due_digest`, `emigrate_permissions.expiry_digest`, `welfare.insurance_digest`,
  `emergency.case_alert`, `online_interview.starting`; scheduled tasks `compliance.daily`, `worker_welfare.daily`,
  `online_interviews.reminders`; office calendar source `compliance_item`; i18n namespaces `worker-welfare` and
  `worker-interview`; the public path `/quote/`; settings groups Quotes, Compliance, Worker welfare, Online interviews
  and Accounts export. The accounts export stores nothing.

## 23. CV maker, trade test records, staff attendance and leave, import centre (migration `0029_cv_maker_tests_hr`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 6 new tables, 15 foreign keys (all on the new tables), 16 indexes, 4 unique indexes (two partial) and
24 CHECK constraints. No column added to or changed on an existing table; nothing dropped.

| Layer | File | Tables | Switch |
|---|---|---|---|
| 70 | skill-test-records.ts | skill_test_records, skill_test_inspections | `assessments.test_records` (`assessments.test_record_print`, `_photo_print`, `site.test_record_check`) |
| 71 | staff-attendance.ts | staff_attendance, staff_leave_requests | `hr.attendance` (`hr.attendance_home_card`, `hr.attendance_sheet`), `hr.leave` (`hr.leave_calendar`, `hr.leave_alerts`) |
| 72 | data-imports.ts | data_import_batches, data_import_rows | `admin.import_centre` (`imports.leads`, `imports.requirements`, `imports.undo`) |

- **skill_test_records:** unique `skill_test_records_assessment_uq` (one record per assessment, cascade with it);
  partial index on coupon_number; `_thickness_chk` (0–500 mm), `_diameter_chk` (0–5000 mm), `_text_chk` (≤ 120 each),
  `_notes_chk` (≤ 1000), `_photos_chk` (≤ 20 ids; `photo_file_ids` is a uuid[] with no FK, like other file id arrays).
- **skill_test_inspections:** record_id cascade; index (record_id, position); `_other_chk` (method other needs a
  name), `_text_chk`, `_position_chk`. Text enums `SKILL_TEST_METHODS`, `SKILL_TEST_RESULTS` (TS only).
- **staff_attendance:** unique `staff_attendance_user_day_uq` (one row per person per office day; a second check in
  on the same day is refused); user_id cascade (a staff user's days go with the account); `_times_chk` (check
  out needs a check in and is not earlier), `_note_chk`, `_correction_chk` (a correction needs a reason),
  `_correction_len_chk`. Text enum `STAFF_ATTENDANCE_SOURCES` (TS only).
- **staff_leave_requests:** user_id cascade; partial index on (from_date, to_date) for approved leave (calendar and
  month sheet); `_dates_chk`, `_part_chk` (a half day is one day), `_days_chk` (0–366), `_reason_chk`, `_note_chk`,
  `_decided_chk`, `_cancelled_chk`. Text enums `STAFF_LEAVE_KINDS`, `STAFF_LEAVE_PARTS`, `STAFF_LEAVE_STATUSES` (TS only).
- **data_import_batches:** `_counts_chk`, `_file_name_chk` (1–255), `_undone_chk` (undone_at and undone_count together).
  Text enum `DATA_IMPORT_KINDS` (TS only).
- **data_import_rows:** batch_id cascade; lead_id and requirement_id cascade (a record deleted elsewhere drops its
  row); partial unique `data_import_rows_lead_uq` and `data_import_rows_requirement_uq`; `_target_chk` (exactly one),
  `_row_chk` (≥ 2).
- **TypeScript only (no SQL):** notification events `leave.requested` and `leave.decided`; office calendar kind and
  source `staff_leave`; i18n namespaces `worker-cv-maker` (also an editable Website text scope) and
  `worker-test-record`; the public path `/tools/cv-maker`; settings groups CV maker, Trade test records, Staff
  attendance and leave, and Import centre. Imports use the existing sources `import` on leads and requirements. The
  CV maker stores nothing of its own.

## Final admin control sweep (no migration)

- **TypeScript only (no SQL):** new switches `portals.how_to_use`, `admin.home_how_to_use`, `ops.today_board_schedule`,
  `ops.today_board_documents`, `ops.document_packs`, `site.language_picker` and `site.language_first_visit`
  (`src/config/features.ts`, `feature-meta.ts`). Switches live in the existing feature flag settings; no tables or
  columns were added.

## 24. Job feed, Telegram job alerts and care after flying (migration `0030_feeds_alerts_care`)

Generated with `drizzle-kit generate`; not applied yet (the owner applies it with the release, OPERATIONS §3.2).
Additive only: 2 new tables (4 CHECK constraints inline), 3 nullable columns on `worker_checkins`, 1 foreign key (on
a new table), 4 indexes and 3 unique indexes (one partial on `worker_checkins`). Nothing dropped or changed.

| Layer | File | Tables / columns | Switch |
|---|---|---|---|
| 73 | telegram-alerts.ts | telegram_subscribers, telegram_alert_sends | `telegram_alerts.bot` (`telegram_alerts.sending`, `_requirements`, `_jobs`, `_links`) |
| 26 (existing) | worker-checkins.ts | worker_checkins.kind, .accommodation_ok, .notified_at | `care.after_flying` (`care.arrival`, `care.month_1`, `care.month_3`, `care.month_6`, `care.accommodation_question`, `care.notify`, `care.portal_card`, `care.help_task`) |

- **telegram_subscribers:** unique `telegram_subscribers_chat_uq` (one row per chat id); index on status;
  `_trades_chk` and `_countries_chk` (≤ 10 each), `_stopped_chk` (stopped_at set exactly when the status is stopped
  or blocked). Text enums `TELEGRAM_SUBSCRIBER_STATUSES`, `TELEGRAM_ALERT_LOCALES`, `TELEGRAM_SETUP_STEPS` (TS only).
  No link to a user or CV: a worker removes their row by stopping the bot (deleted 30 days later).
- **telegram_alert_sends:** subscriber_id cascade; unique `telegram_alert_sends_one_uq` (subscriber, source type,
  source id: never two alerts for one item); indexes (subscriber_id, created_at) for the daily cap, (source_type,
  source_id) and created_at for the 90-day cleanup; `_error_chk` (≤ 300). source_id is a soft reference to a CMS
  requirement post or a job. Text enums `TELEGRAM_ALERT_SOURCES`, `TELEGRAM_ALERT_STATUSES` (TS only).
- **worker_checkins:** `kind` (text enum `CARE_CHECKIN_KINDS`: arrival|month_1|month_3|month_6; null = classic),
  `accommodation_ok` (boolean, null = not asked), `notified_at` (timestamptz). Partial unique
  `worker_checkins_cv_kind_uq` (cv_submission_id, kind) where kind is not null: one care check-in of each kind per CV.
  Existing rows keep kind null and behave as before.
- **TypeScript only (no SQL):** social channel values `google_business` and `linkedin` (`SOCIAL_CHANNELS`,
  `SOCIAL_TICK_CHANNELS`); notification event `care.checkin_due`; tasks `telegram_alerts.send` and
  `telegram_alerts.cleanup`; i18n namespaces `worker-telegram`, `worker-care`, `worker-scanner`; public paths
  `/job-feed/feed.xml` and `/job-feed`; settings groups Job feed, Telegram job alerts (+ the secret group Telegram
  alerts secrets), Care after flying, Document scanner and Site health, plus four Social settings. The job feed,
  document scanner and site health watch store nothing.

## 25. Privacy and office tidy (wave 17, no migration)

- **No SQL change.** The newest migration stays `0030_feeds_alerts_care`; `src/db/schema/**` is unchanged.
- **staff_calendar_feeds.types:** gains the value `office_holiday` (TypeScript list `CALENDAR_FEED_TYPES`). The column
  is free text with only `staff_calendar_feeds_types_chk` (cardinality 1 to 20), so no migration; unknown words are
  dropped on read (`knownTypes`).
- **Reads only:** the privacy downloads read `document_requests`, `document_request_items`, `interview_scores`,
  `interview_score_sheets`, `slot_bookings`, `booking_slots`, `callback_requests` and `cv_travel_steps` with the People
  Portal linking rule; columns the schema comments mark staff-only (notes, link versions, interviewer names, visa
  numbers, eMigrate references, flight details, medical centre) are never selected.
- **TypeScript only (no SQL):** switches `privacy.download_more`, `ops.calendar_holidays`, `privacy.data_map` (and the
  rest of wave 17's switches, ADMIN_GUIDE §3zf); calendar source `office_holiday`; the calendar sources `interview`,
  `skill_assessment` and `mobilisation` now carry the area switches `admin.interviews`, `admin.assessments`,
  `admin.mobilisation`.
