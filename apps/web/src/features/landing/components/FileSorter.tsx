import { useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';

const SHELVES = ['CSC 301', 'CSC 305', 'CSC 311'];

/** What each file is called in the group chat, what it really is, and where it lands in the mess (percent of the stage). */
const FILES = [
  { mess: 'scan0047.jpg', is: 'Past question', x: 3, y: 17, tilt: -9 },
  { mess: 'slides (1).pptx', is: 'Lecture note', x: 50, y: 31, tilt: 7 },
  { mess: 'FINAL final.pdf', is: 'Past question', x: 48, y: 4, tilt: 5 },
  { mess: '305 blurry.jpg', is: 'Handout', x: 9, y: 59, tilt: 8 },
  { mess: 'DOC-0012.pdf', is: 'Lecture note', x: 47, y: 74, tilt: -7 },
  { mess: 'untitled.pdf', is: 'Past question', x: 2, y: 80, tilt: -4 }
];

/** Files from a group chat that sort themselves on to course shelves once, then as often as the button is pressed. */
export function FileSorter() {
  const ref = useRef<HTMLDivElement>(null);
  const [sorted, setSorted] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || touched || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer = 0;
    const watch = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (entry?.isIntersecting) timer = window.setTimeout(() => setSorted(true), 1900);
      },
      { threshold: 0.5 }
    );
    watch.observe(node);
    return () => {
      watch.disconnect();
      window.clearTimeout(timer);
    };
  }, [touched]);

  return (
    <div ref={ref} className="mx-auto w-full max-w-[520px]">
      <p className="sr-only">
        An example: files with names like “FINAL final.pdf” become labelled past questions, lecture notes and handouts, each under
        its course code.
      </p>
      <div aria-hidden="true" data-sorted={sorted} className="sorter">
        <span className="sorter-chat max-sm:hidden left-[2%] top-[42%]">Who has the 305 handout?</span>
        <span className="sorter-chat max-sm:hidden right-[2%] top-[57%]">It is in the group. Scroll up.</span>
        {SHELVES.map((code, i) => (
          <span key={code} className="sorter-shelf" style={{ top: `${i * 33.33}%`, transitionDelay: `${i * 90}ms` }}>
            {code}
          </span>
        ))}
        {FILES.map((file, i) => (
          <span
            key={file.mess}
            className="sorter-file"
            style={
              {
                left: `${sorted ? (i % 2 ? 51 : 4) : file.x}%`,
                top: `${sorted ? Math.floor(i / 2) * 33.33 + 12.5 : file.y}%`,
                rotate: sorted ? '0deg' : `${file.tilt}deg`,
                transitionDelay: `${i * 70}ms`
              } as React.CSSProperties
            }
          >
            <FileText size={20} className="hidden shrink-0 text-wine sm:block" />
            <span key={String(sorted)} className="pop-in truncate">
              {sorted ? file.is : file.mess}
            </span>
          </span>
        ))}
      </div>
      <p className="mt-5 text-center">
        <button
          type="button"
          onClick={() => {
            setTouched(true);
            setSorted(!sorted);
          }}
          className="btn btn-quiet"
        >
          {sorted ? 'Mess it up again' : 'Sort it out'}
        </button>
      </p>
    </div>
  );
}
