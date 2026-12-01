export const EXTERNAL_DEADLINE_MS = 12_000;

export function parseYear(value: unknown) {
  const year = typeof value === "number" ? String(value) : value;
  const match = typeof year === "string" && year.match(/\b(1[0-9]{3}|20[0-9]{2}|21[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}
