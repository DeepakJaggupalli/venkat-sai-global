import { Stethoscope } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { getStaffContext, staffCan } from "@/modules/identity/authz";
import { featureOff } from "@/modules/settings/feature-gate";
import { MEDICAL_VISA_FEATURE, MEDICAL_VISA_PATH, TRAVEL_STEPS_PERMISSION } from "@/modules/travel-steps/rules";

/** "Medical and visa board" button for the /admin/mobilisation header: only with the switch on and the board's permission. */
export async function MedicalVisaBoardLink() {
  const ctx = await getStaffContext();
  if (!ctx || !staffCan(ctx, TRAVEL_STEPS_PERMISSION) || (await featureOff(MEDICAL_VISA_FEATURE))) return null;
  return (
    <Button asChild variant="outline" className="min-h-11 md:min-h-8">
      <Link href={MEDICAL_VISA_PATH} data-testid="medical-visa-board-link">
        <Stethoscope aria-hidden="true" />
        Medical and visa board
      </Link>
    </Button>
  );
}
