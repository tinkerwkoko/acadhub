import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowRight,
  Ban,
  Check,
  Clock,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  UserMinus,
  UserPlus,
  UserX,
  X
} from 'lucide-react';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { PodsGridSkeleton } from '../../components/Skeletons';
import { useSession } from '../../context/SessionContext';
import {
  apiClient,
  isApiConfigured,
  type BlockedUserItem,
  type MatchingPreferencesApiResponse,
  type MatchingScope,
  type PartnerRequestItem,
  type PartnerRequestsOverviewApiResponse,
  type PartnerSuggestionItem,
  type StudyStyle
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  formatAcademicLine,
  formatRequestExpiry,
  getCompatibilityBadgeClass,
  STUDY_SLOT_PRESETS,
  STUDY_STYLE_LABELS
} from './matchingController';

type PartnersSubTab = 'discover' | 'requests' | 'partners' | 'preferences';

export function StudyPartnersSection() {
  const { profile, updateProfilePreferences, showToast } = useSession();
  const enrolledCourses = profile.enrolledCourses;

  const [subTab, setSubTab] = useState<PartnersSubTab>('discover');

  // Discovery filters & pagination
  const [scope, setScope] = useState<MatchingScope>('all');
  const [courseFilter, setCourseFilter] = useState('');
  const [styleFilter, setStyleFilter] = useState<'' | StudyStyle>('');
  const [suggestions, setSuggestions] = useState<PartnerSuggestionItem[]>([]);
  const [totalCandidates, setTotalCandidates] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [matchingEnabled, setMatchingEnabled] = useState<boolean>(profile.matchingOptIn);
  const [onboardingComplete, setOnboardingComplete] = useState<boolean>(true);
  const [programmePoolReady, setProgrammePoolReady] = useState<boolean>(true);
  const [programmeCohortCount, setProgrammeCohortCount] = useState<number>(0);
  const [minProgrammeCohortSize, setMinProgrammeCohortSize] = useState<number>(4);
  const [loadingSuggestions, setLoadingSuggestions] = useState<boolean>(isApiConfigured);
  const [loadingMore, setLoadingMore] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null);

  // Requests, partners & blocks
  const [requests, setRequests] = useState<PartnerRequestsOverviewApiResponse>({
    incoming: [],
    outgoing: [],
    partners: [],
    history: []
  });
  const [loadingRequests, setLoadingRequests] = useState<boolean>(isApiConfigured);
  const [requestsError, setRequestsError] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<BlockedUserItem[]>([]);
  const [prefs, setPrefs] = useState<MatchingPreferencesApiResponse | null>(null);
  const [prefStyle, setPrefStyle] = useState<StudyStyle>(profile.studyStyle || 'mixed');
  const [prefSlot, setPrefSlot] = useState<string>(profile.preferredSlot || 'Weekday Evenings');
  const [prefCrossInst, setPrefCrossInst] = useState<boolean>(true);
  const [prefCourses, setPrefCourses] = useState<string[]>([]);
  const [prefCourseInput, setPrefCourseInput] = useState('');
  const [prefHandle, setPrefHandle] = useState<string>(profile.contactHandle || '');
  const [prefOptIn, setPrefOptIn] = useState<boolean>(profile.matchingOptIn);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Request modal & action busy state
  const [requestModalCandidate, setRequestModalCandidate] = useState<PartnerSuggestionItem | null>(
    null
  );
  const [requestNote, setRequestNote] = useState('');
  const [requestCourseOfferingId, setRequestCourseOfferingId] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [requestError, setRequestError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<PartnerRequestItem | null>(null);
  const [blockTarget, setBlockTarget] = useState<{ userId: string; displayName: string } | null>(
    null
  );
  const [reloadTick, setReloadTick] = useState(0);

  const loadSuggestions = useCallback(
    async (opts?: { offset?: number; append?: boolean; signal?: AbortSignal }) => {
      if (!isApiConfigured) {
        setLoadingSuggestions(false);
        setSuggestionsError('Study partner matching is temporarily unavailable.');
        return;
      }
      const offset = opts?.offset ?? 0;
      if (opts?.append) setLoadingMore(true);
      else {
        setLoadingSuggestions(true);
        setSuggestionsError(null);
      }

      try {
        const res = await apiClient.fetchMatchingSuggestions({
          scope,
          courseCode: courseFilter || undefined,
          studyStyle: styleFilter || undefined,
          limit: 12,
          offset,
          signal: opts?.signal
        });
        if (opts?.signal?.aborted) return;
        setMatchingEnabled(res.matchingEnabled);
        setOnboardingComplete(res.onboardingComplete);
        setProgrammePoolReady(res.programmePoolReady);
        setProgrammeCohortCount(res.programmeCohortCount);
        setMinProgrammeCohortSize(res.minProgrammeCohortSize);
        setTotalCandidates(res.totalCandidates);
        setHasMore(res.hasMore);
        setSuggestions((prev) => (opts?.append ? [...prev, ...res.items] : res.items));
      } catch (err) {
        if (opts?.signal?.aborted) return;
        setSuggestionsError(formatApiErrorForUi(err).error);
      } finally {
        if (!opts?.signal?.aborted) {
          setLoadingSuggestions(false);
          setLoadingMore(false);
        }
      }
    },
    [scope, courseFilter, styleFilter]
  );

  const loadRequestsAndPrefs = useCallback(async (signal?: AbortSignal) => {
    if (!isApiConfigured) {
      setLoadingRequests(false);
      return;
    }
    setLoadingRequests(true);
    setRequestsError(null);
    try {
      const [reqOverview, prefData, blockItems] = await Promise.all([
        apiClient.fetchPartnerRequests(signal),
        apiClient.fetchMatchingPreferences(signal),
        apiClient.fetchBlockedUsers(signal)
      ]);
      if (signal?.aborted) return;
      setRequests(reqOverview);
      setPrefs(prefData);
      setPrefOptIn(prefData.optInMatching);
      setMatchingEnabled(prefData.optInMatching);
      setOnboardingComplete(prefData.onboardingComplete);
      setPrefStyle(prefData.studyStyle);
      setPrefSlot(prefData.preferredSlot);
      setPrefCrossInst(prefData.matchingCrossInstitution);
      setPrefCourses(prefData.matchingPreferredCourses);
      setPrefHandle(prefData.contactHandle ?? '');
      setBlocks(blockItems);
    } catch (err) {
      if (signal?.aborted) return;
      setRequestsError(formatApiErrorForUi(err).error);
    } finally {
      if (!signal?.aborted) {
        setLoadingRequests(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSuggestions({ signal: controller.signal });
    return () => controller.abort();
  }, [loadSuggestions, reloadTick]);

  useEffect(() => {
    const controller = new AbortController();
    void loadRequestsAndPrefs(controller.signal);
    return () => controller.abort();
  }, [loadRequestsAndPrefs, reloadTick]);

  const refreshAll = useCallback(() => {
    setReloadTick((v) => v + 1);
  }, []);

  const handleQuickOptIn = async () => {
    setSavingPrefs(true);
    try {
      const updated = await apiClient.updateMatchingPreferences({ optInMatching: true });
      setPrefs(updated);
      setPrefOptIn(true);
      setMatchingEnabled(true);
      void updateProfilePreferences({ optInMatching: true });
      showToast('1-to-1 partner matching enabled');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingPrefs) return;
    setSavingPrefs(true);
    try {
      const updated = await apiClient.updateMatchingPreferences({
        optInMatching: prefOptIn,
        studyStyle: prefStyle,
        preferredSlot: prefSlot.trim() || 'Weekday Evenings',
        matchingCrossInstitution: prefCrossInst,
        matchingPreferredCourses: prefCourses,
        contactHandle: prefHandle.trim() ? prefHandle.trim() : null
      });
      setPrefs(updated);
      setMatchingEnabled(updated.optInMatching);
      void updateProfilePreferences({
        optInMatching: updated.optInMatching,
        studyStyle: updated.studyStyle,
        preferredSlot: updated.preferredSlot,
        contactHandle: updated.contactHandle
      });
      showToast('Matching preferences updated');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setSavingPrefs(false);
    }
  };

  const openRequestModal = (cand: PartnerSuggestionItem) => {
    setRequestModalCandidate(cand);
    setRequestNote('');
    const sharedOffering = enrolledCourses.find((c) =>
      cand.sharedCourses.includes(c.courseCode.toUpperCase())
    );
    setRequestCourseOfferingId(sharedOffering?.courseOfferingId ?? '');
    setRequestError(null);
  };

  const handleSendRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestModalCandidate || busyId) return;
    setBusyId(requestModalCandidate.candidateId);
    setRequestError(null);
    try {
      await apiClient.createPartnerRequest({
        recipientId: requestModalCandidate.candidateId,
        courseOfferingId: requestCourseOfferingId || null,
        introNote: requestNote.trim() || null
      });
      showToast(`Study partner request sent to ${requestModalCandidate.firstName}`);
      setRequestModalCandidate(null);
      setRequestError(null);
      refreshAll();
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setRequestError(msg);
      showToast(msg);
    } finally {
      setBusyId(null);
    }
  };

  const handleAccept = async (req: PartnerRequestItem) => {
    if (busyId) return;
    setBusyId(req.id);
    try {
      await apiClient.acceptPartnerRequest(req.id);
      showToast(`Connected with ${req.partner.firstName}. Private 1-to-1 DM is ready.`);
      setSubTab('partners');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (req: PartnerRequestItem) => {
    if (busyId) return;
    setBusyId(req.id);
    try {
      await apiClient.declinePartnerRequest(req.id);
      showToast('Partner request declined');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (req: PartnerRequestItem) => {
    if (busyId) return;
    setBusyId(req.id);
    try {
      await apiClient.cancelPartnerRequest(req.id);
      showToast('Outgoing partner request cancelled');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmRemovePartner = async () => {
    if (!removeTarget || busyId) return;
    setBusyId(removeTarget.id);
    try {
      await apiClient.removeStudyPartner(removeTarget.id);
      showToast(`Removed ${removeTarget.partner.firstName} from your study partners`);
      setRemoveTarget(null);
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBlock = async () => {
    if (!blockTarget || busyId) return;
    setBusyId(blockTarget.userId);
    try {
      await apiClient.blockPartnerUser(blockTarget.userId);
      showToast(`Blocked ${blockTarget.displayName}`);
      setBlockTarget(null);
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const handleUnblock = async (blockedUserId: string) => {
    if (busyId) return;
    setBusyId(blockedUserId);
    try {
      await apiClient.unblockPartnerUser(blockedUserId);
      showToast('Student unblocked');
      refreshAll();
    } catch (err) {
      showToast(formatApiErrorForUi(err).error);
    } finally {
      setBusyId(null);
    }
  };

  const togglePreferredCourse = (code: string) => {
    const normalized = code.trim().toUpperCase();
    if (!normalized) return;
    setPrefCourses((prev) =>
      prev.includes(normalized)
        ? prev.filter((c) => c !== normalized)
        : prev.length < 10
          ? [...prev, normalized]
          : prev
    );
  };

  const availableCourseCodes = useMemo(
    () => Array.from(new Set(enrolledCourses.map((c) => c.courseCode.toUpperCase()))),
    [enrolledCourses]
  );

  const pendingBadgeCount = requests.incoming.length + requests.outgoing.length;

  return (
    <section id="study-partners" className="space-y-5 pt-2">
      {/* Section Header & Sub-navigation */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-oat text-slateWarm text-[11px] font-semibold mb-1.5">
            <ShieldCheck size={12} aria-hidden="true" />
            <span>Private 1-to-1 · Separate from Course Pods</span>
          </div>
          <h2 className="font-serif text-2xl font-semibold text-ink">1-to-1 Study Partners</h2>
          <p className="text-sm text-slateWarm mt-0.5">
            Discover compatible study partners, manage requests, and chat privately once accepted.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-oat text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSubTab('discover')}
              className={`px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                subTab === 'discover' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              Discover
            </button>
            <button
              type="button"
              onClick={() => setSubTab('requests')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                subTab === 'requests' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <span>Requests</span>
              {pendingBadgeCount > 0 ? (
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    subTab === 'requests' ? 'bg-white/25 text-white' : 'bg-wine text-white'
                  }`}
                >
                  {pendingBadgeCount}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('partners')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                subTab === 'partners' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <span>My Partners ({requests.partners.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('preferences')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full transition-colors cursor-pointer ${
                subTab === 'preferences' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
              }`}
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              <span>Preferences</span>
            </button>
          </div>
          <button
            type="button"
            disabled={loadingSuggestions || loadingRequests}
            onClick={refreshAll}
            aria-label="Refresh study partners"
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              size={12}
              className={
                loadingSuggestions || loadingRequests
                  ? 'animate-spin motion-reduce:animate-none'
                  : ''
              }
              aria-hidden="true"
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </div>
      </div>

      {/* Incoming request quick banner when viewing Discover */}
      {subTab === 'discover' && requests.incoming.length > 0 ? (
        <div className="p-4 rounded-2xl bg-wineSoft/80 border border-wine/20 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-ink">
            <Sparkles size={15} className="text-wine shrink-0" aria-hidden="true" />
            <span>
              You have <strong>{requests.incoming.length}</strong> incoming study partner{' '}
              {requests.incoming.length === 1 ? 'request' : 'requests'} waiting for a response.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className="px-3.5 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            Review Requests
          </button>
        </div>
      ) : null}

      {/* SUB-TAB 1: DISCOVER */}
      {subTab === 'discover' ? (
        <div className="space-y-4">
          {!onboardingComplete ? (
            <div className="card-float p-8 text-center space-y-3">
              <h3 className="font-serif text-xl font-semibold text-ink">
                Complete your academic profile first
              </h3>
              <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto">
                Finish selecting your institution, programme, level, and courses to unlock compatible 1-to-1 study partner recommendations.
              </p>
              <Link
                to="/onboarding"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
              >
                <span>Complete Onboarding</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          ) : !matchingEnabled ? (
            <div className="card-float p-8 text-center space-y-3">
              <h3 className="font-serif text-xl font-semibold text-ink">
                1-to-1 partner discovery is currently paused
              </h3>
              <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto leading-relaxed">
                Opt in to discover classmates and cross-campus peers with overlapping courses and schedules. Your full name and contact handle remain private until you accept a request.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={savingPrefs}
                  onClick={() => void handleQuickOptIn()}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <UserPlus size={14} aria-hidden="true" />
                  <span>{savingPrefs ? 'Enabling...' : 'Enable Partner Discovery'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSubTab('preferences')}
                  className="px-4 py-2.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
                >
                  Configure Preferences
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Discovery Filter Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      { value: 'all', label: 'All Compatible' },
                      { value: 'programme', label: 'My Programme' },
                      { value: 'institution', label: 'My Institution' }
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setScope(opt.value)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                        scope === opt.value
                          ? 'bg-wineSoft text-wineSoftInk border border-wine/30'
                          : 'bg-white border border-divider/70 text-slateWarm hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}

                  {availableCourseCodes.length > 0 ? (
                    <select
                      aria-label="Filter partner suggestions by course"
                      value={courseFilter}
                      onChange={(e) => setCourseFilter(e.target.value)}
                      className="px-3 py-1.5 rounded-full bg-white border border-divider/70 text-xs text-ink"
                    >
                      <option value="">All shared courses</option>
                      {availableCourseCodes.map((code) => (
                        <option key={code} value={code}>
                          {code}
                        </option>
                      ))}
                    </select>
                  ) : null}

                  <select
                    aria-label="Filter partner suggestions by study style"
                    value={styleFilter}
                    onChange={(e) => setStyleFilter(e.target.value as '' | StudyStyle)}
                    className="px-3 py-1.5 rounded-full bg-white border border-divider/70 text-xs text-ink"
                  >
                    <option value="">Any study style</option>
                    <option value="mixed">Mixed</option>
                    <option value="quiet">Quiet</option>
                    <option value="discussion">Discussion</option>
                  </select>
                </div>

                <span className="text-xs text-stoneWarm">
                  {totalCandidates} compatible {totalCandidates === 1 ? 'student' : 'students'}
                </span>
              </div>

              {!programmePoolReady && !loadingSuggestions ? (
                <div className="p-3.5 rounded-2xl bg-oatSoft border border-divider/70 text-xs text-ink leading-relaxed">
                  <strong>Programme privacy threshold ({programmeCohortCount}/{minProgrammeCohortSize}):</strong>{' '}
                  Same-programme classmate matching unlocks automatically once at least{' '}
                  {minProgrammeCohortSize} verified students in your programme opt in.
                  {scope === 'all' && suggestions.length > 0
                    ? ' Showing compatible shared-course peers from other departments/institutions below.'
                    : ''}
                </div>
              ) : null}

              {suggestionsError ? (
                <div
                  role="alert"
                  className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
                >
                  <span>{suggestionsError}</span>
                  <button
                    type="button"
                    onClick={() => void loadSuggestions()}
                    className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : null}

              {loadingSuggestions ? (
                <PodsGridSkeleton />
              ) : suggestions.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {suggestions.map((cand) => (
                      <div
                        key={cand.candidateId}
                        className="card-float p-5 flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                                {cand.initials}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-ink truncate">
                                  {cand.displayName}
                                </p>
                                <p className="text-[11px] text-slateWarm truncate">
                                  {formatAcademicLine(cand)}
                                </p>
                              </div>
                            </div>
                            <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink text-[11px] font-semibold shrink-0">
                              {cand.studyTier}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${getCompatibilityBadgeClass(
                                cand.compatibilityTier
                              )}`}
                            >
                              {cand.compatibilityLabel}
                            </span>
                            {cand.preferredSlot ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-body text-slateWarm text-[11px]">
                                {cand.preferredSlot}
                              </span>
                            ) : null}
                            {cand.studyStyle ? (
                              <span className="px-2.5 py-0.5 rounded-full bg-body text-slateWarm text-[11px] capitalize">
                                {cand.studyStyle}
                              </span>
                            ) : null}
                          </div>

                          {cand.sharedCourses.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                              {cand.sharedCourses.slice(0, 4).map((code) => (
                                <span
                                  key={code}
                                  className="px-2 py-0.5 rounded-md bg-wineSoft/70 text-wineSoftInk font-mono text-[11px] font-bold"
                                >
                                  {code}
                                </span>
                              ))}
                              {cand.sharedCourses.length > 4 ? (
                                <span className="text-[11px] text-stoneWarm self-center">
                                  +{cand.sharedCourses.length - 4} more
                                </span>
                              ) : null}
                            </div>
                          ) : null}

                          <ul className="space-y-1 text-xs text-slateWarm">
                            {cand.compatibilityReasons.map((reason) => (
                              <li key={reason} className="flex items-start gap-1.5">
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-wine/60 mt-1.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{reason}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-divider/60">
                          <button
                            type="button"
                            disabled={busyId === cand.candidateId}
                            onClick={() => openRequestModal(cand)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <UserPlus size={13} aria-hidden="true" />
                            <span>Send Request</span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Block ${cand.displayName}`}
                            onClick={() =>
                              setBlockTarget({
                                userId: cand.candidateId,
                                displayName: cand.displayName
                              })
                            }
                            className="inline-flex items-center justify-center min-h-[38px] min-w-[38px] rounded-full bg-oat hover:bg-divider text-stoneWarm hover:text-ink cursor-pointer"
                            title="Block student"
                          >
                            <Ban size={13} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {hasMore ? (
                    <div className="text-center pt-2">
                      <button
                        type="button"
                        disabled={loadingMore}
                        onClick={() =>
                          void loadSuggestions({ offset: suggestions.length, append: true })
                        }
                        className="px-5 py-2.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {loadingMore ? 'Loading more...' : 'Discover More Partners'}
                      </button>
                    </div>
                  ) : null}
                </>
              ) : (
                <div className="card-float p-8 text-center space-y-3">
                  <h3 className="font-serif text-xl font-semibold text-ink">
                    No matching study partners found for these filters
                  </h3>
                  <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto">
                    Try broadening your scope to All Compatible, clearing course/style filters, or updating your preferred focus courses in Preferences.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {scope !== 'all' || courseFilter || styleFilter ? (
                      <button
                        type="button"
                        onClick={() => {
                          setScope('all');
                          setCourseFilter('');
                          setStyleFilter('');
                        }}
                        className="px-4 py-2 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setSubTab('preferences')}
                      className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                    >
                      Adjust Preferences
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      ) : null}

      {/* SUB-TAB 2: REQUESTS (INCOMING & OUTGOING) */}
      {subTab === 'requests' ? (
        <div className="space-y-5">
          {requestsError ? (
            <div
              role="alert"
              className="p-4 rounded-2xl bg-wineSoft/75 border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
            >
              <span>{requestsError}</span>
              <button
                type="button"
                onClick={refreshAll}
                className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Incoming */}
            <div className="card-float p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Incoming Requests ({requests.incoming.length})
                </h3>
              </div>

              {loadingRequests ? (
                <p className="text-xs text-slateWarm">Loading incoming requests...</p>
              ) : requests.incoming.length === 0 ? (
                <p className="text-xs text-slateWarm py-4">
                  No incoming study partner requests right now.
                </p>
              ) : (
                <div className="space-y-3">
                  {requests.incoming.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-2xl bg-body border border-divider/60 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                            {req.partner.initials}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">
                              {req.partner.displayName}
                            </p>
                            <p className="text-[11px] text-slateWarm truncate">
                              {formatAcademicLine(req.partner)}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-oat text-[11px] text-slateWarm shrink-0">
                          <Clock size={10} aria-hidden="true" />
                          <span>{formatRequestExpiry(req.expiresAt)}</span>
                        </span>
                      </div>

                      {req.courseCode ? (
                        <span className="inline-block px-2 py-0.5 rounded-md bg-wineSoft/70 text-wineSoftInk font-mono text-[11px] font-bold">
                          {req.courseCode}
                        </span>
                      ) : null}

                      {req.introNote ? (
                        <p className="text-xs text-ink bg-white rounded-xl p-2.5 border border-divider/50">
                          “{req.introNote}”
                        </p>
                      ) : null}

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleAccept(req)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <Check size={13} aria-hidden="true" />
                          <span>{busyId === req.id ? 'Accepting...' : 'Accept & Open Chat'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyId === req.id}
                          onClick={() => void handleDecline(req)}
                          className="inline-flex items-center gap-1 min-h-[36px] px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <UserX size={13} aria-hidden="true" />
                          <span>Decline</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBlockTarget({
                              userId: req.partner.userId,
                              displayName: req.partner.displayName
                            })
                          }
                          className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full text-stoneWarm hover:text-wine text-xs font-semibold cursor-pointer"
                        >
                          <Ban size={12} aria-hidden="true" />
                          <span>Block</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Outgoing */}
            <div className="card-float p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Sent Requests ({requests.outgoing.length})
                </h3>
              </div>

              {loadingRequests ? (
                <p className="text-xs text-slateWarm">Loading outgoing requests...</p>
              ) : requests.outgoing.length === 0 ? (
                <p className="text-xs text-slateWarm py-4">
                  You have no pending outgoing partner requests.
                </p>
              ) : (
                <div className="space-y-3">
                  {requests.outgoing.map((req) => (
                    <div
                      key={req.id}
                      className="p-4 rounded-2xl bg-body border border-divider/60 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-oat text-ink flex items-center justify-center text-xs font-bold shrink-0">
                            {req.partner.initials}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-ink truncate">
                              {req.partner.displayName}
                            </p>
                            <p className="text-[11px] text-slateWarm truncate">
                              {formatAcademicLine(req.partner)}
                            </p>
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-oat text-[11px] text-slateWarm shrink-0">
                          <Clock size={10} aria-hidden="true" />
                          <span>{formatRequestExpiry(req.expiresAt)}</span>
                        </span>
                      </div>

                      {req.introNote ? (
                        <p className="text-xs text-slateWarm">Note: “{req.introNote}”</p>
                      ) : null}

                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => void handleCancel(req)}
                        className="inline-flex items-center gap-1.5 min-h-[34px] px-3.5 py-1.5 rounded-full bg-white border border-divider/70 hover:bg-oatSoft text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        <X size={12} aria-hidden="true" />
                        <span>{busyId === req.id ? 'Cancelling...' : 'Cancel Request'}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* SUB-TAB 3: ACCEPTED STUDY PARTNERS */}
      {subTab === 'partners' ? (
        <div className="space-y-4">
          {loadingRequests ? (
            <PodsGridSkeleton />
          ) : requests.partners.length === 0 ? (
            <div className="card-float p-8 text-center space-y-3">
              <div className="w-11 h-11 rounded-full bg-oat text-wine inline-flex items-center justify-center mx-auto">
                <UserCheck size={20} aria-hidden="true" />
              </div>
              <h3 className="font-serif text-xl font-semibold text-ink">
                No accepted study partners yet
              </h3>
              <p className="text-xs sm:text-sm text-slateWarm max-w-md mx-auto">
                Send a partner request from Discover or accept an incoming request to start a private 1-to-1 conversation.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('discover')}
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
              >
                Discover Study Partners
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {requests.partners.map((item) => (
                <div
                  key={item.id}
                  className="card-float p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-wineSoft text-wineSoftInk flex items-center justify-center text-xs font-bold shrink-0">
                          {item.partner.initials}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink truncate">
                            {item.partner.displayName}
                          </p>
                          <p className="text-xs text-slateWarm truncate">
                            {formatAcademicLine(item.partner)}
                          </p>
                        </div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-oat text-ink text-[11px] font-semibold shrink-0">
                        {item.partner.studyTier}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slateWarm">
                      {item.courseCode ? (
                        <span className="px-2 py-0.5 rounded-md bg-wineSoft/70 text-wineSoftInk font-mono font-bold">
                          {item.courseCode}
                        </span>
                      ) : null}
                      {item.partner.preferredSlot ? (
                        <span className="px-2 py-0.5 rounded-full bg-body">
                          {item.partner.preferredSlot}
                        </span>
                      ) : null}
                      {item.partner.contactHandle ? (
                        <span className="px-2 py-0.5 rounded-full bg-body font-mono text-ink">
                          {item.partner.contactHandle}
                        </span>
                      ) : null}
                    </div>

                    {item.latestMessage ? (
                      <p className="text-xs text-slateWarm truncate bg-body px-3 py-2 rounded-xl">
                        <span className="font-semibold text-ink">
                          {item.latestMessage.senderFirstName}:
                        </span>{' '}
                        {item.latestMessage.bodyPreview}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-divider/60">
                    {item.threadId ? (
                      <Link
                        to={`/app/messages?tab=partner&thread=${encodeURIComponent(item.threadId)}`}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold"
                      >
                        <span>Open 1-to-1 DM</span>
                        <ArrowRight size={13} aria-hidden="true" />
                      </Link>
                    ) : null}

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(item)}
                        className="inline-flex items-center gap-1 min-h-[36px] px-3 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
                      >
                        <UserMinus size={12} aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setBlockTarget({
                            userId: item.partner.userId,
                            displayName: item.partner.displayName
                          })
                        }
                        aria-label={`Block ${item.partner.displayName}`}
                        className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-full text-stoneWarm hover:text-wine hover:bg-wineSoft/60 cursor-pointer"
                        title="Block student"
                      >
                        <Ban size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* SUB-TAB 4: MATCHING PREFERENCES & BLOCKS */}
      {subTab === 'preferences' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={(e) => void handleSavePreferences(e)}
            className="lg:col-span-8 card-float p-5 sm:p-6 space-y-5"
          >
            <div>
              <h3 className="font-serif text-lg font-semibold text-ink">
                Study Partner Discovery Preferences
              </h3>
              <p className="text-xs text-slateWarm mt-0.5">
                Control who can discover you and what compatibility signals are prioritized.
              </p>
            </div>

            <div className="space-y-3">
              <label className="flex items-start justify-between gap-4 p-3.5 rounded-2xl bg-body cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-ink">Enable 1-to-1 partner matching</p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    When off, your profile is hidden from partner discovery and cannot receive new requests.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefOptIn}
                  onChange={(e) => setPrefOptIn(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-wine cursor-pointer shrink-0"
                />
              </label>

              <label className="flex items-start justify-between gap-4 p-3.5 rounded-2xl bg-body cursor-pointer">
                <div>
                  <p className="text-sm font-semibold text-ink">
                    Include cross-institution matches for shared courses
                  </p>
                  <p className="text-xs text-slateWarm mt-0.5">
                    Same-programme and same-campus classmates always rank first; enabling this also surfaces peers from other institutions studying the same courses.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefCrossInst}
                  onChange={(e) => setPrefCrossInst(e.target.checked)}
                  className="mt-1 h-4 w-4 accent-wine cursor-pointer shrink-0"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="matching-pref-style"
                  className="block text-xs font-semibold text-ink mb-1.5"
                >
                  Preferred Study Style
                </label>
                <select
                  id="matching-pref-style"
                  value={prefStyle}
                  onChange={(e) => setPrefStyle(e.target.value as StudyStyle)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm text-ink"
                >
                  {(['mixed', 'quiet', 'discussion'] as const).map((s) => (
                    <option key={s} value={s}>
                      {STUDY_STYLE_LABELS[s]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="matching-pref-slot"
                  className="block text-xs font-semibold text-ink mb-1.5"
                >
                  Preferred Study Schedule
                </label>
                <select
                  id="matching-pref-slot"
                  value={prefSlot}
                  onChange={(e) => setPrefSlot(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm text-ink"
                >
                  {STUDY_SLOT_PRESETS.map((slot) => (
                    <option key={slot} value={slot}>
                      {slot}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold text-ink mb-1.5">
                Priority Focus Courses (up to 10)
              </p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {availableCourseCodes.map((code) => {
                  const selected = prefCourses.includes(code);
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => togglePreferredCourse(code)}
                      className={`px-2.5 py-1 rounded-full font-mono text-[11px] font-semibold cursor-pointer ${
                        selected
                          ? 'bg-wine text-white'
                          : 'bg-oat text-ink hover:bg-divider'
                      }`}
                    >
                      {code}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={prefCourseInput}
                  onChange={(e) => setPrefCourseInput(e.target.value)}
                  placeholder="Add course code (e.g. CSC 301)"
                  maxLength={24}
                  className="flex-1 px-3.5 py-2 rounded-xl bg-body border border-divider text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (prefCourseInput.trim()) {
                      togglePreferredCourse(prefCourseInput);
                      setPrefCourseInput('');
                    }
                  }}
                  className="px-3.5 py-2 rounded-xl bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="matching-pref-handle"
                className="block text-xs font-semibold text-ink mb-1"
              >
                Optional Contact Handle (revealed ONLY to accepted study partners)
              </label>
              <input
                id="matching-pref-handle"
                type="text"
                value={prefHandle}
                onChange={(e) => setPrefHandle(e.target.value)}
                placeholder="e.g. @yourhandle (never shown in discovery)"
                maxLength={64}
                className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm text-ink"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-stoneWarm">
                {prefs?.onboardingComplete === false
                  ? 'Finish onboarding to appear in discovery.'
                  : 'Changes take effect immediately.'}
              </span>
              <button
                type="submit"
                disabled={savingPrefs}
                className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {savingPrefs ? 'Saving...' : 'Save Preferences'}
              </button>
            </div>
          </form>

          {/* Blocked Students Management */}
          <div className="lg:col-span-4 card-float p-5 space-y-3">
            <h3 className="font-serif text-lg font-semibold text-ink">
              Blocked Students ({blocks.length})
            </h3>
            <p className="text-xs text-slateWarm leading-relaxed">
              Blocked students cannot see you in discovery, send requests, or access past 1-to-1 chats.
            </p>
            {blocks.length === 0 ? (
              <p className="text-xs text-stoneWarm py-3">You have not blocked any students.</p>
            ) : (
              <div className="space-y-2.5">
                {blocks.map((b) => (
                  <div
                    key={b.blockedUserId}
                    className="p-3 rounded-xl bg-body flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink truncate">{b.displayName}</p>
                      <p className="text-[11px] text-stoneWarm truncate">
                        {[b.institutionShortName, b.academicLevel].filter(Boolean).join(' · ') ||
                          'Blocked'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === b.blockedUserId}
                      onClick={() => void handleUnblock(b.blockedUserId)}
                      className="px-3 py-1 rounded-full bg-oat hover:bg-divider text-ink text-[11px] font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Send Request Modal */}
      {requestModalCandidate ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="send-partner-request-title"
          className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4"
        >
          <div className="card-float max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3
                  id="send-partner-request-title"
                  className="font-serif text-xl font-semibold text-ink"
                >
                  Request {requestModalCandidate.firstName} as Study Partner
                </h3>
                <p className="text-xs text-slateWarm mt-0.5">
                  {formatAcademicLine(requestModalCandidate)} · Expires in 7 days if unanswered.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close request modal"
                onClick={() => setRequestModalCandidate(null)}
                className="text-stoneWarm hover:text-ink cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={(e) => void handleSendRequest(e)} className="space-y-4">
              {requestError ? (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-wineSoft/80 border border-wine/30 text-xs text-ink leading-relaxed"
                >
                  {requestError}
                </div>
              ) : null}
              {enrolledCourses.length > 0 ? (
                <div>
                  <label
                    htmlFor="partner-req-course"
                    className="block text-xs font-semibold text-ink mb-1.5"
                  >
                    Focus Course (optional)
                  </label>
                  <select
                    id="partner-req-course"
                    value={requestCourseOfferingId}
                    onChange={(e) => setRequestCourseOfferingId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm text-ink"
                  >
                    <option value="">General study partnership</option>
                    {enrolledCourses.map((c) => (
                      <option key={c.courseOfferingId} value={c.courseOfferingId}>
                        {c.courseCode} · {c.title}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="partner-req-note"
                  className="block text-xs font-semibold text-ink mb-1.5"
                >
                  Short Intro Note (optional, max 140 chars)
                </label>
                <textarea
                  id="partner-req-note"
                  rows={3}
                  maxLength={140}
                  value={requestNote}
                  onChange={(e) => setRequestNote(e.target.value)}
                  placeholder="e.g. Want to drill CSC 301 past questions twice a week in the evenings?"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm text-ink resize-none"
                />
                <p className="text-[11px] text-stoneWarm text-right mt-1">
                  {requestNote.length}/140
                </p>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRequestModalCandidate(null)}
                  className="px-4 py-2 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === requestModalCandidate.candidateId}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Send size={13} aria-hidden="true" />
                  <span>
                    {busyId === requestModalCandidate.candidateId
                      ? 'Sending...'
                      : 'Send 1-to-1 Request'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.partner.firstName ?? 'study partner'}?`}
        description="Removing this study partnership immediately revokes access to your private 1-to-1 conversation for both students."
        confirmLabel="Remove partner"
        submittingLabel="Removing..."
        submitting={Boolean(removeTarget && busyId === removeTarget.id)}
        tone="destructive"
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => void handleConfirmRemovePartner()}
      />

      <ConfirmDialog
        open={Boolean(blockTarget)}
        title={`Block ${blockTarget?.displayName ?? 'this student'}?`}
        description="Blocking immediately ends any active partnership, cancels pending requests, revokes 1-to-1 DM access, and hides you from each other in discovery."
        confirmLabel="Block student"
        submittingLabel="Blocking..."
        submitting={Boolean(blockTarget && busyId === blockTarget.userId)}
        tone="destructive"
        onCancel={() => setBlockTarget(null)}
        onConfirm={() => void handleConfirmBlock()}
      />
    </section>
  );
}
