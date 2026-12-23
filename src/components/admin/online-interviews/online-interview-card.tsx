import { CheckCircle2, MessageCircle, Video } from "lucide-react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionForm, type AdminFieldSpec } from "@/components/admin/action-form";
import { timeZoneOptions } from "@/components/employer-talent/time-zones";
import { CopyButton } from "@/components/shared/copy-button";
import { DataTable } from "@/components/shared/data-table";
import { KeyValueList } from "@/components/shared/key-value-list";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { whatsappHref } from "@/config/contact";
import { ONLINE_INTERVIEW_JOIN_RESULTS, ONLINE_INTERVIEW_WORKER_JOINS } from "@/db/schema/online-interviews";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { formatDateTime } from "@/lib/format";
import { getSlotForStaff, type StaffBookingItem } from "@/modules/bookings/queries";
import { VENUE_TIME_ZONE } from "@/modules/bookings/rules";
import { BOOKING_STATUS_LABELS, BOOKING_STATUS_TONE } from "@/modules/bookings/schemas";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { fillOnlineTimesAction, markWorkerRemindedAction, saveOnlineDetailsAction, setJoinResultAction } from "@/modules/online-interviews/actions";
import { whatsappReminder } from "@/modules/online-interviews/i18n";
import { loadSlotOnline, type OnlineInterviewRow, type OnlineTimeRow } from "@/modules/online-interviews/queries";
import { dayWindowText, formatIndia, formatInZone, zoneCity, zoneDifferenceText } from "@/modules/online-interviews/rules";
import { JOIN_RESULT_LABELS, JOIN_RESULT_TONE, ONLINE_FEATURES, ONLINE_PERMISSION, WORKER_JOINS_LABELS } from "@/modules/online-interviews/schemas";
import { getSettings } from "@/modules/settings";
import { enabledFeatures } from "@/modules/settings/feature-gate";
import { GULF_ZONES, isGulfCountryCode } from "@/modules/time-converter/zones";

import { OnlineTimesForm } from "./times-form";

type Slot = NonNullable<Awaited<ReturnType<typeof getSlotForStaff>>>["slot"];
type Person = StaffBookingItem & { time: OnlineTimeRow | null };

/** Reminder stamps in India time (the office clock). */
const stamp = (d: Date) => `${formatDateTime(d, { timeZone: VENUE_TIME_ZONE })} India time`;

/** The details form (set up or change). The zone defaults to the Gulf country of the jobs when it is one. */
function detailsFields(slot: Slot, interview: OnlineInterviewRow | null, settings: { minutes: number; hours: number }): AdminFieldSpec[] {
  const zone = interview?.employerTimeZone ?? (slot.countryCode && isGulfCountryCode(slot.countryCode) ? GULF_ZONES[slot.countryCode] : null);
  return [
    { name: "meetingUrl", label: "Meeting link", required: true, wide: true, placeholder: "https://", defaultValue: interview?.meetingUrl, hint: "Paste the Zoom, Google Meet or Teams link the employer sent. It must start with https://." },
    { name: "employerTimeZone", label: "Employer's time zone", kind: "search-select", required: true, options: timeZoneOptions(zone ? [zone] : []), defaultValue: zone, placeholder: "Choose a time zone" },
    { name: "workerJoins", label: "Where workers join", kind: "select", required: true, options: ONLINE_INTERVIEW_WORKER_JOINS.map((value) => ({ value, label: WORKER_JOINS_LABELS[value] })), defaultValue: interview?.workerJoins ?? "office" },
    { name: "meetingNote", label: "Meeting ID, passcode or dial-in", kind: "textarea", optional: true, rows: 2, wide: true, defaultValue: interview?.meetingNote, hint: "As the employer sent it. Workers see it only when they join on their own phone." },
    { name: "minutesPerPerson", label: "Minutes per person", kind: "number", optional: true, min: 5, max: 120, defaultValue: interview?.minutesPerPerson, hint: `Used to fill in times. Blank: ${settings.minutes} minutes (Settings).` },
    { name: "employerContactName", label: "Employer contact name", optional: true, defaultValue: interview?.employerContactName },
    { name: "employerEmail", label: "Employer email", kind: "email", optional: true, defaultValue: interview?.employerEmail, hint: `One reminder email with the link and the times in their time zone, ${settings.hours} ${settings.hours === 1 ? "hour" : "hours"} before the start (when reminders are on).` },
  ];
}

