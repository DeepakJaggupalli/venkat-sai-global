import { Bell, Briefcase, CalendarCheck, CalendarClock, ClipboardList, GraduationCap, Megaphone, MessageSquare, Search, ShieldCheck, Sparkles, UserCircle } from "lucide-react";
import type { Metadata } from "next";

import { DashboardHeader, GettingStarted, HowToUse, QuickActions, RecentList, StatGrid, StatTile, type DashboardAction, type QuickActionItem, type RecentItem } from "@/components/dashboard";
import { ChartCard } from "@/components/dashboard/chart-card";
import { intlLocale } from "@/components/jobs/labels";
import { loadPosterPage } from "@/components/public/requirements/data";
import { Callout } from "@/components/shared/callout";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { BookingsCard, type HomeBookingItem } from "@/components/talent/home/bookings-card";
import { JourneyTimeline } from "@/components/talent/home/journey-timeline";
import { NextStepCard } from "@/components/talent/home/next-step-card";
import { WorkerToolsCard } from "@/components/talent/home/worker-tools-card";
import { PortalNoticesCard } from "@/components/notices/portal-notices-card";
import { guideFor } from "@/config/portal-guides";
import type { SlotBookingStatus } from "@/db/schema/bookings";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate, formatDateTime } from "@/lib/format";
import { getCandidateDashboardSummary } from "@/modules/candidates/queries";
import { getRecommendedJobs } from "@/modules/jobs/recommendations";
import { listNotifications } from "@/modules/notifications/queries";
import { getPublicRates } from "@/modules/offer-check/rates";
import { listThreads, unreadThreadCount } from "@/modules/operations/queries";
import { listApplicationsForCandidate, listInterviewsForCandidate } from "@/modules/recruitment/queries";
import { asCandidate } from "@/modules/recruitment/service";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { listCandidateEnrolments } from "@/modules/training/queries";

import { DocumentsCard } from "../_components/documents-card";
import { UrgentHelpCard } from "@/components/help-requests/urgent-help-card";
import { JourneyCard } from "../_components/journey-card";
import { TravelDocumentsHomeCard } from "../_components/travel-documents-card";
import { DocumentRequestsHomeCard } from "@/components/document-requests/portal-home-card";
import { FamilyContactsHomeCard } from "../_components/family-contacts-card";
import { ReturningWorkerHomeCard } from "@/components/returning-workers/home-card";
import { PartnerSafetyHomeCard } from "@/components/partner-trust/partner-safety-card";
import { buildTalentChecklist, monthSeries, postersForTrades, talentActionsFor, WORKER_JOURNEY, workerJourneyState } from "../_lib/dashboard";
import { countOwnApplicationsByMonth, listCategoryNames, listLinkedCvSubmissions, listOwnBookings, listOwnDocumentReminders, type DocumentReminder, type OwnBooking } from "../_lib/dashboard-queries";
import { requireOnboardedCandidate } from "../_lib/guard";
import { talentLinkOn } from "../_lib/link-features";
import { pickNextStep, type NextStepEvent } from "../_lib/next-step";
import { ContractCheckPrompt } from "../_components/contract-check-prompt";
import { SalaryCheckHomeCard } from "@/components/salary-checks/home-card";
import { CareCheckinHomeCard } from "@/components/care/home-card";
import { ReferFriendHomeCard } from "@/components/referrals/home-card";
import { StoryHomeCard } from "@/components/worker-stories/home-card";
import { HowItWorksCard } from "@/components/talent/how-it-works-card";
import { TalentInstallCard } from "@/components/pwa/talent-install-card";
import { countOwnApplicationsByStatus } from "../applications/_lib/queries";
import { stageLabel, stageTone } from "../applications/_lib/stage";
import { loadNextStepFacts, NO_NEXT_STEP_FACTS } from "./_lib/next-step-facts";
import { nextStepView } from "./_lib/next-step-view";
import { safe } from "./_lib/safe";
import { homeTools } from "./_lib/tools";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("common");
  return { title: t("nav.dashboard") };
}

const FIRST_PAGE = (pageSize: number) => ({ page: 1, pageSize, offset: 0 });

const BOOKING_TONE: Record<SlotBookingStatus, Tone> = { booked: "info", attended: "success", no_show: "warning", cancelled: "neutral" };
const ENROLMENT_TONE: Record<string, Tone> = {
  applied: "info",
  confirmed: "success",
  waitlisted: "warning",
  in_progress: "brand",
  completed: "success",
  rejected: "neutral",
  dropped: "neutral",
  cancelled: "neutral",
};
const EVENT_KEY = { trade_test: "tradeTest", interview: "interviewDay", training: "training" } as const satisfies Record<OwnBooking["slot"]["kind"], NextStepEvent["key"]>;

