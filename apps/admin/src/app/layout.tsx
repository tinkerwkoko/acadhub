import type { Metadata } from 'next';
import '../index.css';

export const metadata: Metadata = {
  title: 'AcadHub Admin — Operations & Product Intelligence',
  description: 'Administrative control centre and product intelligence portal for AcadHub.',
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-[#FAF7F2] text-[#1C1917] antialiased">{children}</body>
    </html>
  );
}
