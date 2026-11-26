// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { createLabelPdf } from "@/lib/labels/pdf";

const item = {
  copyId: "30000000-0000-4000-8000-000000000001",
  copyCode: "UMU-26-0001",
  title: "Sample Book",
  author: "Example Author",
  rackCode: "A1",
  isLabelPrinted: false,
  printCount: 0,
};

describe("label PDF", () => {
  it("creates one A4 page for a short queue", async () => {
    const bytes = await createLabelPdf({
      items: [item],
      format: "qr",
      layout: "a4_grid",
      libraryName: "Perpustakaan",
    });
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(1);
    expect(document.getPage(0).getWidth()).toBeCloseTo(595.28, 1);
  });

  it("creates one thermal page per label", async () => {
    const bytes = await createLabelPdf({
      items: [item, { ...item, copyId: "30000000-0000-4000-8000-000000000002", copyCode: "UMU-26-0002" }],
      format: "code128",
      layout: "thermal_50x30",
      libraryName: "Perpustakaan",
    });
    const document = await PDFDocument.load(bytes);
    expect(document.getPageCount()).toBe(2);
  });
});
