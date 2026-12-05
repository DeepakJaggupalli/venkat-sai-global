import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { DOCUMENT_UPLOADER_EN, DocumentUploader, type DocumentUploaderLabels } from "./document-uploader";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const kinds = [
  { value: "photo", label: "Photo on white background", hint: "A recent passport-size photo on a plain white background." },
  { value: "other", label: "Other document" },
];

const render = (labels?: DocumentUploaderLabels) =>
  renderToStaticMarkup(
    <DocumentUploader endpoint="/send-cv/documents/upload" fields={{ token: "t" }} kinds={kinds} maxBytes={4 * 1024 * 1024} accept=".pdf" typesLabel="PDF, JPG, PNG or WebP" labels={labels} />,
  );

describe("DocumentUploader", () => {
  it("keeps today's English text when no labels are given", () => {
    const html = render();
    expect(html).toContain("Type of document");
    expect(html).toContain(">File<");
    expect(html).toContain("PDF, JPG, PNG or WebP, one file at a time, up to 4 MB. Large photos are made smaller automatically.");
    expect(html).toContain("Upload this document");
    expect(html).toContain("A recent passport-size photo on a plain white background.");
  });

  it("shows the caller's labels with the placeholders filled", () => {
    const html = render({
      ...DOCUMENT_UPLOADER_EN,
      kind: "दस्तावेज़ का प्रकार",
      file: "फ़ाइल",
      hint: "{types}, एक बार में एक फ़ाइल, {mb} MB तक।",
      submit: "यह दस्तावेज़ अपलोड करें",
      expired: "यह लिंक समाप्त हो गया है।",
    });
    expect(html).toContain("दस्तावेज़ का प्रकार");
    expect(html).toContain("PDF, JPG, PNG or WebP, एक बार में एक फ़ाइल, 4 MB तक।");
    expect(html).toContain("यह दस्तावेज़ अपलोड करें");
    expect(html).not.toContain("Type of document");
    expect(html).not.toContain("Upload this document");
  });
});
