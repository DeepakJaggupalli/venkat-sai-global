"use client";

import { AdminRouteError } from "@/components/admin/route-error";

export default function AttendanceError({ error, reset, retry }: { error: Error & { digest?: string }; reset: () => void; retry?: () => void }) {
  return <AdminRouteError area="attendance" reset={reset} retry={retry} digest={error.digest} />;
}
