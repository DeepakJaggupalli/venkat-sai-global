# Trade icons (`src/components/brand/trade-icons`)

Our own icon for each trade, drawn in code (no stock images, no paths copied from any icon set). Each icon shows the
trade's signature tool or action. They are built with lucide's `createLucideIcon`, so every icon is a `LucideIcon`:
same 24 x 24 grid, 2px round stroke and `currentColor` as the lucide icons around it, sized with `className`.

## Switches (Command Centre, Website)

| Switch | Where | Off |
|---|---|---|
| `site.trade_icons` (parent `site.landing_pages`) | /trade-jobs hub cards; the badge in the hero of each trade page and country-trade page | the wrench on the hub cards, no badge |
| `site.trade_icons_home` (parents `site.trade_icons`, `site.home_destinations`) | homepage trade rows ("Where our people work") | the hard hat on every trade |
| `site.trade_icons_cards` (parent `site.trade_icons`) | requirement poster cards (an icon before each trade row: /requirements, the landing pages' openings, "More requirements"); job cards (/jobs, People Portal jobs and saved jobs: an icon before the title; the small job cards on landing, destination and industry pages: a tile beside the title) | the previous cards |
| `site.trade_icons_english` (parents `site.trade_icons`, `site.work_english`) | a tile beside each trade word group heading on /tools/english-for-work (not printed) | no icons |
| `partner.trade_icons` (parents `site.trade_icons`, `partner.new_look`) | a tile beside the title of each Partner Portal requirement card (new look: home and Assigned requirements) | the previous cards |

The cards take a `tradeIcons` prop (default false = the previous look); the server page or loader that renders them
reads the switch once and passes it. Jobs are matched on their category name first, then their title
(`tradeSlugForTexts`); posters on each trade row's text; nothing matched = the generic toolbox (only while on).
The worker tools hub has its own matching set: `../tool-icons` (switch `site.tool_icons`).

## Use

```tsx
import { TradeIcon } from "@/components/brand/trade-icons/trade-icon";
import { TradeBadge, TradeTile } from "@/components/brand/trade-icons/trade-badge";
import { tradeIcon, tradeIconForText, tradeSlugForTexts } from "@/components/brand/trade-icons";

<TradeIcon slug="welder" className="size-5" />        // by trade slug (TRADES in the seo-landing registry)
<TradeIcon text="6G Welder" className="size-4" />     // by free text, matched with the trades' poster keywords
<TradeBadge trade={trade} />                          // icon tile + trade name (hero meta row)
<TradeTile slug={tradeSlugForTexts(job.category?.name, job.title)} />  // the tile alone (first text naming a trade)
<ToolCard icon={tradeIcon("rigger")} ... />           // anywhere a LucideIcon component is taken
```

The icons are decorative (`aria-hidden`): the trade name is always written next to them. To render a looked-up icon
use `TradeIcon` or `createElement(icon, { "aria-hidden": true, className })`; never `const Icon = tradeIcon(x)` and
then `<Icon />` in a render body (the react-hooks static-components lint rule flags it).

Free text: the longest matching poster keyword wins ("Welding inspector" is QA/QC, not welder); no match = the
generic toolbox. No new keyword lists: add keywords to the trade's content file instead.

## The icons

| Slug | Component | Drawing |
|---|---|---|
| welder | `TradeWelderIcon` | electrode holder striking an arc on a plate, sparks |
| pipe-fitter | `TradePipeFitterIcon` | pipe elbow with two flanges |
| fabricator | `TradeFabricatorIcon` | angle grinder |
| structural-fitter | `TradeStructuralFitterIcon` | I-beam with a bolted splice plate |
| electrician | `TradeElectricianIcon` | socket plate with a current bolt |
| rigger | `TradeRiggerIcon` | crane hook, block and wire rope |
| scaffolder | `TradeScaffolderIcon` | scaffold bay with a brace and base plates |
| plumber | `TradePlumberIcon` | wall tap with a drop |
| driver | `TradeDriverIcon` | steering wheel |
| general-helper | `TradeGeneralHelperIcon` | wheelbarrow |
| carpenter | `TradeCarpenterIcon` | hand saw |
| mason | `TradeMasonIcon` | brick wall and trowel |
| steel-fixer | `TradeSteelFixerIcon` | rebar mesh with wire ties |
| painter-blaster | `TradePainterBlasterIcon` | spray gun with cup and spray |
| hvac-technician | `TradeHvacTechnicianIcon` | wall air conditioner blowing air |
| heavy-equipment-operator | `TradeHeavyEquipmentOperatorIcon` | excavator on tracks |
| qa-qc-inspector | `TradeQaQcInspectorIcon` | magnifier with a tick |
| ndt-technician | `TradeNdtTechnicianIcon` | flaw detector screen with ultrasonic echoes |
| (anything else) | `TradeGenericIcon` | toolbox |

Completeness: every slug in `TRADES` (`src/modules/seo-landing/registry.ts`) must have a row in `TRADE_ICONS`
(`index.ts`). A missing slug does not break anything (it shows the toolbox), so check this list when a trade page is
added.

## Drawing rules

- 24 x 24 grid, keep 2px padding (draw between 2 and 22), 2px stroke, round caps and joins (lucide's defaults).
- Strokes only, no fills; the only "filled" marks are tiny dots drawn as `M x y h.01`.
- One to six shapes (`path`, `circle`, `rect`), simple geometry, readable at 16px: no detail smaller than about 1px.
- Draw it yourself: never copy paths from lucide, Tabler, Material or any other set.
- No colours in the icon: it takes the surrounding text colour (`text-teal-strong` on `bg-teal-soft`, as elsewhere).

## Add an icon

1. Add `export const Trade<Name>Icon = drawIcon("trade-<slug>", [...shapes])` to `icons.ts`, with a one-line comment
   saying what it shows.
2. Add `"<slug>": Trade<Name>Icon` to `TRADE_ICONS` in `index.ts` and a row to the table above.