function remindersText(interview: OnlineInterviewRow, remindersOn: boolean, settings: { staffMinutes: number; hours: number }): string {
  if (!remindersOn) return "Off (Settings, Modules)";
  const staff = interview.staffRemindedAt ? `Staff reminded ${stamp(interview.staffRemindedAt)}` : `Staff: ${settings.staffMinutes} minutes before the start`;
  const employer = !interview.employerEmail ? "employer: no email given" : interview.employerRemindedAt ? `employer emailed ${stamp(interview.employerRemindedAt)}` : `employer: email ${settings.hours} ${settings.hours === 1 ? "hour" : "hours"} before the start`;
  return `${staff}; ${employer}.`;
}

/** Call result: the badge and buttons for the other results (only with a time, on a day that is not cancelled). */
function CallCell({ person, locked }: { person: Person; locked: boolean }) {
  const result = person.time?.joinResult ?? null;
  if (!person.time) return <span className="text-sm text-muted-foreground">Give a time first</span>;
  return (
    <div className="flex flex-col items-start gap-2">
      {result ? (
        <StatusBadge size="sm" tone={JOIN_RESULT_TONE[result]}>
          {JOIN_RESULT_LABELS[result]}
        </StatusBadge>
      ) : null}
      {locked ? null : (
        <div className="flex flex-wrap gap-1">
          {ONLINE_INTERVIEW_JOIN_RESULTS.filter((r) => r !== result).map((r) => (
            <ActionButton key={r} action={setJoinResultAction.bind(null, { bookingId: person.id, result: r })} testId={`join-result-${r}`}>
              {JOIN_RESULT_LABELS[r]}
              <span className="sr-only"> for {person.name}</span>
            </ActionButton>
          ))}
        </div>
      )}
    </div>
  );
}

/** WhatsApp reminder links (the person's account language first, then the others) and the "Reminded" marker. */
function WhatsappCell({ person, slot, interview, locale, locked }: { person: Person; slot: Slot; interview: OnlineInterviewRow; locale: Locale | undefined; locked: boolean }) {
  if (!person.time) return <span className="text-sm text-muted-foreground">-</span>;
  if (!person.phone) return <span className="text-sm text-muted-foreground">{person.phoneMasked}</span>;
  const order: Locale[] = [locale ?? "en", ...LOCALES.filter((l) => l !== (locale ?? "en"))];
  const message = (l: Locale) =>
    whatsappReminder({
      locale: l,
      firstName: person.name.trim().split(/\s+/)[0] ?? person.name,
      code: person.code,
      title: slot.title,
      date: slot.date,
      time: person.time!.startTime,
      venue: slot.venue,
      ownPhone: interview.workerJoins === "own_phone",
      meetingUrl: interview.meetingUrl,
      meetingNote: interview.meetingNote,
    });
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-x-2">
        {order.map((l, i) => (
          <a
            key={l}
            href={whatsappHref(message(l), person.phone!)}
            target="_blank"
            rel="noopener noreferrer"
            lang={l}
            className={i === 0 ? "inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-success-strong hover:bg-success-soft" : "inline-flex min-h-11 items-center px-1 text-sm text-navy underline-offset-4 hover:underline"}
            data-testid="online-whatsapp"
          >
            {i === 0 ? <MessageCircle className="size-4" aria-hidden="true" /> : null}
            {i === 0 ? `WhatsApp (${LOCALE_LABELS[l].label})` : LOCALE_LABELS[l].label}
            <span className="sr-only">
              {" "}
              reminder to {person.name} in {LOCALE_LABELS[l].english}
            </span>
          </a>
        ))}
      </div>
      {person.time.workerRemindedAt ? (
        <p className="inline-flex items-center gap-1 text-xs text-success-strong">
          <CheckCircle2 className="size-3.5" aria-hidden="true" />
          Reminded {stamp(person.time.workerRemindedAt)}
        </p>
      ) : locked ? null : (
        <ActionButton action={markWorkerRemindedAction.bind(null, { bookingId: person.id })} variant="ghost" testId="online-mark-reminded">
          Mark as reminded
          <span className="sr-only"> ({person.name})</span>
        </ActionButton>
      )}
    </div>
  );
}

