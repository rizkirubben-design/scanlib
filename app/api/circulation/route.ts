import { NextResponse, type NextRequest } from "next/server";
import { getApiAccess } from "@/lib/auth";
import { copyCodeSchema } from "@/lib/circulation-validation";
import { getCirculationCopy } from "@/lib/data/circulation";

export async function GET(request: NextRequest) {
  const headers = { "Cache-Control": "private, no-store" };
  const access = await getApiAccess("circulation:manage");
  if (access.status !== 200) {
    return NextResponse.json(
      { message: access.status === 401 ? "Sesi tidak valid." : "Sirkulasi hanya tersedia untuk admin dan petugas." },
      { status: access.status, headers },
    );
  }
  const parsed = copyCodeSchema.safeParse(request.nextUrl.searchParams.get("code"));
  if (!parsed.success) {
    return NextResponse.json({ message: "Pindai copy_code pada label internal, bukan ISBN penerbit." }, { status: 400, headers });
  }
  try {
    const result = await getCirculationCopy(parsed.data);
    if (!result) return NextResponse.json({ message: "Kode eksemplar belum terdaftar." }, { status: 404, headers });
    return NextResponse.json(result, { headers });
  } catch {
    return NextResponse.json({ message: "Eksemplar tidak dapat diperiksa. Coba kembali." }, { status: 500, headers });
  }
}
