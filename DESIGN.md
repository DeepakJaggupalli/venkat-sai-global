# DESIGN.md — Venkat Sai Global

The visual design system for the public website and the portals. Read this before building or
restyling any UI. Companion documents: `docs/WEB_INTERFACE_GUIDELINES.md` (interaction, forms,
accessibility and performance rules) and `docs/design-references/*.DESIGN.md` (reference systems
that share our spirit: Vercel, Stripe, Linear, Wise, Airbnb).

## 1. Visual Theme & Atmosphere

Calm, confident, white. A designer-made company site, not a template: generous whitespace, one
idea per section, very large black headlines, short grey copy, real photographs of real trades
(welders, pipe fitters, electricians, scaffolders, riggers, Gulf sites, airports, training bays).
One accent colour, used sparingly. Motion is quiet and purposeful. The feeling is "a serious,
modern recruitment and training company from Visakhapatnam that sends skilled people abroad".

Never: dark navy bands, yellow/red poster colours, hazard stripes, rotating globes, glowing
pulses, drawn clip-art illustrations, gradients everywhere, emoji flags (Windows cannot render
them), stock photos captioned as our own staff or premises, invented statistics or testimonials.

## 2. Color Palette & Roles

| Role | Token (CSS variable) | Value | Use |
|---|---|---|---|
| Background | `--background` | `#FFFFFF` | Every page |
| Surface subtle | `--surface-subtle` | `#F7F8FA` | Alternating bands, chip rails |
| Foreground | `--foreground` | `#0A0A0B` | Headlines, body, primary buttons |
| Muted text | `--muted-foreground` | `#5B6170` | Subcopy, captions |
| Border | `--border` | `#E9EBEF` | Cards, chips, inputs, dividers |
| Accent (fill) | `--accent-fill` | `#0EA5E9` | Dots, check icons, small highlights, focus glow |
| Accent partner | — | `#06B6D4` | Only in tiny gradient touches with the accent |
| Accent text | `--accent-text` | `#0369A1` | Links and accent words on white (AA 5.9:1) |
| Accent soft | — | `#E0F2FE` | Selected chip, badge background |
| Success / Danger | existing tokens | — | Status UI only, never decoration |

Older token names (`navy`, `teal`, `gold`, `primary`, `royal` …) are kept for the portals and
are mapped onto this palette in `src/app/globals.css`. White text only on the near-black or on
`#0369A1`; never on `#0EA5E9`.

**Public website tokens** (`--pub-*`, public pages only; the portals and the Command Centre never
read them). The public layout root carries `.pub-site` while the switch `site.new_look` (Settings,
Modules) is on, which re-tints two tokens for public pages only: `--surface-subtle` becomes steel `#F2F4F6` and `--border` becomes `#E3E6EA`.

| Role | Token | Value | Use |
|---|---|---|---|
| Ink | `--pub-ink` / `--pub-ink-hover` | `#0A0A0B` / `#26262B` | Primary pills, call-to-action blocks, rule ticks, active nav bar |
| Steel | `--pub-steel` | `#F2F4F6` | Grey bands, photo mats (muted text 5.6:1, accent text 5.4:1 on it) |
| Hairline | `--pub-line` | `#E3E6EA` | Card borders, rules, spec rows |
| Hairline, firm | `--pub-line-strong` | `#C9CED6` | Hover border of linked cards and pills, label divider |
| On ink, muted | `--pub-on-ink-muted` | `#A9AEB8` | Body copy on ink (8.9:1) |
| On ink, accent | `--pub-on-ink-accent` | `#7DD3FC` | Labels on ink (11.9:1; `#0369A1` is too dark there) |

## 3. Typography Rules

- Display/headlines: a heavy geometric sans (`font-display`, loaded with `next/font/google`),
  weight 800, tracking `-0.03em`, line-height 1.02–1.1. Hero 72–96px desktop / 44–52px mobile;
  section H2 44–56px / 32–36px; card titles 20–24px.
- Body: Inter 400/500, 16–18px, line-height 1.6, muted colour for long copy, max ~65ch.
- Labels: 12–13px, uppercase, letter-spacing 0.08em, accent dot `●` before the text.
- Numbers in tables and prices: tabular figures. One h1 per page.
- Public heading scale (fluid, one scale for every public page; utilities in `globals.css`):
  `.pub-display` hero h1 46–92px (`--pub-text-display`), `.pub-h1` page h1 40–68px
  (`--pub-text-h1`), `.pub-h2` section h2 32–56px (`--pub-text-h2`), `.pub-h2-block` the
  heading of a call-to-action block 36–72px. Pair each with `font-display`.
- Numbered section labels: on the homepage (`.pub-counted` scope) every section label from
  `SectionHeading` (`Eyebrow numbered`, class `pub-eyebrow`) shows `01`, `02` … in place of its
  dot, with a hairline divider. The number is CSS-generated and hidden from screen readers.
- Footer column headings: 12px uppercase labels, letter-spacing 0.12em, over a hairline.

## 4. Component Stylings

- Primary button: black (`#0A0A0B`) rounded-full pill, white text, 14–16px semibold, right arrow
  that nudges 2px on hover. Secondary: white pill, 1px border, black text. Public pills step up
  1px on hover and press back (scale 0.98) on click; both rest under reduced motion. On an ink
  block: `inverse` (white pill, ink text) and `outlineInverse` (white outline) from `CtaLink`.
- Section heading (`SectionHeading`, left-aligned): a spec-sheet rule above it (`.pub-rule`: a
  hairline across the column with a 40px × 2px ink tick at its start), then the label, the h2
  and one paragraph. Centred headings have no rule.
