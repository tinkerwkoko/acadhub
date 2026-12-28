/** The public website pages: one list for page titles, static export, and the sitemap. */
export interface PublicPage {
  path: string;
  title: string;
  description: string;
  priority: number;
  changeFrequency: 'weekly' | 'monthly';
}

export const SITE_URL = 'https://acadhub.study';
export const DEFAULT_TITLE = 'acadhub | Your exact courses, minus the wahala';
export const DEFAULT_DESCRIPTION =
  'Past questions, notes and quizzes for your school, department and level, plus up to four coursemates taking the same course.';

export const PUBLIC_PAGES: readonly PublicPage[] = [
  { path: '/', title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, priority: 1, changeFrequency: 'weekly' },
  {
    path: '/courses',
    title: 'Courses | acadhub',
    description: 'Find your course, then log in for its topic checklist, past papers and practice quizzes.',
    priority: 0.9,
    changeFrequency: 'weekly'
  },
  {
    path: '/pods-matching',
    title: 'Pods and matching | acadhub',
    description: 'Join a Course Pod of up to five students taking the same course, or pair up with one study partner.',
    priority: 0.9,
    changeFrequency: 'weekly'
  },
  {
    path: '/how-it-works',
    title: 'How it works | acadhub',
    description: 'What your first night on acadhub could look like, from signing up to reading.',
    priority: 0.8,
    changeFrequency: 'monthly'
  },
  {
    path: '/pricing',
    title: 'Pricing | acadhub',
    description: 'Everything is free during the pilot. After that the core stays free, and Student Plus is optional.',
    priority: 0.8,
    changeFrequency: 'monthly'
  },
  {
    path: '/about',
    title: 'About | acadhub',
    description:
      'A study app for Nigerian university students that keeps the past questions, notes, quizzes and coursemates for each course in one place.',
    priority: 0.7,
    changeFrequency: 'monthly'
  },
  {
    path: '/faq',
    title: 'Questions and contact | acadhub',
    description: 'Answers to common questions about acadhub, and a form to send us your own.',
    priority: 0.7,
    changeFrequency: 'monthly'
  },
  {
    path: '/privacy',
    title: 'Privacy | acadhub',
    description: 'What acadhub collects, why, and what you can do about it.',
    priority: 0.4,
    changeFrequency: 'monthly'
  },
  {
    path: '/terms',
    title: 'Terms | acadhub',
    description: 'The terms for using acadhub.',
    priority: 0.4,
    changeFrequency: 'monthly'
  }
];

export function findPublicPage(pathname: string): PublicPage | undefined {
  const path = pathname.replace(/\/+$/, '') || '/';
  return PUBLIC_PAGES.find((page) => page.path === path);
}

/** Signed-in, auth and unknown routes keep the site title. */
export function titleForPath(pathname: string): string {
  return findPublicPage(pathname)?.title ?? DEFAULT_TITLE;
}
