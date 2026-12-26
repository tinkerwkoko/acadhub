import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  computeReadingPercent,
  loadMaterialReadingState,
  saveMaterialReadingProgress,
  toggleMaterialPageBookmark,
  type MaterialReadingBookmark
} from '../lib/readingProgressStore';
import { trackAnalyticsEvent } from '../lib/analyticsClient';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfOutlineItem {
  title: string;
  pageNumber: number;
  depth: number;
}

interface WatermarkedPdfReaderProps {
  courseCode: string;
  documentTitle: string;
  materialId?: string | null;
  userId?: string | null;
  pdfUrl?: string | null;
  pdfBlob?: Blob | null;
  watermarkOwner: string;
  watermarkEmail: string;
  offlineDaysLeft?: number;
  fullScreen?: boolean;
  onProgressChange?: (progress: { page: number; totalPages: number; percent: number }) => void;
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

async function resolveOutlineItems(
  pdf: pdfjsLib.PDFDocumentProxy,
  nodes: Array<{ title: string; dest: string | unknown[] | null; items?: unknown[] }>,
  depth = 0
): Promise<PdfOutlineItem[]> {
  const out: PdfOutlineItem[] = [];
  for (const node of nodes) {
    let resolvedPage: number | null = null;
    try {
      let dest = node.dest;
      if (typeof dest === 'string') {
        dest = await pdf.getDestination(dest);
      }
      if (Array.isArray(dest) && dest[0]) {
        const ref = dest[0] as Parameters<pdfjsLib.PDFDocumentProxy['getPageIndex']>[0];
        const idx = await pdf.getPageIndex(ref);
        if (Number.isInteger(idx) && idx >= 0) {
          resolvedPage = idx + 1;
        }
      }
    } catch {
      resolvedPage = null;
    }

    if (resolvedPage !== null && node.title?.trim()) {
      out.push({
        title: node.title.trim(),
        pageNumber: resolvedPage,
        depth: Math.min(depth, 2)
      });
    }

    if (Array.isArray(node.items) && node.items.length > 0 && depth < 2) {
      const children = await resolveOutlineItems(
        pdf,
        node.items as Array<{ title: string; dest: string | unknown[] | null; items?: unknown[] }>,
        depth + 1
      );
      out.push(...children);
    }
  }
  return out;
}

export function WatermarkedPdfReader({
  courseCode,
  documentTitle,
  materialId,
  userId,
  pdfUrl,
  pdfBlob,
  watermarkOwner,
  watermarkEmail,
  offlineDaysLeft = 60,
  fullScreen = false,
  onProgressChange
}: WatermarkedPdfReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);

  const [blobObjectUrl, setBlobObjectUrl] = useState<string | null>(null);
  const [numPages, setNumPages] = useState<number>(1);
  const [pageNumber, setPageNumber] = useState<number>(() => {
    const saved = loadMaterialReadingState(userId, materialId);
    return saved?.lastPage ?? 1;
  });
  const [pageInput, setPageInput] = useState<string>(() => {
    const saved = loadMaterialReadingState(userId, materialId);
    return String(saved?.lastPage ?? 1);
  });
  const [zoomMode, setZoomMode] = useState<'fit' | 'manual'>('fit');
  const [scale, setScale] = useState<number>(1.2);
  const [containerWidth, setContainerWidth] = useState<number>(820);
  const [loading, setLoading] = useState<boolean>(false);
  const [renderError, setRenderError] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [drawerTab, setDrawerTab] = useState<'contents' | 'bookmarks'>('contents');
  const [outline, setOutline] = useState<PdfOutlineItem[]>([]);
  const [bookmarks, setBookmarks] = useState<MaterialReadingBookmark[]>(() => {
    const saved = loadMaterialReadingState(userId, materialId);
    return saved?.bookmarks ?? [];
  });
  const [resumedFromPage, setResumedFromPage] = useState<number | null>(() => {
    const saved = loadMaterialReadingState(userId, materialId);
    return saved && saved.lastPage > 1 ? saved.lastPage : null;
  });
  const firedMilestonesRef = useRef<Set<number>>(new Set());
  const readingStartedSentRef = useRef<boolean>(false);

