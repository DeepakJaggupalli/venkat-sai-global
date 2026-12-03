import type { TaskHandlers } from "@/server/tasks/types";

/**
 * seo.indexnow (daily): send IndexNow the requirements and jobs published since the last run, plus the landing pages
 * whose openings changed (their country, country + trade, trade pages and the hubs). Production only.
 */
export const tasks: TaskHandlers = {
  "seo.indexnow": async (_payload, ctx) => {
    const { submitToIndexNow, indexNowEnabled } = await import("@/lib/indexnow");
    const { featureOn } = await import("@/modules/settings/feature-gate");
    if (!indexNowEnabled() || !(await featureOn("seo.indexnow"))) {
      ctx.log("seo.indexnow skipped (not production, or switched off in Modules)");
      return;
    }
    const { recentlyChangedPaths } = await import("./changes");
    const paths = await recentlyChangedPaths(new Date(Date.now() - 26 * 3600 * 1000));
    const { submitted } = await submitToIndexNow(paths);
    ctx.log("seo.indexnow finished", { paths: paths.length, submitted });
  },
};
