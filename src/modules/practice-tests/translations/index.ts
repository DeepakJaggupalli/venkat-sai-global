/**
 * Hindi and Telugu translations of the practice tests (client-safe, static): one file per test per language, keyed by
 * the English question ids. A translation is public only once a native speaker who knows the trade has checked it
 * and its `review` is recorded with a matching code (see ../localise.ts and ../README.md). A test with no file here
 * is shown in English.
 */
import type { PracticeTranslationRegistry } from "../types";

import { electrician as hiElectrician } from "./hi/electrician";
import { hvacTechnician as hiHvacTechnician } from "./hi/hvac-technician";
import { pipeFitter as hiPipeFitter } from "./hi/pipe-fitter";
import { plumber as hiPlumber } from "./hi/plumber";
import { rigger as hiRigger } from "./hi/rigger";
import { scaffolder as hiScaffolder } from "./hi/scaffolder";
import { siteSafety as hiSiteSafety } from "./hi/site-safety";
import { welder as hiWelder } from "./hi/welder";
import { electrician as teElectrician } from "./te/electrician";
import { hvacTechnician as teHvacTechnician } from "./te/hvac-technician";
import { pipeFitter as tePipeFitter } from "./te/pipe-fitter";
import { plumber as tePlumber } from "./te/plumber";
import { rigger as teRigger } from "./te/rigger";
import { scaffolder as teScaffolder } from "./te/scaffolder";
import { siteSafety as teSiteSafety } from "./te/site-safety";
import { welder as teWelder } from "./te/welder";

export const PRACTICE_TRANSLATIONS: PracticeTranslationRegistry = {
  hi: [hiSiteSafety, hiWelder, hiPipeFitter, hiElectrician, hiPlumber, hiHvacTechnician, hiRigger, hiScaffolder],
  te: [teSiteSafety, teWelder, tePipeFitter, teElectrician, tePlumber, teHvacTechnician, teRigger, teScaffolder],
};