/**
 * "Online interview" card on an interview day's page: set up the call (meeting link, employer's time zone, where
 * workers join), give each person a time (shown in India time and the employer's time), record how each call went
 * (Joined and No answer also mark attendance) and send WhatsApp reminders. Renders nothing while a switch is off,
 * without recruitment.assessments, or on a cancelled day that was never online.
 */
export async function OnlineInterviewCard({ ctx, slotId, cancelled }: { ctx: StaffContext; slotId: string; cancelled: boolean }) {
  if (!staffCan(ctx, ONLINE_PERMISSION)) return null;
  const on = await enabledFeatures();
  if (!ONLINE_FEATURES.every((key) => on.has(key))) return null;
  // The page has already logged showing this day's phone numbers.
  const [detail, model, raw] = await Promise.all([
    getSlotForStaff(ctx, slotId, { log: false }),
    loadSlotOnline(ctx, slotId),
    getSettings(["online_interviews.default_minutes", "online_interviews.staff_remind_minutes", "online_interviews.employer_remind_hours"]),
  ]);
  if (!detail || detail.slot.kind !== "interview") return null;
  const { slot } = detail;
  const { interview } = model;
  if (!interview && cancelled) return null;
  const settings = { minutes: raw["online_interviews.default_minutes"], staffMinutes: raw["online_interviews.staff_remind_minutes"], hours: raw["online_interviews.employer_remind_hours"] };
  const fields = cancelled ? [] : detailsFields(slot, interview, settings);

  if (!interview) {
    return (
      <SectionCard title="Online interview" icon={<Video />} description="If the employer interviews by video, paste their meeting link here, choose their time zone and give each person a time." id="online-interview">
        <details className="group">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-navy underline-offset-4 hover:underline">Set up an online interview</summary>
          <div className="pt-3">
            <ActionForm action={saveOnlineDetailsAction} fields={fields} hidden={{ slotId: slot.id }} columns={2} submitLabel="Save and set up" testId="online-details-form" />
          </div>
        </details>
      </SectionCard>
    );
  }

  const zone = interview.employerTimeZone;
  const zoneLabel = `${zoneCity(zone)} time`;
  const people: Person[] = detail.bookings.filter((b) => b.status !== "cancelled").map((b) => ({ ...b, time: model.times.get(b.id) ?? null }));
  const timed = people.filter((p) => p.time).length;
  const whatsappOn = on.has("ops.online_interview_whatsapp");

  return (
    <SectionCard
      title="Online interview"
      icon={<Video />}
      id="online-interview"
      description={`${people.length ? `${timed} of ${people.length} ${people.length === 1 ? "person has" : "people have"} a time.` : "Nobody is booked yet."} Joined marks a person as attended; No answer marks them as did not come. Scores stay on the employer score sheet.`}
    >
      <div className="space-y-5">
        <KeyValueList
          columns={2}
          items={[
            {
              label: "Meeting link",
              fullWidth: true,
              value: (
                <span className="flex items-center gap-2">
                  <a href={interview.meetingUrl} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 truncate font-medium text-navy underline underline-offset-4" translate="no">
                    {interview.meetingUrl}
                  </a>
                  <CopyButton value={interview.meetingUrl} label="meeting link" />
                </span>
              ),
            },
            { label: "Meeting ID, passcode or dial-in", value: interview.meetingNote, fullWidth: true },
            { label: "Employer's time zone", value: `${zone.replace(/_/g, " ")}: ${zoneDifferenceText(slot.date, slot.startTime, zone)}` },
            { label: "Day starts", value: `${formatIndia(slot.startTime)} · ${formatInZone(slot.date, slot.startTime, zone)}` },
            { label: "Where workers join", value: WORKER_JOINS_LABELS[interview.workerJoins] },
            { label: "Employer contact", value: [interview.employerContactName, interview.employerEmail].filter(Boolean).join(" · ") || null },
            { label: "Reminders", value: remindersText(interview, on.has("ops.online_interview_reminders"), settings), fullWidth: true },
          ]}
        />

        {!cancelled ? (
          <details className="group border-t border-border pt-2">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground underline-offset-4 hover:underline">Change the call details</summary>
            <div className="pt-3">
              <ActionForm action={saveOnlineDetailsAction} fields={fields} hidden={{ slotId: slot.id }} columns={2} submitLabel="Save call details" testId="online-details-form" />
            </div>
          </details>
        ) : null}

        {!cancelled && people.length ? (
          <details className="group border-t border-border pt-2" open={timed === 0}>
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-foreground underline-offset-4 hover:underline">Set or change the times</summary>
            <div className="space-y-3 pt-3">
              {timed < people.length ? (
                <div className="flex flex-wrap items-center gap-2">
                  <ActionButton action={fillOnlineTimesAction.bind(null, { slotId: slot.id })} variant="default" testId="online-fill-times">
                    Fill in empty times
                  </ActionButton>
                  <span className="text-sm text-muted-foreground">From the start, {interview.minutesPerPerson ?? settings.minutes} minutes each, in the list order.</span>
                </div>
              ) : null}
              <OnlineTimesForm
                slotId={slot.id}
                date={slot.date}
                zone={zone}
                zoneLabel={zoneLabel}
                windowText={dayWindowText(slot)}
                rows={people.map((p) => ({ bookingId: p.id, name: p.name, time: p.time?.startTime ?? "", employerTime: p.time ? formatInZone(slot.date, p.time.startTime, zone) : null }))}
              />
            </div>
          </details>
        ) : null}

        {people.length ? (
          <div className="border-t border-border pt-4">
            {!detail.canContact && whatsappOn ? <p className="mb-3 text-sm text-muted-foreground">Phone numbers are hidden: they need the permission to view candidate contact details.</p> : null}
            <DataTable
              caption="Online interview calls"
              captionVisible
              rows={[...people].sort((a, b) => (a.time?.startTime ?? "99:99").localeCompare(b.time?.startTime ?? "99:99"))}
              getRowId={(p) => p.id}
              columns={[
                { id: "name", header: "Name", primary: true, cell: (p) => <span className="font-medium text-foreground">{p.name}</span> },
                { id: "india", header: "India time", nowrap: true, cell: (p) => (p.time ? formatIndia(p.time.startTime) : <span className="text-muted-foreground">No time yet</span>) },
                { id: "employer", header: zoneLabel, cell: (p) => (p.time ? formatInZone(slot.date, p.time.startTime, zone) : <span className="text-muted-foreground">-</span>) },
                { id: "call", header: "Call", cell: (p) => <CallCell person={p} locked={cancelled} /> },
                ...(whatsappOn ? [{ id: "whatsapp", header: "Reminder", cell: (p: Person) => <WhatsappCell person={p} slot={slot} interview={interview} locale={model.locales.get(p.id)} locked={cancelled} /> }] : []),
                {
                  id: "attendance",
                  header: "Attendance",
                  cell: (p) => (
                    <StatusBadge size="sm" tone={BOOKING_STATUS_TONE[p.status]}>
                      {BOOKING_STATUS_LABELS[p.status]}
                    </StatusBadge>
                  ),
                },
              ]}
            />
          </div>
        ) : null}
      </div>
    </SectionCard>
  );
}
