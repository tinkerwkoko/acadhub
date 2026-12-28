'use client';

import dynamic from 'next/dynamic';

const AdminApp = dynamic(() => import('../App').then((mod) => mod.App), {
  ssr: false,
  loading: () => (
    <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2]">
      <div className="text-center space-y-2">
        <div className="w-8 h-8 mx-auto rounded-full border-2 border-[#7A1E2C]/25 border-t-[#7A1E2C] animate-spin" />
        <p className="text-xs font-semibold text-[#57534E]">Loading AcadHub Admin...</p>
      </div>
    </div>
  )
});

export function AdminClientEntry() {
  return <AdminApp />;
}
