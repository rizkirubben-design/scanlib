import { expect, test } from "@playwright/test";

// Opt-in only. Do not capture the camera preview, including on failure/retry.
test.use({ screenshot: "off", trace: "off", video: "off" });

test("opens and releases a real webcam after camera permission is restored", async ({ page, context, baseURL }, testInfo) => {
  test.skip(process.env.SCANLIB_TEST_CAMERA !== "1" || testInfo.project.name !== "chromium", "Local hardware check only");
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).toBe("localhost");
  // Never forward an incidental barcode in the operator's environment.
  await page.route("**/api/lookup?**", (route) => route.abort());
  await context.grantPermissions([], { origin });
  await page.goto("/scan");
  await page.getByText("Kamera", { exact: true }).click();
  const start = page.getByRole("button", { name: "Mulai kamera" });
  await start.click();
  await expect(page.getByText(/Izin kamera ditolak/)).toBeVisible();

  await context.grantPermissions(["camera"], { origin });
  const stop = page.getByRole("button", { name: "Hentikan kamera" });
  const unavailable = page.getByText(/Kamera belum siap atau sedang dipakai|Koneksi kamera terputus/);
  const video = page.locator("video");
  let liveTrack;
  // Check that the stream stays live across video frames, not just that its
  // button appeared. Allow the operator's retry for a transient driver error.
  for (let attempt = 0; attempt < 2; attempt++) {
    await start.click();
    await expect(stop.or(unavailable)).toBeVisible({ timeout: 15_000 });
    if (await unavailable.isVisible()) continue;
    const handle = await video.evaluateHandle(async (v: HTMLVideoElement) => {
      const track = (v.srcObject as MediaStream | null)?.getVideoTracks()[0];
      if (!track || track.readyState !== "live") return null;
      const gotFrame = await new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => resolve(false), 3000);
        v.requestVideoFrameCallback(() => { clearTimeout(timer); resolve(true); });
      });
      return gotFrame && track.readyState === "live" && v.videoWidth > 0 ? track : null;
    });
    if (await handle.evaluate((t) => t?.readyState === "live")) { liveTrack = handle; break; }
    await handle.dispose();
    if (await stop.isVisible()) await stop.click();
  }
  expect(liveTrack, "Webcam harus mengirim frame dari track yang aktif").toBeDefined();
  await stop.click();
  await expect(video).toHaveJSProperty("srcObject", null);
  expect(await liveTrack!.evaluate((t) => t?.readyState)).toBe("ended");
});
