import { describe, expect, it } from "vitest";

import { FILE_POLICIES, MIME, getClientFilePolicy, isUploadablePurpose } from "@/modules/files/policies";

describe("employer_paper file policy", () => {
  const policy = FILE_POLICIES.employer_paper;

  it("keeps the papers private, sensitive and away from organisations", () => {
    expect(policy).toMatchObject({ purpose: "employer_paper", defaultVisibility: "private", allowPublic: false, sensitive: true, ownerOnly: false, orgView: null, dataCategory: "organization_documents" });
  });

  it("lets requirement managers upload and requirement viewers read", () => {
    expect(policy.upload).toEqual([{ kind: "staff", permissions: ["requirements.manage"] }]);
    expect(policy.staffView).toEqual(["requirements.view"]);
    expect(isUploadablePurpose("employer_paper")).toBe(true);
  });

  it("accepts PDF and photos up to 4 MB", () => {
    expect([...policy.allowedMimeTypes].sort()).toEqual([MIME.pdf, MIME.jpeg, MIME.png, MIME.webp].sort());
    expect(policy.maxBytes).toBe(4 * 1024 * 1024);
    expect(getClientFilePolicy("employer_paper").accept).toContain(".pdf");
  });
});
