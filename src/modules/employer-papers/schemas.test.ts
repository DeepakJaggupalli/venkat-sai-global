import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vitest";

import { formDataToObject, zodFieldErrors } from "@/lib/actions";

import { employerPaperCreateSchema, employerPaperUpdateSchema } from "./schemas";

const fields = {
  kind: "demand_letter",
  referenceNumber: "DL-0001",
  issuedOn: "2026-11-01",
  expiresOn: "2027-05-01",
  attestationStatus: "attested",
  attestedOn: "2026-11-10",
  notes: "Original with the employer.",
};
const valid = { requirementId: randomUUID(), fileId: randomUUID(), ...fields };

function errorsOf(input: Record<string, unknown>, schema: typeof employerPaperCreateSchema | typeof employerPaperUpdateSchema = employerPaperCreateSchema) {
  const parsed = schema.safeParse(input);
  return parsed.success ? {} : zodFieldErrors(parsed.error);
}

describe("employerPaperCreateSchema", () => {
  it("parses a complete paper and keeps dates as strings", () => {
    const parsed = employerPaperCreateSchema.parse(valid);
    expect(parsed).toMatchObject({ kind: "demand_letter", issuedOn: "2026-11-01", expiresOn: "2027-05-01", attestedOn: "2026-11-10" });
  });

  it("asks for the upload when the file is missing", () => {
    expect(errorsOf({ ...valid, fileId: undefined }).fileId).toEqual(["Upload the paper: a PDF or photo, up to 4 MB"]);
    expect(errorsOf({ ...valid, fileId: "not-a-file" }).fileId).toEqual(["Upload the paper: a PDF or photo, up to 4 MB"]);
  });

  it("needs a name for Other paper", () => {
    expect(errorsOf({ ...valid, kind: "other" }).title).toEqual(["Write a name for this paper"]);
    expect(errorsOf({ ...valid, kind: "other", title: "Visa quota approval" })).toEqual({});
  });

  it("keeps the dates in order", () => {
    expect(errorsOf({ ...valid, expiresOn: "2026-10-31" }).expiresOn).toBeDefined();
    expect(errorsOf({ ...valid, attestedOn: "2026-10-01" }).attestedOn).toBeDefined();
    expect(errorsOf({ ...valid, attestationStatus: "pending" }).attestedOn).toEqual(["Choose Attested, or clear this date"]);
    expect(errorsOf({ ...valid, attestationStatus: "not_required" }).attestedOn).toEqual(["Choose Attested, or clear this date"]);
  });

  it("rejects impossible days", () => {
    expect(errorsOf({ ...valid, expiresOn: "2026-02-31" }).expiresOn).toBeDefined();
    expect(errorsOf({ ...valid, issuedOn: "2026-13-01" }).issuedOn).toBeDefined();
    expect(errorsOf({ ...valid, attestedOn: "10/11/2026" }).attestedOn).toBeDefined();
  });

  it("caps the lengths at the database limits", () => {
    expect(errorsOf({ ...valid, referenceNumber: "R".repeat(81) }).referenceNumber).toBeDefined();
    expect(errorsOf({ ...valid, referenceNumber: "R".repeat(80) })).toEqual({});
    expect(errorsOf({ ...valid, title: "T".repeat(121) }).title).toBeDefined();
    expect(errorsOf({ ...valid, notes: "N".repeat(1001) }).notes).toBeDefined();
  });

  it("refuses unknown kinds and attestation values", () => {
    expect(errorsOf({ ...valid, kind: "visa" }).kind).toEqual(["Choose the type of paper"]);
    expect(errorsOf({ ...valid, attestationStatus: "maybe" }).attestationStatus).toBeDefined();
  });

  it("accepts a form with only the required fields (empty inputs arrive as undefined)", () => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({ requirementId: valid.requirementId, fileId: valid.fileId, kind: "power_of_attorney", title: "", referenceNumber: " ", issuedOn: "", expiresOn: "", attestationStatus: "pending", attestedOn: "", notes: "" })) fd.set(k, v);
    const parsed = employerPaperCreateSchema.parse(formDataToObject(fd));
    expect(parsed).toMatchObject({ kind: "power_of_attorney", attestationStatus: "pending" });
    expect(parsed.title).toBeUndefined();
    expect(parsed.expiresOn).toBeUndefined();
  });
});

describe("employerPaperUpdateSchema", () => {
  it("accepts an edit without a new file", () => {
    const parsed = employerPaperUpdateSchema.parse({ id: randomUUID(), ...fields });
    expect(parsed.fileId).toBeUndefined();
  });

  it("checks a replacement file id and applies the same rules", () => {
    expect(errorsOf({ id: randomUUID(), ...fields, fileId: "x" }, employerPaperUpdateSchema).fileId).toBeDefined();
    expect(errorsOf({ id: randomUUID(), ...fields, kind: "other" }, employerPaperUpdateSchema).title).toEqual(["Write a name for this paper"]);
    expect(errorsOf({ ...fields, id: "nope" }, employerPaperUpdateSchema).id).toBeDefined();
  });
});
