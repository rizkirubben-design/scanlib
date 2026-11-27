import { NextResponse, type NextRequest } from "next/server";
import { getApiAccess } from "@/lib/auth";
import { lookupExternalBook } from "@/lib/books/providers";
import {
  findLocalBookByIsbn,
  findLocalCopyByCode,
} from "@/lib/data/inventory";
import { looksLikeCopyCode, normalizeIsbn } from "@/lib/isbn";

export async function GET(request: NextRequest) {
  const access = await getApiAccess("inventory:write");
  if (access.status !== 200) {
    return NextResponse.json(
      { message: access.status === 401 ? "Sesi tidak valid." : "Pemindaian inventaris hanya tersedia untuk admin." },
      { status: access.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const rawCode = request.nextUrl.searchParams.get("code")?.trim() ?? "";
  if (!rawCode || rawCode.length > 100) {
    return NextResponse.json(
      { message: "Masukkan ISBN atau kode eksemplar yang valid." },
      { status: 400 },
    );
  }

  if (looksLikeCopyCode(rawCode)) {
    const copy = await findLocalCopyByCode(rawCode.toUpperCase());
    if (!copy) {
      return NextResponse.json(
        { message: "Kode eksemplar belum terdaftar." },
        { status: 404 },
      );
    }
    return NextResponse.json(copy, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  const isbn = normalizeIsbn(rawCode);
  if (!isbn) {
    return NextResponse.json(
      {
        message:
          "Kode bukan ISBN-10, ISBN-13, atau kode eksemplar yang dikenali.",
      },
      { status: 400 },
    );
  }

  const localBook = await findLocalBookByIsbn(isbn.isbn13);
  if (localBook) {
    return NextResponse.json(localBook, {
      headers: { "Cache-Control": "no-store" },
    });
  }

  let externalBook;
  try {
    externalBook = await lookupExternalBook(isbn.isbn13, request.signal);
  } catch {
    return NextResponse.json({
      isbn13: isbn.isbn13,
      message: "Layanan metadata belum merespons atau sedang tidak tersedia. Coba lagi atau isi data buku secara manual.",
    }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  if (!externalBook) {
    return NextResponse.json(
      {
        message:
          "ISBN terbaca, tetapi judul belum ditemukan di katalog. Isi data buku secara manual.",
        isbn13: isbn.isbn13,
      },
      { status: 404 },
    );
  }

  return NextResponse.json(externalBook, {
    headers: { "Cache-Control": "no-store" },
  });
}
