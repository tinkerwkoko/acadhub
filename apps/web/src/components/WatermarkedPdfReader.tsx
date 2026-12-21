import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface WatermarkedPdfReaderProps {
  courseCode: string;
  documentTitle: string;
  pdfUrl?: string | null;
  pdfBlob?: Blob | null;
  watermarkOwner: string;
  watermarkEmail: string;
  offlineDaysLeft?: number;
  fullScreen?: boolean;
}

function drawDiagonalWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermarkText: string
) {
  ctx.save();
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillStyle = 'rgba(142, 45, 62, 0.14)';
  ctx.textAlign = 'center';
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-28 * Math.PI) / 180);

  const stepX = 290;
  const stepY = 120;
  for (let y = -height; y <= height; y += stepY) {
    for (let x = -width; x <= width; x += stepX) {
      ctx.fillText(watermarkText, x, y);
    }
  }
  ctx.restore();
}

export function WatermarkedPdfReader({
  courseCode,
  documentTitle,
  pdfUrl,
  pdfBlob,
  watermarkOwner,
  watermarkEmail,
  offlineDaysLeft = 60,
  fullScreen = false
}: WatermarkedPdfReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [blobObjectUrl, setBlobObjectUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [loading, setLoading] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    if (!pdfBlob) {
      setBlobObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(pdfBlob);
    setBlobObjectUrl(url);
    setPageNumber(1);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pdfBlob]);

  const activePdfUrl = blobObjectUrl ?? pdfUrl ?? null;
  const stampDate = new Date().toISOString().slice(0, 10);
  const watermarkStamp = `${watermarkOwner} · ${watermarkEmail} · ${stampDate}`;

  useEffect(() => {
    if (!activePdfUrl) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    setLoading(true);
    setRenderError(null);

    (async () => {
      try {
        const loadingTask = pdfjsLib.getDocument({ url: activePdfUrl });
        const pdf = await loadingTask.promise;
        if (cancelled) return;
        setNumPages(pdf.numPages);
        const safePage = Math.min(pageNumber, pdf.numPages);
        const page = await pdf.getPage(safePage);
        if (cancelled) return;

        const viewport = page.getViewport({ scale });
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        if (cancelled) return;

        drawDiagonalWatermark(ctx, viewport.width, viewport.height, watermarkStamp);
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render PDF document');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activePdfUrl, pageNumber, scale, watermarkStamp]);

  if (!activePdfUrl) {
    return (
      <div className="card-float p-6 sm:p-8 text-center space-y-2.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
          <ShieldCheck size={13} />
          Protected PDF.js Reader
        </div>
        <h3 className="font-serif text-lg font-semibold text-ink">
          No verified PDF material selected yet
        </h3>
        <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
          Published past papers and handouts for {courseCode} will open here with live student watermarking once uploaded through the authorized library service.
        </p>
      </div>
    );
  }

  return (
    <div
      className="card-float p-5 sm:p-6 space-y-4 select-none"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-divider/60">
        <div>
          <span className="font-mono text-xs font-bold text-wine">
            {courseCode} · {documentTitle}
          </span>
          <div className="flex items-center gap-1.5 text-[11px] text-slateWarm mt-0.5">
            <ShieldCheck size={13} className="text-wine" />
            <span>Protected PDF.js Canvas · Live student watermark baked in</span>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 bg-oat px-2 py-1 rounded-full text-xs font-semibold text-ink">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.8, +(s - 0.15).toFixed(2)))}
            aria-label="Zoom out"
            className="p-1 hover:text-wine cursor-pointer"
          >
            <ZoomOut size={14} />
          </button>
          <span className="font-mono px-1">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.0, +(s + 0.15).toFixed(2)))}
            aria-label="Zoom in"
            className="p-1 hover:text-wine cursor-pointer"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      <div
        className={`relative rounded-2xl bg-body border border-divider/60 p-3 sm:p-4 overflow-auto flex justify-center items-center ${
          fullScreen ? 'min-h-[calc(100dvh-235px)]' : 'min-h-[340px]'
        }`}
      >
        {loading ? (
          <p className="text-xs font-semibold text-slateWarm">Rendering protected page...</p>
        ) : renderError ? (
          <p role="alert" className="text-xs font-semibold text-wine">
            {renderError}
          </p>
        ) : null}
        <canvas
          ref={canvasRef}
          className={`rounded-xl shadow-sm bg-white ${loading || renderError ? 'hidden' : 'block'}`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-divider/60 text-xs">
        <div className="inline-flex items-center gap-2">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 rounded-full bg-oat disabled:opacity-40 font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft size={14} />
            Prev
          </button>
          <span className="font-mono text-slateWarm">
            Page {pageNumber} of {numPages}
          </span>
          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
            className="px-3 py-1.5 rounded-full bg-oat disabled:opacity-40 font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            Next
            <ChevronRight size={14} />
          </button>
        </div>

        <span className="font-mono text-[11px] text-stoneWarm">
          Watermarked for {watermarkOwner} · Offline copy valid {offlineDaysLeft} days
        </span>
      </div>
    </div>
  );
}
