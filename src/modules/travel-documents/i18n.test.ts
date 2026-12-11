import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { DOCUMENT_UPLOADER_EN } from "@/components/documents/document-uploader";
import { CANDIDATE_VERIFICATION_STATUSES } from "@/db/schema/candidates";
import { CV_SUBMISSION_DOCUMENT_KINDS } from "@/db/schema/cv-submissions";
import {
  EMIGRATION_CLEARANCE_STATUSES,
  MOBILISATION_CHECKLIST_STATUSES,
  MOBILISATION_MEDICAL_STATUSES,
  MOBILISATION_RESPONSIBLE_PARTIES,
  MOBILISATION_STATUSES,
  MOBILISATION_VISA_STATUSES,
} from "@/db/schema/recruitment";
import { translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import en from "@/i18n/messages/en/worker-travel.json";
import hi from "@/i18n/messages/hi/worker-travel.json";
import te from "@/i18n/messages/te/worker-travel.json";
import { CV_DOCUMENT_KIND_HINTS, CV_DOCUMENT_KIND_LABELS, CV_DOCUMENT_TYPES_LABEL } from "@/modules/operations/cv-submission-schemas";

import { cvKindOptions, emigrationStatusLabel, medicalStatusLabel, mobilisationStatusLabel, partyLabel, travelItemName, travelItemText, uploaderLabels, visaStatusLabel } from "./labels";
import { CV_TRAVEL_STATUSES, TRAVEL_ITEM_KEYS, TRAVEL_PROFILE_DOCUMENT_TYPES } from "./rules";
import { TRAVEL_INFO_LINKS } from "./sources";

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const enMap: Record<string, string> = en;
const LOCALES = ["en", "hi", "te"] as const satisfies readonly Locale[];
const tIn = (locale: Locale) => (key: string, vars?: Record<string, string | number>) => translate(MESSAGES[locale]["worker-travel"], MESSAGES.en["worker-travel"], key, vars, locale);

/** A translator that records every key it is asked for. */
function recorder() {
  const used: string[] = [];
  const t = (key: string) => {
    used.push(key);
    return `<${key}>`;
  };
  return { t, used };
}

describe("worker-travel catalogue", () => {
  it("has the same keys and placeholders in en, hi and te, no empty strings and no exclamation marks", () => {
    for (const [name, map] of [
      ["en", en],
      ["hi", hi],
      ["te", te],
    ] as const) {
      const other: Record<string, string> = map;
      expect(Object.keys(other).sort(), name).toEqual(Object.keys(enMap).sort());
      for (const key of Object.keys(enMap)) {
        expect(placeholders(other[key]!), `${name} ${key}`).toEqual(placeholders(enMap[key]!));
        expect(other[key]!.trim().length, `${name} ${key}`).toBeGreaterThan(0);
        expect(other[key], `${name} ${key}`).not.toContain("!");
      }
    }
  });

  it("labels every status, party, standard item and CV document kind", () => {
    for (const s of MOBILISATION_STATUSES) expect(enMap, s).toHaveProperty(`status.${s}`);
    for (const s of MOBILISATION_VISA_STATUSES) expect(enMap, s).toHaveProperty(`visa.${s}`);
    for (const s of MOBILISATION_MEDICAL_STATUSES) expect(enMap, s).toHaveProperty(`medical.${s}`);
    for (const s of EMIGRATION_CLEARANCE_STATUSES) expect(enMap, s).toHaveProperty(`emigration.${s}`);
    for (const p of MOBILISATION_RESPONSIBLE_PARTIES) expect(enMap, p).toHaveProperty(`party.${p}`);
    for (const k of TRAVEL_ITEM_KEYS) {
      expect(enMap, k).toHaveProperty(`item.${k}.name`);
      expect(enMap, k).toHaveProperty(`item.${k}.text`);
    }
    for (const k of CV_SUBMISSION_DOCUMENT_KINDS) {
      expect(enMap, k).toHaveProperty(`cvDoc.${k}.name`);
      expect(Boolean(enMap[`cvDoc.${k}.hint`]), k).toBe(k in CV_DOCUMENT_KIND_HINTS);
    }
    for (const l of TRAVEL_INFO_LINKS) expect(enMap, l.key).toHaveProperty(`info.${l.key}`);
    expect(enMap["emigration.not_assessed"]).toBe("To be checked");
  });

  it("keeps the English CV kinds and uploader text identical to the public upload page", () => {
    for (const k of CV_SUBMISSION_DOCUMENT_KINDS) {
      expect(enMap[`cvDoc.${k}.name`], k).toBe(CV_DOCUMENT_KIND_LABELS[k]);
      if (k in CV_DOCUMENT_KIND_HINTS) expect(enMap[`cvDoc.${k}.hint`], k).toBe(CV_DOCUMENT_KIND_HINTS[k]);
    }
    expect(enMap["upload.types"]).toBe(CV_DOCUMENT_TYPES_LABEL);
    const { expired, ...rest } = uploaderLabels(tIn("en"));
    expect(rest).toEqual(DOCUMENT_UPLOADER_EN);
    expect(expired).toBe(enMap["upload.expired"]);
  });

  it("states the legal rules as the official sources do, and PDOT by its full name", () => {
    expect(enMap["item.emigration_clearance.text"]).toBe(
      "Needed if your passport is ECR and you are going to work in an ECR country, such as the UAE, Saudi Arabia, Qatar, Kuwait, Oman or Bahrain. ECNR passport holders do not need it.",
    );
    expect(enMap["item.insurance.text"]).toContain("Workers with an ECR passport going to an ECR country must have a Pravasi Bharatiya Bima Yojana (PBBY) policy.");
    expect(enMap["item.employment_visa.text"]).toContain("Travel for work only on an employment visa, never on a tourist or visit visa.");
    expect(enMap["item.passport_validity.text"]).toContain("Employers usually ask for at least six months");
    expect(enMap["item.medical_fitness.text"]).toContain("Only the result is recorded, never medical details.");
    for (const locale of LOCALES) {
      const map = MESSAGES[locale]["worker-travel"];
      expect(map["item.pre_departure_orientation.name"], locale).toContain("PDOT (Pre-Departure Orientation Training)");
      expect(map["item.emigration_clearance.name"], locale).toContain("eMigrate");
    }
    expect(enMap["page.neverPay"]).toBe("Venkat Sai never charges candidates a placement fee. Never pay anyone for a job, a visa or an offer letter.");
    for (const text of Object.values(enMap)) expect(text).not.toMatch(/guarantee/i);
  });
});

describe("reused catalogue keys", () => {
  it("exist in en, hi and te", () => {
    for (const locale of LOCALES) {
      const jobs = MESSAGES[locale]["talent-jobs"];
      const profile = MESSAGES[locale]["talent-profile"];
      const dashboard = MESSAGES[locale]["talent-dashboard"];
      for (const s of MOBILISATION_CHECKLIST_STATUSES) expect(jobs, `${locale} ${s}`).toHaveProperty(`enum.checklistStatus.${s}`);
      for (const key of ["documents.due", "documents.rejected", "documents.submit", "documents.submitNamed", "documents.submitTitle", "documents.send", "documents.sent"]) expect(jobs, `${locale} ${key}`).toHaveProperty(key);
      for (const s of CV_TRAVEL_STATUSES) expect(dashboard, `${locale} ${s}`).toHaveProperty(`home.stage.${s}`);
      for (const type of TRAVEL_PROFILE_DOCUMENT_TYPES) expect(profile, `${locale} ${type}`).toHaveProperty(`enum.documentType.${type}`);
      for (const s of CANDIDATE_VERIFICATION_STATUSES) expect(profile, `${locale} ${s}`).toHaveProperty(`verification.${s}`);
    }
  });

  it("covers every literal key the travel components ask for", () => {
    const files = [
      ...readdirSync(path.resolve(__dirname, "../../app/talent/travel/_components")).map((f) => path.resolve(__dirname, "../../app/talent/travel/_components", f)),
      path.resolve(__dirname, "../../app/talent/travel/page.tsx"),
      path.resolve(__dirname, "../../app/talent/_components/travel-documents-card.tsx"),
    ];
    const namespaces: Record<string, Record<string, string>> = { t: enMap, tTravel: enMap, tJobs: MESSAGES.en["talent-jobs"], tProfile: MESSAGES.en["talent-profile"], tDash: MESSAGES.en["talent-dashboard"] };
    let checked = 0;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const [, fn, key] of source.matchAll(/\b(t|tTravel|tJobs|tProfile|tDash)\("([^"]+)"/g)) {
        const map = namespaces[fn!]!;
        // Plural keys are looked up as key_one / key_other.
        expect(map[key!] ?? map[`${key}_other`], `${path.basename(file)} ${fn}("${key}")`).toBeTruthy();
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(40);
  });
});

describe("labels", () => {
  it("translate standard items by key and keep staff's words for items added by hand", () => {
    const te = tIn("te");
    expect(travelItemName(te, { key: "insurance", item: "Insurance cover" })).toBe(MESSAGES.te["worker-travel"]["item.insurance.name"]);
    expect(travelItemText(te, { key: "insurance", description: "Staff text" })).toBe(MESSAGES.te["worker-travel"]["item.insurance.text"]);
    expect(travelItemName(te, { key: null, item: "Police clearance certificate" })).toBe("Police clearance certificate");
    expect(travelItemName(te, { key: "made_up", item: "Attested degree" })).toBe("Attested degree");
    expect(travelItemText(te, { key: null, description: "Bring the original." })).toBe("Bring the original.");
    expect(travelItemText(te, { key: "made_up", description: null })).toBeNull();
  });

  it("use only keys that exist", () => {
    const { t, used } = recorder();
    uploaderLabels(t);
    cvKindOptions(t);
    for (const s of MOBILISATION_STATUSES) mobilisationStatusLabel(t, s);
    for (const s of MOBILISATION_VISA_STATUSES) visaStatusLabel(t, s);
    for (const s of MOBILISATION_MEDICAL_STATUSES) medicalStatusLabel(t, s);
    for (const s of EMIGRATION_CLEARANCE_STATUSES) emigrationStatusLabel(t, s);
    for (const p of MOBILISATION_RESPONSIBLE_PARTIES) partyLabel(t, p);
    expect(used.length).toBeGreaterThan(40);
    for (const key of used) expect(Object.keys(enMap), key).toContain(key);
  });

  it("put the kinds still needed first in the uploader, each kind once, with hints where the public page has them", () => {
    const options = cvKindOptions(tIn("hi"), { first: ["passport_last_page", "photo"] });
    expect(options.map((o) => o.value)).toEqual(["passport_last_page", "photo", "certificate", "licence", "experience_letter", "passport_cover", "passport_first_page", "other"]);
    expect(options[0]).toEqual({ value: "passport_last_page", label: MESSAGES.hi["worker-travel"]["cvDoc.passport_last_page.name"], hint: MESSAGES.hi["worker-travel"]["cvDoc.passport_last_page.hint"] });
    expect(options.find((o) => o.value === "other")?.hint).toBeUndefined();
  });
});
