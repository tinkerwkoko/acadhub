import { useState } from 'react';
import { Link } from 'react-router';
import { useSession } from '../../context/SessionContext';
import { offlineDb } from '../../lib/offlineDb';

export function LibraryPage() {
  const { savedFiles, clearSavedFiles } = useSession();
  const [filter, setFilter] = useState<'all' | 'papers' | 'notes' | 'bookmarked'>('all');

  const visible = savedFiles.filter(
    (f) => filter === 'all' || (filter === 'bookmarked' ? f.bookmarked : f.kind === filter)
  );

  const totalMb = savedFiles.reduce((sum, f) => sum + f.sizeMb, 0).toFixed(1);
  const bookmarkedCount = savedFiles.filter((f) => f.bookmarked).length;

  const handleClear = async () => {
    try {
      await offlineDb.offlineMaterials.clear();
    } catch {
      // Ignore restricted storage contexts
    }
    clearSavedFiles();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink">My Library</h1>
          <p className="text-sm text-slateWarm mt-1">
            Past papers saved on your phone for offline reading, bookmarked notes, and recent handouts.
          </p>
        </div>
        {savedFiles.length > 0 ? (
          <button
            type="button"
            onClick={() => void handleClear()}
            className="px-4 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
          >
            {totalMb} MB on phone · Clear offline files
          </button>
        ) : null}
      </div>

      {/* 3 Real Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card-soft-wine p-6">
          <p className="text-xs font-bold uppercase text-wineSoftInk">Saved Offline</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-wineSoftInk">
            {savedFiles.length} {savedFiles.length === 1 ? 'file' : 'files'}
          </p>
          <p className="text-xs text-wineSoftInk/80 mt-1">Available without mobile data for 60 days</p>
        </div>
        <div className="card-float p-6">
          <p className="text-xs font-bold uppercase text-stoneWarm">Pilot Access</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-ink">All open</p>
          <p className="text-xs text-slateWarm mt-1">3 free courses per semester post-pilot</p>
        </div>
        <div className="card-float p-6">
          <p className="text-xs font-bold uppercase text-stoneWarm">Bookmarked Topics</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-ink">
            {bookmarkedCount} {bookmarkedCount === 1 ? 'note' : 'notes'}
          </p>
          <p className="text-xs text-slateWarm mt-1">Quick return to topics you star while reading</p>
        </div>
      </div>

      <div className="card-float p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-ink">Your Saved Shelf</h2>
          <div className="inline-flex bg-oat p-1 rounded-full text-xs">
            {(
              [
                ['all', 'All'],
                ['papers', 'Past Papers'],
                ['notes', 'Topic Notes'],
                ['bookmarked', 'Bookmarked']
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setFilter(val)}
                className={`px-3 py-1 rounded-full font-semibold cursor-pointer ${
                  filter === val ? 'bg-wine text-white' : 'text-slateWarm'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {visible.length > 0 ? (
          <div className="space-y-2.5">
            {visible.map((f) => (
              <Link
                key={f.id}
                to={`/app/courses/${f.courseSlug}`}
                className="p-4 rounded-xl bg-body hover:bg-oatSoft flex items-center justify-between gap-3 transition-colors"
              >
                <div>
                  <span className="font-mono text-xs font-bold text-wine">{f.courseCode}</span>
                  <p className="text-sm font-bold text-ink mt-0.5">{f.title}</p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    {f.sizeMb} MB · Saved offline on this device (60-day copy)
                  </p>
                </div>
                <span className="text-xs font-bold text-wine shrink-0">Read →</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-body text-center space-y-2.5">
            <p className="text-sm font-bold text-ink">Nothing saved offline yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              Open any of your courses and tap &ldquo;Save offline&rdquo; on a past paper or handout so you can read it later without mobile data.
            </p>
            <Link
              to="/app/courses"
              className="inline-flex px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
            >
              Browse My Courses
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
