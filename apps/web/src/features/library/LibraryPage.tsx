import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Lock, Trash2 } from 'lucide-react';
import { WatermarkedPdfReader } from '../../components/WatermarkedPdfReader';
import { useSession } from '../../context/SessionContext';
import {
  clearOfflineMaterialsForUser,
  type OfflineMaterialRecord
} from '../../lib/offlineDb';
import {
  getOfflineDaysRemaining,
  listOfflineMaterialsForUser,
  removeOfflineMaterialForUser
} from '../../lib/offlineMaterialsService';

export function LibraryPage() {
  const { profile, clearSavedFiles, showToast } = useSession();
  const [filter, setFilter] = useState<'all' | 'past_question' | 'topic_note' | 'bookmarked'>('all');
  const [records, setRecords] = useState<OfflineMaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState<string | null>(null);
  const [activeRecord, setActiveRecord] = useState<OfflineMaterialRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOfflineShelf = useCallback(async () => {
    if (!profile.id) {
      setRecords([]);
      setLoading(false);
      return;
    }
    if (typeof indexedDB === 'undefined') {
      setStorageError('Offline storage (IndexedDB) is unavailable in this browser.');
      setRecords([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setStorageError(null);
    try {
      const items = await listOfflineMaterialsForUser({ userId: profile.id });
      setRecords(items);
    } catch {
      setStorageError('Unable to read your offline library from device storage.');
      setRecords([]);
    } finally {
      setLoading(false);
    }
  }, [profile.id]);

  useEffect(() => {
    void loadOfflineShelf();
  }, [loadOfflineShelf]);

  const visible = records.filter((item) => {
    if (filter === 'all') return true;
    if (filter === 'bookmarked') return item.bookmarked;
    return item.kind === filter;
  });

  const totalMb = (
    records.reduce((sum, f) => sum + f.sizeBytes, 0) /
    (1024 * 1024)
  ).toFixed(1);
  const bookmarkedCount = records.filter((f) => f.bookmarked).length;

  const handleRemoveOne = async (record: OfflineMaterialRecord) => {
    if (!profile.id || busyId) return;
    setBusyId(record.materialId);
    try {
      await removeOfflineMaterialForUser({
        userId: profile.id,
        materialId: record.materialId
      });
      setRecords((prev) => prev.filter((item) => item.materialId !== record.materialId));
      setActiveRecord((curr) => (curr?.materialId === record.materialId ? null : curr));
      showToast(`Removed offline copy of ${record.title}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleClearAll = async () => {
    if (!profile.id) return;
    try {
      await clearOfflineMaterialsForUser(profile.id);
    } catch {
      // Ignore restricted storage contexts
    }
    setRecords([]);
    setActiveRecord(null);
    clearSavedFiles();
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl font-semibold text-ink">My Library</h1>
          <p className="text-sm text-slateWarm mt-1">
            Authorized course materials saved privately to your account on this device for offline reading.
          </p>
        </div>
        {records.length > 0 ? (
          <button
            type="button"
            onClick={() => void handleClearAll()}
            className="px-4 py-2 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
          >
            {totalMb} MB on device · Clear offline files
          </button>
        ) : null}
      </div>

      {/* 3 Real Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="card-soft-wine p-6">
          <p className="text-xs font-bold uppercase text-wineSoftInk">Saved Offline</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-wineSoftInk">
            {loading ? '—' : `${records.length} ${records.length === 1 ? 'file' : 'files'}`}
          </p>
          <p className="text-xs text-wineSoftInk/80 mt-1">
            Private to your account · expires automatically after 60 days
          </p>
        </div>
        <div className="card-float p-6">
          <p className="text-xs font-bold uppercase text-stoneWarm">Pilot Access</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-ink">All open</p>
          <p className="text-xs text-slateWarm mt-1">3 free courses per semester post-pilot</p>
        </div>
        <div className="card-float p-6">
          <p className="text-xs font-bold uppercase text-stoneWarm">Bookmarked Topics</p>
          <p className="mt-2 font-serif text-3xl font-semibold text-ink">
            {loading ? '—' : `${bookmarkedCount} ${bookmarkedCount === 1 ? 'note' : 'notes'}`}
          </p>
          <p className="text-xs text-slateWarm mt-1">Quick return to topics you star while reading</p>
        </div>
      </div>

      <div className="card-float p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-ink">Your Saved Offline Shelf</h2>
          <div className="inline-flex bg-oat p-1 rounded-full text-xs">
            {(
              [
                ['all', 'All'],
                ['past_question', 'Past Papers'],
                ['topic_note', 'Topic Notes'],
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

        {storageError ? (
          <div role="alert" className="p-4 rounded-xl bg-wineSoft/70 border border-wine/30 text-xs text-ink">
            {storageError}
          </div>
        ) : loading ? (
          <div role="status" className="space-y-2.5">
            {[1, 2].map((idx) => (
              <div key={idx} className="p-4 rounded-xl bg-body h-16 animate-pulse motion-reduce:animate-none" />
            ))}
          </div>
        ) : visible.length > 0 ? (
          <div className="space-y-2.5">
            {visible.map((item) => {
              const daysLeft = getOfflineDaysRemaining(item);
              const isRemoving = busyId === item.materialId;
              return (
                <div
                  key={item.id}
                  className="p-4 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-wine">{item.courseCode}</span>
                      <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-semibold">
                        Offline Ready ✓
                      </span>
                    </div>
                    <p className="text-sm font-bold text-ink mt-0.5 truncate">{item.title}</p>
                    <p className="text-xs text-slateWarm mt-0.5">
                      {item.sizeMb} MB · Valid {daysLeft} {daysLeft === 1 ? 'day' : 'days'} · Private device copy
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveRecord(item)}
                      className="px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                    >
                      Read Offline
                    </button>
                    <button
                      type="button"
                      disabled={isRemoving}
                      onClick={() => void handleRemoveOne(item)}
                      aria-label={`Remove offline copy of ${item.title}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-wineSoft hover:text-wine text-slateWarm text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 size={12} />
                      {isRemoving ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-8 rounded-2xl bg-body text-center space-y-2.5">
            <p className="text-sm font-bold text-ink">Nothing saved offline yet</p>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              When verified past papers and handouts are published for your courses, open any course and tap &ldquo;Save Offline&rdquo; to keep a private 60-day copy on your device.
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

      {activeRecord?.blob ? (
        <WatermarkedPdfReader
          courseCode={activeRecord.courseCode}
          documentTitle={activeRecord.title}
          pdfBlob={activeRecord.blob}
          watermarkOwner={profile.fullName}
          watermarkEmail={profile.email || 'student@acadhub.study'}
          offlineDaysLeft={getOfflineDaysRemaining(activeRecord)}
        />
      ) : null}

      {/* Student PDF Contributions — Temporarily Unavailable */}
      <div
        data-testid="library-contributions-coming-soon"
        className="card-float p-6 flex flex-wrap items-center justify-between gap-4"
      >
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-wine" />
            <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[11px] font-bold">
              Coming Soon
            </span>
          </div>
          <h2 className="font-serif text-lg font-semibold text-ink">
            Contribute Past Questions &amp; Study Materials
          </h2>
          <p className="text-xs text-slateWarm leading-relaxed">
            Student material uploads are temporarily unavailable while our private review and moderation workflow is being completed. Unreviewed files cannot be published to the shared library.
          </p>
        </div>
        <span className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold shrink-0">
          Coming Soon
        </span>
      </div>
    </div>
  );
}
