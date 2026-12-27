import { useState } from 'react';
import { FileText, NotebookText, Paperclip } from 'lucide-react';

const KINDS = {
  past: { label: 'Past questions', one: 'Past question', icon: FileText },
  note: { label: 'Lecture notes', one: 'Lecture note', icon: NotebookText },
  handout: { label: 'Handouts', one: 'Handout', icon: Paperclip }
} as const;
type Kind = keyof typeof KINDS;

const SHELF: { code: string; title: string; topic: string; kind: Kind }[] = [
  { code: 'CSC 301', title: 'Second semester exam', topic: 'Trees and hashing', kind: 'past' },
  { code: 'CSC 305', title: 'Process scheduling', topic: 'Week 2', kind: 'note' },
  { code: 'CSC 311', title: 'Greedy algorithms worksheet', topic: 'Week 3', kind: 'handout' },
  { code: 'CSC 305', title: 'First semester exam', topic: 'Memory management', kind: 'past' },
  { code: 'CSC 301', title: 'Linked lists', topic: 'Week 1', kind: 'note' },
  { code: 'CSC 309', title: 'Drawing data flow diagrams', topic: 'Week 2', kind: 'handout' }
];

/** An example of a student's shelf that visitors can filter. The entries are samples and say so. */
export function MaterialsShelf() {
  const [kind, setKind] = useState<Kind | null>(null);
  const shown = SHELF.filter((m) => !kind || m.kind === kind);
  return (
    <div className="rounded-[28px] bg-white p-5 sm:p-8 shadow-[var(--shadow-card)]">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="t-subheading">All your courses</h3>
        <p className="text-sm text-slateWarm">Example shelf</p>
      </div>
      <div role="group" aria-label="Show" className="mt-4 flex flex-wrap gap-2">
        {([null, 'past', 'note', 'handout'] as const).map((k) => (
          <button
            key={k ?? 'all'}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`min-h-11 rounded-full px-4 text-sm font-semibold cursor-pointer transition-colors ${kind === k ? 'bg-wine text-white' : 'bg-oat text-slateWarm hover:text-ink'}`}
          >
            {k ? KINDS[k].label : 'Everything'}
          </button>
        ))}
      </div>
      <ul key={kind ?? 'all'} className="step-enter mt-4 divide-y divide-divider sm:min-h-[414px]">
        {shown.map((m) => {
          const { icon: Icon, one } = KINDS[m.kind];
          return (
            <li key={m.code + m.title} className="flex items-center gap-4 py-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-wineSoft text-wine">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold">{m.title}</span>
                <span className="block text-sm text-slateWarm">
                  {one} · {m.topic}
                </span>
              </span>
              <span className="shrink-0 font-mono text-sm font-bold text-wine">{m.code}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
