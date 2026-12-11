import { redirect } from "next/navigation";

import { OWNER_REPORT_PATH } from "@/modules/owner-report/schemas";

/** /admin/reports has one report so far: the weekly owner report (which checks the switch and permissions itself). */
export default function ReportsIndexPage(): never {
  redirect(OWNER_REPORT_PATH);
}
