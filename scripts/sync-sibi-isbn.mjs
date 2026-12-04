import { randomUUID } from "node:crypto";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";

const api = new URL("https://api.buku.kemendikdasmen.go.id/api/catalogue/");
const output = new URL("../lib/books/data/sibi-isbn.json", import.meta.url);
const pageSize = 200;
const maxRecords = 10_000;
const fields = ["isbn", "title", "writer", "publisher", "published_year", "image"];
const catalogs = [
  ["getNonTextBooks", false],
  ["getPenggerakTextBooks", true],
  ["getTextBooks", true],
];

async function fetchCatalog(endpoint, sd) {
  const rows = [];
  const ids = new Set();
  let total;
  do {
    const url = new URL(endpoint, api);
    url.searchParams.set("limit", String(pageSize));
    url.searchParams.set("offset", String(rows.length));
    // Index PDF editions, not audio or interactive adaptations of printed books.
    url.searchParams.set("type_pdf", "");
    if (sd) url.searchParams.set("level_sd", "");
    const response = await fetch(url, {
      headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`${endpoint}: HTTP ${response.status}`);
    const data = await response.json();
    const count = Number(data?.totalSize);
    if (data?.status !== "success" || !Number.isInteger(count) || count < 1 || count > maxRecords ||
        (total !== undefined && count !== total) || !Array.isArray(data.results) ||
        data.results.length < 1 || data.results.length > pageSize || rows.length + data.results.length > count) {
      throw new Error(`${endpoint}: incomplete or invalid page at offset ${rows.length}`);
    }
    total = count;
    for (const row of data.results) {
      if (typeof row?.id !== "string" || !row.id || ids.has(row.id)) {
        throw new Error(`${endpoint}: missing or duplicate record ID at offset ${rows.length}`);
      }
      ids.add(row.id);
      rows.push(row);
    }
  } while (rows.length < total);
  console.log(`${endpoint}: ${rows.length} records`);
  return rows;
}

function compact(row) {
  const isbn = typeof row.isbn === "string" ? row.isbn.trim() : Number.isSafeInteger(row.isbn) ? String(row.isbn) : "";
  // The app uses its normal ISBN checksum and edition checks when it builds the index.
  if (!/^[\dXx\s-]{10,30}$/.test(isbn)) return null;
  const metadata = { isbn };
  for (const key of fields.slice(1)) {
    const value = typeof row[key] === "string" ? row[key].trim() : row[key];
    if ((typeof value === "string" && value) || (key === "published_year" && Number.isSafeInteger(value))) {
      metadata[key] = value;
    }
  }
  return metadata.title ? JSON.stringify(metadata) : null;
}

const rows = (await Promise.all(catalogs.map(([endpoint, sd]) => fetchCatalog(endpoint, sd)))).flat();
const lines = [...new Set(rows.map(compact).filter(Boolean))].sort();
if (!lines.length) throw new Error("SIBI returned no ISBN metadata; keeping the previous snapshot");

await mkdir(new URL(".", output), { recursive: true });
const temporary = new URL(`sibi-isbn.${randomUUID()}.tmp`, output);
try {
  const body = ["[", lines.map((line) => "  " + line).join(",\n"), "]", ""].join("\n");
  await writeFile(temporary, body, { flag: "wx" });
  await rename(temporary, output);
} finally {
  await rm(temporary, { force: true });
}
console.log(`${lines.length} candidate records written to lib/books/data/sibi-isbn.json`);