/** Only same-site paths become links (notification links are system-made; this keeps them inside the site). */
function internalHref(link: string | null | undefined): string | null {
  return link && link.startsWith("/") && !link.startsWith("//") && !link.startsWith("/\\") ? link : null;
}

/** "HH:MM" (venue clock) in the viewer's language, e.g. "9:30 am". */
function formatSlotTime(hhmm: string, locale: string): string {
  const d = new Date(`1970-01-01T${hhmm}:00Z`);
  if (Number.isNaN(d.getTime())) return hhmm;
  return new Intl.DateTimeFormat(locale, { timeStyle: "short", timeZone: "UTC" }).format(d);
}

/** Calendar date (YYYY-MM-DD) of a moment in the viewer's time zone. */
function todayIn(now: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(now);
  } catch {
    return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Asia/Kolkata" }).format(now);
  }
}

/**
 * People Portal home for job seekers, worker first: "Your next step" (the one most important action from their own
 * records) and the journey from applying to working abroad (talent.home_next_step; off = the previous home layout
 * with the CV journey card), then help and problem cards, documents, bookings with "Add to calendar", the free worker tools, requirement
 * posters and jobs, and below them counts, every main button, the profile checklist, applications, training,
 * messages and notifications. Live data only; every block fails soft with an honest empty state. Minors (who reach
 * this page only with a guardian consent) see the consent state and no overseas recruitment blocks. Every block has a
 * switch (talent.home_* or the feature's own), in both looks, and no card or button links to a switched-off page.
 */
