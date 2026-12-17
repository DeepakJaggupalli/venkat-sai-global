import "./a11y.css";

import { getA11yBarLabels } from "@/modules/accessibility/i18n";
import { getA11yBarConfig, type A11ySurface } from "@/modules/accessibility/settings";

import { A11yBarControls } from "./a11y-bar-controls";

/**
 * Accessibility bar (switches a11y.bar, site.a11y_bar / talent.a11y_bar, and one per part): larger text, high
 * contrast and simple reading, remembered in the vsg_a11y preference cookie on the visitor's device. Rendered with the
 * saved choice so the first paint is already right; null while the bar or every part is switched off (the standard
 * look, unchanged). a11y.css reacts to the data attributes on the bar's root, for the whole page.
 */
export async function A11yBar({ surface }: { surface: A11ySurface }) {
  const config = await getA11yBarConfig(surface);
  if (!config) return null;
  const { locale, labels } = await getA11yBarLabels();
  return <A11yBarControls surface={surface} locale={locale} labels={labels} {...config} />;
}
