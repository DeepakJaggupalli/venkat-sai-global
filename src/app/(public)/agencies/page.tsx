import type { Metadata } from "next";

import { ManpowerSection } from "@/components/public/home/manpower";
import { LandingPage } from "@/components/public/landing";
import { buildPageMetadata } from "@/components/public/server";
import { AGENCIES_COPY } from "@/content/page-text";
import { applyLandingText } from "@/modules/public-text/landing";
import { bodyText } from "@/modules/public-text/runtime";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = buildPageMetadata({
  title: "For travel agencies",
  description:
    "Travel agencies send Venkat Sai Global the manpower requirements they receive from abroad. We source and trade-test the workers, and you follow every candidate and deployment in the Travel Agency Portal.",
  path: "/agencies",
});

export default async function AgenciesPage() {
  await requireFeature("site.agencies_page");
  // Staff edit this text on Website text (switch site.text_overrides_landing); no override = the text in src/content/page-text.
  const tx = await bodyText("page:/agencies");
  return (
    <LandingPage copy={applyLandingText(AGENCIES_COPY, tx)}>
      <ManpowerSection tone="subtle" />
    </LandingPage>
  );
}
