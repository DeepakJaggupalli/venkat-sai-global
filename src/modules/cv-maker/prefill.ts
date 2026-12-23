import "server-only";

import type { CandidateProfileDetail } from "@/modules/candidates/types";
import { getSetting } from "@/modules/settings";
import { countryOptions } from "@/modules/taxonomy/queries";

import { emptyCvFormValues, MAX_EXPERIENCE_ROWS, type CvExperienceRowValues, type CvFormValues } from "./schemas";

const cut = (value: string | null | undefined, max: number): string => (value ?? "").trim().slice(0, max);
const join = (parts: readonly (string | null | undefined)[], max: number): string =>
  cut(
    parts
      .map((p) => p?.trim())
      .filter(Boolean)
      .join(", "),
    max,
  );

/**
 * The worker's People Portal profile → the CV maker form (they can change anything before downloading). Name,
 * date of birth, phone, email, address, nationality, languages, education and work history are filled; jobs in
 * the home country (setting platform.home_country) go to "Experience in India", others to "Experience abroad". The
 * passport number is never filled (the worker types it if they want it on the CV), and a hidden current employer
 * stays blank.
 */
export async function cvFormFromProfile(detail: CandidateProfileDetail): Promise<CvFormValues> {
  const [countries, homeCountry] = await Promise.all([countryOptions(), getSetting("platform.home_country")]);
  const countryName = (code: string | null | undefined) => (code ? (countries.find((c) => c.value === code)?.label ?? code) : null);
  const { profile, account } = detail;
  const values = emptyCvFormValues();

  values.postAppliedFor = cut(profile.currentJobTitle ?? profile.headline, 120);
  values.name = cut(profile.legalName || account.displayName, 120);
  values.dateOfBirth = profile.dateOfBirth ?? "";
  values.nationality = cut(countryName(profile.nationalityCode), 60);
  values.languages = join(
    detail.languages.map((l) => l.name),
    200,
  );
  values.educationQualification = join(
    detail.education.map((e) => e.qualification || e.educationLevel?.name || e.qualificationType?.name),
    200,
  );
  values.contactPhone = cut(account.phone, 20);
  values.email = cut(account.email, 254);
  values.permanentAddress = join([profile.city, profile.stateRegion, countryName(profile.currentCountryCode)], 500);

  for (const job of detail.experience) {
    const row: CvExperienceRowValues = {
      organisation: cut(job.employerName, 160),
      location: join([job.city, countryName(job.countryCode)], 120),
      from: job.startDate ?? "",
      to: job.isCurrent ? "" : (job.endDate ?? ""),
      current: job.isCurrent,
      designation: cut(job.jobTitle, 120),
    };
    const group = job.countryCode && job.countryCode !== homeCountry ? values.abroadExperience : values.indiaExperience;
    if (group.length < MAX_EXPERIENCE_ROWS) group.push(row);
  }
  return values;
}
