# Campus drive manager (`src/modules/campus-drives`)

ITIs and colleges ask Venkat Sai for a campus drive; staff schedule it (a `campus_drives` row of the training module,
owned by the institution) or decline it with a reason; students sign up from a signed link without an account; staff
record results and share them with the institution. Extends the training module's campus drives and People Portal
registrations; never copies them.

Switches: `ops.campus_drives` (Command Centre pages and actions), `institution.drive_requests` (Institution Portal
page and the Placements link), `site.campus_drive_signup` (`/drive/<token>`), `ops.campus_drive_results` (sharing and
the institution's results table), `ops.campus_drive_alerts` (staff in-app alert). Settings: `campus_drives.keep_days`,
`campus_drives.request_lead_days`.

| File | Purpose |
|---|---|
| `labels.ts` | client-safe: paths, request and sign-up status labels and tones, `SIGNUP_LINK_DAYS` (180). |
| `schemas.ts` | client-safe: request, decline, schedule (`campusDriveSchema` + `requestId`), sign-up, result schemas. |
| `types.ts` | client-safe: `SignupFormLabels`, `SignupResult`. |
| `link.ts` | `/drive/<token>`: `signupLink(driveId, issuedAt, version)`, `readSignupToken(token)` (purpose `campus-drive-signup`). |
| `service.ts` | `createDriveRequest`, `withdrawDriveRequest` (institution ctx, own org), `scheduleDriveRequest` (calls `createCampusDriveForInstitution`), `declineDriveRequest`, `makeSignupLink`, `currentSignupLink`, `stopSignupLink`, `setSignupsOpen`, `submitDriveSignup` (public), `setSignupStatus`, `revealSignupPhone` (logged), `makeApplicantFromSignup`, `shareDriveResults`, `unshareDriveResults`, `purgeCampusSignups`. |
| `queries.ts` | staff lists and detail, sign-in sheet, `listInstitutionRequests`, `getInstitutionDriveSignups` (no phones), `getSignupPage`. |
| `actions.ts` | Server Actions of the Command Centre and the Institution Portal (the public sign-up action is in `src/app/(public)/drive/[token]/actions.ts`). |
| `i18n.ts` | `getCampusDriveT(?lang)`, `signupFormLabels(t)` (campus-drive namespace, en/hi/te, server-side only). |
| `tasks.ts` | `campus_drives.purge` (daily; privacy task, runs while switches are off). |

Privacy: adults only (no row without the 18+ tick); institutions see name, trade, course, result and note of students
who agreed, while results are shared, never phone numbers; numbers are masked for staff until a logged reveal;
sign-ups are deleted `campus_drives.keep_days` after the drive; audit metadata never holds names or numbers.
