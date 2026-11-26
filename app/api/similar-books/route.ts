import { NextResponse, type NextRequest } from "next/server";
import { getApiAccess } from "@/lib/auth";
import { findSimilarBooks } from "@/lib/data/inventory";

export async function GET(request: NextRequest) {
  const access = await getApiAccess("inventory:write");
  if (access.status !== 200) {
    return NextResponse.json(
      { message: access.status === 401 ? "Sesi tidak valid." : "Pemindaian inventaris hanya tersedia untuk admin." },
      { status: access.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const title = request.nextUrl.searchParams.get("title")?.trim() ?? "";
  if (title.length < 3 || title.length > 300) {
    return NextResponse.json({ items: [] });
  }

  const items = await findSimilarBooks(title);
  return NextResponse.json(
    { items },
    { headers: { "Cache-Control": "no-store" } },
  );
}
