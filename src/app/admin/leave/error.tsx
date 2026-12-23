"use client";

import { AdminRouteError } from "@/components/admin/route-error";

export default function LeaveError({ error, reset, retry }: { error: Error & { digest?: string }; reset: () => void; retry?: () => void }) {
  return <AdminRouteError area="leave" reset={reset} retry={retry} digest={error.digest} />;
}
