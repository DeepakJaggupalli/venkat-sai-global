import { Clock, Video } from "lucide-react";

import type { Locale } from "@/i18n/config";
import { clockIn, interviewT } from "@/modules/online-interviews/i18n";
import { passNoteView } from "@/modules/online-interviews/queries";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * The online interview note on a worker's entry pass (site.online_interview_pass): their time in India and, when they
 * join on their own phone, the meeting link and the note the employer sent. Nothing while the switch is off or the day
 * is not online. Only this booking's own time; never the employer's email or other people's times.
 */
export async function OnlineInterviewPassNote({ bookingCode, locale }: { bookingCode: string; locale: Locale }) {
  if (!(await featureOn("site.online_interview_pass")) || !(await featureOn("ops.interview_days"))) return null;
  const note = await passNoteView(bookingCode);
  if (!note) return null;
  const t = interviewT(locale);
  const ownPhone = note.workerJoins === "own_phone";

  return (
    <section className="space-y-2 rounded-2xl bg-surface-subtle p-4 text-sm" lang={locale} aria-labelledby="pass-online-title" data-testid="pass-online-interview">
      <h2 id="pass-online-title" className="flex items-center gap-2 font-semibold text-foreground">
        <Video aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        {t("pass.title")}
      </h2>
      <p className="flex items-start gap-2 font-medium text-foreground">
        <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
        {note.time ? t("pass.time", { time: clockIn(note.date, note.time, locale) }) : t("pass.timeLater")}
      </p>
      <p className="text-foreground/85">{ownPhone ? t("pass.ownPhone") : t("pass.office")}</p>
      {ownPhone && note.meetingUrl ? (
        <p>
          <a href={note.meetingUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-all text-teal-strong underline underline-offset-4" translate="no">
            {t("pass.link")}
            <span className="sr-only"> ({t("pass.newTab")})</span>
          </a>
          <span className="mt-1 block text-xs break-all text-muted-foreground" translate="no">
            {note.meetingUrl}
          </span>
        </p>
      ) : null}
      {ownPhone && note.meetingNote ? (
        <p className="whitespace-pre-line text-foreground/85">
          <span className="font-medium text-foreground">{t("pass.note")}</span> {note.meetingNote}
        </p>
      ) : null}
      {ownPhone ? <p className="text-foreground/85">{t("pass.tips")}</p> : null}
      <p className="text-muted-foreground">{t("pass.neverPay")}</p>
    </section>
  );
}