export default async function TalentDashboardPage() {
  const session = await requireOnboardedCandidate();
  const { user, candidate, gate } = session;
  const minor = gate.minor;
  const actor = asCandidate(session);
  const [t, tt, tw, locale, on] = await Promise.all([getT("talent-dashboard"), getT("talent-training"), getT("worker-home"), getLocale(), enabledFeatures()]);
  const timeZone = user.timezone ?? env().DEFAULT_TIMEZONE;
  const loc = intlLocale(locale);
  const now = new Date();
  const today = todayIn(now, timeZone);
  const phoneVerified = Boolean(user.phone && user.phoneVerifiedAt);
  const nextOn = on.has("talent.home_next_step");
  const calendarOn = on.has("site.bookings") && on.has("site.booking_calendar");
  // Links to switched-off pages are left out (public and People Portal pages alike).
  const linkOn = (href: string | null | undefined) => talentLinkOn(on, href);
  // Home blocks with their own switch (Settings, Modules), in both looks; their data is not loaded while off.
  const show = {
    quickActions: on.has("talent.home_quick_actions"),
    checklist: on.has("talent.home_checklist"),
    chart: on.has("talent.home_chart"),
    jobs: on.has("talent.home_jobs") && linkOn("/talent/jobs"),
    requirements: !minor && on.has("talent.home_requirements") && linkOn("/requirements"),
    tools: nextOn && on.has("talent.home_tools"),
    messages: linkOn("/talent/messages"),
    training: linkOn("/talent/training"),
  };
  const interviewsOn = linkOn("/talent/interviews");

  const [summary, statusCounts, recentApps, interviews, appMonths, cvs, bookings, enrolments, reminders, recommended, posterPage, categoryNames, threads, unreadThreads, notifications, rates] =
    await Promise.all([
      safe("summary", () => getCandidateDashboardSummary(session, { hints: 50 }), null),
      safe("statusCounts", () => countOwnApplicationsByStatus(candidate.id), {} as Record<string, number>),
      safe("recentApps", () => listApplicationsForCandidate(actor, {}, FIRST_PAGE(5)), null),
      safe("interviews", () => listInterviewsForCandidate(actor, { upcomingOnly: true }), []),
      show.chart ? safe("appMonths", () => countOwnApplicationsByMonth(candidate.id, { months: 6, now }), []) : Promise.resolve([]),
      minor ? Promise.resolve([]) : safe("cvs", () => listLinkedCvSubmissions(user, 3), []),
      safe("bookings", () => listOwnBookings(user, { limit: 4, today }), { items: [], upcoming: 0 }),
      show.training ? safe("enrolments", () => listCandidateEnrolments({ userId: user.id, candidateId: candidate.id, displayName: user.displayName }), []) : Promise.resolve([]),
      safe("reminders", () => listOwnDocumentReminders(candidate, today), [] as DocumentReminder[]),
      show.jobs ? safe("recommended", () => getRecommendedJobs(candidate.id, { kind: "self", user, candidate }, { limit: 4 }), []) : Promise.resolve([]),
      show.requirements ? safe("posters", () => loadPosterPage({ page: 1, pageSize: 24 }), null) : Promise.resolve(null),
      show.requirements ? safe("categories", () => listCategoryNames(candidate.preferredCategoryIds), [] as string[]) : Promise.resolve([] as string[]),
      show.messages ? safe("threads", () => listThreads({ kind: "user", user }, {}, FIRST_PAGE(4)), null) : Promise.resolve(null),
      show.messages ? safe("unreadThreads", () => unreadThreadCount({ kind: "user", user }), 0) : Promise.resolve(0),
      safe("notifications", () => listNotifications(user.id, { filter: "all" }, FIRST_PAGE(5)), null),
      show.tools && !minor && on.has("site.currency_converter") ? safe("rates", () => getPublicRates(), []) : Promise.resolve([]),
    ]);
  const facts = nextOn && !minor ? await loadNextStepFacts(session, cvs, on) : NO_NEXT_STEP_FACTS;

  // ---- numbers -------------------------------------------------------------
  const upcomingInterviews = interviews.filter((i) => i.status === "scheduled" || i.status === "rescheduled");
  const upcomingBookings = bookings.items.filter((b) => b.upcoming);
  const openHints = new Set<string>(summary?.nextActions.map((a) => a.key) ?? []);
  const checklist = buildTalentChecklist({ openHints, passportStatus: candidate.passportStatus, phoneVerified, minor });
  const documentAttention = reminders.length + (summary?.documents.rejected ?? 0);
  const latestCv = cvs[0] ?? null;
  const bookingWhen = (b: OwnBooking) => t("home.bookings.when", { date: formatDate(b.slot.date, { timeZone: "UTC", locale: loc }), time: formatSlotTime(b.slot.startTime, loc) });
  const bookingHref = (b: OwnBooking) => (linkOn("/book") ? `/book/${encodeURIComponent(b.slot.code)}` : null);
  const bookingCalendar = (b: OwnBooking) =>
    calendarOn ? { label: tw("bookings.addToCalendar"), href: `/book/${encodeURIComponent(b.slot.code)}/calendar?ref=${encodeURIComponent(b.code)}&lang=${locale}` } : null;

  // ---- your next step (talent.home_next_step) --------------------------------
  const events: NextStepEvent[] = [
    ...upcomingInterviews.map(
      (i): NextStepEvent => ({
        key: i.mode === "trade_test" ? "tradeTest" : "interview",
        startsAt: i.scheduledStart.getTime(),
        today: todayIn(i.scheduledStart, timeZone) === today,
        // Interviews page switched off: the application the interview belongs to (it lists its interviews).
        href: interviewsOn ? "/talent/interviews" : `/talent/applications/${i.applicationId}`,
        calendarHref: interviewsOn ? `/talent/interviews/${i.id}/ics` : null,
        what: tw("next.interview.what", { job: i.jobTitle, employer: i.employerName }),
        when: formatDateTime(i.scheduledStart, { timeZone, locale: loc }),
        place: i.location ?? (i.mode === "video" ? tw("place.video") : i.mode === "phone" ? tw("place.phone") : null),
      }),
    ),
    ...upcomingBookings.map(
      (b): NextStepEvent => ({
        key: EVENT_KEY[b.slot.kind],
        // Slot times are the venue clock in Visakhapatnam (India time); only used to order the events.
        startsAt: Date.parse(`${b.slot.date}T${b.slot.startTime}:00+05:30`),
        today: b.slot.date === today,
        href: bookingHref(b) ?? "#my-tests",
        calendarHref: bookingCalendar(b)?.href ?? null,
        what: b.slot.title,
        when: bookingWhen(b),
        place: b.slot.venue,
      }),
    ),
  ];
  const testBooked = upcomingBookings.some((b) => b.slot.kind === "trade_test") || upcomingInterviews.some((i) => i.mode === "trade_test");
  const travelStep = facts.travelStep;
  const nextStep = nextOn
    ? pickNextStep({
        minor,
        today,
        helpRequestCode: facts.helpRequestCode,
        contractDue: facts.contractDue,
        salaryDue: facts.salaryDue,
        documentRequestsToSend: facts.documentRequestsToSend,
        rejectedDocuments: summary?.documents.rejected ?? 0,
        travelDocumentsYourTurn: facts.travelDocumentsYourTurn,
        travel: travelStep
          ? {
              step: travelStep.step,
              blocked: Boolean(travelStep.block),
              medicalOn: travelStep.done.medical ? null : travelStep.medicalAppointmentOn,
              medicalWhen: travelStep.medicalAppointmentOn ? formatDate(travelStep.medicalAppointmentOn, { timeZone: "UTC", locale: loc }) : null,
              medicalCentre: travelStep.medicalCentre,
              travelWhen: travelStep.travelOn ? formatDate(travelStep.travelOn, { timeZone: "UTC", locale: loc }) : null,
            }
          : null,
        events,
        bookTestCvCode: latestCv?.status === "trade_test" && on.has("site.bookings") && !testBooked ? latestCv.code : null,
        profileStep: checklist.find((c) => !c.done) ?? null,
      })
    : null;
  const nextView = nextStep ? nextStepView(nextStep, tw, t) : null;

  // ---- journey -------------------------------------------------------------
  const journey = workerJourneyState({
    cvStatus: latestCv?.status ?? null,
    stageCategories: (recentApps?.items ?? []).filter((a) => a.status === "active").map((a) => a.stage.category),
    hasTradeTest: testBooked || bookings.items.some((b) => b.slot.kind === "trade_test" && b.status === "attended"),
    hasInterview: upcomingInterviews.some((i) => i.mode !== "trade_test") || upcomingBookings.some((b) => b.slot.kind === "interview"),
  });
  const journeyStep = journey.index >= 0 ? WORKER_JOURNEY[journey.index] : undefined;
  const journeyActions: DashboardAction[] = (
    latestCv
      ? [
          { label: t("home.journey.check"), href: `/status?ref=${encodeURIComponent(latestCv.code)}` },
          { label: t("home.journey.update"), href: "/send-cv" },
        ]
      : [
          { label: tw("journey.sendCv"), href: "/send-cv" },
          { label: tw("journey.findJobs"), href: "/talent/jobs" },
          ...(phoneVerified ? [] : [{ label: t("home.journey.verify"), href: "/account#contact" }]),
        ]
  ).filter((a) => linkOn(a.href));

  // ---- header --------------------------------------------------------------
  const headerActions: DashboardAction[] = (
    minor
      ? [
          { label: t("home.headerAction.findJobs"), href: "/talent/jobs", icon: Search },
          { label: t("home.headerAction.training"), href: "/talent/training/courses", icon: GraduationCap },
          { label: t("home.headerAction.profile"), href: "/talent/profile", icon: UserCircle },
        ]
      : [
          { label: t("home.headerAction.findJobs"), href: "/talent/jobs", icon: Search },
          { label: t("home.headerAction.sendCv"), href: "/send-cv" },
          { label: t("home.headerAction.requirements"), href: "/requirements" },
        ]
  ).filter((a) => linkOn(a.href));

  // ---- quick actions (every main button; adult-only ones hidden for minors) ----
  const quickActions: QuickActionItem[] = talentActionsFor({ minor })
    .filter((a) => linkOn(a.href))
    .map((a) => ({
    label: t(`home.action.${a.key}`),
    hint: t(`home.action.${a.key}.hint`),
    href: a.href,
    icon: a.icon,
    ...(a.key === "messages" ? { badge: unreadThreads, badgeLabel: t("home.badge.unread") } : {}),
    ...(a.key === "documents" ? { badge: documentAttention, badgeLabel: t("home.badge.attention") } : {}),
  }));

  // ---- lists ---------------------------------------------------------------
  const posters = postersForTrades(posterPage?.items ?? [], [...candidate.preferredRoles, ...categoryNames, candidate.headline, candidate.currentJobTitle], 4);
  const posterItems: RecentItem[] = posters.items.map((p) => ({
    id: p.id,
    title: p.title,
    meta: [p.countryName, p.trades.map((x) => x.trade).slice(0, 3).join(", ") || null, p.applyBy ? t("home.requirements.applyBy", { date: formatDate(p.applyBy, { timeZone: "UTC", locale: loc }) }) : null]
      .filter(Boolean)
      .join(" · "),
    href: p.href,
    at: p.publishedAt,
  }));

  const jobItems: RecentItem[] = recommended.map(({ job }) => ({
    id: job.id,
    title: job.title,
    meta: [job.employer.name, [job.location.city, job.location.countryName].filter(Boolean).join(", ") || null].filter(Boolean).join(" · "),
    href: `/talent/jobs/${job.slug}`,
    at: job.publishedAt,
  }));

  const applicationItems: RecentItem[] = (recentApps?.items ?? []).map((app) => ({
    id: app.id,
    title: app.job.title,
    meta: app.job.employerName,
    href: `/talent/applications/${app.id}`,
    at: app.lastStageChangedAt,
    status: { label: stageLabel(app.stage, locale), tone: stageTone(app.stage) },
  }));

  const bookingItems: HomeBookingItem[] = bookings.items.map((b) => ({
    id: b.id,
    title: `${t(`home.bookings.kind.${b.slot.kind}`)}: ${b.slot.title}`,
    when: bookingWhen(b),
    place: b.slot.venue,
    href: bookingHref(b),
    status: { label: t(`home.bookings.status.${b.status}`), tone: BOOKING_TONE[b.status] },
    calendar: b.upcoming ? bookingCalendar(b) : null,
  }));

  const enrolmentItems: RecentItem[] = enrolments.slice(0, 4).map((e) => ({
    id: e.id,
    title: e.course.title,
    meta: [e.batch.title, e.batch.startsOn ? formatDate(e.batch.startsOn, { timeZone: "UTC", locale: loc }) : null].filter(Boolean).join(" · "),
    href: `/talent/training/enrolments/${e.id}`,
    at: e.appliedAt,
    status: { label: tt(`enrolmentStatus.${e.status}`), tone: ENROLMENT_TONE[e.status] ?? "neutral" },
  }));

  const threadItems: RecentItem[] = (threads?.items ?? []).map((th) => ({
    id: th.id,
    title: th.subject,
    meta: th.unreadCount > 0 ? t("home.messages.unread", { count: th.unreadCount }) : null,
    href: `/talent/messages/${th.id}`,
    at: th.lastMessageAt ?? th.createdAt,
    status: th.unreadCount > 0 ? { label: t("home.messages.new"), tone: "brand" } : null,
  }));

  const notificationItems: RecentItem[] = (notifications?.items ?? []).map((n) => ({
    id: n.id,
    title: n.title,
    meta: n.body,
    // A link to a switched-off page is left out; the notification itself still shows.
    href: linkOn(n.link) ? internalHref(n.link) : null,
    at: n.createdAt,
    status: n.readAt ? null : { label: t("home.notifications.new"), tone: "brand" },
  }));

  const tools = show.tools ? homeTools({ on, minor, hasRates: rates.length > 0, locale }) : [];
  const chartData = monthSeries(appMonths, { months: 6, now, locale: loc, timeZone });
  const showChecklist = show.checklist && checklist.some((c) => !c.done);
  const bookTestHref = minor || !linkOn("/book") ? null : "/book?kind=trade_test";

  const trainingCard = show.training ? (
    <RecentList
      title={t("home.training.title")}
      icon={GraduationCap}
      items={enrolmentItems}
      limit={4}
      viewAll={{ label: t("viewAll"), href: "/talent/training" }}
      empty={{ title: t("home.training.empty"), description: t("home.training.emptyDescription"), action: { label: t("home.training.browse"), href: "/talent/training/courses" }, icon: GraduationCap }}
    />
  ) : null;
  // Children have no overseas journey. Switch off: the earlier CV journey card.
  const journeyBlock = minor ? null : nextOn ? (
    <JourneyTimeline
      title={tw("journey.title")}
      description={tw("journey.description")}
      steps={WORKER_JOURNEY.map((key) => ({ key, label: tw(`journey.step.${key}`) }))}
      index={journey.index}
      stateLabels={{ done: tw("journey.state.done"), now: tw("journey.state.now"), later: tw("journey.state.later") }}
      summary={
        journeyStep
          ? tw("journey.youAreHere", { step: tw(`journey.step.${journeyStep}`) })
          : journey.side
            ? tw("journey.cvStatus", { status: t(`home.stage.${journey.side}`) })
            : tw("journey.notStarted")
      }
      sideNote={journey.side === "on_hold" ? t("home.journey.onHold") : journey.side === "not_suitable" ? t("home.journey.notSuitable") : null}
      cv={
        latestCv
          ? {
              reference: t("home.journey.reference", { code: latestCv.code }),
              forTitle: latestCv.requirementTitle ? t("home.journey.for", { title: latestCv.requirementTitle }) : null,
              updated: t("home.journey.updated", { date: formatDate(latestCv.updatedAt, { timeZone, locale: loc }) }),
            }
          : null
      }
      note={latestCv?.candidateNote ? { label: t("home.journey.note"), text: latestCv.candidateNote } : null}
      actions={journeyActions}
    />
  ) : (
    <JourneyCard
      submissions={cvs}
      phoneVerified={phoneVerified}
      formatDate={(d) => formatDate(d, { timeZone, locale: loc })}
      links={{ sendCv: linkOn("/send-cv"), status: linkOn("/status") }}
      labels={{
        title: t("home.journey.title"),
        description: t("home.journey.description"),
        stage: (s) => t(`home.stage.${s}`),
        reference: (code) => t("home.journey.reference", { code }),
        forTitle: (title) => t("home.journey.for", { title }),
        updated: (date) => t("home.journey.updated", { date }),
        step: (current, total) => t("home.journey.step", { current, total }),
        note: t("home.journey.note"),
        onHold: t("home.journey.onHold"),
        notSuitable: t("home.journey.notSuitable"),
        others: (count) => t("home.journey.others", { count }),
        check: t("home.journey.check"),
        update: t("home.journey.update"),
        emptyTitle: t("home.journey.emptyTitle"),
        emptyDescription: t("home.journey.emptyDescription"),
        verifyHint: t("home.journey.verifyHint"),
        verify: t("home.journey.verify"),
      }}
    />
  );

  const header = (
    <>
      <DashboardHeader name={user.displayName} eyebrow={t("home.eyebrow")} subtitle={t("home.subtitle")} actions={headerActions} timeZone={timeZone} now={now}>
        <StatusBadge tone="success" size="sm" icon={<ShieldCheck aria-hidden="true" />}>
          {t("home.free")}
        </StatusBadge>
        {summary ? (
          <StatusBadge tone={summary.verificationLevel === "none" ? "neutral" : "info"} size="sm">
            {t(`verificationLevel.${summary.verificationLevel}`)}
          </StatusBadge>
        ) : null}
        {minor ? (
          <StatusBadge tone="brand" size="sm">
            {t("home.minorConsent")}
          </StatusBadge>
        ) : null}
      </DashboardHeader>

      {minor ? (
        <Callout tone="info" title={t("home.minorConsent")}>
          {t("home.minorNote")}
        </Callout>
      ) : null}
    </>
  );

  const helpCards = (
    <>
      <UrgentHelpCard user={user} minor={minor} />
      {minor ? null : (
        <div id="contract-check" className="scroll-mt-24 empty:hidden">
          <ContractCheckPrompt user={user} />
        </div>
      )}
      {minor ? null : <SalaryCheckHomeCard user={user} />}
      {minor ? null : <CareCheckinHomeCard user={user} />}
    </>
  );

  const documentsCard = (
    <DocumentsCard
      reminders={reminders}
      counts={summary ? summary.documents : null}
      askPassportExpiry={!minor && !candidate.passportExpiry}
      today={today}
      formatIsoDate={(iso) => formatDate(iso, { timeZone: "UTC", locale: loc })}
      labels={{
        title: t("home.documents.title"),
        manage: t("viewAll"),
        allGood: t("home.documents.allGood"),
        allGoodDescription: t("home.documents.allGoodDescription"),
        noPassport: t("home.documents.noPassport"),
        expired: (date) => t("home.documents.expired", { date }),
        soon: (date) => t("home.documents.soon", { date }),
        daysLeft: (count) => t("home.documents.daysLeft", { count }),
        update: t("home.documents.update"),
        rejected: (count) => t("home.documents.rejected", { count }),
        pending: (count) => t("home.documents.pending", { count }),
        verified: (count) => t("home.documents.verified", { count }),
        name: (r) => (r.kind === "passport" ? t("home.docType.passport") : (r.title ?? t(`home.docType.${r.type ?? "other"}`))),
      }}
    />
  );
  const travelCards = minor ? null : (
    <>
      <TravelDocumentsHomeCard user={user} candidate={candidate} />
      <DocumentRequestsHomeCard user={user} candidate={candidate} />
    </>
  );

  // Trade tests are for jobs abroad: a child only sees bookings made earlier (for training), never an invite.
  // Switch talent.home_next_step off: the previous bookings list (no "Add to calendar").
  const bookingsCard =
    minor && bookingItems.length === 0 ? null : !nextOn ? (
      <div id="my-tests" className="scroll-mt-24">
        <RecentList
          title={t("home.bookings.title")}
          icon={CalendarCheck}
          items={bookingItems.map((b) => ({ id: b.id, title: b.title, meta: `${b.when} · ${b.place}`, href: b.href, status: b.status }))}
          limit={4}
          viewAll={bookTestHref ? { label: t("home.bookings.bookAnother"), href: bookTestHref } : undefined}
          empty={{
            title: t("home.bookings.empty"),
            description: t("home.bookings.emptyDescription"),
            action: bookTestHref ? { label: t("home.bookings.book"), href: bookTestHref } : undefined,
            icon: CalendarCheck,
          }}
        />
      </div>
    ) : (
      <BookingsCard
        title={t("home.bookings.title")}
        items={bookingItems}
        viewAll={bookTestHref ? { label: t("home.bookings.bookAnother"), href: bookTestHref } : undefined}
        empty={{
          title: t("home.bookings.empty"),
          description: t("home.bookings.emptyDescription"),
          action: bookTestHref ? { label: t("home.bookings.book"), href: bookTestHref } : undefined,
        }}
      />
    );

  const postersAndJobs =
    show.requirements || show.jobs || (minor && trainingCard) ? (
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {show.requirements ? (
          <RecentList
            title={posters.matched ? t("home.requirements.title") : t("home.requirements.latestTitle")}
            description={t("home.requirements.description")}
            icon={Megaphone}
            items={posterItems}
            limit={4}
            viewAll={{ label: t("home.requirements.viewAll"), href: "/requirements" }}
            empty={{
              title: t("home.requirements.empty"),
              description: t("home.requirements.emptyDescription"),
              action: linkOn("/talent/alerts") ? { label: t("home.requirements.alerts"), href: "/talent/alerts" } : undefined,
              icon: Megaphone,
            }}
          />
        ) : null}
        {show.jobs ? (
          <RecentList
            title={t("home.jobs.title")}
            description={t("home.jobs.description")}
            icon={Sparkles}
            items={jobItems}
            limit={4}
            viewAll={{ label: t("home.jobs.viewAll"), href: "/talent/jobs" }}
            empty={{ title: t("recommended.empty"), description: t("recommended.emptyDescription"), action: { label: t("action.editProfile"), href: "/talent/profile" }, icon: Briefcase }}
          />
        ) : null}
        {minor ? trainingCard : null}
      </div>
    ) : null;

  const stats = (
    <StatGrid label={t("home.stats.label")}>
      <StatTile
        label={t("home.stats.profile")}
        value={summary?.profileCompleteness ?? null}
        unit="%"
        hint={summary && summary.profileCompleteness < 100 ? t("home.stats.profileHint") : undefined}
        tone={summary?.profileCompleteness === 100 ? "positive" : "default"}
        href="/talent/profile"
        icon={UserCircle}
      />
      <StatTile label={t("home.stats.applications")} value={statusCounts.active ?? 0} hint={t("home.stats.applicationsHint")} href="/talent/applications" icon={ClipboardList} />
      <StatTile
        label={t("home.stats.interviews")}
        value={upcomingInterviews.length + bookings.upcoming}
        hint={t("home.stats.interviewsHint")}
        href={upcomingInterviews.length > 0 || bookings.upcoming === 0 ? (interviewsOn ? "/talent/interviews" : "/talent/applications") : "#my-tests"}
        icon={CalendarClock}
      />
      {show.messages ? (
        <StatTile
          label={t("home.stats.messages")}
          value={unreadThreads}
          hint={t("home.stats.messagesHint")}
          tone="attention"
          attentionLabel={t("home.stats.new")}
          href="/talent/messages"
          icon={MessageSquare}
        />
      ) : null}
    </StatGrid>
  );

  const quickActionsCard =
    show.quickActions && quickActions.length > 0 ? <QuickActions title={t("home.actions.title")} description={t("home.actions.description")} items={quickActions} /> : null;

  const checklistCard = showChecklist ? (
    <GettingStarted
      title={t("home.checklist.title")}
      description={t("home.checklist.description", { done: checklist.filter((c) => c.done).length, total: checklist.length })}
      items={checklist.map((c) => ({ id: c.key, label: t(`home.checklist.${c.key}`), description: t(`home.checklist.${c.key}.hint`), done: c.done, href: c.href }))}
    />
  ) : null;

  const applicationsCard = (
    <RecentList
      title={t("home.applications.title")}
      icon={ClipboardList}
      items={applicationItems}
      limit={5}
      viewAll={{ label: t("viewAll"), href: "/talent/applications" }}
      empty={{ title: t("home.applications.empty"), description: t("home.applications.emptyDescription"), action: linkOn("/talent/jobs") ? { label: t("action.findJobs"), href: "/talent/jobs" } : undefined, icon: ClipboardList }}
    />
  );

  const sideCards = (
    <>
      {on.has("portals.how_to_use") ? (
        <HowToUse portal="talent" steps={guideFor("talent").quickSteps.filter((step) => linkOn(step.href))} title={t("home.howToUse.title")} description={t("home.howToUse.description")} />
      ) : null}
      <PortalNoticesCard audience="talent" locale={locale} timeZone={timeZone} />
      {minor ? null : <FamilyContactsHomeCard submissions={cvs} />}
      {minor ? null : <ReturningWorkerHomeCard user={user} />}
      {minor ? null : <PartnerSafetyHomeCard user={user} />}
      {minor ? null : <ReferFriendHomeCard user={user} />}
      {minor ? null : <StoryHomeCard user={user} />}
      {minor ? null : <HowItWorksCard started={cvs.length > 0 || Object.values(statusCounts).some((n) => n > 0)} locale={locale} />}
      {minor ? null : <TalentInstallCard locale={locale} />}
    </>
  );

  const chartCard = (className?: string) => (
    <ChartCard
      className={className}
      title={t("home.chart.title")}
      description={t("home.chart.description")}
      data={chartData}
      unit={t("home.chart.unit")}
      link={{ label: t("viewAll"), href: "/talent/applications" }}
      emptyTitle={t("home.chart.emptyTitle")}
      emptyDescription={t("home.chart.emptyDescription")}
    />
  );

  const notificationsList = (
    <RecentList
      title={t("home.notifications.title")}
      icon={Bell}
      items={notificationItems}
      limit={5}
      viewAll={{ label: t("viewAll"), href: "/talent/notifications" }}
      empty={{ title: t("home.notifications.empty"), description: t("home.notifications.emptyDescription"), icon: Bell }}
    />
  );
  const messagesAndNotifications = show.messages ? (
    <div className="grid items-start gap-6 lg:grid-cols-2">
      <RecentList
        title={t("home.messages.title")}
        icon={MessageSquare}
        items={threadItems}
        limit={4}
        viewAll={{ label: t("viewAll"), href: "/talent/messages" }}
        empty={{ title: t("home.messages.empty"), description: t("home.messages.emptyDescription"), action: { label: t("home.messages.ask"), href: "/talent/support/new" }, icon: MessageSquare }}
      />
      {notificationsList}
    </div>
  ) : (
    notificationsList
  );

  // Switch talent.home_next_step off: the previous home layout (counts and buttons first, the CV journey card).
  if (!nextOn) {
    return (
      <div className="space-y-8">
        {header}
        {helpCards}
        {stats}
        {quickActionsCard}

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            {checklistCard}
            {travelCards}
            {minor ? documentsCard : journeyBlock}
          </div>
          <div className="space-y-6">
            {sideCards}
            {minor ? null : documentsCard}
          </div>
        </div>

        {postersAndJobs}

        {show.chart ? (
          <div className="grid items-start gap-6 lg:grid-cols-3">
            <div className="min-w-0 lg:col-span-2">{applicationsCard}</div>
            {chartCard()}
          </div>
        ) : (
          applicationsCard
        )}

        {minor || !trainingCard ? (
          bookingsCard
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            {bookingsCard}
            {trainingCard}
          </div>
        )}

        {messagesAndNotifications}
      </div>
    );
  }

  return (
    <div className="space-y-6 lg:space-y-8">
      {header}

      {nextStep && nextView ? (
        <NextStepCard
          label={tw("next.label")}
          title={nextView.title}
          body={nextView.body}
          icon={nextView.icon}
          urgent={nextView.urgent}
          action={{ label: nextView.cta, href: nextStep.href }}
          facts={[
            { label: tw("next.when"), value: nextStep.when },
            { label: tw("next.where"), value: nextStep.place },
          ]}
          todayLabel={nextStep.today ? tw("next.today") : null}
          calendar={nextStep.calendarHref ? { label: tw("bookings.addToCalendar"), href: nextStep.calendarHref } : null}
        />
      ) : null}
      {journeyBlock}

      {helpCards}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          {documentsCard}
          {travelCards}
        </div>
        <div className="space-y-6">
          {bookingsCard}
          <WorkerToolsCard title={tw("tools.title")} description={tw("tools.description")} items={tools.map((tool) => ({ href: tool.href, icon: tool.icon, label: tw(`tools.${tool.id}`) }))} />
        </div>
      </div>

      {postersAndJobs}

      {stats}

      {quickActionsCard}

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {checklistCard}
          {applicationsCard}
        </div>
        <div className="space-y-6">{sideCards}</div>
      </div>

      {show.chart || (!minor && trainingCard) ? (
        <div className="grid items-start gap-6 lg:grid-cols-2">
          {show.chart ? chartCard(minor || !trainingCard ? "lg:col-span-2" : undefined) : null}
          {minor ? null : trainingCard}
        </div>
      ) : null}

      {messagesAndNotifications}
    </div>
  );
}
