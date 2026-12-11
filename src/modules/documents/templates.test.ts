import { describe, expect, it } from "vitest";

import { defaultDocumentContent, ISSUED_DOCUMENT_KINDS, type DocumentFacts, type IssuedDocumentKind } from "./content";
import { DEFAULT_TEMPLATES, fillTemplate, parseTemplates, templateProblems, TRADE_TEST_DISCLAIMER } from "./templates";

const SIGNATORY = { name: "", title: "Director", place: "Visakhapatnam" };
const INTERN: DocumentFacts = { holderName: "Ravi Kumar", programme: "Welding inspection", role: "QC intern", online: true, startDate: "2026-06-01", endDate: "2026-07-26", durationWeeks: 8 };
const FACTS: Record<IssuedDocumentKind, DocumentFacts> = {
  course_certificate: { holderName: "Ravi Kumar", programme: "6G pipe welding", durationHours: 40, startDate: "2026-11-02", endDate: "2026-11-27" },
  internship_offer_letter: { ...INTERN, stipendSentence: "This is an unpaid internship." },
  internship_certificate: INTERN,
  recommendation_letter: { ...INTERN, completedTasks: ["Read radiographs", "UT basics"] },
  experience_certificate: { holderName: "Ramesh Babu", programme: "Pipe welder (6G)", startDate: "2022-03-01", endDate: "2025-09-30", workDone: "SMAW pipe welding.", passportNumber: "N1234567" },
  trade_test_certificate: { holderName: "Suresh K", programme: "Pipe welder", role: "SMAW, 6G", assessedOn: "2026-11-20", centre: "Autonagar" },
  selection_letter: { holderName: "Imran Shaik", programme: "Pipe fitter", employer: "A Gulf contracting company", country: "Saudi Arabia", interviewDate: "2026-12-10" },
  attendance_certificate: { holderName: "Ravi Kumar", programme: "6G pipe welding", role: "Pipe welder", startDate: "2026-11-02", endDate: "2026-11-27", attendance: "18 of 20 class days (90%)" },
};

describe("document wording templates", () => {
  it("fills placeholders and leaves out [optional words] whose detail is empty", () => {
    expect(fillTemplate("Completed “{programme}”[ as {role}] with {organisation}[ ({duration})].", { programme: "NDT", role: "", organisation: "Venkat Sai", duration: "" })).toBe("Completed “NDT” with Venkat Sai.");
    expect(fillTemplate("Completed “{programme}”[ as {role}].", { programme: "NDT", role: "QC intern" })).toBe("Completed “NDT” as QC intern.");
  });

  it("tidies spaces and drops empty paragraphs", () => {
    expect(fillTemplate("Dear {name},\n\n[{stipend}]\n\nWelcome  {name} .", { name: "Ravi", stipend: "" })).toBe("Dear Ravi,\n\nWelcome Ravi.");
  });

  it("the standard templates saved unchanged give exactly the standard wording", () => {
    for (const kind of ISSUED_DOCUMENT_KINDS) {
      const standard = defaultDocumentContent(kind, FACTS[kind], SIGNATORY);
      const saved = defaultDocumentContent(kind, FACTS[kind], SIGNATORY, { [kind]: { title: standard.title, body: DEFAULT_TEMPLATES[kind] } });
      expect(saved.body, kind).toBe(standard.body);
      expect(saved.title, kind).toBe(standard.title);
    }
  });

  it("uses the saved wording for new documents and keeps the trade test note", () => {
    const c = defaultDocumentContent("trade_test_certificate", FACTS.trade_test_certificate, SIGNATORY, { trade_test_certificate: { title: "Skill Test Result", body: "passed the {programme} test on {test_date}." } });
    expect(c.title).toBe("Skill Test Result");
    expect(c.body).toBe(`passed the Pipe welder test on 20 November 2026. ${TRADE_TEST_DISCLAIMER}`);
  });

  it("finds unknown placeholders and unpaired brackets", () => {
    expect(templateProblems("Hello {name}[ as {role}]")).toEqual([]);
    expect(templateProblems("Hello {nmae}")[0]).toContain("{nmae}");
    expect(templateProblems("Hello {Name}").length).toBeGreaterThan(0);
    expect(templateProblems("Hello [ as {role}").length).toBeGreaterThan(0);
    expect(templateProblems("Hello [a [b] c]").length).toBeGreaterThan(0);
  });

  it("reads only known kinds and text from the stored setting", () => {
    expect(parseTemplates({ course_certificate: { body: " x ", title: 5 }, bogus: { body: "y" } }, ISSUED_DOCUMENT_KINDS)).toEqual({ course_certificate: { body: "x" } });
    expect(parseTemplates(null, ISSUED_DOCUMENT_KINDS)).toEqual({});
  });
});
