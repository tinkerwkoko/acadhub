import { useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Segments } from './Segments';

type Topic = 'start' | 'read' | 'people' | 'money';

interface Question {
  q: string;
  a: string;
  link?: { to: string; label: string };
}

const TOPICS: { value: Topic; label: string }[] = [
  { value: 'start', label: 'Starting' },
  { value: 'read', label: 'Reading' },
  { value: 'people', label: 'People' },
  { value: 'money', label: 'Money' }
];

const QUESTIONS: Record<Topic, Question[]> = {
  start: [
    {
      q: 'Is my school on AcadHub?',
      a: 'If you are in LASU Computer Science, 300 or 400 level, yes. Full-Time and Part-Time. We are starting there to get it right, then moving campus by campus. Not there yet? Tell us your school below.'
    },
    { q: 'Do I need a school email or matric number?', a: 'No. Use Google or any email address you already have.' },
    {
      q: 'Why are Full-Time and Part-Time separate?',
      a: 'The timetables, lecturers and tests are often different. Keeping them apart means you never open the wrong thing the night before a test.'
    },
    {
      q: 'My course list is not out yet. What do I do?',
      a: 'Start anyway. We suggest the courses your level usually takes, and you can change your list when registration opens.',
      link: { to: '/courses', label: 'See the courses' }
    }
  ],
  read: [
    { q: 'Can I read without data?', a: 'Yes. Save a past question or note while you have data, and it opens in the app without data for 60 days.' },
    {
      q: 'Can I download the PDFs to my phone?',
      a: 'No. Course materials stay inside AcadHub, where you can still save them for offline reading. The only files you can download are the ones you uploaded yourself.'
    },
    {
      q: 'What if someone calls me in the middle of a quiz?',
      a: 'Pick up. Your answers save as you go, so you can leave and finish later. The study timer keeps counting until you pause it.'
    },
    {
      q: 'I found a mistake. Who do I tell?',
      a: 'Tap Report on the question, note or course. When three students flag the same quiz question, it is hidden until we have checked it.'
    }
  ],
  people: [
    {
      q: 'What can a study partner see about me?',
      a: 'Before you both accept: your first name and last initial, your department and level, shared courses, study style, best time and Study Tier. Not your number or your email.',
      link: { to: '/pods-matching', label: 'See how matching works' }
    },
    { q: 'What if someone makes me uncomfortable?', a: 'Remove them, block them or report them, right from the chat. They are not told who reported them.' },
    { q: 'Why do pods stop at five?', a: 'Because in a group of fifty, two people read and the rest say “following”.' },
    {
      q: 'What is a Study Tier?',
      a: 'It shows how often you read, not how smart you are. Eight days in four weeks is Silver, twelve is Gold. When the semester ends it waits for you, so a holiday costs you nothing.',
      link: { to: '/how-it-works', label: 'Try the slider' }
    }
  ],
  money: [
    { q: 'Is it really free?', a: 'Yes. Everything is free during the pilot, and you do not need a card to sign up.' },
    {
      q: 'What happens after the pilot?',
      a: 'The core stays free, including offline past questions for three courses. Student Plus will be ₦500 a month for every course.',
      link: { to: '/pricing', label: 'See the receipt' }
    },
    { q: 'Will you charge me without asking?', a: 'No. Plus is something you choose. You will be able to pay for one month, or turn on auto-renew yourself.' },
    {
      q: 'You have my work here. How do I get it taken down?',
      a: 'Send us a message below with the title and a way to reach you. We reply within two working days.'
    }
  ]
};

/** The FAQ as a chat. Every question is in sight; tap one and the reply arrives under it. */
export function AskThread() {
  const [topic, setTopic] = useState<Topic>('start');
  const [open, setOpen] = useState<string[]>(Object.values(QUESTIONS).map((list) => list[0]!.q));

  return (
    <div className="rounded-[28px] bg-oat p-4 sm:p-8">
      <div className="text-center sm:text-left">
        <Segments<Topic> label="Topic" value={topic} onChange={setTopic} options={TOPICS} className="bg-white max-[400px]:[&_button]:px-2.5" />
      </div>
      <ul key={topic} className="mt-6 space-y-3">
        {QUESTIONS[topic].map((item, i) => {
          const on = open.includes(item.q);
          const id = `answer-${topic}-${i}`;
          return (
            <li key={item.q}>
              <h3 className="flex justify-end">
                <button
                  type="button"
                  aria-expanded={on}
                  aria-controls={id}
                  onClick={() => setOpen(on ? open.filter((q) => q !== item.q) : [...open, item.q])}
                  className="ask pop-in"
                  style={{ animationDelay: `${i * 70}ms` }}
                >
                  {item.q}
                </button>
              </h3>
              <div id={id} aria-live="polite">
                {on ? (
                  <div className="reply">
                    <p>{item.a}</p>
                    {item.link ? (
                      <Link to={item.link.to} className="link-arrow mt-1">
                        {item.link.label} <ArrowRight size={18} aria-hidden="true" />
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
