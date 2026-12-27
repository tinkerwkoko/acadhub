import { useState } from 'react';
import { ArrowRight, Check, FileText, NotebookText } from 'lucide-react';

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

const STEPS = [
  { name: 'Pick', title: 'Pick your courses', copy: 'Choose your level and track, then add the courses you are offering. Go on, tap one.' },
  { name: 'Open', title: 'Open the materials', copy: 'Past questions and notes sit under their course code. Save one and it opens without data for 60 days.' },
  { name: 'Practise', title: 'Test yourself', copy: 'Take a quiz on the topic. The answers and the reasons unlock when you submit.' },
  { name: 'Meet', title: 'Find your people', copy: 'Join a pod for the same course, or pair up with one coursemate. Take the empty seat.' }
];

const SEATS = [0, 1, 2, 3, 4];

/** The four steps as something to do. The course picked first is the one used in the other three. An example, and nothing is stored. */
export function FirstNight() {
  const [at, setAt] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [saved, setSaved] = useState<number[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [seated, setSeated] = useState(false);
  const course = COURSES[pick ?? 0]!;
  const step = STEPS[at]!;

  const choose = (i: number) => {
    setPick(i);
    setSaved([]);
    setChoice(null);
    setSeated(false);
  };
  const restart = () => {
    setAt(0);
    setPick(null);
    setSaved([]);
    setChoice(null);
    setSeated(false);
  };

  const screens = [
    <ul key="pick" className="space-y-2.5">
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
    </ul>,
    <ul key="open" className="space-y-2.5">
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
    </ul>,
    <div key="quiz">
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
        {choice === null ? null : (
          <>
            <strong className="font-semibold">{choice === course.right ? 'Correct. ' : 'Not this time. '}</strong>
            {course.why}
          </>
        )}
      </p>
    </div>,
    <div key="meet" className="text-center">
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
  ];

  return (
    <div>
      <ol className="path" style={{ '--at': at } as React.CSSProperties}>
        {STEPS.map((s, i) => (
          <li key={s.name}>
            <button type="button" aria-current={i === at ? 'step' : undefined} data-done={i < at} onClick={() => setAt(i)} className="path-stop">
              <span className="path-dot">{i < at ? <Check size={20} strokeWidth={3} aria-hidden="true" /> : i + 1}</span>
              <span className="path-name">{s.name}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="mt-10 grid items-center gap-x-12 gap-y-7 lg:mt-14 lg:grid-cols-12">
        <div key={at} className="step-enter lg:col-span-5 lg:self-end">
          <h2 className="t-title">{step.title}</h2>
          <p className="t-lead mt-4 max-w-[40ch]">{step.copy}</p>
        </div>
        <div className="rounded-[28px] bg-oat p-5 sm:p-8 lg:col-span-6 lg:col-start-7 lg:row-span-2 lg:row-start-1">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="t-subheading">{at === 0 ? 'Your courses' : course.code}</h3>
            <p className="text-sm text-slateWarm">Example</p>
          </div>
          <div key={at} className="step-enter mt-5 grid min-h-[300px] content-center">
            {screens[at]}
          </div>
        </div>
        <div className="lg:col-span-5 lg:self-start">
          <button type="button" onClick={() => (at === 3 ? restart() : setAt(at + 1))} className={`btn ${at === 3 ? 'btn-quiet' : 'btn-primary'}`}>
            {at === 3 ? 'Start again' : 'Next step'}
            {at === 3 ? null : <ArrowRight size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
}
