import { Link } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { LegalPage, type LegalSection } from './components/LegalPage';

const {
  supportEmail,
  studentPlusPriceNgnMonthly: PRICE,
  freePastQuestionCourseAllowance: FREE_COURSES,
  podMaxMembers: POD_SIZE
} = ACADHUB_CONFIG;

const SECTIONS: LegalSection[] = [
  {
    id: 'account',
    title: 'Your account',
    short: 'AcadHub is for university students. Use your real details and keep your password to yourself.',
    body: (
      <p>
        Give us the right school, programme and track, such as Full-Time or Part-Time, so you get the right courses and pods. You are
        responsible for what happens on your account, so do not share it.
      </p>
    )
  },
  {
    id: 'money',
    title: 'What it costs',
    short: `Free during the pilot. After that the core stays free, and Student Plus is ₦${PRICE} a month if you want it.`,
    body: (
      <>
        <p>
          After the pilot, the core study tools stay free, with offline past questions for {FREE_COURSES} courses each semester. We will not
          move you to a paid plan unless you choose it.
        </p>
        <p>
          Student Plus will be paid through Paystack. You choose to pay for one month at a time or to renew every month, and you can turn off
          renewal at any time in Account &amp; Settings.
        </p>
      </>
    )
  },
  {
    id: 'materials',
    title: 'Course materials',
    short: 'They are for your own reading, inside AcadHub.',
    body: (
      <>
        <p>With past papers, handouts and notes on AcadHub, you may not:</p>
        <ul>
          <li>remove the watermark</li>
          <li>copy files in bulk</li>
          <li>sell them or share them outside AcadHub</li>
        </ul>
        <p>Doing any of these can get your account suspended.</p>
        <p>
          Only upload what you have the right to share. If your own work is here and you want it taken down,{' '}
          <Link to="/faq#message">send us a message</Link>.
        </p>
      </>
    )
  },
  {
    id: 'people',
    title: 'Pods and partners',
    short: 'They are for studying. Treat people well.',
    body: (
      <>
        <p>Course Pods have up to {POD_SIZE} members, and partner chats are between two people. These are not allowed:</p>
        <ul>
          <li>harassment or spam</li>
          <li>pretending to be someone else</li>
          <li>sharing live exam answers, or anything else that helps people cheat in an exam hall</li>
        </ul>
        <p>You can block a partner or report something in the app. We can remove content and suspend accounts that break these rules.</p>
      </>
    )
  },
  {
    id: 'ai',
    title: 'AI notes and quizzes',
    short: 'They help you revise. They do not replace your lecturer.',
    body: (
      <p>
        Notes and quizzes made with AI are based on course materials, and they can still be wrong. When they disagree with your lecturer, go
        with your lecturer. A quiz question that three students flag is hidden until we have checked it.
      </p>
    )
  },
  {
    id: 'questions',
    title: 'Ask us',
    short: 'If anything here is not clear, ask before you agree.',
    body: (
      <p>
        Email <a href={`mailto:${supportEmail}`}>{supportEmail}</a> or <Link to="/faq#message">send us a message</Link>. Our{' '}
        <Link to="/privacy">Privacy Policy</Link> explains what we do with your data.
      </p>
    )
  }
];

export function TermsPage() {
  return (
    <LegalPage
      title="Terms & Conditions"
      lead="The rules for using AcadHub, in words you can read."
      updated="Effective December 2026"
      sections={SECTIONS}
      other={{ to: '/privacy', label: 'Read the Privacy Policy' }}
    />
  );
}
