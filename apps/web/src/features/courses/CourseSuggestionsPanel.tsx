import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  apiClient,
  isApiConfigured,
  type AcademicLevel,
  type AcademicSemester,
  type CourseSuggestionItem,
  type CourseSuggestionsApiResponse,
  type CourseVerificationStatus
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';

export interface CourseSuggestionsPanelProps {
  programmeId?: string | null;
  academicLevel?: AcademicLevel;
  semester?: AcademicSemester;
  compact?: boolean;
  onCoursesUpdated?: () => void;
  showToast?: (message: string) => void;
}

const VERIFICATION_LABELS: Record<
  CourseVerificationStatus,
  { label: string; className: string }
> = {
  official: {
    label: 'Official',
    className: 'bg-emerald-50 text-emerald-800 border border-emerald-200/80'
  },
  curated: {
    label: 'Curated',
    className: 'bg-oat text-ink border border-stoneWarm/20'
  },
  student_proposed: {
    label: 'Student Proposed',
    className: 'bg-amber-50 text-amber-800 border border-amber-200/80'
  }
};

export function CourseSuggestionsPanel({
  programmeId,
  academicLevel,
  semester,
  compact = false,
  onCoursesUpdated,
  showToast
}: CourseSuggestionsPanelProps) {
  const [data, setData] = useState<CourseSuggestionsApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);

  // Add missing course proposal form
  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposalCode, setProposalCode] = useState('');
  const [proposalTitle, setProposalTitle] = useState('');
  const [proposalUnits, setProposalUnits] = useState(3);
  const [proposalSemester, setProposalSemester] = useState<AcademicSemester>(semester ?? 'first');
  const [proposalLevel, setProposalLevel] = useState<AcademicLevel>(academicLevel ?? '300L');
  const [proposalSubmitting, setProposalSubmitting] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);

  useEffect(() => {
    if (semester) setProposalSemester(semester);
  }, [semester]);

  useEffect(() => {
    if (academicLevel) setProposalLevel(academicLevel);
  }, [academicLevel]);

  useEffect(() => {
    if (!isApiConfigured) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    apiClient
      .fetchCourseSuggestions({
        programmeId: programmeId ?? undefined,
        academicLevel,
        semester,
        signal: controller.signal
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        setSelectedIds(
          new Set(res.items.filter((item) => item.isConfirmedByMe).map((item) => item.courseOfferingId))
        );
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [programmeId, academicLevel, semester, reloadTick]);

  const unconfirmedItems = useMemo(
    () => (data?.items ?? []).filter((item) => !item.isConfirmedByMe),
    [data]
  );

  const visibleItems = useMemo(() => {
    const items = data?.items ?? [];
    if (!compact) return items;
    // In Dashboard compact view, prioritize unconfirmed "Likely" suggestions first
    return [...items]
      .sort((a, b) => Number(a.isConfirmedByMe) - Number(b.isConfirmedByMe))
      .slice(0, 6);
  }, [data, compact]);

  const pendingConfirmIds = useMemo(() => {
    if (!data) return [];
    return data.items
      .filter((item) => selectedIds.has(item.courseOfferingId) && !item.isConfirmedByMe)
      .map((item) => item.courseOfferingId);
  }, [data, selectedIds]);

  const toggleSelect = useCallback((item: CourseSuggestionItem) => {
    if (item.isConfirmedByMe) return;
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(item.courseOfferingId)) {
        next.delete(item.courseOfferingId);
      } else {
        next.add(item.courseOfferingId);
      }
      return next;
    });
  }, []);

  const handleConfirmSelected = useCallback(async () => {
    if (confirming || pendingConfirmIds.length === 0) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await apiClient.confirmCourses({
        courseOfferingIds: pendingConfirmIds,
        academicSession: data?.academicSession
      });
      showToast?.(
        `Confirmed ${res.confirmedCount} ${res.confirmedCount === 1 ? 'course' : 'courses'} for ${res.academicSession}`
      );
      setReloadTick((t) => t + 1);
      onCoursesUpdated?.();
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setError(msg);
      showToast?.(msg);
    } finally {
      setConfirming(false);
    }
  }, [confirming, pendingConfirmIds, data?.academicSession, onCoursesUpdated, showToast]);

  const handleSubmitProposal = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (proposalSubmitting) return;
      const code = proposalCode.trim();
      const title = proposalTitle.trim();
      if (code.length < 3 || title.length < 3) {
        setProposalError('Enter both a valid course code (e.g. CSC 315) and course title.');
        return;
      }

      setProposalSubmitting(true);
      setProposalError(null);
      try {
        const res = await apiClient.proposeCourse({
          courseCode: code,
          title,
          academicLevel: proposalLevel,
          semester: proposalSemester,
          units: proposalUnits,
          academicSession: data?.academicSession
        });
        setProposalCode('');
        setProposalTitle('');
        setProposalOpen(false);
        showToast?.(
          res.wasReused
            ? `Added existing course ${res.courseCode} to your semester courses.`
            : `Added ${res.courseCode} as a student-proposed course.`
        );
        setReloadTick((t) => t + 1);
        onCoursesUpdated?.();
      } catch (err) {
        setProposalError(formatApiErrorForUi(err).error);
      } finally {
        setProposalSubmitting(false);
      }
    },
    [
      proposalSubmitting,
      proposalCode,
      proposalTitle,
      proposalLevel,
      proposalSemester,
      proposalUnits,
      data?.academicSession,
      onCoursesUpdated,
      showToast
    ]
  );

  if (!isApiConfigured) return null;

  if (loading && !data) {
    return (
      <div className="card-float p-5 space-y-3" aria-busy="true">
        <div className="h-4 w-48 rounded bg-oat animate-pulse" />
        <div className="h-3 w-72 rounded bg-oat/70 animate-pulse" />
        <div className="grid sm:grid-cols-2 gap-3 pt-1">
          <div className="h-20 rounded-xl bg-body animate-pulse" />
          <div className="h-20 rounded-xl bg-body animate-pulse" />
        </div>
      </div>
    );
  }

  // On compact dashboard mode, hide if every suggested course is already confirmed
  if (compact && data && unconfirmedItems.length === 0 && !proposalOpen) {
    return null;
  }

  return (
    <section
      className="card-float p-5 sm:p-6 space-y-4"
      aria-label="Suggested semester courses"
      data-testid="adaptive-course-suggestions"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-wine/10 text-wine text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" />
              Likely courses
            </span>
            {data?.academicSession ? (
              <span className="text-[11px] text-stoneWarm font-medium">
                {data.academicSession} · {data.academicLevel}
              </span>
            ) : null}
          </div>
          <h2 className="mt-1.5 font-serif text-lg sm:text-xl font-semibold text-ink">
            {compact ? 'Confirm your semester courses' : 'Suggested courses for your track'}
          </h2>
          <p className="mt-0.5 text-xs text-slateWarm">
            {data?.suggestionReason ??
              'Based on courses selected by other students in your department.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setProposalOpen((prev) => !prev)}
            className="px-3.5 py-1.5 rounded-full bg-oatSoft hover:bg-oat text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {proposalOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            {proposalOpen ? 'Close' : 'Add missing course'}
          </button>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            disabled={loading}
            aria-label="Refresh course suggestions"
            className="p-2 rounded-full bg-body hover:bg-oatSoft text-slateWarm cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            className="px-3 py-1 rounded-full bg-wine text-white font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : null}

      {proposalOpen ? (
        <form
          onSubmit={handleSubmitProposal}
          className="p-4 rounded-2xl bg-body border border-stoneWarm/20 space-y-3"
        >
          <div>
            <h3 className="text-sm font-semibold text-ink">Add a missing course</h3>
            <p className="text-xs text-slateWarm mt-0.5">
              Missing a course from your current semester? Add it here so you can organize notes,
              materials, and quizzes right away. New entries are marked{' '}
              <strong className="font-semibold text-ink">Student Proposed</strong> until verified.
            </p>
          </div>
          {proposalError ? (
            <p role="alert" className="text-xs text-wine font-medium">
              {proposalError}
            </p>
          ) : null}
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="proposal-code" className="block text-[11px] font-semibold text-ink mb-1">
                Course code
              </label>
              <input
                id="proposal-code"
                type="text"
                required
                maxLength={24}
                value={proposalCode}
                onChange={(e) => setProposalCode(e.target.value)}
                placeholder="e.g. CSC 315"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              />
            </div>
            <div>
              <label htmlFor="proposal-title" className="block text-[11px] font-semibold text-ink mb-1">
                Course title
              </label>
              <input
                id="proposal-title"
                type="text"
                required
                maxLength={140}
                value={proposalTitle}
                onChange={(e) => setProposalTitle(e.target.value)}
                placeholder="e.g. Compiler Construction"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="proposal-level" className="block text-[11px] font-semibold text-ink mb-1">
                Level
              </label>
              <select
                id="proposal-level"
                value={proposalLevel}
                onChange={(e) => setProposalLevel(e.target.value as AcademicLevel)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              >
                {(['100L', '200L', '300L', '400L', '500L'] as const).map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proposal-sem" className="block text-[11px] font-semibold text-ink mb-1">
                Semester
              </label>
              <select
                id="proposal-sem"
                value={proposalSemester}
                onChange={(e) => setProposalSemester(e.target.value as AcademicSemester)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              >
                <option value="first">First Semester</option>
                <option value="second">Second Semester</option>
              </select>
            </div>
            <div>
              <label htmlFor="proposal-units" className="block text-[11px] font-semibold text-ink mb-1">
                Units
              </label>
              <select
                id="proposal-units"
                value={proposalUnits}
                onChange={(e) => setProposalUnits(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              >
                {[1, 2, 3, 4, 5, 6].map((u) => (
                  <option key={u} value={u}>
                    {u} {u === 1 ? 'unit' : 'units'}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setProposalOpen(false)}
              className="px-4 py-1.5 rounded-full bg-white border border-stoneWarm/25 text-xs font-semibold text-slateWarm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={proposalSubmitting}
              className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {proposalSubmitting ? 'Saving...' : 'Add & enroll'}
            </button>
          </div>
        </form>
      ) : null}

      {visibleItems.length === 0 ? (
        <p className="text-xs text-slateWarm py-2">
          No suggested courses found for this track yet. Use{' '}
          <strong className="font-semibold text-ink">Add missing course</strong> above to register
          your semester courses.
        </p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {visibleItems.map((item) => {
            const isSelected = selectedIds.has(item.courseOfferingId);
            const verificationMeta = VERIFICATION_LABELS[item.verificationStatus];
            return (
              <div
                key={item.courseOfferingId}
                className={`p-3.5 rounded-2xl border transition-colors flex items-start justify-between gap-3 ${
                  item.isConfirmedByMe
                    ? 'bg-emerald-50/40 border-emerald-200/70'
                    : isSelected
                      ? 'bg-wine/5 border-wine/40'
                      : 'bg-body/70 border-stoneWarm/15 hover:border-stoneWarm/30'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-ink">{item.courseCode}</span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-stoneWarm/20 text-slateWarm">
                      {item.statusBadge}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${verificationMeta.className}`}
                    >
                      {verificationMeta.label}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-ink leading-snug">{item.title}</p>
                  <div className="flex items-center gap-2 flex-wrap text-[11px] text-stoneWarm">
                    <span>
                      {item.semester === 'first' ? '1st Sem' : '2nd Sem'} · {item.units}{' '}
                      {item.units === 1 ? 'unit' : 'units'}
                    </span>
                    {item.isMostStudentsTaking && item.mostStudentsLabel ? (
                      <span className="text-wine font-semibold">{item.mostStudentsLabel}</span>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={item.isConfirmedByMe || confirming}
                  onClick={() => toggleSelect(item)}
                  aria-label={
                    item.isConfirmedByMe
                      ? `${item.courseCode} confirmed`
                      : isSelected
                        ? `Remove ${item.courseCode} from selection`
                        : `Select ${item.courseCode}`
                  }
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    item.isConfirmedByMe
                      ? 'bg-emerald-600 text-white cursor-default'
                      : isSelected
                        ? 'bg-wine text-white cursor-pointer'
                        : 'bg-white border border-stoneWarm/30 text-ink hover:border-wine hover:text-wine cursor-pointer'
                  }`}
                >
                  {item.isConfirmedByMe || isSelected ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {pendingConfirmIds.length > 0 ? (
        <div className="pt-1 flex flex-wrap items-center justify-between gap-3 border-t border-stoneWarm/15">
          <p className="text-xs text-slateWarm">
            <strong className="font-semibold text-ink">{pendingConfirmIds.length}</strong>{' '}
            {pendingConfirmIds.length === 1 ? 'course' : 'courses'} ready to confirm.
          </p>
          <button
            type="button"
            disabled={confirming}
            onClick={handleConfirmSelected}
            className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            {confirming
              ? 'Confirming...'
              : `Confirm ${pendingConfirmIds.length} ${
                  pendingConfirmIds.length === 1 ? 'course' : 'courses'
                }`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
