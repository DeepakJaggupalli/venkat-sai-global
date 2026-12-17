import type { LucideIcon } from "lucide-react";

import type { JourneyStepKey } from "./steps";

/** A related page under a step, already filtered by its switch and in the reader's language. */
export type JourneyLinkView = { id: string; href: string; label: string; external: boolean };

/** One step as the timeline shows it (every word already translated). */
export type JourneyStepView = {
  key: JourneyStepKey;
  icon: LucideIcon;
  /** "Step 1": the number as text, so it is read out and not shown by colour or position alone. */
  label: string;
  title: string;
  /** One line for the compact timeline (homepage, People Portal). */
  short: string;
  /** Two lines for the full page. */
  text: string;
  ready: string[];
  links: JourneyLinkView[];
};

/** Words of the timeline itself (not of a step). */
export type JourneyStepsLabels = { ready: string; related: string; external: string };
