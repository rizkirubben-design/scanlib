import { type NextRequest, NextResponse } from "next/server";
import { getApiAccess } from "@/lib/auth";
import { searchByTitle } from "@/lib/books/title-search";
import { findLocalBooksByIsbn } from "@/lib/data/inventory";
import { isTitleCatalogId } from "@/lib/domain";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const access = await getApiAccess("inventory:write");
  if (access.status !== 200) {
    return NextResponse.json({ message: access.status === 401 ? "Sesi tidak valid." : "Pencarian inventaris hanya tersedia untuk admin." }, { status: access.status, headers });
  }

  const params = request.nextUrl.searchParams;
  const title = params.get("title")?.trim() ?? "";
  const page = Number(params.get("page") ?? 1);
  const catalog = params.get("catalog");
  if (title.length < 3 || title.length > 300 || !Number.isSafeInteger(page) || page < 1 || page > 1_000_000 ||
      (catalog !== null && !isTitleCatalogId(catalog))) {
    return NextResponse.json({ message: "Judul, nomor halaman, atau pilihan katalog tidak valid." }, { status: 400, headers });
  }

  try {
    const result = await searchByTitle(title, page, request.signal, catalog ?? undefined);
    if (!result) {
      return catalog
        ? NextResponse.json({ message: "Katalog ini tidak tersedia lagi. Mulai pencarian baru." }, { status: 404, headers })
        : NextResponse.json({ message: "Pencarian katalog belum dikonfigurasi." }, { status: 503, headers });
    }

    // As with a scan, use local metadata for an ISBN already in inventory.
    const isbns = result.items.flatMap((book) => book.isbn13 ? [book.isbn13] : []);
    const local = isbns.length ? await findLocalBooksByIsbn(isbns) : [];
    const byIsbn = new Map(local.map((book) => [book.isbn13, book]));
    return NextResponse.json({
      ...result, items: result.items.map((book) => byIsbn.get(book.isbn13) ?? book),
    }, { headers });
  } catch {
    return NextResponse.json({ message: "Katalog belum dapat diperiksa. Coba lagi atau lanjutkan secara manual." }, { status: 503, headers });
  }
}
