import type { Metadata, Viewport } from 'next';
import '../styles/tokens.css';

export const metadata: Metadata = {
  title: 'acadhub: Study Platform for University Students',
  description:
    'Organised past papers, syllabus quizzes, five-person Course Pods, and Flip study timers built for university students.',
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-body text-ink antialiased">{children}</body>
    </html>
  );
}
