import { describe, expect, it } from "vitest";
import {
  isbn10To13,
  isValidIsbn10,
  isValidIsbn13,
  looksLikeCopyCode,
  normalizeIsbn,
} from "@/lib/isbn";

describe("ISBN utilities", () => {
  it("validates and converts ISBN-10", () => {
    expect(isValidIsbn10("0-306-40615-2")).toBe(true);
    expect(isbn10To13("0-306-40615-2")).toBe("9780306406157");
    expect(normalizeIsbn("0-306-40615-2")).toEqual({
      isbn10: "0306406152",
      isbn13: "9780306406157",
    });
  });

  it("validates ISBN-13 check digits and prefixes", () => {
    expect(isValidIsbn13("9780306406157")).toBe(true);
    expect(isValidIsbn13("9780306406158")).toBe(false);
    expect(isValidIsbn13("1234567890128")).toBe(false);
  });

  it("rejects malformed values", () => {
    expect(isValidIsbn10("0306406153")).toBe(false);
    expect(normalizeIsbn("not-an-isbn")).toBeNull();
    expect(normalizeIsbn("https://example.org/9780306406157")).toBeNull();
    expect(normalizeIsbn("ISBN-13: 978-0-306-40615-7")?.isbn13).toBe("9780306406157");
  });

  it("recognizes internal copy codes", () => {
    expect(looksLikeCopyCode("PSI-26-0042")).toBe(true);
    expect(looksLikeCopyCode("9780306406157")).toBe(false);
  });
});