- Call-to-action band (`CtaBand`): a near-black block inside the container (`.pub-ink-block`,
  radius 28px, a short accent tick on its top edge), very large white heading, muted line, the
  inverse pill pair. The only dark surface on the public site.
- Spec-sheet rows (`.pub-spec`): label left, value right, a hairline between rows, figures in
  tabular numbers (`.pub-figure`). Used for the trades and pay on requirement cards.
- Trust strip (homepage hero): the three promises in ruled cells between two hairlines, each
  with a small ink check square.
- Public cards (`.pub-card`, a Tailwind utility): white, 1px hairline, radius 16px, the soft card
  shadow; linked cards add `.lift` (2px up, deeper shadow) and their hairline firms to
  `--pub-line-strong`. Job cards on public pages get the same through the `job-card` hook inside
  `.pub-site`; the People Portal job list keeps its own look.
- WhatsApp actions: same pill shapes; WhatsApp icon in the accent or WhatsApp green on a white
  pill. The floating WhatsApp button is a small static round button (no wave, no pulse).
- Cards (portals): white, 1px `#E9EBEF` border, radius 20–28px, shadow `0 1px 2px rgba(10,10,11,.04),
  0 8px 24px rgba(10,10,11,.06)`; hover lifts 2px. Public cards use `.pub-card` (above). Photo
  cards: image on top with 16:10 crop and rounded top corners, text below — never text over busy
  photos.
- Chips (countries, trades): white rounded-full pill, 1px border, real SVG flag (from
  `public/flags/<iso2>.svg`) or small icon + label, 40–44px tall. Rails of chips scroll slowly in
  opposite directions with faded edges and pause on hover/focus.
- Section label + H2 + one paragraph, centred for intro sections, left-aligned for content.
- Forms: one column, labels above inputs, 44px controls, errors under the field in plain words.

## 5. Layout Principles

- Container ~1200px with 24px gutters (16px on phones). Sections 96–128px vertical rhythm
  desktop, 64–80px mobile. One section = one idea per screen.
- Hero: left column copy (label, headline, subline, two pills, the trust strip), right column
  one clean product-style card (e.g. the latest requirement poster: flag, trade, salary, Apply) on
  a flat steel mat with a hairline. A hairline closes the hero.
- Inner-page headers (`PageHero`, `PublicHero`): white, breadcrumbs, label, `.pub-h1`, intro,
  actions, a hairline at the bottom; photo frames use the 28px block radius.
- Bands alternate white and steel (`#F2F4F6` on public pages); the closing call to action is the
  ink block on the band's tone.
- Grids: 3 columns for services, 4 for trades, 2 for split content. Equal card heights.
- Footer: steel band; brand and contact pills, link columns under uppercase labels, the free
  worker tools as one row of white pills (each on its own switch; the row hides when all are off),
  the jobs abroad links, legal links.

## 6. Depth & Elevation

Mostly flat. Elevation only on cards (soft shadow above), sticky header (hairline border on
scroll) and dialogs. No heavy drop shadows, no glassmorphism, no neon glows. Structure does the
work instead of depth: hairlines, rules with an ink tick, ruled strips and spec rows. The active
header link shows a short ink bar under it.

## 7. Do's and Don'ts

Do: white space, one accent, real photos with credits (`/legal/image-credits`), short human copy
("Send your CV", "Explore jobs"), WhatsApp first then call then email, honest empty states.
Don't: more than one accent colour, decorative gradients behind text, auto-playing carousels,
parallax, bouncing or spinning elements, marketing numbers that are not approved metrics,
"Explore opportunities", fees charged to candidates for placement.
Public look: the accent word of the hero headline is solid `#0369A1` (no gradient text); hover
effects lift, never tilt, wiggle or float; card hovers never use coloured glows.

**What changed in the public look (wave 7).** Steel-grey bands and crisper hairlines on public
pages; one fluid heading scale; numbered section labels on the homepage; a spec-sheet rule above
every section heading; the hero's trust checks as a ruled strip and its card on a flat steel mat
(the gradient blob and gradient headline word are gone); requirement cards list trades and pay as
spec rows; one card style (`.pub-card`, 16px) across services, training, opportunities and
landing benefits; pills step on hover and press on click; the closing call to action is a
near-black block; footer labels, a single pill row for the free worker tools, an ink bar for the
active header link. No text, link, switch, test id or language changed; the portals and the
Command Centre look the same. Switch `site.new_look` off: no `.pub-site` scope (every look-only rule
in globals.css is scoped to it), and the homepage hero, the closing call to action and the footer
render their previous look.

## 8. Responsive Behavior

Design phone-first at 390px: hero stacks (copy then card), pills full-width, chip rails keep
scrolling, grids collapse 3→1 / 4→2, tables become cards. No horizontal page scroll. Touch
targets ≥44px. Test at 390, 768 and 1440px.

## 9. Agent Prompt Guide

- Motion: `motion` (Framer Motion) and the Motion Primitives in `src/components/motion-primitives`
  (InfiniteSlider + ProgressiveBlur for chip rails, InView/AnimatedGroup for gentle fade-up,
  TextEffect for at most one hero line, SlidingNumber for approved metrics). GSAP (`gsap`,
  `@gsap/react`) only for a deliberate scroll moment, never for basic reveals. Every animation
  respects `prefers-reduced-motion` and animates only opacity/transform.
- Images: Openverse (CC0/PDM preferred, CC BY with credit), optimised with `sharp` into
  `public/images/stock/`, rendered with `next/image`. CMS media from the business always wins.
- Before shipping UI: screenshot at 390/768/1440, compare against this file and
  `docs/WEB_INTERFACE_GUIDELINES.md`, fix, repeat.
