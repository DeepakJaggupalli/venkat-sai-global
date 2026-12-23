import { HeartPulse } from "lucide-react";
import Link from "next/link";

import { Callout } from "@/components/shared/callout";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { featureOn } from "@/modules/settings/feature-gate";
import { siteHealthInfo } from "@/modules/site-health/queries";

const MODULES_HREF = "/admin/settings/modules#flag-system.health_route";
const SETTINGS_HREF = "/admin/settings#group-site-health";

/**
 * System page card (system.health_card): how the free GitHub Actions site health watch works, the state of the
 * health route switch and a link to the run history. Renders nothing while its switch is off.
 */
export async function SiteHealthCard() {
  if (!(await featureOn("system.health_card"))) return null;
  const info = await siteHealthInfo();

  return (
    <SectionCard
      title="Site health watch"
      description="A free GitHub Actions check every 15 minutes. It runs on GitHub, not on this site, so it still reports when the site itself is down."
      icon={<HeartPulse aria-hidden />}
      action={
        info.runsUrl
          ? { label: "Open run history", href: info.runsUrl, external: true, variant: "outline" }
          : { label: "Add the repository address", href: SETTINGS_HREF, variant: "outline" }
      }
    >
      <div className="space-y-4 text-sm">
        <KeyValueList
          columns={2}
          dense
          items={[
            { label: "Home page", value: <code>/</code>, hint: "Must open without an error." },
            { label: "Jobs page", value: <code>/requirements</code>, hint: "The default. Must open without an error; change it with the repository variable HEALTH_JOBS_PATH." },
            {
              label: "Health check",
              value: <code>/api/v1/health</code>,
              hint: "Must answer status ok, which also means the database answered within 3 seconds. Shows no secrets or settings.",
            },
            {
              label: "Health check switch",
              value: info.routeOn ? "On" : "Off",
              hint: (
                <Link href={MODULES_HREF} className="font-medium underline underline-offset-4">
                  Change in Modules
                </Link>
              ),
            },
          ]}
        />

        {info.routeOn ? null : (
          <Callout tone="warning" title="The health check is switched off">
            It answers page not found, so every run of the watch fails. Switch it on in Modules, or stop the watch with the
            repository variable below.
          </Callout>
        )}

        <p>
          If a check fails, the run fails and GitHub emails the person who last changed the schedule in the workflow file{" "}
          <code>.github/workflows/site-health.yml</code> (normally the repository owner), when their GitHub notification settings allow it.
        </p>
        <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
          <li>
            To stop the watch, set the repository variable <code>SITE_HEALTH_CHECK</code> to <code>off</code> (GitHub, the
            repository, Settings, Secrets and variables, Actions, Variables). GitHub cannot read the switches on this site, so
            the watch has its own switch there.
          </li>
          <li>
            To check another address, set <code>APP_URL</code> (the site address) and <code>HEALTH_JOBS_PATH</code> (the jobs
            page, starting with /).
          </li>
          <li>GitHub pauses scheduled workflows after 60 days without activity in the repository; re-enable it on the Actions tab.</li>
          <li>
            On a private repository each run uses at least one Actions minute: about 2,900 minutes a month at every 15 minutes.
            Public repositories do not use minutes.
          </li>
          {info.repoUrl ? null : (
            <li>
              Add the repository address in{" "}
              <Link href={SETTINGS_HREF} className="font-medium text-foreground underline underline-offset-4">
                Settings, Site health
              </Link>{" "}
              to get a link to the run history here.
            </li>
          )}
        </ul>
      </div>
    </SectionCard>
  );
}
