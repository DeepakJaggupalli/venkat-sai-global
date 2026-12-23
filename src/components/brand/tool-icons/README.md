# Tool icons (`src/components/brand/tool-icons`)

Our own icons for the worker tools hub cards (`/tools`), drawn in code with the trade icons' `drawIcon` helper
(`../trade-icons/icons.ts`), so they match the trade icons: 24 x 24 grid, 2px round stroke, `currentColor`, and each
one is a `LucideIcon`. No paths copied from any icon set.

## Switch (Command Centre, Website)

| Switch | Where | Off |
|---|---|---|
| `site.tool_icons` (parent `site.worker_tools`) | the cards of the worker tools page `/tools` | the lucide icon of each tool (`WORKER_TOOLS` in `src/modules/worker-tools/registry.ts`) |

## Use

```tsx
import { toolIcon } from "@/components/brand/tool-icons";

<ToolCard icon={iconsOn ? toolIcon(tool.id, tool.icon) : tool.icon} ... />
```

`WORKER_TOOLS` keeps its lucide `icon`: it is the fallback for tools without their own drawing and the look while the
switch is off. There is no second list of tools: `TOOL_ICONS` (`index.ts`) is keyed by `WorkerToolId`. The icons are
decorative; the tool name is always written next to them.

## The icons

| Tool id | Icon | Drawing |
|---|---|---|
| ecr | `ToolEcrIcon` | passport with an entry stamp |
| offer_check | `ToolOfferCheckIcon` | offer letter with a ticked seal |
| compare_offers | `ToolCompareOffersIcon` | two offer letters with an equals sign |
| verify_staff | `ToolVerifyStaffIcon` | staff ID card with a tick |
| currency | `ToolCurrencyIcon` | two coins with arrows between them |
| time | `ToolTimeIcon` | two clocks, here and there |
| photo_check | `ToolPhotoCheckIcon` | passport photo with a tick |
| before_you_fly | `ToolBeforeYouFlyIcon` | upright suitcase on wheels |
| work_english | `ToolWorkEnglishIcon` | speech bubble with the letter A |
| cv_maker | `ToolCvMakerIcon` | CV page with a portrait and a pencil |
| app | lucide `Smartphone` (kept) | |
| practice_tests | lucide `ClipboardCheck` (kept) | |
| prepare | lucide `BookOpenCheck` (kept) | |
| arabic | lucide `Languages` (kept) | |
| savings | lucide `PiggyBank` (kept) | |
| stories | lucide `MessageSquareQuote` (kept) | |
| send_cv | lucide `FileUp` (kept) | |
| book | lucide `CalendarCheck` (kept) | |
| call_back | lucide `PhoneCall` (kept) | |
| refer | lucide `UserPlus` (kept) | |

A new tool in `WORKER_TOOLS` needs nothing here: it shows its lucide icon until a drawing is added.

## Drawing rules

The trade icons' rules apply (`../trade-icons/README.md`): draw between 2 and 22, strokes only (dots as `M x y h.01`),
one to six simple shapes readable at 16px, no colours, never copied. To add one: `export const Tool<Name>Icon =
drawIcon("tool-<id>", [...])` in `icons.ts` with a one-line comment, an entry in `TOOL_ICONS` and a row above.
