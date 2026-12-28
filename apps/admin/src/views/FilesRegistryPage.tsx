import { useEffect, useState } from 'react';
import { FolderArchive } from 'lucide-react';
import { adminApi } from '../lib/adminApi';

export function FilesRegistryPage() {
  const [data, setData] = useState<{ courseMaterials: Array<Record<string, unknown>>; contributions: Array<Record<string, unknown>>; podFiles: Array<Record<string, unknown>> } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminApi.listUnifiedFiles().then(setData).finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-[#57534E]">Loading unified content &amp; file registry...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-bold text-[#1C1917] flex items-center gap-2">
          <FolderArchive className="w-6 h-6 text-[#7A1E2C]" />
          Content &amp; File Registry
        </h1>
        <p className="text-sm text-[#57534E]">
          Metadata-only inventory respecting ownership and pod-isolation boundaries. No signed object URLs are exposed here.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Course Materials</p>
          <p className="text-2xl font-bold mt-1">{data?.courseMaterials.length ?? 0}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Quarantined Contributions</p>
          <p className="text-2xl font-bold mt-1">{data?.contributions.length ?? 0}</p>
        </div>
        <div className="admin-card p-4">
          <p className="text-xs uppercase text-[#78716C] font-semibold">Pod Shared Files</p>
          <p className="text-2xl font-bold mt-1">{data?.podFiles.length ?? 0}</p>
        </div>
      </div>
      <div className="admin-card p-5">
        <h2 className="font-serif text-lg font-bold mb-2">Course Materials Inventory</h2>
        <ul className="divide-y divide-[#E4DDD2] text-xs">
          {(data?.courseMaterials ?? []).map((m) => (
            <li key={String(m.id)} className="py-2 flex justify-between">
              <span className="font-semibold">{String(m.course_code ?? '—')} · {String(m.title)}</span>
              <span className="font-mono text-[#78716C]">{String(m.mime_type)} · {Math.round(Number(m.file_size_bytes ?? 0) / 1024)} KB</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
