import { Send } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { INSTITUTION_REQUESTS_PATH } from "@/modules/campus-drives/labels";
import { featureOn } from "@/modules/settings/feature-gate";

/** "Request a drive from Venkat Sai" next to New drive in Placements, while institution.drive_requests is on. */
export async function RequestDriveLink() {
  if (!(await featureOn("institution.drive_requests"))) return null;
  return (
    <Button asChild variant="outline" className="ml-2">
      <Link href={INSTITUTION_REQUESTS_PATH}>
        <Send aria-hidden="true" /> Request a drive from Venkat Sai
      </Link>
    </Button>
  );
}
