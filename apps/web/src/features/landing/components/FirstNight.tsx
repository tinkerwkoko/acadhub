import { useState } from 'react';
import { Check, FileText, NotebookText } from 'lucide-react';
import { ScrollReveal } from '../../../components/ScrollReveal';
import { LifeHappens } from './LifeHappens';
import { TierSlider } from './TierSlider';

const COURSES = [
  {
    code: 'CSC 301',
    title: 'Data Structures & Algorithms',
    files: ['Second semester exam', 'Linked lists'],
    ask: 'Which one is last in, first out?',
    options: ['Queue', 'Stack', 'Tree'],
    right: 1,
    why: 'Like plates in a pile. The last one down is the first one up.'
  },
  {
    code: 'CSC 305',
    title: 'Operating Systems',
    files: ['First semester exam', 'Process scheduling'],
    ask: 'Two programs each wait for the other, forever. What is that?',
    options: ['Paging', 'A context switch', 'Deadlock'],
    right: 2,
    why: 'Neither lets go, so nobody moves. Like Lagos traffic at a junction.'
  },
  {
    code: 'CSC 311',
    title: 'Design & Analysis of Algorithms',
    files: ['Second semester exam', 'Greedy algorithms'],
    ask: 'Binary search needs a list that is...',
    options: ['Sorted', 'Short', 'Full of numbers'],
    right: 0,
    why: 'It throws half away each time, so the order has to be right.'
  }
];

const SEATS = [0, 1, 2, 3, 4];

/** One stop on the line: the time, what happens, and something to try. */
function Stop({ time, title, copy, children }: { time: string; title: string; copy: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="night-stop">
      <span aria-hidden="true" className="night-dot" />
      <ScrollReveal className="night-row">
        <div>
          <p className="night-time">{time}</p>
          <h2 className="t-title">{title}</h2>
          <div className="mt-3 max-w-[42ch] space-y-3 text-lg leading-relaxed text-slateWarm">{copy}</div>
        </div>
        <div>{children}</div>
      </ScrollReveal>
    </li>
  );
}

function Example({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[28px] bg-oat p-5 sm:p-6">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 className="t-subheading">{title}</h3>
        <p className="text-sm text-slateWarm">Example</p>
      </div>
      {children}
    </div>
  );
}

/**
 * A first night on AcadHub as a line down the page, with something to try at every stop.
 * The course picked first is the one used after it. An example, and nothing is stored.
 */
