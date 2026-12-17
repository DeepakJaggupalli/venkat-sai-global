import { Bone } from "@/components/shared/loading-state";

/** Matches the staff performance page: title and actions, period tabs, the period heading and the table. */
export default function StaffPerformanceLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6">
      <span className="sr-only">Loading staff performance…</span>
      <div aria-hidden="true" className="space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <Bone className="h-8 w-56 rounded-xl" />
            <Bone className="h-4 w-[28rem] max-w-full" />
          </div>
          <Bone className="h-9 w-48 rounded-full" />
        </div>
        <div className="flex gap-3 border-b border-border pb-2">
          <Bone className="h-6 w-16" />
          <Bone className="h-6 w-16" />
        </div>
        <Bone className="h-6 w-64" />
        <div className="space-y-3 rounded-xl border border-border bg-white p-4">
          <Bone className="h-8 w-full" />
          {Array.from({ length: 6 }, (_, i) => (
            <Bone key={i} className="h-12 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
