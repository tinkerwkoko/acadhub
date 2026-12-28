import { WebClientEntry } from '../../components/WebClientEntry';

export function generateStaticParams() {
  return [{ slug: [] }];
}

export default function WebCatchAllPage() {
  return <WebClientEntry />;
}