  // Restore user-scoped reading state whenever materialId changes
  useEffect(() => {
    const saved = loadMaterialReadingState(userId, materialId);
    const startPage = saved?.lastPage ?? 1;
    setPageNumber(startPage);
    setPageInput(String(startPage));
    setBookmarks(saved?.bookmarks ?? []);
    const resumed = saved && saved.lastPage > 1 ? saved.lastPage : null;
    setResumedFromPage(resumed);
    firedMilestonesRef.current = new Set();
    readingStartedSentRef.current = false;
    if (resumed && materialId) {
      trackAnalyticsEvent('material_position_resumed', {
        courseCode,
        resumedPage: resumed
      });
    }
  }, [userId, materialId, courseCode]);

  // Emit meaningful reading milestones (25/50/75/100%) once per session — never per page render
  useEffect(() => {
    if (!materialId || numPages <= 0) return;
    if (!readingStartedSentRef.current) {
      readingStartedSentRef.current = true;
      trackAnalyticsEvent('material_reading_started', {
        courseCode,
        totalPages: numPages,
        isOffline: Boolean(pdfBlob)
      });
    }
    const pct = computeReadingPercent(pageNumber, numPages);
    for (const milestone of [25, 50, 75, 100]) {
      if (pct >= milestone && !firedMilestonesRef.current.has(milestone)) {
        firedMilestonesRef.current.add(milestone);
        trackAnalyticsEvent('material_reading_milestone', {
          courseCode,
          milestonePct: milestone,
          totalPages: numPages
        });
        if (milestone === 100) {
          trackAnalyticsEvent('material_reading_completed', {
            courseCode,
            totalPages: numPages
          });
        }
      }
    }
  }, [materialId, courseCode, pageNumber, numPages, pdfBlob]);

