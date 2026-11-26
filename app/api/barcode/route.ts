import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getApiAccess } from "@/lib/auth";
import { renderBarcodePng } from "@/lib/labels/barcode";

const querySchema = z.object({
  value: z.string().trim().regex(/^[A-Z0-9]{2,8}-[0-9]{2}-[0-9]{4}$/),
  format: z.enum(["qr", "code128"]),
});

export async function GET(request: NextRequest) {
  const access = await getApiAccess("labels:manage");
  if (access.status !== 200) {
    return NextResponse.json(
      { message: access.status === 401 ? "Sesi tidak valid." : "Label hanya dapat dikelola oleh admin." },
      { status: access.status, headers: { "Cache-Control": "private, no-store" } },
    );
  }

  const parsed = querySchema.safeParse({
    value: request.nextUrl.searchParams.get("value"),
    format: request.nextUrl.searchParams.get("format") ?? "qr",
  });
  if (!parsed.success) {
    return NextResponse.json({ message: "Kode tidak valid." }, { status: 400 });
  }

  const image = await renderBarcodePng(
    parsed.data.value,
    parsed.data.format,
    5,
  );
  const bytes = Uint8Array.from(image);
  return new NextResponse(bytes.buffer, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
