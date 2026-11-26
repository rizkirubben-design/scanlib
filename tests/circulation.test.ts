import { describe, expect, it } from "vitest";
import { formatLoanDate, getLoanStatus } from "@/lib/circulation";
import { borrowSchema, copyCodeSchema, returnSchema } from "@/lib/circulation-validation";
import { settingsSchema } from "@/lib/validation";

const now = new Date("2026-11-25T10:00:00Z");

describe("loan status", () => {
  it("becomes overdue strictly after the deadline", () => {
    expect(getLoanStatus({ due_date: now.toISOString(), returned_at: null }, now)).toBe("aktif");
    expect(getLoanStatus({ due_date: "2026-11-25T09:59:59Z", returned_at: null }, now)).toBe("terlambat");
    expect(getLoanStatus({ due_date: "2026-11-26T00:00:00Z", returned_at: null }, now)).toBe("aktif");
  });
  it("keeps returned loans completed even if the due date is in the past", () => {
    expect(getLoanStatus({ due_date: "2026-11-20T00:00:00Z", returned_at: "2026-11-24T00:00:00Z" }, now)).toBe("selesai");
  });
  it("formats deadlines in the library timezone", () => {
    expect(formatLoanDate(now.toISOString(), "Asia/Jakarta")).toContain("17.00");
  });
});

describe("circulation validation", () => {
  it("normalizes internal labels and rejects ISBNs or arbitrary URLs", () => {
    expect(copyCodeSchema.parse("  umu-26-0001  ")).toBe("UMU-26-0001");
    for (const value of ["9780306406157", "123", "https://example.com/UMU-26-0001", "UMU-26-00001"]) {
      expect(copyCodeSchema.safeParse(value).success).toBe(false);
    }
  });
  it("requires a valid borrower name and stable contact", () => {
    const input = { copyCode: "UMU-26-0001", borrowerName: "  Pembaca  ", borrowerContact: "reader@example.com" };
    expect(borrowSchema.parse(input).borrowerName).toBe("Pembaca");
    expect(borrowSchema.safeParse({ ...input, borrowerName: "A" }).success).toBe(false);
    expect(borrowSchema.safeParse({ ...input, borrowerContact: "---" }).success).toBe(false);
    expect(borrowSchema.safeParse({ ...input, borrowerContact: "x".repeat(121) }).success).toBe(false);
  });
  it("requires the expected loan ID for safe returns", () => {
    expect(returnSchema.safeParse({ loanId: "30000000-0000-4000-8000-000000000001" }).success).toBe(true);
    expect(returnSchema.safeParse({ copyCode: "UMU-26-0001" }).success).toBe(false);
  });
  it("validates the timezone used for deadlines", () => {
    const settings = { libraryName: "Perpustakaan", labelPrefix: "LIB", codeUsesCategory: true,
      defaultLabelFormat: "qr", defaultLabelLayout: "a4_grid", defaultLoanDays: 7,
      maxBooksPerBorrower: 2, timezone: "Asia/Jakarta" };
    expect(settingsSchema.safeParse(settings).success).toBe(true);
    expect(settingsSchema.safeParse({ ...settings, timezone: "not/a/timezone" }).success).toBe(false);
  });
});