  useEffect(() => {
    if (!pdfBlob) {
      setBlobObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(pdfBlob);
    setBlobObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [pdfBlob]);

  // Measure reading stage width for comfortable book-page fit on desktop & mobile (320px/375px+)
  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width && width > 180) {
        setContainerWidth(Math.floor(width));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [pdfBlob, pdfUrl]);

  const activePdfUrl = blobObjectUrl ?? pdfUrl ?? null;
  const stampDate = new Date().toISOString().slice(0, 10);
  const watermarkStamp = `${watermarkOwner} · ${watermarkEmail} · ${stampDate}`;

  // Load PDF document & embedded outline once per document URL
  useEffect(() => {
    if (!activePdfUrl) {
      pdfDocRef.current = null;
      setOutline([]);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setRenderError(null);

    const loadingTask = pdfjsLib.getDocument({ url: activePdfUrl });
    void loadingTask.promise
      .then(async (pdf) => {
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        pdfDocRef.current = pdf;
        setNumPages(pdf.numPages);
        setPageNumber((prev) => {
          const clamped = Math.max(1, Math.min(pdf.numPages, prev));
          setPageInput(String(clamped));
          return clamped;
        });

        try {
          const rawOutline = await pdf.getOutline();
          if (!cancelled && Array.isArray(rawOutline) && rawOutline.length > 0) {
            const parsedOutline = await resolveOutlineItems(
              pdf,
              rawOutline as Array<{ title: string; dest: string | unknown[] | null; items?: unknown[] }>
            );
            if (!cancelled) {
              setOutline(parsedOutline);
            }
          } else if (!cancelled) {
            setOutline([]);
          }
        } catch {
          if (!cancelled) setOutline([]);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to open protected PDF document');
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      pdfDocRef.current = null;
      void loadingTask.destroy();
    };
  }, [activePdfUrl]);

  // Render active page at comfortable book width with live baked-in student watermark
  useEffect(() => {
    const pdf = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!pdf || !canvas || !activePdfUrl) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    setLoading(true);
    setRenderError(null);

    (async () => {
      try {
        const safePage = Math.max(1, Math.min(pdf.numPages, pageNumber));
        const page = await pdf.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        // Comfortable book page width: up to 840px on desktop, full readable width on mobile
        const maxBookWidth = Math.max(240, Math.min(containerWidth - 24, fullScreen ? 860 : 760));
        const effectiveScale =
          zoomMode === 'fit'
            ? Math.max(0.55, Math.min(1.85, maxBookWidth / baseViewport.width))
            : scale;

        const viewport = page.getViewport({ scale: effectiveScale });
        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        await page.render({ canvas, canvasContext: ctx, viewport }).promise;
        if (cancelled) return;

        drawDiagonalWatermark(ctx, viewport.width, viewport.height, watermarkStamp);

        // Persist user-scoped reading progress
        const saved = saveMaterialReadingProgress({
          userId,
          materialId,
          page: safePage,
          totalPages: pdf.numPages
        });
        if (saved) {
          onProgressChange?.({
            page: saved.lastPage,
            totalPages: saved.totalPages,
            percent: saved.percentComplete
          });
        }
      } catch (err) {
        if (!cancelled) {
          setRenderError(err instanceof Error ? err.message : 'Unable to render PDF page');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activePdfUrl,
    pageNumber,
    numPages,
    scale,
    zoomMode,
    containerWidth,
    fullScreen,
    watermarkStamp,
    userId,
    materialId,
    onProgressChange
  ]);

  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(1, Math.min(numPages, Math.floor(target)));
      setPageNumber(clamped);
      setPageInput(String(clamped));
      setResumedFromPage(null);
    },
    [numPages]
  );

  // Keyboard page navigation (ArrowLeft / ArrowRight when not typing in an input)
  useEffect(() => {
    if (!activePdfUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToPage(pageNumber + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToPage(pageNumber - 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activePdfUrl, pageNumber, goToPage]);

  const isCurrentPageBookmarked = bookmarks.some((b) => b.page === pageNumber);
  const progressPercent = computeReadingPercent(pageNumber, numPages);

  const handleToggleBookmark = () => {
    const activeHeading =
      outline.find((item) => item.pageNumber === pageNumber)?.title ?? `Page ${pageNumber}`;
    const updated = toggleMaterialPageBookmark({
      userId,
      materialId,
      page: pageNumber,
      totalPages: numPages,
      label: activeHeading
    });
    if (updated) {
      setBookmarks(updated.bookmarks);
    } else {
      // In-memory fallback if userId/materialId is omitted
      setBookmarks((prev) =>
        prev.some((b) => b.page === pageNumber)
          ? prev.filter((b) => b.page !== pageNumber)
          : [
              ...prev,
              { page: pageNumber, label: activeHeading, createdAt: new Date().toISOString() }
            ].sort((a, b) => a.page - b.page)
      );
    }
  };

  if (!activePdfUrl) {
    return (
      <div className="card-float p-6 sm:p-8 text-center space-y-2.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-semibold">
          <ShieldCheck size={13} />
          Protected Study-Book Reader
        </div>
        <h3 className="font-serif text-lg font-semibold text-ink">
          No verified PDF material selected yet
        </h3>
        <p className="text-xs text-slateWarm max-w-md mx-auto leading-relaxed">
          Published past papers and handouts for {courseCode} will open here with live student watermarking, persistent reading progress, and bookmarks.
        </p>
      </div>
    );
  }

  return (
    <div
      className="card-float p-3 sm:p-5 space-y-3 select-none"
      data-testid="book-pdf-reader"
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Top Reading Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-divider/60">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen((prev) => !prev)}
              aria-expanded={drawerOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                drawerOpen ? 'bg-wine text-white' : 'bg-oat hover:bg-divider text-ink'
              }`}
            >
              <List size={13} aria-hidden="true" />
              <span>
                Contents &amp; Bookmarks
                {bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={handleToggleBookmark}
              aria-pressed={isCurrentPageBookmarked}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                isCurrentPageBookmarked
                  ? 'bg-wineSoft text-wineSoftInk border border-wine/30'
                  : 'bg-white border border-divider/80 hover:bg-oatSoft text-ink'
              }`}
            >
              {isCurrentPageBookmarked ? (
                <BookmarkCheck size={13} aria-hidden="true" />
              ) : (
                <Bookmark size={13} aria-hidden="true" />
              )}
              <span>{isCurrentPageBookmarked ? 'Page Bookmarked' : 'Bookmark Page'}</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-slateWarm mt-1.5">
            <ShieldCheck size={12} className="text-wine shrink-0" />
            <span className="truncate">
              {courseCode} · {documentTitle}
            </span>
            {resumedFromPage ? (
              <span className="px-2 py-0.5 rounded-full bg-wineSoft/80 text-wineSoftInk font-semibold">
                Resumed at Page {resumedFromPage}
              </span>
            ) : null}
          </div>
        </div>

        {/* Zoom & Fit Controls */}
        <div className="inline-flex items-center gap-1 bg-oat px-2 py-1 rounded-full text-xs font-semibold text-ink shrink-0">
          <button
            type="button"
            onClick={() => setZoomMode('fit')}
            className={`px-2 py-0.5 rounded-full text-[11px] cursor-pointer ${
              zoomMode === 'fit' ? 'bg-wine text-white' : 'hover:text-wine'
            }`}
          >
            Fit Page
          </button>
          <button
            type="button"
            onClick={() => {
              setZoomMode('manual');
              setScale((s) => Math.max(0.7, +(s - 0.15).toFixed(2)));
            }}
            aria-label="Zoom out"
            className="p-1 hover:text-wine cursor-pointer"
          >
            <ZoomOut size={14} />
          </button>
          <span className="font-mono px-1 text-[11px]">
            {zoomMode === 'fit' ? 'Fit' : `${Math.round(scale * 100)}%`}
          </span>
          <button
            type="button"
            onClick={() => {
              setZoomMode('manual');
              setScale((s) => Math.min(2.2, +(s + 0.15).toFixed(2)));
            }}
            aria-label="Zoom in"
            className="p-1 hover:text-wine cursor-pointer"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>

      {/* Reading Progress Strip */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] text-stoneWarm">
          <span className="inline-flex items-center gap-1 font-medium text-ink">
            <BookOpen size={12} className="text-wine" aria-hidden="true" />
            <span>
              Page {pageNumber} of {numPages}
            </span>
          </span>
          <span className="font-mono font-semibold text-wine">{progressPercent}% read</span>
        </div>
        <div className="h-1.5 rounded-full bg-oat overflow-hidden">
          <div
            className="h-full bg-wine rounded-full transition-all motion-reduce:transition-none"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* Main Book Workspace: Optional Contents/Bookmarks Sidebar + Warm Book Desk */}
      <div className="flex flex-col lg:flex-row gap-4 min-h-0">
        {drawerOpen ? (
          <aside
            aria-label="Document contents and bookmarks"
            className="w-full lg:w-64 shrink-0 rounded-2xl bg-body border border-divider/70 p-3.5 space-y-3 max-h-[340px] lg:max-h-[calc(100dvh-260px)] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex bg-oat p-0.5 rounded-full text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setDrawerTab('contents')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${
                    drawerTab === 'contents' ? 'bg-wine text-white' : 'text-slateWarm'
                  }`}
                >
                  Contents ({outline.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('bookmarks')}
                  className={`px-2.5 py-1 rounded-full cursor-pointer ${
                    drawerTab === 'bookmarks' ? 'bg-wine text-white' : 'text-slateWarm'
                  }`}
                >
                  Bookmarks ({bookmarks.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close contents panel"
                className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
              >
                <X size={13} />
              </button>
            </div>

            {drawerTab === 'contents' ? (
              outline.length > 0 ? (
                <ul className="space-y-1 text-xs">
                  {outline.map((item, idx) => (
                    <li key={`${item.pageNumber}-${idx}`}>
                      <button
                        type="button"
                        onClick={() => goToPage(item.pageNumber)}
                        style={{ paddingLeft: `${8 + item.depth * 12}px` }}
                        className={`w-full text-left py-1.5 pr-2 rounded-lg flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          pageNumber === item.pageNumber
                            ? 'bg-wineSoft text-wineSoftInk font-semibold'
                            : 'text-ink hover:bg-oatSoft'
                        }`}
                      >
                        <span className="truncate">{item.title}</span>
                        <span className="font-mono text-[10px] text-stoneWarm shrink-0">
                          p.{item.pageNumber}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slateWarm leading-relaxed py-2">
                  This PDF does not include an embedded Table of Contents. Use{' '}
                  <strong className="text-ink">Bookmark Page</strong> to save key pages for quick
                  jumping.
                </p>
              )
            ) : bookmarks.length > 0 ? (
              <ul className="space-y-1.5 text-xs">
                {bookmarks.map((bm) => (
                  <li
                    key={bm.page}
                    className="p-2 rounded-xl bg-white border border-divider/60 flex items-center justify-between gap-2"
                  >
                    <button
                      type="button"
                      onClick={() => goToPage(bm.page)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="font-semibold text-ink truncate">{bm.label}</p>
                      <p className="text-[10px] font-mono text-wine">Page {bm.page}</p>
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove bookmark on page ${bm.page}`}
                      onClick={() => {
                        const updated = toggleMaterialPageBookmark({
                          userId,
                          materialId,
                          page: bm.page,
                          totalPages: numPages
                        });
                        if (updated) setBookmarks(updated.bookmarks);
                      }}
                      className="p-1 rounded-full hover:bg-oat text-stoneWarm cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slateWarm leading-relaxed py-2">
                No bookmarked pages yet. Click <strong className="text-ink">Bookmark Page</strong>{' '}
                while reading to save your place.
              </p>
            )}
          </aside>
        ) : null}

        {/* Warm Editorial Book-Page Stage */}
        <div
          ref={stageRef}
          className={`flex-1 min-w-0 relative rounded-2xl bg-[#F5EFE6] border border-divider/70 p-2.5 sm:p-5 overflow-auto flex justify-center items-start ${
            fullScreen ? 'min-h-[calc(100dvh-275px)]' : 'min-h-[380px]'
          }`}
        >
          {loading ? (
            <div className="my-auto py-12 text-center space-y-2">
              <div className="w-6 h-6 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
              <p className="text-xs font-semibold text-slateWarm">Rendering page {pageNumber}...</p>
            </div>
          ) : renderError ? (
            <p role="alert" className="my-auto text-xs font-semibold text-wine py-10">
              {renderError}
            </p>
          ) : null}
          <canvas
            ref={canvasRef}
            className={`rounded-lg shadow-md bg-white border border-stoneWarm/15 ${
              loading || renderError ? 'hidden' : 'block'
            }`}
          />
        </div>
      </div>

      {/* Bottom Book Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-divider/60 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => goToPage(pageNumber - 1)}
            className="px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider disabled:opacity-40 font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <ChevronLeft size={14} />
            <span>Previous</span>
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = Number.parseInt(pageInput, 10);
              if (Number.isFinite(parsed)) {
                goToPage(parsed);
              } else {
                setPageInput(String(pageNumber));
              }
            }}
            className="inline-flex items-center gap-1.5"
          >
            <label htmlFor="pdf-jump-page" className="sr-only">
              Jump to page number
            </label>
            <input
              id="pdf-jump-page"
              type="number"
              min={1}
              max={numPages}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = Number.parseInt(pageInput, 10);
                if (Number.isFinite(parsed)) goToPage(parsed);
                else setPageInput(String(pageNumber));
              }}
              className="w-14 px-2 py-1 rounded-lg bg-body border border-divider text-center font-mono text-xs text-ink"
            />
            <span className="font-mono text-slateWarm">/ {numPages}</span>
          </form>

          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => goToPage(pageNumber + 1)}
            className="px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider disabled:opacity-40 font-semibold text-ink inline-flex items-center gap-1 cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <span className="font-mono text-[11px] text-stoneWarm">
          Watermarked for {watermarkOwner} · Offline copy valid {offlineDaysLeft}d
        </span>
      </div>
    </div>
  );
}
