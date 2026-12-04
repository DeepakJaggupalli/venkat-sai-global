import { describe, expect, it } from "vitest";

import { FILE_PURPOSES } from "@/db/schema/_constants";
import { FILE_POLICIES, isUploadablePurpose, MIME } from "@/modules/files/policies";

describe("cost_receipt file policy", () => {
  const policy = FILE_POLICIES.cost_receipt;

  it("is a private, sensitive payment record that is never public", () => {
    expect(FILE_PURPOSES).toContain("cost_receipt");
    expect(policy).toMatchObject({ purpose: "cost_receipt", defaultVisibility: "private", allowPublic: false, sensitive: true, dataCategory: "payment", orgView: null, ownerOnly: false, trusted: false });
  });

  it("takes phone photos and PDFs up to 10 MB, nothing else", () => {
    expect([...policy.allowedMimeTypes].sort()).toEqual([MIME.pdf, MIME.jpeg, MIME.png, MIME.webp].sort());
    expect(policy.allowedMimeTypes).not.toContain(MIME.svg);
    expect(policy.allowedMimeTypes).not.toContain(MIME.docx);
    expect(policy.maxBytes).toBe(10 * 1024 * 1024);
  });

  it("is uploaded by staff who record payments and read by staff with revenue reports or payments", () => {
    expect(policy.upload).toEqual([{ kind: "staff", permissions: ["commercial.payments"] }]);
    expect([...policy.staffView].sort()).toEqual(["commercial.payments", "commercial.reports"]);
    expect(isUploadablePurpose("cost_receipt")).toBe(true);
  });
});
