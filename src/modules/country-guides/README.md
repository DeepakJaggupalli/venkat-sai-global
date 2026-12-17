# country-guides

The "Practical guide for <country>" section on the Gulf country pages `/jobs-abroad/<country>` (UAE, Saudi Arabia,
Qatar, Kuwait, Oman, Bahrain): weekend, money, heat safety and help from India, in English, Hindi and Telugu. Public,
no sign-in, nothing stored, no analytics. It extends `src/modules/seo-landing` (the page, its English guide and its
official links) and never copies that content.

## Public API

| File | Exports |
|---|---|
| `facts.ts` (client-safe) | `COUNTRY_GUIDE_FACTS`, `countryGuideFacts(slug)`, `COUNTRY_GUIDES_REVIEWED_ON`, `WEEKDAYS`, types `CountryGuideFacts`, `Weekday`, `ClockTime`, `MonthDay`, `CountryGuideSlug` |
| `format.ts` (client-safe) | `regionName`, `currencyName`, `weekdayList`, `monthDayLabel`, `clockLabel`, `dayLabel` (all through `Intl`, so no word lists), `printedAddress(url)` |
| `i18n.ts` (server-only) | `countryGuideT(locale)`, `getCountryGuideT(lang)` (wrapped with `overrideT(..., "country-guides", locale)`), `guideMissions(country)`, `guideSources()` |

The section is `CountryPracticalGuide` in `src/components/public/country-guide/practical-guide.tsx`; the country page
renders it after the worker stories, and city pages link to it (`<country path>#practical-guide`).

## Sources (never a second copy)

- Embassy and consulates: `guideMissions` reads the reviewed country page's `officialLinks` (labels starting
  "Embassy of India" / "Consulate General of India").
- MADAD and eMigrate: `BEFORE_YOU_FLY_SOURCES` (`madad`, `emigrate`).
- Currency: the offer checker's `GulfCurrency` codes; the converter link (`CURRENCY_CONVERTER_PATH`) shows only through
  `filterLinks` and only while our office has set a rate for that currency. Amounts are never added or converted here.

## Switches

- `site.country_guides` (parent `site.landing_pages`): the section on country pages and the link on city pages. Off:
  the pages exactly as before.
- `site.country_guides_languages` (parent `site.country_guides`): Hindi and Telugu and the language switch. Off:
  English only, no switch, `?lang=` ignored.
- The converter link also follows `site.currency_converter` (through `filterLinks`).
- Words: Website text scope "Practical guide on Gulf country pages" (namespace `country-guides`). Facts and official
  links are code content with their sources, not edited there.

## Content rules

- A country rule (official weekend, summer midday break) is listed only with the official government page it was
  checked on. Without one it is `null` and the guide says "Ask your employer; it is written in your contract."
- Heat safety tips are general advice (water, shade, clothes, warning signs, tell the supervisor, call for help) with
  no numbers. No salaries, statistics or promises. Venkat Sai never charges workers a placement fee.
- Language: `?lang=en|hi|te`, else the saved People Portal language. The canonical address stays the bare country path.

### Facts as of 2026-12-17

| Country | Weekend | Midday break |
|---|---|---|
| UAE | Saturday and Sunday (federal government offices), u.ae "Working hours in the public sector" | 15 June to 15 September, 12:30 to 15:00, MOHRE "Midday break" page |
| Saudi Arabia, Qatar, Kuwait, Oman, Bahrain | null (no official page checked yet) | null (no official page checked yet) |

## Owner review

- Native-speaker check of the Hindi and Telugu text (`src/i18n/messages/{hi,te}/country-guides.json`), written by
  developers and not yet checked.
- The office re-checks the sources together with the country pages' `reviewedOn` and updates
  `COUNTRY_GUIDES_REVIEWED_ON`. The u.ae weekend page was opened and confirmed on 2026-12-17. mohre.gov.ae timed out
  from our network on 2026-12-17: the midday break hours and dates were matched against the search listing of MOHRE's
  own "The Midday Break" guidance page and its yearly announcements (the same 15 June to 15 September, 12:30 to 15:00
  window every year from 2021 to 2025), not the page itself. Open the MOHRE page once and confirm (or set
  `middayBreak` to null).
- To add a rule for another country, add its official government page as the `source` in `facts.ts`; never a news site.
