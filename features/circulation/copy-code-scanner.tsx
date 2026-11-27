"use client";

import { Camera, CameraOff, Search } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export function CopyCodeScanner({
  onScan,
  busy,
  initialCode = "",
}: {
  onScan: (code: string) => Promise<void>;
  busy: boolean;
  initialCode?: string;
}) {
  const [code, setCode] = useState(initialCode);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraSession = useRef<AbortController | null>(null);
  const onScanRef = useRef(onScan);
  const busyRef = useRef(busy);

  useEffect(() => { onScanRef.current = onScan; busyRef.current = busy; }, [onScan, busy]);

  const releaseCamera = useCallback(() => {
    cameraSession.current?.abort();
    cameraSession.current = null;
  }, []);

  useEffect(() => {
    inputRef.current?.focus();
    return releaseCamera;
  }, [releaseCamera]);

  useEffect(() => {
    if (!busy) inputRef.current?.focus();
  }, [busy]);

  function stopCamera() {
    releaseCamera();
    setStarting(false);
    setRunning(false);
  }

  async function startCamera() {
    releaseCamera();
    const session = new AbortController();
    cameraSession.current = session;
    setStarting(true);
    setMessage("Meminta izin kamera…");
    try {
      const { scanCamera } = await import("@/features/scanner/camera-reader");
      if (session.signal.aborted || !videoRef.current) return;
      const value = await scanCamera({
        video: videoRef.current, signal: session.signal, acceptIsbn: false,
        onReady: () => {
          setStarting(false);
          setRunning(true);
          setMessage("Arahkan label QR atau Code 128 ke kamera.");
        },
        onUnsupported: () => setMessage("Gunakan label eksemplar internal, bukan ISBN atau QR lainnya."),
      });
      if (!value || session.signal.aborted || busyRef.current) return;
      setCode(value);
      setMessage("Label terbaca. Memeriksa eksemplar…");
      void onScanRef.current(value);
    } catch (error) {
      if (!session.signal.aborted) setMessage(error instanceof Error ? error.message : "Kamera tidak dapat dibuka. Gunakan scanner USB atau ketik kode.");
    } finally {
      if (!session.signal.aborted) stopCamera();
    }
  }

  return (
    <section className="scanner-stage plastic-well" aria-labelledby="circulation-scanner-title">
      <div className="scanner-stage__header">
        <div>
          <h2 id="circulation-scanner-title">Pindai label eksemplar</h2>
          <p>Gunakan copy_code internal, bukan ISBN penerbit.</p>
        </div>
        <button className="button button--quiet" type="button" disabled={busy}
          aria-expanded={cameraOpen} onClick={() => { stopCamera(); setCameraOpen(!cameraOpen); }}>
          {cameraOpen ? <CameraOff aria-hidden="true" size={18} /> : <Camera aria-hidden="true" size={18} />}
          {cameraOpen ? "Tutup kamera" : "Kamera"}
        </button>
      </div>
      {cameraOpen && (
        <div className="camera-stage">
          <video ref={videoRef} className="camera-stage__video" muted playsInline aria-label="Pratinjau kamera sirkulasi" />
          <div className="camera-stage__frame" aria-hidden="true" />
          <button type="button" className="button camera-stage__control" disabled={busy || starting}
            onClick={running ? stopCamera : startCamera}>
            {starting ? "Memulai kamera…" : running ? "Hentikan kamera" : "Mulai kamera"}
          </button>
        </div>
      )}
      <form className="circulation-code-form" onSubmit={(event) => {
        event.preventDefault();
        if (busy) return;
        stopCamera();
        void onScan(code);
      }}>
        <label htmlFor="circulation-code">Kode eksemplar</label>
        <div className="usb-input__row">
          <input ref={inputRef} id="circulation-code" className="input code" value={code}
            onChange={(event) => setCode(event.target.value)} autoComplete="off" maxLength={16}
            placeholder="UMU-26-0001" required disabled={busy} aria-describedby="circulation-code-help" />
          <button className="button" type="submit" disabled={busy}>
            <Search aria-hidden="true" size={18} />{busy ? "Memeriksa…" : "Periksa"}
          </button>
        </div>
        <p id="circulation-code-help" className="muted">Scanner USB mengirim kode saat Enter diterima. Kode juga dapat diketik.</p>
      </form>
      <p className="scanner-message" aria-live="polite">{message}</p>
    </section>
  );
}
