import { expect, test } from "@playwright/test";
import bwipjs from "bwip-js/node";

// Exercise ZXing and the real video element without requiring a physical webcam.
// Only the camera source and catalog response are substituted.
for (const format of ["ean13", "qrcode", "code128"] as const) {
  test(`automatically reads ${format} from a camera frame`, async ({ page }) => {
    const isbn = "9780306406157";
    const copyCode = "UMU-26-0001";
    const value = format === "ean13" ? isbn : copyCode;
    const png = await bwipjs.toBuffer({ bcid: format, text: value, scale: 3, padding: 10, backgroundcolor: "FFFFFF" });
    await page.addInitScript((src) => {
      Object.defineProperty(navigator.mediaDevices, "getUserMedia", { value: async () => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext("2d")!;
        const stream = canvas.captureStream(10);
        // A real camera starts with an empty view before the operator aims it.
        const aimedAt = performance.now() + 1200;
        const draw = () => {
          ctx.fillStyle = "white";
          ctx.fillRect(0, 0, 640, 480);
          if (performance.now() >= aimedAt) {
            if (image.width > image.height) {
              // A book held sideways should scan without restarting the camera.
              ctx.save();
              ctx.translate(320, 240);
              ctx.rotate(Math.PI / 2);
              ctx.drawImage(image, -image.width / 2, -image.height / 2);
              ctx.restore();
            } else ctx.drawImage(image, Math.floor((640 - image.width) / 2), Math.floor((480 - image.height) / 2));
          }
          if (stream.active) requestAnimationFrame(draw);
        };
        draw();
        return stream;
      } });
    }, `data:image/png;base64,${png.toString("base64")}`);
    await page.route(`**/api/lookup?code=${value}`, (route) => route.fulfill({ json: format === "ean13"
      ? { kind: "book", source: "open_library", isbn13: isbn, title: "Fisika", authors: ["D. Putra"], localBookId: null, categoryId: null, coverUrl: null, publisher: null, publishYear: null }
      : { kind: "copy", source: "local", copyCode, copyId: "copy", bookId: "book", title: "Arsip", rackCode: "A1", status: "tersedia", condition: "baik" },
    }));
    await page.goto("/scan");
    await page.getByText("Kamera", { exact: true }).click();
    await page.getByRole("button", { name: "Mulai kamera" }).click();
    if (format === "ean13") {
      await expect(page.getByLabel(/Judul .*wajib/)).toHaveValue("Fisika");
      await expect(page.getByLabel(/ISBN-13 .*opsional/)).toHaveValue(isbn);
    } else {
      await expect(page.getByRole("heading", { name: "Arsip" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Peminjaman / pengembalian" })).toHaveAttribute("href", `/circulation?code=${copyCode}`);
    }
    await expect(page.locator("video")).toHaveJSProperty("srcObject", null);
  });
}
