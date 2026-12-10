import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, FileUp, ShieldCheck, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface WatermarkedPdfReaderProps {
  courseCode: string;
  documentTitle: string;
  pdfUrl?: string | null;
  watermarkOwner: string;
  watermarkEmail: string;
  offlineDaysLeft?: number;
}

const SAMPLE_PAGES = [
  {
    heading: 'Question 1 (20 Marks)',
    body: [
      'a) Explain the structural difference between a Binary Search Tree and a Min-Heap. State the worst-case lookup complexity of each.',
      'b) Insert 42, 19, 64, 12, 28, 25 sequentially into an empty AVL tree and draw the tree after every single or double rotation.',
      'c) Prove why an AVL tree of height h has at least F(h+3) - 1 nodes.'
    ]
  },
  {
    heading: 'Question 2 (20 Marks)',
    body: [
      'a) Trace Dijkstra shortest-path algorithm starting from vertex A on the weighted directed graph provided in Figure 1.',
      'b) Explain why Dijkstra fails when negative edge weights exist, and name an algorithm that handles negative cycles safely.',
      'c) Compare adjacency list and adjacency matrix representations for sparse university road graphs.'
    ]
  }
];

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
  watermarkOwner,
  watermarkEmail,
  offlineDaysLeft = 58
}: WatermarkedPdfReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(SAMPLE_PAGES.length);
  const [pageNumber, setPageNumber] = useState<number>(1);
  const [scale, setScale] = useState<number>(1.15);
  const [loading, setLoading] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const activePdfUrl = localBlobUrl ?? pdfUrl ?? null;
  const stampDate = new Date().toISOString().slice(0, 10);
  const watermarkStamp = `${watermarkOwner} · ${watermarkEmail} · ${stampDate}`;

  useEffect(() => {
    return () => {
      if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    };
  }, [localBlobUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mode A: Render real PDF binary via pdfjs-dist + bake live dynamic watermark onto canvas
    if (activePdfUrl) {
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
    }

    // Mode B: Pilot sample past paper rendered onto protected canvas with identical baked watermark
    setNumPages(SAMPLE_PAGES.length);
    const pageContent = SAMPLE_PAGES[(pageNumber - 1) % SAMPLE_PAGES.length]!;
    const baseW = 620 * scale;
    const baseH = 420 * scale;
    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.floor(baseW * dpr);
    canvas.height = Math.floor(baseH * dpr);
    canvas.style.width = '100%';
    canvas.style.maxWidth = `${Math.floor(baseW)}px`;
    canvas.style.height = 'auto';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, baseW, baseH);

    // Subtle paper header
    ctx.fillStyle = '#8E2D3E';
    ctx.font = `700 ${Math.round(11 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(`${courseCode} · ${documentTitle.toUpperCase()}`, 28 * scale, 38 * scale);

    ctx.fillStyle = '#1D1917';
    ctx.font = `700 ${Math.round(16 * scale)}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(pageContent.heading, 28 * scale, 76 * scale);

    ctx.font = `400 ${Math.round(13.5 * scale)}px "Plus Jakarta Sans", sans-serif`;
    let cursorY = 108 * scale;
    const maxLineW = baseW - 56 * scale;

    for (const para of pageContent.body) {
      const words = para.split(' ');
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width > maxLineW && line) {
          ctx.fillText(line, 28 * scale, cursorY);
          cursorY += 22 * scale;
          line = word;
        } else {
          line = candidate;
        }
      }
      if (line) {
        ctx.fillText(line, 28 * scale, cursorY);
        cursorY += 32 * scale;
      }
    }

    drawDiagonalWatermark(ctx, baseW, baseH, watermarkStamp);
  }, [activePdfUrl, courseCode, documentTitle, pageNumber, scale, watermarkStamp]);

  const handleLocalPdfSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (localBlobUrl) URL.revokeObjectURL(localBlobUrl);
    setLocalBlobUrl(URL.createObjectURL(file));
    setPageNumber(1);
  };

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

        <div className="flex flex-wrap items-center gap-2">
          <label className="px-3 py-1.5 rounded-full bg-wineSoft hover:bg-wineSoft/80 text-wineSoftInk text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <FileUp size={13} />
            Load Local PDF
            <input type="file" accept="application/pdf" onChange={handleLocalPdfSelect} className="hidden" />
          </label>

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
      </div>

      <div className="relative rounded-2xl bg-body border border-divider/60 p-3 sm:p-4 overflow-x-auto flex justify-center min-h-[340px] items-center">
        {loading ? (
          <p className="text-xs font-semibold text-slateWarm">Rendering protected page...</p>
        ) : renderError ? (
          <p className="text-xs font-semibold text-wine">{renderError}</p>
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
