import { ArrowLeft, ArrowRight } from 'lucide-react';
import { pageWindow } from './pagination';

/** Page buttons for a course list. Shows nothing when everything fits on one page. */
export function Pager({ current, pages, onGo }: { current: number; pages: number; onGo: (page: number) => void }) {
  if (pages < 2) return null;
  return (
    <nav aria-label="Course pages" className="mt-8 flex flex-wrap items-center justify-center gap-2">
      <button type="button" aria-label="Previous page" disabled={current === 1} onClick={() => onGo(current - 1)} className="pager">
        <ArrowLeft size={18} aria-hidden="true" />
      </button>
      {pageWindow(current, pages).map((p, i) =>
        p === 'gap' ? (
          <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-slateWarm">
            …
          </span>
        ) : (
          <button
            key={p}
            type="button"
            aria-label={`Page ${p}`}
            aria-current={p === current ? 'page' : undefined}
            onClick={() => onGo(p)}
            className="pager"
          >
            {p}
          </button>
        )
      )}
      <button type="button" aria-label="Next page" disabled={current === pages} onClick={() => onGo(current + 1)} className="pager">
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
}
