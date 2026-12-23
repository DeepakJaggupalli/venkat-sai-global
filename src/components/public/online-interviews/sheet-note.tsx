import { Video } from "lucide-react";

import { candidateLabel } from "@/modules/interview-scores/rules";
import { sheetNoteView } from "@/modules/online-interviews/queries";
import { formatIndia, formatInZone, zoneCity, zoneDifferenceText } from "@/modules/online-interviews/rules";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * The online interview note on the employer's score sheet link (ops.online_interview_sheet): the meeting link, the
 * note, and each "Candidate N" number's time in the employer's zone (India time next to it). No names beyond the
 * sheet's own list; nothing while the switch is off or the day is not online.
 */
export async function OnlineInterviewSheetNote({ slotId }: { slotId: string }) {
  if (!(await featureOn("ops.online_interview_sheet"))) return null;
  const note = await sheetNoteView(slotId);
  if (!note) return null;
  const zone = note.employerTimeZone;
  const zoneName = `${zoneCity(zone)} time`;

  return (
    <section className="space-y-3 rounded-2xl border border-border bg-white p-4 text-sm" aria-labelledby="sheet-online-title" data-testid="sheet-online-interview">
      <h2 id="sheet-online-title" className="flex items-center gap-2 font-heading text-base font-semibold text-foreground">
        <Video aria-hidden="true" className="size-5 shrink-0 text-teal-strong" />
        Online interview (video call)
      </h2>
      <p>
        <a href={note.meetingUrl} target="_blank" rel="noopener noreferrer nofollow" className="font-medium break-all text-teal-strong underline underline-offset-4" translate="no">
          {note.meetingUrl}
        </a>
      </p>
      {note.meetingNote ? (
        <p className="whitespace-pre-line text-foreground">
          <span className="font-medium">Meeting details:</span> {note.meetingNote}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        Times are in your time zone ({zone.replace(/_/g, " ")}, {zoneDifferenceText(note.date, "12:00", zone)}), with India time next to them.
      </p>
      {note.times.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Interview time of each candidate</caption>
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="py-1.5 pr-4 font-medium">
                  Candidate
                </th>
                <th scope="col" className="py-1.5 pr-4 font-medium">
                  {zoneName}
                </th>
                <th scope="col" className="py-1.5 font-medium">
                  India time
                </th>
              </tr>
            </thead>
            <tbody>
              {note.times.map((p) => (
                <tr key={p.number} className="border-t border-border">
                  <th scope="row" className="py-1.5 pr-4 font-medium text-foreground">
                    {candidateLabel(p.number)}
                  </th>
                  <td className="py-1.5 pr-4 text-foreground">{formatInZone(note.date, p.time, zone)}</td>
                  <td className="py-1.5 text-muted-foreground">{formatIndia(p.time)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-muted-foreground">Each person&apos;s time appears here when Venkat Sai sets it.</p>
      )}
    </section>
  );
}
