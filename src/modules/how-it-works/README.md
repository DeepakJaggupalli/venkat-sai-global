# how-it-works

The seven-step worker journey (apply, trade test, interview, medical, visa, travel, support abroad) as one clean
step timeline, shown on `/how-it-works`, on the homepage workers section and on the People Portal home. No database,
no settings: every word lives in `src/i18n/messages/{en,hi,te}/worker-journey.json` and staff edit it in Website text
(scope `worker-journey`).

## Public API

| File | Export | Use |
|---|---|---|
| `steps.ts` (client-safe) | `HOW_IT_WORKS_PATH`, `JOURNEY_STEP_KEYS`, `JOURNEY_STEPS`, `JourneyStepKey`, `JourneyLink`, `JourneyStep` | Order, icon, number of "what to keep ready" lines and the related pages of each step |
| | `isJourneyLocale(locale)` | True for en, hi, te (the homepage in Odia or Arabic keeps its previous section) |
| | `journeyLinkHref(link, locale)` | A related page in the reader's language (`?lang=` only for pages that take it) |
| `types.ts` | `JourneyStepView`, `JourneyLinkView`, `JourneyStepsLabels` | Props of the timeline component |
| `i18n.ts` (server-only) | `journeyT(locale)`, `getJourneyT(langParam)`, `JOURNEY_LOCALES` | Translator with the Website text edits applied (`overrideT`, scope worker-journey) |
| | `journeyStepViews(t, locale, on, { withLinks })` | The seven steps translated; links to switched-off pages are left out (public and People Portal pages, via `talentLinkOn`) |
| | `journeyStepsLabels(t)` | Words of the timeline itself |

Components: `src/components/public/how-it-works/journey-steps.tsx` (`JourneySteps`, variants `full` and `compact`,
layouts `rail` and `stack`), `home-journey-section.tsx` (`HomeJourneySection`, re-exports `isJourneyLocale`),
`src/components/talent/how-it-works-card.tsx` (`HowItWorksCard`).

## Switches (Settings, Modules)

- `site.how_it_works`: the `/how-it-works` page (requireFeature), its sitemap row and every link to it.
- `site.how_it_works_home`: the homepage workers section uses the seven-step timeline. Off, or for a homepage in Odia
  or Arabic: the previous five-step `HowItWorksSection`, unchanged.
- `talent.how_it_works` (parent `portal.talent`): the People Portal home card, shown only to adults who have not sent
  a CV and have no application.

Each related link follows its own page's switch (`/send-cv`, `/jobs`, `/book`, `/practice-tests`, `/prepare`,
`/tools/...`, `/check-my-offer`, `/before-you-fly`, `/talent/need-help`, `/stories`); the official sites (eMigrate,
MADAD) are always shown.

## Content rules

- General steps only: no durations, success rates, salaries or guarantees. Medical "at a GCC-approved medical centre"
  and the eMigrate wording follow the travel steps texts. Legal statements carry an official link (eMigrate, MADAD).
- Candidates never pay placement fees; the trade test step says a test for a job is paid by the employer or Venkat Sai
  (CONVENTIONS 15.1). PDOT is named "PDOT (Pre-Departure Orientation Training)".

## Translations to review

The Hindi (`hi/worker-journey.json`) and Telugu (`te/worker-journey.json`) texts were written by the developer and
need a native speaker's review before they are relied on. Staff can correct any line in Website text.
