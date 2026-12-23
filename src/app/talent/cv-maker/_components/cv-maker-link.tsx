import { FileText } from "lucide-react";
import Link from "next/link";

import { getCvMakerT } from "@/modules/cv-maker/i18n";
import { featureOn } from "@/modules/settings/feature-gate";

/**
 * Small link from the profile resume page (/talent/career/resume) to the CV maker. Renders nothing while
 * talent.cv_maker is off (the resume page then looks exactly as before) and never prints.
 */
export async function CvMakerLink() {
  if (!(await featureOn("talent.cv_maker"))) return null;
  const { t } = await getCvMakerT();
  return (
    <p className="flex items-start gap-2 text-sm print:hidden" data-testid="cv-maker-link">
      <FileText aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
      <Link href="/talent/cv-maker" className="font-medium text-teal-strong underline underline-offset-2">
        {t("resumeLink")}
      </Link>
    </p>
  );
}
