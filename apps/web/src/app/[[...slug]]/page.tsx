import type { Metadata } from 'next';
import { WebClientEntry } from '../../components/WebClientEntry';
import { PUBLIC_PAGES, findPublicPage } from '../../lib/publicPages';

interface PageProps {
  params: Promise<{ slug?: string[] }>;
}

// One HTML file per public page. Every other route falls back to index.html on Cloudflare.
export function generateStaticParams() {
  return PUBLIC_PAGES.map((page) => ({ slug: page.path.split('/').filter(Boolean) }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug = [] } = await params;
  const page = findPublicPage(`/${slug.join('/')}`);
  if (!page) return {};
  return {
    title: { absolute: page.title },
    description: page.description,
    alternates: { canonical: page.path },
    openGraph: {
      type: 'website',
      locale: 'en_NG',
      siteName: 'acadhub',
      url: page.path,
      title: page.title,
      description: page.description,
      images: [{ url: '/icon-512.png', width: 512, height: 512, alt: 'acadhub study platform logo' }]
    },
    twitter: { card: 'summary', title: page.title, description: page.description, images: ['/icon-512.png'] }
  };
}

export default function WebCatchAllPage() {
  return <WebClientEntry />;
}
