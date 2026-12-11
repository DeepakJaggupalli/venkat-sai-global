import { Bone } from "@/components/shared/loading-state";

/** Matches the weekly report: title and actions, period tabs, the period heading and three section tables. */
export default function OwnerWeeklyReportLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6">
      <span className="sr-only">Loading the weekly report…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <Bone className="h-8 w-56 rounded-xl" />
            <Bone className="h-4 w-[28rem] max-w-full" />
          </div>
          <Bone className="h-9 w-72 rounded-full" />
        </div>
        <div className="flex gap-3 border-b border-border pb-2">
          <Bone className="h-6 w-16" />
          <Bone className="h-6 w-16" />
        </div>
        <Bone className="h-6 w-64" />
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="space-y-3 rounded-[22px] border border-border bg-white p-5">
            <Bone className="h-6 w-72 max-w-full" />
            <Bone className="h-4 w-96 max-w-full" />
            {Array.from({ length: 4 }, (_, j) => (
              <Bone key={j} className="h-8 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
