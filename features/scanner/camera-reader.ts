// Imported on demand so USB intake does not load the camera decoder.
import { BrowserCodeReader } from "@zxing/browser";
import { ChecksumException, Code128Reader, EAN13Reader, FormatException, NotFoundException, QRCodeReader } from "@zxing/library";
import { looksLikeCopyCode, normalizeIsbn } from "@/lib/isbn";

export async function scanCamera({ video, signal, acceptIsbn, onReady, onUnsupported }: {
  video: HTMLVideoElement;
  signal: AbortSignal;
  acceptIsbn: boolean;
  onReady: () => void;
  onUnsupported: () => void;
}): Promise<string | null> {
  if (!window.isSecureContext) throw new Error("Untuk memindai dengan kamera, buka aplikasi melalui HTTPS atau localhost.");
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Browser ini tidak menyediakan akses kamera. Gunakan scanner USB atau ketik kode.");
  const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
    facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 },
  } }).catch((error: unknown) => { throw new Error(cameraErrorMessage(error)); });
  function release() {
    stream.getTracks().forEach((track) => track.stop());
    if (video.srcObject === stream) video.srcObject = null;
  }
  signal.addEventListener("abort", release, { once: true });
  try {
    if (signal.aborted) return null;
    video.srcObject = stream;
    await video.play();
    if (signal.aborted) return null;
    onReady();
    const readers = acceptIsbn ? [new EAN13Reader(), new Code128Reader(), new QRCodeReader()] : [new Code128Reader(), new QRCodeReader()];
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Pratinjau kamera tidak dapat dibaca. Gunakan scanner USB atau ketik kode.");
    let rotated = false;
    while (!signal.aborted) {
      if (!stream.active) throw new Error("Koneksi kamera terputus. Periksa kamera, lalu pilih Mulai kamera lagi.");
      if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth && video.videoHeight) {
        // Alternate orientation rather than relying on TRY_HARDER's rotation canvas.
        const w = video.videoWidth, h = video.videoHeight;
        canvas.width = rotated ? h : w;
        canvas.height = rotated ? w : h;
        if (rotated) ctx.setTransform(0, 1, -1, 0, h, 0);
        ctx.drawImage(video, 0, 0, w, h);
        rotated = !rotated;
        const bitmap = BrowserCodeReader.createBinaryBitmapFromCanvas(canvas);
        for (const reader of readers) {
          try {
            const value = reader.decode(bitmap).getText().trim();
            if (looksLikeCopyCode(value) || (acceptIsbn && normalizeIsbn(value))) return value;
            onUnsupported();
          } catch (error) {
            // Empty, blurred and incomplete frames are expected, not camera failures.
            if (!(error instanceof NotFoundException || error instanceof ChecksumException || error instanceof FormatException)) throw error;
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    return null;
  } catch (error) {
    if (signal.aborted) return null;
    if (error instanceof DOMException) throw new Error(cameraErrorMessage(error));
    throw error;
  } finally {
    signal.removeEventListener("abort", release);
    release();
  }
}

function cameraErrorMessage(error: unknown) {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "Izin kamera ditolak. Izinkan kamera di pengaturan situs, lalu pilih Mulai kamera lagi.";
    if (error.name === "NotReadableError") return "Kamera belum siap atau sedang dipakai. Tutup aplikasi kamera lain, lalu pilih Mulai kamera lagi.";
    if (error.name === "NotFoundError") return "Kamera tidak ditemukan. Sambungkan kamera atau gunakan input USB.";
  }
  return "Kamera tidak dapat membaca video. Coba lagi atau gunakan scanner USB.";
}
