import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CvMakerForm } from "@/components/public/cv-maker/cv-maker-form";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { getT } from "@/i18n/server";
import { sp, type SearchParams } from "@/lib/http";
import { getCandidateProfileDetail } from "@/modules/candidates/queries";
import { selfActor } from "@/modules/candidates/service";
import { cvMakerLabels, getCvMakerT } from "@/modules/cv-maker/i18n";
import { cvFormFromProfile } from "@/modules/cv-maker/prefill";
import { enabledFeatures, requireFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";
import { saveCvToProfileAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getCvMakerT();
  return { title: t("portal.title") };
}

/**
 * /talent/cv-maker (talent.cv_maker): the free CV maker filled in from the worker's own profile (never the passport
 * number). They change anything, then download the PDF (made on the server in the office layout; nothing stored) or,
 * while talent.cv_maker_profile_save is on, make it their profile CV after confirming. Photo: their own profile photo
 * only (cv_maker.photo). Same age gate as the other People Portal pages.
 */
export default async function TalentCvMakerPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("talent.cv_maker");
  const session = await requireOnboardedCandidate();
  const [{ t }, tc, on, params, detail] = await Promise.all([getCvMakerT(), getT("common"), enabledFeatures(), searchParams, getCandidateProfileDetail(selfActor(session))]);
  if (!detail) notFound();
  const initial = await cvFormFromProfile(detail);
  const error = sp(params, "error");

  return (
    <div className="space-y-6">
      <PageHeader title={t("portal.title")} description={t("portal.description")} breadcrumbs={[{ label: tc("portal.talent"), href: "/talent" }, { label: tc("nav.cvMaker") }]} />
      <Callout tone="info" title={t("portal.prefilledTitle")}>
        <p>
          {t("portal.prefilled")}{" "}
          <Link href="/talent/profile" className="font-medium text-teal-strong underline underline-offset-2">
            {t("portal.profileLink")}
          </Link>
        </p>
      </Callout>
      {error ? (
        <Callout tone="danger" title={t("error.summaryTitle")} live="assertive">
          <p>{t(error === "rate_limited" ? "error.rateLimited" : "page.errorInvalid")}</p>
        </Callout>
      ) : null}
      <CvMakerForm
        labels={cvMakerLabels(t)}
        initial={initial}
        pdfAction="/talent/cv-maker/pdf"
        photo={on.has("cv_maker.photo") ? { mode: "profile", hasPhoto: Boolean(session.candidate.photoFileId), profileHref: "/talent/profile" } : null}
        onSave={on.has("talent.cv_maker_profile_save") ? saveCvToProfileAction : null}
      />
      <p className="text-sm text-muted-foreground">{t("portal.privacy")}</p>
    </div>
  );
}
