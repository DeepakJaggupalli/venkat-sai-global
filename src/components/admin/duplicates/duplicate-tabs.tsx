import { LinkTabs } from "@/components/shared/link-tabs";
import { DUPLICATE_MERGES_PATH, DUPLICATES_PATH } from "@/modules/duplicates/rules";

const TABS = [
  { href: DUPLICATES_PATH, label: "Possible duplicates" },
  { href: DUPLICATE_MERGES_PATH, label: "Merge history" },
];

/** The two sections of Duplicate CVs. */
export function DuplicateTabs({ active }: { active: "finder" | "merges" }) {
  return <LinkTabs label="Duplicate CVs sections" items={TABS} activeHref={active === "merges" ? DUPLICATE_MERGES_PATH : DUPLICATES_PATH} />;
}
