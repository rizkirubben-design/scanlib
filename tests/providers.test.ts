import { describe, expect, it } from "vitest";
import {
  mapGoogleBook,
  mapOpenLibraryBook,
} from "@/lib/books/providers";

describe("book provider mapping", () => {
  it("maps Open Library metadata", () => {
    expect(
      mapOpenLibraryBook("9780306406157", {
        "ISBN:9780306406157": {
          title: "Sample Physics",
          authors: [{ name: "Example Author" }],
          publishers: [{ name: "Example Press" }],
          publish_date: "1980",
          cover: { large: "https://covers.openlibrary.org/example.jpg" },
        },
      }),
    ).toMatchObject({
      source: "open_library",
      title: "Sample Physics",
      publishYear: 1980,
    });
  });

  it("normalizes Google cover URLs to HTTPS", () => {
    expect(
      mapGoogleBook("9780306406157", {
        items: [
          {
            volumeInfo: {
              title: "Sample Physics",
              imageLinks: { thumbnail: "http://books.google.com/cover.jpg" },
            },
          },
        ],
      })?.coverUrl,
    ).toBe("https://books.google.com/cover.jpg");
  });
});
