import { Skeleton } from "@/components/ui/skeleton";

/**
 * People Portal home placeholder, the same shape as the page (greeting, "Your next step", the journey, documents
 * beside bookings and tools, then the lists) so nothing jumps when the data arrives. The pulse stops for reduced
 * motion.
 */
const CARD = "rounded-[22px] border border-border bg-white shadow-card";
const PULSE = "motion-reduce:animate-none";

function ListCard({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`${CARD} ${className}`}>
      <div className="flex items-center justify-between p-5">
        <Skeleton className={`h-5 w-40 ${PULSE}`} />
        <Skeleton className={`h-4 w-16 ${PULSE}`} />
      </div>
      <ul className="divide-y divide-border border-t border-border">
        {Array.from({ length: rows }, (_, j) => (
          <li key={j} className="flex items-center justify-between gap-4 px-5 py-3.5">
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className={`h-4 w-40 max-w-full ${PULSE}`} />
              <Skeleton className={`h-3 w-56 max-w-full ${PULSE}`} />
            </div>
            <Skeleton className={`h-6 w-20 rounded-full ${PULSE}`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function TalentHomeLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-6 lg:space-y-8">
      <span className="sr-only">Loading your dashboard</span>

      <div aria-hidden="true" className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-3">
          <Skeleton className={`h-4 w-28 bg-border/70 ${PULSE}`} />
          <Skeleton className={`h-10 w-80 max-w-full bg-border/70 ${PULSE}`} />
          <Skeleton className={`h-4 w-72 max-w-full bg-border/60 ${PULSE}`} />
          <div className="flex gap-2 pt-1">
            <Skeleton className={`h-6 w-40 rounded-full ${PULSE}`} />
            <Skeleton className={`h-6 w-28 rounded-full ${PULSE}`} />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className={`h-11 w-36 rounded-full bg-border/70 ${PULSE}`} />
          <Skeleton className={`h-11 w-32 rounded-full bg-border/60 ${PULSE}`} />
        </div>
      </div>

      <div aria-hidden="true" className="rounded-[28px] border border-border bg-white p-5 shadow-card sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <Skeleton className={`h-4 w-32 ${PULSE}`} />
            <div className="flex items-start gap-4">
              <Skeleton className={`size-12 shrink-0 rounded-2xl ${PULSE}`} />
              <div className="space-y-2">
                <Skeleton className={`h-8 w-72 max-w-full ${PULSE}`} />
                <Skeleton className={`h-4 w-96 max-w-full ${PULSE}`} />
              </div>
            </div>
          </div>
          <Skeleton className={`h-14 w-full rounded-full bg-border/70 sm:w-56 ${PULSE}`} />
        </div>
      </div>

      <div aria-hidden="true" className={`${CARD} p-5`}>
        <Skeleton className={`h-5 w-40 ${PULSE}`} />
        <Skeleton className={`mt-2 h-3 w-80 max-w-full ${PULSE}`} />
        <div className="mt-6 space-y-4 lg:grid lg:grid-cols-8 lg:gap-2 lg:space-y-0">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="flex items-center gap-4 lg:flex-col lg:gap-2">
              <Skeleton className={`size-10 rounded-full ${PULSE}`} />
              <Skeleton className={`h-4 w-24 lg:w-16 ${PULSE}`} />
            </div>
          ))}
        </div>
      </div>

      <div aria-hidden="true" className="grid items-start gap-6 lg:grid-cols-2">
        <ListCard rows={3} />
        <div className="space-y-6">
          <ListCard rows={2} />
          <div className={`${CARD} p-5`}>
            <Skeleton className={`h-5 w-44 ${PULSE}`} />
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} className={`h-14 rounded-2xl ${PULSE}`} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div aria-hidden="true" className="grid items-start gap-6 lg:grid-cols-2">
        <ListCard />
        <ListCard />
      </div>

      <div aria-hidden="true" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={`${CARD} p-4 sm:p-5`}>
            <Skeleton className={`size-8 rounded-xl ${PULSE}`} />
            <Skeleton className={`mt-3 h-9 w-14 ${PULSE}`} />
            <Skeleton className={`mt-3 h-4 w-32 max-w-full ${PULSE}`} />
          </div>
        ))}
      </div>

      <div aria-hidden="true" className="grid items-start gap-6 lg:grid-cols-3">
        <ListCard rows={5} className="lg:col-span-2" />
        <ListCard rows={3} />
      </div>
    </div>
  );
}
