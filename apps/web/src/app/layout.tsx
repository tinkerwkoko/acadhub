import type { Metadata, Viewport } from 'next';
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_URL } from '../lib/publicPages';
import '../styles/tokens.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: DEFAULT_TITLE,
  description: DEFAULT_DESCRIPTION,
  applicationName: 'acadhub',
  keywords: [
    'acadhub',
    'university study platform',
    'past papers',
    'Course Pods',
    'study partner matching',
    'practice quizzes',
    'offline reading',
    'LASU Computer Science',
    'Nigerian university students'
  ],
  authors: [{ name: 'acadhub' }],
  creator: 'acadhub',
  publisher: 'acadhub',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-snippet': -1,
      'max-image-preview': 'large',
      'max-video-preview': -1
    }
  },
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icon-512.png', sizes: '512x512', type: 'image/png' }
    ],
    apple: '/apple-touch-icon.png'
  }
};

export const viewport: Viewport = {
  themeColor: '#8E2D3E',
  width: 'device-width',
  initialScale: 1
};

const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      name: 'acadhub',
      url: SITE_URL,
      logo: `${SITE_URL}/icon-512.png`,
      founder: {
        '@type': 'Person',
        '@id': 'https://kosiso.site/#person',
        name: 'Kosiso Amamchukwu',
        url: 'https://kosiso.site/'
      },
      description:
        'A quiet, course-organised academic workspace for university students featuring offline reading, practice quizzes, Course Pods, and study partner matching.'
    },
    {
      '@type': 'WebSite',
      name: 'acadhub',
      url: SITE_URL,
      description:
        'Organised course materials, syllabus-grounded practice quizzes, Course Pods, and study timers for university students.'
    },
    {
      '@type': 'SoftwareApplication',
      name: 'acadhub',
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'Web, Android, iOS (PWA)',
      url: SITE_URL,
      description:
        'Installable student study workspace with offline reading, protected Course Bank materials, Course Pods, study timers, and 1-to-1 partner matching.'
    },
    {
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'What is acadhub?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'acadhub is a course-organised study platform for university students that brings together past papers, lecture handouts, syllabus-grounded practice quizzes, five-person Course Pods, 1-to-1 study partner matching, and study timers in one offline-capable web app.'
          }
        },
        {
          '@type': 'Question',
          name: 'Does acadhub work offline?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Yes. acadhub is an installable Progressive Web App (PWA) so students can save supported course materials and read them offline on low-bandwidth campus connections.'
          }
        },
        {
          '@type': 'Question',
          name: 'What is a Course Pod on acadhub?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'A Course Pod is a focused, small study group (up to five students) linked to a specific enrolled course where members share notes, links, files, and quiet check-ins.'
          }
        },
        {
          '@type': 'Question',
          name: 'How does acadhub protect student privacy and materials?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Private notes and messages stay strictly isolated per student or pod, original PDF downloads are restricted to material owners, and full-time and part-time study cohorts remain separated.'
          }
        }
      ]
    }
  ]
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
      </head>
      <body className="bg-body text-ink antialiased">{children}</body>
    </html>
  );
}
