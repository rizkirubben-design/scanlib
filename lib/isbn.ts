export type NormalizedIsbn = {
  isbn10: string | null;
  isbn13: string;
};

function compactIsbn(value: string) {
  // Keep scanner formatting, but never extract an ISBN from an unrelated QR payload.
  return value.trim().toUpperCase().replace(/^ISBN(?:-1[03])?\s*:?\s*/, "").replace(/[\s-]/g, "");
}

export function isValidIsbn10(value: string) {
  const isbn = compactIsbn(value);
  if (!/^\d{9}[\dX]$/.test(isbn)) {
    return false;
  }

  const total = isbn
    .split("")
    .reduce((sum, character, index) => {
      const digit = character === "X" ? 10 : Number(character);
      return sum + digit * (10 - index);
    }, 0);

  return total % 11 === 0;
}

export function isValidIsbn13(value: string) {
  const isbn = compactIsbn(value);
  if (!/^97[89]\d{10}$/.test(isbn)) {
    return false;
  }

  const total = isbn
    .split("")
    .reduce(
      (sum, character, index) =>
        sum + Number(character) * (index % 2 === 0 ? 1 : 3),
      0,
    );

  return total % 10 === 0;
}

export function isbn10To13(value: string) {
  const isbn10 = compactIsbn(value);
  if (!isValidIsbn10(isbn10)) {
    return null;
  }

  const stem = `978${isbn10.slice(0, 9)}`;
  const sum = stem
    .split("")
    .reduce(
      (total, character, index) =>
        total + Number(character) * (index % 2 === 0 ? 1 : 3),
      0,
    );
  const checkDigit = (10 - (sum % 10)) % 10;
  return `${stem}${checkDigit}`;
}

export function normalizeIsbn(value: string): NormalizedIsbn | null {
  const normalized = compactIsbn(value);

  if (normalized.length === 10 && isValidIsbn10(normalized)) {
    const isbn13 = isbn10To13(normalized);
    return isbn13 ? { isbn10: normalized, isbn13 } : null;
  }

  if (normalized.length === 13 && isValidIsbn13(normalized)) {
    return { isbn10: null, isbn13: normalized };
  }

  return null;
}

export function looksLikeCopyCode(value: string) {
  return /^[A-Z0-9]{2,8}-\d{2}-\d{4}$/i.test(value.trim());
}
