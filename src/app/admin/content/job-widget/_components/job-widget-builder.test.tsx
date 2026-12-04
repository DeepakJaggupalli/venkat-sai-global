import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";

import { JobWidgetBuilder } from "./job-widget-builder";

const html = renderToStaticMarkup(
  <TooltipProvider>
    <JobWidgetBuilder siteUrl="https://venkatsai.test/" trades={[{ value: "welder", label: "Welder" }]} countries={[{ value: "AE", label: "United Arab Emirates" }]} />
  </TooltipProvider>,
);

describe("JobWidgetBuilder", () => {
  it("previews the real widget with the default options", () => {
    expect(html).toMatch(/<iframe src="\/embed\/openings" title="Preview of the job widget" height="460"/);
  });

  it("shows the code to paste with the absolute widget address and a copy button", () => {
    expect(html).toContain(
      "&lt;iframe src=&quot;https://venkatsai.test/embed/openings&quot; width=&quot;100%&quot; height=&quot;460&quot; style=&quot;border:0&quot; loading=&quot;lazy&quot; title=&quot;Latest openings from Venkat Sai Global&quot;&gt;&lt;/iframe&gt;",
    );
    expect(html).toContain("Copy code");
  });

  it("labels every option", () => {
    for (const label of ["Trade", "Country", "Number of openings", "Colours", "Partner name for reports", "Light (white box)", "Dark (black box)"]) {
      expect(html).toContain(label);
    }
  });
});
