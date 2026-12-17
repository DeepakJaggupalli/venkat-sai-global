import { Bone } from "@/components/shared/loading-state";

/**
 * Matches the Command Centre home with the Today board (the default): greeting, how-to-use bar, Today blocks, quick
 * actions row, compact numbers, shortcuts, charts and lists.
 */
export default function CommandCentreLoading() {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className="space-y-8">
      <span className="sr-only">Loading your dashboard…</span>
      <div aria-hidden="true" className="space-y-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-3">
            <Bone className="h-10 w-72 max-w-full rounded-xl" />
            <Bone className="h-4 w-80 max-w-full" />
            <Bone className="h-4 w-44" />
            <div className="flex gap-2 pt-1">
              <Bone className="h-8 w-48 rounded-full" />
              <Bone className="h-8 w-56 rounded-full" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Bone className="col-span-2 h-11 w-48 rounded-full" />
            <Bone className="h-11 w-40 rounded-full" />
            <Bone className="h-11 w-36 rounded-full" />
          </div>
        </div>

        <Bone className="h-16 w-full rounded-[22px]" />

        <div className="space-y-3">
          <Bone className="h-5 w-24" />
          <Bone className="h-4 w-96 max-w-full" />
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <div key={i} className="border-border space-y-3 rounded-[20px] border bg-white p-4">
                <div className="flex items-center gap-3">
                  <Bone className="size-9 rounded-xl" />
                  <Bone className="h-4 w-40 max-w-full" />
                  <Bone className="ml-auto h-7 w-16 rounded-full" />
                </div>
                {Array.from({ length: 3 }, (_, j) => (
                  <div key={j} className="space-y-1.5 pt-1">
                    <Bone className="h-4 w-52 max-w-full" />
                    <Bone className="h-3 w-36 max-w-full" />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <Bone className="h-5 w-32" />
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: 5 }, (_, i) => (
              <Bone key={i} className="h-11 w-40 rounded-full" />
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <Bone className="h-5 w-28" />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <div key={i} className="border-border space-y-2 rounded-2xl border bg-white px-3 py-2.5">
                <Bone className="h-5 w-14" />
                <Bone className="h-3.5 w-32 max-w-full" />
                <Bone className="h-3 w-24" />
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-3">
          <Bone className="h-5 w-36" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <div key={i} className="border-border flex min-h-[7.5rem] flex-col gap-3 rounded-[18px] border bg-white p-4">
                <Bone className="size-10 rounded-xl" />
                <Bone className="h-4 w-32 max-w-full" />
                <Bone className="h-3 w-40 max-w-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-5">
          <Bone className="h-[300px] rounded-[22px] lg:col-span-3" />
          <Bone className="h-[300px] rounded-[22px] lg:col-span-2" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <Bone className="h-72 rounded-[22px]" />
          <Bone className="h-72 rounded-[22px]" />
          <Bone className="h-72 rounded-[22px]" />
        </div>
      </div>
    </div>
  );
}
