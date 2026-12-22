import Link from "next/link";
import type { ReactNode } from "react";

import { DashboardHeader, type DashboardAction } from "@/components/dashboard";
import { FigureStrip, type FigureItem } from "@/components/employer/look/figure-strip";
import { LookSection } from "@/components/employer/look/look-section";
import { StatusBadge } from "@/components/shared/status-badge";

export type PartnerHomeProps = {
  name: string;
  roleName: string;
  orgName: string;
  orgStatus: string;
  agreement: "active" | "pending" | null;
  timeZone: string;
  /** The next action first (black pill), then at most two more. */
  actions: DashboardAction[];
  /** One sentence naming the next thing to do (null when nothing is waiting). */
  nextStep: string | null;
  figures: FigureItem[];
  /** Slots, each null when hidden: notices that need attention, the conduct reminder, portal notices, setup steps, how to use. */
  attention: ReactNode;
  reminder: ReactNode;
  notices: ReactNode;
  setup: ReactNode;
  guide: ReactNode;
  requirements: { content: ReactNode; viewAllHref: string } | null;
  submissions: { content: ReactNode; viewAllHref: string; trackerHref: string | null } | null;
};

const linkClass =
  "inline-flex min-h-11 items-center text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/**
 * Partner Portal home, new look (partner.new_look): a calm header with the next action, one figure strip instead of
 * many tiles, the requirements to work on as cards and the latest submissions with their stage strip.
 */
export function PartnerHome(props: PartnerHomeProps) {
  const { requirements, submissions } = props;
  return (
    <div className="space-y-8 lg:space-y-10">
      <DashboardHeader name={props.name} eyebrow="Partner Portal" subtitle={`${props.roleName} · ${props.orgName}`} actions={props.actions} timeZone={props.timeZone}>
        <span className="text-sm text-muted-foreground">Agency</span>
        <StatusBadge status={props.orgStatus} domain="organization" size="sm" />
        {props.agreement === "active" ? (
          <StatusBadge tone="success" size="sm">
            Agreement in force
          </StatusBadge>
        ) : props.agreement === "pending" ? (
          <StatusBadge tone="warning" size="sm">
            Agreement to accept
          </StatusBadge>
        ) : null}
      </DashboardHeader>

      {props.nextStep ? (
        <p className="border-l-2 border-foreground pl-3 text-base text-pretty text-foreground">
          <span className="font-semibold">Next: </span>
          {props.nextStep}
        </p>
      ) : null}

      {props.attention}

      <FigureStrip label="Your agency at a glance" items={props.figures} />

      {props.reminder}
      {props.setup}
      {props.notices}

      {requirements ? (
        <LookSection
          id="partner-requirements"
          title="Requirements to work on"
          description="Open requirements Venkat Sai assigned to your agency, with the due date and the slots left."
          action={
            <Link href={requirements.viewAllHref} className={linkClass}>
              All requirements
            </Link>
          }
        >
          {requirements.content}
        </LookSection>
      ) : null}

      {submissions ? (
        <LookSection
          id="partner-submissions"
          title="Latest submissions"
          description="Our review and where each candidate is now."
          action={
            <>
              {submissions.trackerHref ? (
                <Link href={submissions.trackerHref} className={linkClass}>
                  Submission tracker
                </Link>
              ) : null}
              <Link href={submissions.viewAllHref} className={linkClass}>
                All submissions
              </Link>
            </>
          }
        >
          {submissions.content}
        </LookSection>
      ) : null}

      {props.guide}

      <p className="text-sm text-pretty text-muted-foreground">
        Venkat Sai Global never charges candidates. If anyone asks a candidate for money in Venkat Sai&apos;s name, report it through{" "}
        <Link href="/recruiter/support/new" className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
          support
        </Link>
        .
      </p>
    </div>
  );
}
