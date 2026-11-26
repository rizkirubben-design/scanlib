import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getApiAccess } from "@/lib/auth";
import { getLabelsByIds, getLibrarySettings } from "@/lib/data/inventory";
import { createLabelPdf } from "@/lib/labels/pdf";

export const runtime = "nodejs";

const requestSchema = z.object({
  copyIds: z.array(z.uuid()).min(1).max(200),
  format: z.enum(["qr", "code128"]),
  layout: z.enum(["a4_grid", "thermal_50x30"]),
});

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ message: "Asal permintaan ditolak." }, { status: 403 });
  }

  const access = await getApiAccess("labels:manage");
  if (access.status !== 200) {
    return NextResponse.json(
      { message: access.status === 401 ? "Sesi tidak valid." : "Label hanya dapat dikelola oleh admin." },
      { status: access.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Permintaan PDF tidak valid." }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Pilihan label tidak valid." }, { status: 400 });
  }

  const [items, settings] = await Promise.all([
    getLabelsByIds(parsed.data.copyIds),
    getLibrarySettings(),
  ]);
  if (items.length !== parsed.data.copyIds.length) {
    return NextResponse.json(
      { message: "Sebagian label tidak ditemukan atau tidak dapat diakses." },
      { status: 404 },
    );
  }

  const bytes = await createLabelPdf({
    items,
    format: parsed.data.format,
    layout: parsed.data.layout,
    libraryName: settings.libraryName,
  });

  return new NextResponse(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="scanlib-label-${Date.now()}.pdf"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
