import { AdminClientEntry } from '../../components/AdminClientEntry';

export function generateStaticParams() {
  return [{ slug: [] }];
}

export default function AdminCatchAllPage() {
  return <AdminClientEntry />;
}
