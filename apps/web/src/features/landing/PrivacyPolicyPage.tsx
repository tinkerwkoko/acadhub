import { Link } from 'react-router';
import { ACADHUB_CONFIG } from '@acadhub/shared';
import { LegalPage, type LegalSection } from './components/LegalPage';

const email = <a href={`mailto:${ACADHUB_CONFIG.supportEmail}`}>{ACADHUB_CONFIG.supportEmail}</a>;

/** Every statement here must match what the app does. Check the code before changing one. */
const SECTIONS: LegalSection[] = [
  {
    id: 'collect',
    title: 'What we collect',
    short: 'What you tell us, and what you do while you study.',
    body: (
      <ul>
        <li>
          <strong>Your account:</strong> your name, email address, school, department, programme, track (Full-Time or Part-Time), level and
          courses. If you sign in with Google, Google gives us your name and email address.
        </li>
        <li>
          <strong>Your studying:</strong> your study sessions, topic checklist, quiz answers, notes, exam dates and the files you upload.
        </li>
        <li>
          <strong>Your conversations:</strong> the messages, pictures, voice notes and files you send in a Course Pod or to a study
          partner.
        </li>
        <li>
          <strong>Your matching choices:</strong> your study style, your best time, and a contact such as a phone number if you choose to
          add one.
        </li>
        <li>
          <strong>Messages to us:</strong> the name, email address and message you put in the form on our FAQ page.
        </li>
      </ul>
    )
  },
  {
    id: 'others-see',
    title: 'What other students see',
    short: 'Never your email address. Your contact only after you both say yes.',
    body: (
      <>
        <p>Study partner matching is off until you turn it on. When it is on, students you could be matched with see:</p>
        <ul>
          <li>your first name and the first letter of your last name</li>
          <li>your school, department, programme and level</li>
          <li>your shared courses, study style, best time and Study Tier</li>
        </ul>
        <p>
          After you both accept, your partner sees your full name, and your contact if you added one. You can remove or block a partner at
          any time.
        </p>
        <p>In a Course Pod, the other members see your full name, your Study Tier and whatever you post there.</p>
      </>
    )
  },
  {
    id: 'files',
    title: 'Files you save',
    short: `Saved files stay on your device and expire after ${ACADHUB_CONFIG.offlineTtlDays} days.`,
    body: (
      <>
        <p>
          When you save a past paper or handout for offline reading, it is kept in your browser on that device. You can clear saved files
          yourself in Account &amp; Settings.
        </p>
        <p>
          Past papers in the reader carry a watermark with your name, your email address and the date. It is there to stop people sharing
          files that are not theirs to share.
        </p>
      </>
    )
  },
  {
    id: 'usage',
    title: 'How we measure use',
    short: 'We look at how AcadHub is used so we can improve it. No ads, and no ad trackers.',
    body: (
      <>
        <p>
          We record which features are used, such as opening a course or finishing a quiz. If you are signed in, this is linked to your
          account. It never includes what is in your notes or messages. It is on when you join, and you can turn it off in Account &amp;
          Settings.
        </p>
        <p>
          We also count visits to our pages and log technical errors. A visit records the page, the type of device and the site you came
          from, without your name. To do this we keep a random number in your browser.
        </p>
      </>
    )
  },
  {
    id: 'helpers',
    title: 'Who helps us run AcadHub',
    short: 'We never sell your data. A few companies process it so the app can work.',
    body: (
      <ul>
        <li>
          <strong>Supabase:</strong> our database and sign-in
        </li>
        <li>
          <strong>Cloudflare:</strong> our website, and private storage for files
        </li>
        <li>
          <strong>Render:</strong> the server behind the app
        </li>
        <li>
          <strong>Resend:</strong> emails such as verification and password reset
        </li>
        <li>
          <strong>Google:</strong> sign-in, if you choose it, and making notes and quizzes from course topics. We do not send your name or
          your messages for that.
        </li>
        <li>
          <strong>Paystack:</strong> payments, when Student Plus opens
        </li>
      </ul>
    )
  },
  {
    id: 'rights',
    title: 'Your rights',
    short: 'It is your data. See it, correct it, take a copy or delete it.',
    body: (
      <>
        <p>
          The Nigeria Data Protection Act gives you these rights. You can change most of your details, and delete your account, in Account
          &amp; Settings. For a copy of your data, or anything you cannot change yourself, email {email}.
        </p>
        <p>
          Deleting your account is permanent. It removes your profile, study records, notes, messages and any pod you started. A few things stay without a link
          to your account:
        </p>
        <ul>
          <li>course materials you shared that were approved for everyone</li>
          <li>payment, report, usage and security records</li>
          <li>messages you sent us through the FAQ page, which still show the name and email you typed. Ask us and we will remove them.</li>
        </ul>
      </>
    )
  },
  {
    id: 'contact',
    title: 'Ask us',
    short: 'A person reads every message.',
    body: (
      <p>
        Email {email} or <Link to="/faq#message">send us a message</Link>. If this policy changes in a way that matters to you, we will tell
        you before it does.
      </p>
    )
  }
];

export function PrivacyPolicyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      lead="What we know about you, who sees it, and how to take it back."
      updated="Effective December 2026"
      sections={SECTIONS}
      other={{ to: '/terms', label: 'Read the Terms' }}
    />
  );
}
