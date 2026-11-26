import "server-only";

import bwipjs from "bwip-js/node";
import type { LabelFormat } from "@/lib/domain";

export async function renderBarcodePng(
  value: string,
  format: LabelFormat,
  scale = 4,
): Promise<Buffer> {
  const toBuffer = bwipjs.toBuffer as unknown as (
    options: Record<string, unknown>,
  ) => Promise<Buffer>;

  if (format === "qr") {
    return toBuffer({
      bcid: "qrcode",
      text: value,
      scale,
      padding: 1,
    });
  }

  return toBuffer({
    bcid: "code128",
    text: value,
    scale: Math.max(scale - 1, 2),
    height: 10,
    includetext: false,
    paddingwidth: 2,
    paddingheight: 1,
  });
}
