import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { X } from 'lucide-react';
import { COURSE_CATALOG } from '../../lib/seedData';
import { useSession } from '../../context/SessionContext';

export function PodsPartnersPage() {
  const {
    profile,
    threads,
    discoverPods,
    partners,
    createPod,
    joinPod,
    toggleRequestDiscoverPod,
    togglePartnerRequest,
    completeMatchingOnboarding
  } = useSession();
  const navigate = useNavigate();

  const trackCourses = useMemo(
    () => COURSE_CATALOG.filter((c) => c.programme === profile.programme && c.level === profile.level),
    [profile.programme, profile.level]
  );

  const [tab, setTab] = useState<'mine' | 'discover'>('mine');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [courseCode, setCourseCode] = useState(trackCourses[0]?.code ?? 'CSC 301');
  const [podName, setPodName] = useState('');
  const [slot, setSlot] = useState('');

  const myPods = threads.filter((t) => t.kind === 'pod');
  const filteredDiscover = discoverPods.filter(
    (p) => !search.trim() || `${p.code} ${p.name} ${p.agenda}`.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreatePod = (e: React.FormEvent) => {
    e.preventDefault();
    if (!podName.trim() || !slot.trim()) return;
    const newId = createPod({ courseCode, name: podName.trim(), checkInSlot: slot.trim() });
    setPodName('');
    setSlot('');
    setCreateOpen(false);
    setTab('mine');
    navigate(`/app/messages?thread=${newId}`);
  };

  return (
    <div className="space-y-12">
      {/* Course Pods (My Pods | Discover Pods + Create Pod) */}
      <section className="space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold text-ink">Course Pods</h1>
            <p className="text-sm text-slateWarm mt-1">
              Small five-person study pods tied to your courses. Join an open pod or start your own.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex bg-oat p-1 rounded-full text-xs">
              <button
                type="button"
                onClick={() => setTab('mine')}
                className={`px-4 py-1.5 rounded-full font-semibold cursor-pointer ${
                  tab === 'mine' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                My Pods ({myPods.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('discover')}
                className={`px-4 py-1.5 rounded-full font-semibold cursor-pointer ${
                  tab === 'discover' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
                }`}
              >
                Discover Pods ({discoverPods.length})
              </button>
            </div>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
            >
              + Create Pod
            </button>
          </div>
        </div>

        {tab === 'mine' ? (
          myPods.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {myPods.map((p) => (
                <div key={p.id} className="card-float p-6 flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="font-mono text-xs font-bold text-wine">{p.code}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
                        {p.members?.length ?? 1}/{p.cap ?? 5} {(p.members?.length ?? 1) === 1 ? 'member' : 'members'}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-ink">{p.name}</h3>
                    <p className="text-xs text-slateWarm mt-1">Agenda: {p.agenda}</p>
                    <p className="text-xs text-stoneWarm mt-2">Next check-in: {p.nextSession}</p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-divider/60">
                    <div className="flex -space-x-1.5">
                      {(p.members ?? [profile.initials]).map((m, idx) => (
                        <span
                          key={`${m}-${idx}`}
                          className="w-7 h-7 rounded-full bg-wine text-white border-2 border-white flex items-center justify-center text-[10px] font-bold"
                        >
                          {m}
                        </span>
                      ))}
                    </div>
                    <Link
                      to={`/app/messages?thread=${p.id}`}
                      className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                    >
                      Open Pod Chat →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="card-float p-8 text-center space-y-3">
              <h3 className="font-serif text-xl font-semibold text-ink">You are not in any Course Pod yet</h3>
              <p className="text-xs text-slateWarm max-w-md mx-auto">
                Pods are never auto-assigned. Start a fresh 5-person pod for one of your courses (starting at 1/5 with you) or discover open pods from classmates.
              </p>
              <div className="flex justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  + Create Your First Pod
                </button>
                <button
                  type="button"
                  onClick={() => setTab('discover')}
                  className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                >
                  Discover Pods
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search open pods by course code or topic (e.g. CSC 311)..."
                className="w-full sm:w-96 px-4 py-2.5 rounded-full bg-white border border-divider text-sm focus:outline-none focus:border-wine"
              />
              <span className="text-xs text-slateWarm">Max 1 active pod per course each semester</span>
            </div>

            {filteredDiscover.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {filteredDiscover.map((p) => {
                  const isFull = p.members.length >= p.cap;
                  return (
                    <div key={p.id} className="card-float p-6 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-mono text-xs font-bold text-wine">{p.code}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              isFull ? 'bg-oat text-stoneWarm' : 'bg-wineSoft text-wineSoftInk'
                            }`}
                          >
                            {isFull ? 'Full (5/5)' : `${p.members.length}/${p.cap} members`}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-ink">{p.name}</h3>
                        <p className="text-xs text-slateWarm mt-1">{p.agenda}</p>
                        <p className="text-xs text-stoneWarm mt-2">
                          Meets: {p.nextSession} · {p.gated ? 'Approval required' : 'Open to coursemates'}
                        </p>
                      </div>
                      <div className="flex items-center justify-between pt-3 border-t border-divider/60">
                        <div className="flex -space-x-1.5">
                          {p.members.map((m, idx) => (
                            <span
                              key={`${m}-${idx}`}
                              className="w-7 h-7 rounded-full bg-oat text-ink border-2 border-white flex items-center justify-center text-[10px] font-bold"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                        {isFull ? (
                          <button
                            type="button"
                            disabled
                            className="px-4 py-2 rounded-full bg-oat text-stoneWarm text-xs font-semibold cursor-not-allowed"
                          >
                            Pod Full
                          </button>
                        ) : p.gated ? (
                          <button
                            type="button"
                            onClick={() => toggleRequestDiscoverPod(p.id)}
                            className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
                              p.requested ? 'bg-wineSoft text-wineSoftInk' : 'bg-wine hover:bg-wineHover text-white'
                            }`}
                          >
                            {p.requested ? 'Request Sent ✓' : 'Request to Join'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              joinPod(p.id);
                              setTab('mine');
                            }}
                            className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                          >
                            Join Pod
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="card-float p-8 text-center space-y-3">
                <p className="font-serif text-xl font-semibold text-ink">No open pods in {profile.programmeLabel} yet</p>
                <p className="text-xs text-slateWarm max-w-md mx-auto">
                  As classmates create open pods in your programme, they appear here automatically. You can launch the first pod right now.
                </p>
                <button
                  type="button"
                  onClick={() => setCreateOpen(true)}
                  className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  + Create the First Pod
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 1-to-1 Study Partners */}
      <section className="space-y-5">
        <div>
          <h2 className="font-serif text-2xl font-semibold text-ink">1-to-1 Study Partners</h2>
          <p className="text-sm text-slateWarm mt-1">
            Contact details stay private until accepted. Accepted partners appear in your Messages inbox.
          </p>
        </div>

        {partners.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {partners.map((p) => (
              <div key={p.id} className="card-float p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold">
                        {p.initials}
                      </div>
                      <div>
                        <p className="text-sm font-bold text-ink">{p.name}</p>
                        <p className="text-xs text-slateWarm">{p.levelLabel}</p>
                      </div>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink text-[11px] font-semibold">
                      {p.tier}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-wine mb-1">{p.sharedCourses}</p>
                  <p className="text-xs text-slateWarm">{p.whyMatch}</p>
                </div>

                {p.accepted && p.dmThreadId ? (
                  <Link
                    to={`/app/messages?thread=${p.dmThreadId}`}
                    className="mt-5 w-full py-2.5 rounded-full bg-wineSoft hover:bg-wineMuted/40 text-wineSoftInk text-xs font-semibold text-center"
                  >
                    Message {p.name.split(' ')[0]} →
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => togglePartnerRequest(p.id)}
                    className={`mt-5 w-full py-2.5 rounded-full text-xs font-semibold cursor-pointer ${
                      p.requested ? 'bg-wineSoft text-wineSoftInk' : 'bg-wine hover:bg-wineHover text-white'
                    }`}
                  >
                    {p.requested ? 'Request Sent ✓' : 'Send 1-to-1 Request'}
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="card-float p-8 text-center space-y-3">
            <h3 className="font-serif text-xl font-semibold text-ink">
              {profile.matchingOptIn ? 'Waiting for classmates in your programme' : 'Partner matching is currently off'}
            </h3>
            <p className="text-xs text-slateWarm max-w-md mx-auto">
              {profile.matchingOptIn
                ? 'Private 1-to-1 suggestions unlock automatically once at least 4 verified classmates in your programme opt in.'
                : 'Opt in to match privately with classmates who share your courses, schedule, and consistency.'}
            </p>
            {!profile.matchingOptIn ? (
              <button
                type="button"
                onClick={completeMatchingOnboarding}
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                Opt into 1-to-1 Matching
              </button>
            ) : null}
          </div>
        )}
      </section>

      {/* Create Pod Modal */}
      {createOpen ? (
        <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4">
          <div className="card-float max-w-md w-full p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-serif text-xl font-semibold text-ink">Create a Course Pod</h3>
                <p className="text-xs text-slateWarm mt-0.5">
                  Starts at 1/5 members with you. Archives after 30 inactive days.
                </p>
              </div>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-stoneWarm hover:text-ink cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreatePod} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Course</label>
                <select
                  value={courseCode}
                  onChange={(e) => setCourseCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm"
                >
                  {trackCourses.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} · {c.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Pod Name</label>
                <input
                  type="text"
                  required
                  value={podName}
                  onChange={(e) => setPodName(e.target.value)}
                  placeholder="e.g. Dynamic Programming Weekend Pod"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-ink mb-1.5">Weekly Check-in Slot</label>
                <input
                  type="text"
                  required
                  value={slot}
                  onChange={(e) => setSlot(e.target.value)}
                  placeholder="e.g. Fridays, 5:00 PM"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm focus:outline-none focus:border-wine"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-4 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  Launch Pod
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