export function FirstNight() {
  const [pick, setPick] = useState<number | null>(null);
  const [saved, setSaved] = useState<number[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [seated, setSeated] = useState(false);
  const course = COURSES[pick ?? 0]!;

  const choose = (i: number) => {
    setPick(i);
    setSaved([]);
    setChoice(null);
    setSeated(false);
  };

  return (
    <ol className="night">
      <Stop time="9:00 pm" title="Pick your courses" copy={<p>Choose your level and track, then add what you are offering. Go on, tap one.</p>}>
        <Example title="Your courses">
          <ul className="space-y-2.5">
      {COURSES.map((c, i) => (
        <li key={c.code}>
          <button type="button" aria-pressed={pick === i} onClick={() => choose(i)} className="try-row">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-wine">{c.code}</span>
              <span className="block font-semibold">{c.title}</span>
            </span>
            <span className="try-tick">{pick === i ? <Check size={16} strokeWidth={3} aria-hidden="true" className="pop-in" /> : null}</span>
          </button>
        </li>
      ))}
    </ul>
        </Example>
      </Stop>
      <Stop
        time="9:05 pm"
        title="Open the materials"
        copy={<p>Past questions and notes sit under their course code. Save one and it opens without data for 60 days.</p>}
      >
        <Example title={course.code}>
          <ul className="space-y-2.5">
      {course.files.map((file, i) => {
        const on = saved.includes(i);
        const Icon = i === 0 ? FileText : NotebookText;
        return (
          <li key={file} className="flex items-center gap-3 rounded-2xl bg-white p-4">
            <Icon size={22} aria-hidden="true" className="shrink-0 text-wine" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{file}</span>
              <span className="block text-sm text-slateWarm">{on ? 'Opens without data' : i === 0 ? 'Past question' : 'Lecture note'}</span>
            </span>
            <button
              type="button"
              aria-pressed={on}
              aria-label={`Save ${file} offline`}
              onClick={() => setSaved(on ? saved.filter((n) => n !== i) : [...saved, i])}
              className={`min-h-11 shrink-0 rounded-full px-4 text-sm font-semibold cursor-pointer transition-colors ${on ? 'bg-wine text-white' : 'bg-oat hover:bg-oatDeep'}`}
            >
              {on ? 'Saved' : 'Save'}
            </button>
          </li>
        );
      })}
    </ul>
        </Example>
      </Stop>
      <Stop time="9:40 pm" title="Test yourself" copy={<p>Take a quiz on the topic. The answers and the reasons unlock when you submit.</p>}>
        <Example title={`${course.code} quiz`}>
          <div>
      <p className="text-lg font-semibold leading-snug">{course.ask}</p>
      <ul className="mt-4 space-y-2">
        {course.options.map((option, i) => (
          <li key={option}>
            <button
              type="button"
              disabled={choice !== null}
              onClick={() => setChoice(i)}
              className="try-row !min-h-12 !py-2.5"
              data-mark={choice === null ? undefined : i === course.right ? 'right' : i === choice ? 'wrong' : undefined}
            >
              <span className="flex-1 font-semibold">{option}</span>
              {choice !== null && i === course.right ? <Check size={18} strokeWidth={3} aria-hidden="true" className="pop-in" /> : null}
            </button>
          </li>
        ))}
      </ul>
      <p role="status" className="mt-4 min-h-[52px] text-base">
        {choice === null ? (
          <span className="text-slateWarm">Pick one. Nobody is watching.</span>
        ) : (
          <>
            <strong className="font-semibold">{choice === course.right ? 'Correct. ' : 'Not this time. '}</strong>
            {course.why}
          </>
        )}
      </p>
    </div>
        </Example>
      </Stop>
      <Stop
        time="10:10 pm"
        title="Life happens"
        copy={<p>Quizzes save as you go. Leave in the middle, come back later, and finish what you started.</p>}
      >
        <LifeHappens code={course.code} />
      </Stop>
      <Stop
        time="10:30 pm"
        title="Find your people"
        copy={<p>Join a pod for the same course, or pair up with one coursemate. Take the empty seat.</p>}
      >
        <Example title={`${course.code} pod`}>
          <div className="text-center">
      <div className="flex justify-center gap-2 sm:gap-3">
        {SEATS.map((i) =>
          i < 4 ? (
            <span key={i} aria-hidden="true" className={`size-11 rounded-full sm:size-14 ${['bg-oxblood', 'bg-wineMuted', 'bg-white', 'bg-wineSoft'][i]}`} />
          ) : (
            <button
              key={i}
              type="button"
              aria-pressed={seated}
              aria-label="Take the empty seat"
              onClick={() => setSeated(!seated)}
              className={`grid size-11 place-items-center rounded-full text-sm font-semibold cursor-pointer transition-colors sm:size-14 ${
                seated ? 'bg-wine text-white' : 'border-2 border-dashed border-wine bg-white text-wine hover:bg-wineSoft'
              }`}
            >
              {seated ? <span className="pop-in">You</span> : 'Sit'}
            </button>
          )
        )}
      </div>
      <p role="status" className="mt-6 text-lg font-semibold">
        {seated ? 'Full pod. Ask your first question.' : 'One seat left'}
      </p>
      <p className="mt-1 text-slateWarm">{seated ? 'Type it, or send a voice note.' : 'Pods stop at five, so everyone gets heard.'}</p>
    </div>
        </Example>
      </Stop>
      <Stop
        time="Four weeks later"
        title="Showing up is the whole score"
        copy={
          <>
            <p>Put the timer on and read. Twenty minutes, and that day is in the bag. Eight days makes you Silver, twelve makes you Gold.</p>
            <p>Just joined? Take two weeks to settle in first. And relax, your CGPA is not invited.</p>
          </>
        }
      >
        <TierSlider />
      </Stop>
    </ol>
  );
}
