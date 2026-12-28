'use client';

import dynamic from 'next/dynamic';

const StudentApp = dynamic(() => import('./StudentAppShell').then((mod) => mod.StudentAppShell), {
  ssr: false,
  loading: () => (
    <div className="site min-h-screen bg-body flex items-center justify-center p-6">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
        <p className="text-xs font-medium text-slateWarm">Loading AcadHub...</p>
      </div>
    </div>
  )
});

export function WebClientEntry() {
  return <StudentApp />;
}
