import { Link } from 'react-router';
import { ScrollReveal } from '../../../components/ScrollReveal';
import { TESTIMONIALS } from '../testimonials';
import { Buddy } from './Buddy';

const NOTES = [
  { start: 'The course that nearly finished me was', color: 'bg-honeySoft', turn: '-rotate-3' },
  { start: 'My pod carried me through', color: 'bg-white', turn: 'rotate-2' },
  { start: 'At 1am I finally understood', color: 'bg-wineSoft', turn: '-rotate-1' }
];

/** Student quotes on sticky notes. Until the first real one arrives, the notes are blanks to fill in. */
export function StudentWall() {
  const hasQuotes = TESTIMONIALS.length > 0;
  return (
    <div className="page">
      <ScrollReveal className="mx-auto max-w-2xl text-center">
        <h2 className="t-title">{hasQuotes ? 'Straight from the pods' : 'This wall is saved for you'}</h2>
        <p className="mt-4 text-lg">
          {hasQuotes
            ? 'What students say after using AcadHub.'
            : 'We are just getting started, so the first notes here will come from our pilot students. Finish one of these and it could be yours.'}
        </p>
      </ScrollReveal>
      <ScrollReveal as="ul" effect="stagger" className="mt-12 grid md:grid-cols-3 gap-8 lg:gap-10">
        {(hasQuotes ? TESTIMONIALS : NOTES).map((item, i) => {
          const note = NOTES[i % NOTES.length]!;
          return (
            <li key={'quote' in item ? item.quote : item.start}>
              <div className={`sticky-note flex min-h-60 flex-col justify-between p-7 ${note.color} ${note.turn}`}>
                {'quote' in item ? (
                  <figure className="flex h-full flex-col justify-between gap-6">
                    <blockquote className="text-lg font-semibold">“{item.quote}”</blockquote>
                    <figcaption className="text-base">
                      <strong className="block">{item.name}</strong>
                      {item.detail}
                    </figcaption>
                  </figure>
                ) : (
                  <>
                    <p className="t-heading">
                      {item.start} <span aria-hidden="true">…</span>
                    </p>
                    <p className="mt-6 border-t-2 border-dotted border-ink/40 pt-3 text-sm font-semibold">Your name here</p>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ScrollReveal>
      <div className="mt-12 flex items-center justify-center gap-4">
        <Buddy kind="paper" mood="happy" className="wobble w-20 aspect-square" />
        <Link to="/faq#message" className="btn btn-primary">
          Write us a note
        </Link>
      </div>
    </div>
  );
}
