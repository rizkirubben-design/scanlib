import "server-only";

import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFPage,
  type PDFFont,
} from "pdf-lib";
import type {
  LabelFormat,
  LabelLayout,
  LabelQueueItem,
} from "@/lib/domain";
import { renderBarcodePng } from "@/lib/labels/barcode";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const MM_TO_PT = 72 / 25.4;

type PdfOptions = {
  items: LabelQueueItem[];
  format: LabelFormat;
  layout: LabelLayout;
  libraryName: string;
};

function safePdfText(value: string) {
  return value.replace(/[^\u0020-\u00ff]/g, "?");
}

function ellipsize(value: string, font: PDFFont, size: number, maxWidth: number) {
  const safe = safePdfText(value);
  if (font.widthOfTextAtSize(safe, size) <= maxWidth) {
    return safe;
  }

  let result = safe;
  while (
    result.length > 1 &&
    font.widthOfTextAtSize(`${result}…`, size) > maxWidth
  ) {
    result = result.slice(0, -1);
  }
  return `${result}…`;
}

async function drawLabel(params: {
  document: PDFDocument;
  page: PDFPage;
  item: LabelQueueItem;
  format: LabelFormat;
  libraryName: string;
  font: PDFFont;
  boldFont: PDFFont;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const {
    document,
    page,
    item,
    format,
    libraryName,
    font,
    boldFont,
    x,
    y,
    width,
    height,
  } = params;

  const padding = 8;
  const ink = rgb(0.08, 0.19, 0.15);
  const rule = rgb(0.76, 0.82, 0.77);

  page.drawRectangle({
    x,
    y,
    width,
    height,
    borderColor: rule,
    borderWidth: 0.65,
  });

  const png = await renderBarcodePng(item.copyCode, format, format === "qr" ? 5 : 4);
  const image = await document.embedPng(png);

  if (format === "qr") {
    const qrSize = Math.min(height - padding * 2, width * 0.36);
    page.drawImage(image, {
      x: x + padding,
      y: y + (height - qrSize) / 2,
      width: qrSize,
      height: qrSize,
    });

    const textX = x + padding + qrSize + 8;
    const textWidth = width - (textX - x) - padding;
    page.drawText(ellipsize(libraryName, boldFont, 7, textWidth), {
      x: textX,
      y: y + height - 17,
      size: 7,
      font: boldFont,
      color: ink,
    });
    page.drawText(ellipsize(item.copyCode, boldFont, 10, textWidth), {
      x: textX,
      y: y + height - 34,
      size: 10,
      font: boldFont,
      color: ink,
    });
    page.drawText(ellipsize(item.title, font, 7, textWidth), {
      x: textX,
      y: y + height - 48,
      size: 7,
      font,
      color: ink,
    });
    page.drawText(`Rak ${safePdfText(item.rackCode)}`, {
      x: textX,
      y: y + 10,
      size: 7,
      font,
      color: ink,
    });
    return;
  }

  const imageRatio = image.width / image.height;
  const barcodeWidth = width - padding * 2;
  const barcodeHeight = Math.min(height * 0.42, barcodeWidth / imageRatio);
  page.drawText(ellipsize(libraryName, boldFont, 7, barcodeWidth), {
    x: x + padding,
    y: y + height - 15,
    size: 7,
    font: boldFont,
    color: ink,
  });
  page.drawImage(image, {
    x: x + padding,
    y: y + height - 23 - barcodeHeight,
    width: barcodeWidth,
    height: barcodeHeight,
  });
  const codeWidth = boldFont.widthOfTextAtSize(item.copyCode, 9);
  page.drawText(item.copyCode, {
    x: x + (width - codeWidth) / 2,
    y: y + 17,
    size: 9,
    font: boldFont,
    color: ink,
  });
  page.drawText(`Rak ${safePdfText(item.rackCode)}`, {
    x: x + padding,
    y: y + 7,
    size: 6,
    font,
    color: ink,
  });
}

export async function createLabelPdf(options: PdfOptions) {
  const document = await PDFDocument.create();
  const font = await document.embedFont(StandardFonts.Helvetica);
  const boldFont = await document.embedFont(StandardFonts.HelveticaBold);

  if (options.layout === "thermal_50x30") {
    const width = 50 * MM_TO_PT;
    const height = 30 * MM_TO_PT;
    for (const item of options.items) {
      const page = document.addPage([width, height]);
      await drawLabel({
        document,
        page,
        item,
        format: options.format,
        libraryName: options.libraryName,
        font,
        boldFont,
        x: 0,
        y: 0,
        width,
        height,
      });
    }
  } else {
    const columns = 3;
    const rows = 8;
    const perPage = columns * rows;
    const margin = 10 * MM_TO_PT;
    const gap = 2 * MM_TO_PT;
    const labelWidth =
      (A4_WIDTH - margin * 2 - gap * (columns - 1)) / columns;
    const labelHeight =
      (A4_HEIGHT - margin * 2 - gap * (rows - 1)) / rows;

    for (let index = 0; index < options.items.length; index += perPage) {
      const page = document.addPage([A4_WIDTH, A4_HEIGHT]);
      const pageItems = options.items.slice(index, index + perPage);
      for (let itemIndex = 0; itemIndex < pageItems.length; itemIndex += 1) {
        const column = itemIndex % columns;
        const row = Math.floor(itemIndex / columns);
        const x = margin + column * (labelWidth + gap);
        const y =
          A4_HEIGHT - margin - (row + 1) * labelHeight - row * gap;
        await drawLabel({
          document,
          page,
          item: pageItems[itemIndex],
          format: options.format,
          libraryName: options.libraryName,
          font,
          boldFont,
          x,
          y,
          width: labelWidth,
          height: labelHeight,
        });
      }
    }
  }

  document.setTitle(`Label inventaris ${options.libraryName}`);
  document.setSubject("Label QR dan Code 128 untuk eksemplar perpustakaan");
  document.setCreator("Scanlib");
  return document.save();
}
