import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, Flag, Info, Plus, RefreshCw, Sparkles, X } from 'lucide-react';
import {
  apiClient,
  isApiConfigured,
  type AcademicLevel,
  type AcademicSemester,
  type CourseFlagSignalType,
  type CourseSuggestionItem,
  type CourseSuggestionsApiResponse,
  type CourseVerificationStatus
} from '../../lib/apiClient';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import { trackAnalyticsEvent } from '../../lib/analyticsClient';

export interface CourseSuggestionsPanelProps {
  programmeId?: string | null;
  academicLevel?: AcademicLevel;
  semester?: AcademicSemester;
  compact?: boolean;
  onCoursesUpdated?: () => void;
  showToast?: (message: string) => void;
}

export const VERIFICATION_LABELS: Record<
  CourseVerificationStatus,
  { label: string; className: string; description: string }
> = {
  official: {
    label: 'Official',
    className: 'bg-emerald-50 text-emerald-800 border border-emerald-200/80',
    description: 'Verified against an official university handbook or department list.'
  },
  curated: {
    label: 'Curated',
    className: 'bg-oat text-ink border border-stoneWarm/20',
    description: 'Seeded from curated curriculum data and updated as official lists are published.'
  },
  student_proposed: {
    label: 'Student Proposed',
    className: 'bg-amber-50 text-amber-800 border border-amber-200/80',
    description: 'Submitted by students in this programme. Student confirmations never mark a course Official.'
  }
};

export const FLAG_SIGNAL_OPTIONS: Array<{ value: CourseFlagSignalType; label: string }> = [
  { value: 'semester_change', label: 'Wrong semester (1st vs 2nd)' },
  { value: 'level_change', label: 'Wrong level (e.g. 200L vs 300L)' },
  { value: 'title_change', label: 'Incorrect course title' },
  { value: 'code_change', label: 'Incorrect course code' },
  { value: 'potential_equivalence', label: 'Duplicate or equivalent course' },
  { value: 'missing_course', label: 'Course no longer offered / changed' }
];

export function CourseSuggestionsPanel({
  programmeId,
  academicLevel,
  semester,
  compact = false,
  onCoursesUpdated,
  showToast
}: CourseSuggestionsPanelProps) {
  const [firstSemData, setFirstSemData] = useState<CourseSuggestionsApiResponse | null>(null);
  const [secondSemData, setSecondSemData] = useState<CourseSuggestionsApiResponse | null>(null);
  const [activeSemesterTab, setActiveSemesterTab] = useState<'all' | AcademicSemester>(
    semester ?? 'all'
  );
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [busyOfferingId, setBusyOfferingId] = useState<string | null>(null);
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

  // Flag incorrect course info inline state
  const [flaggingItem, setFlaggingItem] = useState<CourseSuggestionItem | null>(null);
  const [flagType, setFlagType] = useState<CourseFlagSignalType>('semester_change');
  const [flagNote, setFlagNote] = useState('');
  const [flagSubmitting, setFlagSubmitting] = useState(false);
  const [flagError, setFlagError] = useState<string | null>(null);

  useEffect(() => {
    if (semester) {
      setActiveSemesterTab(semester);
      setProposalSemester(semester);
    } else {
      setActiveSemesterTab('all');
    }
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

    const loadBoth = !semester;
    const promises = loadBoth
      ? [
          apiClient.fetchCourseSuggestions({
            programmeId: programmeId ?? undefined,
            academicLevel,
            semester: 'first',
            signal: controller.signal
          }),
          apiClient.fetchCourseSuggestions({
            programmeId: programmeId ?? undefined,
            academicLevel,
            semester: 'second',
            signal: controller.signal
          })
        ]
      : [
          apiClient.fetchCourseSuggestions({
            programmeId: programmeId ?? undefined,
            academicLevel,
            semester,
            signal: controller.signal
          })
        ];

    Promise.all(promises)
      .then((results) => {
        if (controller.signal.aborted) return;
        const totalDisplayed = results.reduce((sum, r) => sum + (r?.items?.length ?? 0), 0);
        if (totalDisplayed > 0) {
          trackAnalyticsEvent('course_suggestions_viewed', {
            count: totalDisplayed,
            compact
          });
        }
        if (loadBoth) {
          const [firstRes, secondRes] = results;
          setFirstSemData(firstRes ?? null);
          setSecondSemData(secondRes ?? null);
          const confirmedIds = [
            ...(firstRes?.items ?? []),
            ...(secondRes?.items ?? [])
          ]
            .filter((item) => item.isConfirmedByMe)
            .map((item) => item.courseOfferingId);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const id of confirmedIds) next.add(id);
            return next;
          });
        } else {
          const singleRes = results[0] ?? null;
          if (semester === 'second') {
            setFirstSemData(null);
            setSecondSemData(singleRes);
          } else {
            setFirstSemData(singleRes);
            setSecondSemData(null);
          }
          setSelectedIds((prev) => {
            const next = new Set(prev);
            for (const item of singleRes?.items ?? []) {
              if (item.isConfirmedByMe) next.add(item.courseOfferingId);
            }
            return next;
          });
        }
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

  const primaryMeta = firstSemData ?? secondSemData;

  const firstItems = useMemo(() => firstSemData?.items ?? [], [firstSemData]);
  const secondItems = useMemo(() => secondSemData?.items ?? [], [secondSemData]);
  const allItems = useMemo(() => [...firstItems, ...secondItems], [firstItems, secondItems]);

  const unconfirmedItems = useMemo(
    () => allItems.filter((item) => !item.isConfirmedByMe),
    [allItems]
  );

  const semesterSections = useMemo(() => {
    const sortCompact = (items: CourseSuggestionItem[]) =>
      compact
        ? [...items]
            .sort((a, b) => Number(a.isConfirmedByMe) - Number(b.isConfirmedByMe))
            .slice(0, 6)
        : items;

    const sections: Array<{
      semester: AcademicSemester;
      label: string;
      items: CourseSuggestionItem[];
      totalUnits: number;
    }> = [];

    if ((activeSemesterTab === 'all' || activeSemesterTab === 'first') && firstSemData) {
      const list = sortCompact(firstItems);
      sections.push({
        semester: 'first',
        label: 'First Semester',
        items: list,
        totalUnits: firstItems.reduce((sum, item) => sum + item.units, 0)
      });
    }
    if ((activeSemesterTab === 'all' || activeSemesterTab === 'second') && secondSemData) {
      const list = sortCompact(secondItems);
      sections.push({
        semester: 'second',
        label: 'Second Semester',
        items: list,
        totalUnits: secondItems.reduce((sum, item) => sum + item.units, 0)
      });
    }
    return sections;
  }, [activeSemesterTab, compact, firstItems, firstSemData, secondItems, secondSemData]);

  const pendingConfirmIds = useMemo(() => {
    return allItems
      .filter((item) => selectedIds.has(item.courseOfferingId) && !item.isConfirmedByMe)
      .map((item) => item.courseOfferingId);
  }, [allItems, selectedIds]);

  const handleConfirmSingle = useCallback(
    async (item: CourseSuggestionItem) => {
      if (confirming || busyOfferingId) return;
      setBusyOfferingId(item.courseOfferingId);
      setError(null);
      try {
        await apiClient.confirmCourses({
          courseOfferingIds: [item.courseOfferingId],
          academicSession: item.academicSession || primaryMeta?.academicSession
        });
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.add(item.courseOfferingId);
          return next;
        });
        showToast?.(`Confirmed ${item.courseCode} — added to your semester workspace.`);
        setReloadTick((t) => t + 1);
        onCoursesUpdated?.();
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setError(msg);
        showToast?.(msg);
      } finally {
        setBusyOfferingId(null);
      }
    },
    [confirming, busyOfferingId, primaryMeta?.academicSession, onCoursesUpdated, showToast]
  );

  const handleToggleItem = useCallback(
    async (item: CourseSuggestionItem) => {
      if (confirming || busyOfferingId) return;

      // Clicking the confirmed action removes the course from the student's workspace
      if (item.isConfirmedByMe) {
        setBusyOfferingId(item.courseOfferingId);
        setError(null);
        try {
          await apiClient.dropCourse(item.courseOfferingId);
          setSelectedIds((prev) => {
            const next = new Set(prev);
            next.delete(item.courseOfferingId);
            return next;
          });
          showToast?.(`Removed ${item.courseCode} from your semester courses`);
          setReloadTick((t) => t + 1);
          onCoursesUpdated?.();
        } catch (err) {
          const msg = formatApiErrorForUi(err).error;
          setError(msg);
          showToast?.(msg);
        } finally {
          setBusyOfferingId(null);
        }
        return;
      }

      // Toggle pending batch selection (+ selects, ✓ unselects)
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(item.courseOfferingId)) {
          next.delete(item.courseOfferingId);
        } else {
          next.add(item.courseOfferingId);
        }
        return next;
      });
    },
    [confirming, busyOfferingId, onCoursesUpdated, showToast]
  );

  const handleConfirmSelected = useCallback(async () => {
    if (confirming || pendingConfirmIds.length === 0) return;
    setConfirming(true);
    setError(null);
    try {
      const res = await apiClient.confirmCourses({
        courseOfferingIds: pendingConfirmIds,
        academicSession: primaryMeta?.academicSession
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
  }, [confirming, pendingConfirmIds, primaryMeta?.academicSession, onCoursesUpdated, showToast]);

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
          programmeId: programmeId ?? undefined,
          courseCode: code,
          title,
          academicLevel: proposalLevel,
          semester: proposalSemester,
          units: proposalUnits,
          academicSession: primaryMeta?.academicSession
        });
        setProposalCode('');
        setProposalTitle('');
        setProposalOpen(false);
        showToast?.(
          res.wasReused
            ? `Added existing course ${res.courseCode} to your semester courses.`
            : `Added ${res.courseCode} as a Student Proposed course.`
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
      programmeId,
      proposalLevel,
      proposalSemester,
      proposalUnits,
      primaryMeta?.academicSession,
      onCoursesUpdated,
      showToast
    ]
  );

  const handleSubmitFlag = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!flaggingItem || flagSubmitting) return;
      const trimmedNote = flagNote.trim();
      if (trimmedNote.length < 5) {
        setFlagError('Please include a short description (at least 5 characters) of what looks wrong.');
        return;
      }
      setFlagSubmitting(true);
      setFlagError(null);
      try {
        await apiClient.flagCourseIssue(flaggingItem.courseOfferingId, {
          signalType: flagType,
          note: trimmedNote
        });
        showToast?.(
          `Flagged ${flaggingItem.courseCode} for review. Official catalogue records remain protected.`
        );
        setFlaggingItem(null);
        setFlagNote('');
      } catch (err) {
        setFlagError(formatApiErrorForUi(err).error);
      } finally {
        setFlagSubmitting(false);
      }
    },
    [flaggingItem, flagSubmitting, flagType, flagNote, showToast]
  );

  if (!isApiConfigured) return null;

  if (loading && !primaryMeta) {
    return (
      <div className="card-float p-5 space-y-3" aria-busy="true">
        <div className="h-4 w-48 rounded bg-oat animate-pulse" />
        <div className="h-3 w-72 max-w-full rounded bg-oat/70 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="h-20 rounded-xl bg-body animate-pulse" />
          <div className="h-20 rounded-xl bg-body animate-pulse" />
        </div>
      </div>
    );
  }

  // On compact dashboard mode, hide if every likely course is already confirmed
  if (compact && primaryMeta && unconfirmedItems.length === 0 && !proposalOpen) {
    return null;
  }

  const hasBothSemesters = Boolean(firstSemData && secondSemData);

  return (
    <section
      id="likely-courses"
      className="card-float p-4 sm:p-6 space-y-4 overflow-hidden"
      aria-label="Likely semester courses"
      data-testid="adaptive-course-suggestions"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-wine/10 text-wine text-[11px] font-semibold">
              <Sparkles className="w-3 h-3" />
              Likely courses
            </span>
            {primaryMeta?.academicSession ? (
              <span className="text-[11px] text-stoneWarm font-medium">
                {primaryMeta.academicSession} · {primaryMeta.academicLevel}
              </span>
            ) : null}
          </div>
          <h2 className="mt-1.5 font-serif text-lg sm:text-xl font-semibold text-ink">
            {compact ? 'Confirm your likely semester courses' : 'Likely courses for your track'}
          </h2>
          <p className="mt-0.5 text-xs text-slateWarm leading-relaxed">
            {primaryMeta?.suggestionReason ??
              'Based on courses selected by other students in your department.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setProposalOpen((prev) => !prev)}
            className="px-3.5 py-1.5 rounded-full bg-oatSoft hover:bg-oat text-xs font-semibold text-ink inline-flex items-center gap-1.5 cursor-pointer"
          >
            {proposalOpen ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{proposalOpen ? 'Close' : 'Add missing course'}</span>
          </button>
          <button
            type="button"
            onClick={() => setReloadTick((t) => t + 1)}
            disabled={loading}
            aria-label="Refresh likely courses"
            className="p-2 rounded-full bg-body hover:bg-oatSoft text-slateWarm cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Clear distinction between student confirmation and catalogue provenance */}
      <div className="p-3 rounded-xl bg-body/80 border border-stoneWarm/15 flex items-start gap-2.5 text-[11px] text-slateWarm leading-relaxed">
        <Info className="w-3.5 h-3.5 text-wine shrink-0 mt-0.5" aria-hidden="true" />
        <p>
          <strong className="font-semibold text-ink">Likely vs Confirmed</strong> tracks your
          personal semester list. <strong className="font-semibold text-ink">Official</strong>,{' '}
          <strong className="font-semibold text-ink">Curated</strong>, and{' '}
          <strong className="font-semibold text-ink">Student Proposed</strong> show where the
          catalogue record came from — confirming a course adds it to your workspace and helps
          surface popular classes, but never overwrites official university lists.
        </p>
      </div>

      {hasBothSemesters ? (
        <div
          className="inline-flex flex-wrap bg-oat p-0.5 rounded-full text-[11px] font-semibold"
          role="group"
          aria-label="Filter likely courses by semester"
        >
          <button
            type="button"
            onClick={() => setActiveSemesterTab('all')}
            aria-pressed={activeSemesterTab === 'all'}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              activeSemesterTab === 'all' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            All ({allItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSemesterTab('first')}
            aria-pressed={activeSemesterTab === 'first'}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              activeSemesterTab === 'first' ? 'bg-wine text-white' : 'text-slateWarm hover:text-ink'
            }`}
          >
            First Semester ({firstItems.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSemesterTab('second')}
            aria-pressed={activeSemesterTab === 'second'}
            className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
              activeSemesterTab === 'second'
                ? 'bg-wine text-white'
                : 'text-slateWarm hover:text-ink'
            }`}
          >
            Second Semester ({secondItems.length})
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="p-3 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink flex flex-wrap items-center justify-between gap-3"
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
            <p className="text-xs text-slateWarm mt-0.5 leading-relaxed">
              Missing a course from your current semester? Add it here so you can organize notes,
              materials, and quizzes right away. New entries are marked{' '}
              <strong className="font-semibold text-ink">Student Proposed</strong> (never Official).
              Official catalogue records cannot be edited by students.
            </p>
          </div>
          {proposalError ? (
            <p role="alert" className="text-xs text-wine font-medium">
              {proposalError}
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
          <div className="flex flex-wrap justify-end gap-2 pt-1">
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

      {flaggingItem ? (
        <form
          onSubmit={handleSubmitFlag}
          className="p-4 rounded-2xl bg-body border border-wine/25 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Report incorrect course info · {flaggingItem.courseCode}
              </h3>
              <p className="text-xs text-slateWarm mt-0.5">
                Your report is logged for review without modifying official university course lists.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setFlaggingItem(null);
                setFlagError(null);
              }}
              aria-label="Close issue report form"
              className="p-1 rounded-full hover:bg-oat text-slateWarm cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {flagError ? (
            <p role="alert" className="text-xs text-wine font-medium">
              {flagError}
            </p>
          ) : null}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="flag-signal-type" className="block text-[11px] font-semibold text-ink mb-1">
                What looks wrong?
              </label>
              <select
                id="flag-signal-type"
                value={flagType}
                onChange={(e) => setFlagType(e.target.value as CourseFlagSignalType)}
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              >
                {FLAG_SIGNAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="flag-note" className="block text-[11px] font-semibold text-ink mb-1">
                Short explanation (min 5 chars)
              </label>
              <input
                id="flag-note"
                type="text"
                required
                minLength={5}
                maxLength={400}
                value={flagNote}
                onChange={(e) => setFlagNote(e.target.value)}
                placeholder="e.g. Moved to Second Semester this session"
                className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setFlaggingItem(null)}
              className="px-4 py-1.5 rounded-full bg-white border border-stoneWarm/25 text-xs font-semibold text-slateWarm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={flagSubmitting}
              className="px-4 py-1.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {flagSubmitting ? 'Sending...' : 'Submit report'}
            </button>
          </div>
        </form>
      ) : null}

      {allItems.length === 0 ? (
        <p className="text-xs text-slateWarm py-2">
          No likely courses found for this track yet. Use{' '}
          <strong className="font-semibold text-ink">Add missing course</strong> above to register
          your semester courses.
        </p>
      ) : (
        <div className="space-y-5">
          {semesterSections.map((section) => (
            <div key={section.semester} className="space-y-2.5">
              {semesterSections.length > 1 || !compact ? (
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-stoneWarm/15">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-ink">
                    {section.label}
                  </h3>
                  <span className="text-[11px] text-stoneWarm font-medium">
                    {section.items.length}{' '}
                    {section.items.length === 1 ? 'course' : 'courses'} · {section.totalUnits}{' '}
                    {section.totalUnits === 1 ? 'unit' : 'units'}
                  </span>
                </div>
              ) : null}

              {section.items.length === 0 ? (
                <p className="text-xs text-slateWarm py-1">
                  No likely courses listed for {section.label} yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {section.items.map((item) => {
                    const isSelected = selectedIds.has(item.courseOfferingId);
                    const isBusyThis = busyOfferingId === item.courseOfferingId;
                    const verificationMeta = VERIFICATION_LABELS[item.verificationStatus];
                    return (
                      <div
                        key={item.courseOfferingId}
                        className={`p-3.5 rounded-2xl border transition-colors flex flex-col justify-between gap-3 min-w-0 ${
                          item.isConfirmedByMe
                            ? 'bg-emerald-50/40 border-emerald-200/70'
                            : isSelected
                              ? 'bg-wine/5 border-wine/40'
                              : 'bg-body/70 border-stoneWarm/15 hover:border-stoneWarm/30'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5 min-w-0">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono text-xs font-bold text-ink">
                                {item.courseCode}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                                  item.isConfirmedByMe
                                    ? 'bg-emerald-100/80 border-emerald-300 text-emerald-900'
                                    : 'bg-white border-stoneWarm/20 text-slateWarm'
                                }`}
                              >
                                {item.statusBadge}
                              </span>
                              <span
                                title={verificationMeta.description}
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${verificationMeta.className}`}
                              >
                                {verificationMeta.label}
                              </span>
                            </div>
                            <p className="text-xs font-medium text-ink leading-snug break-words">
                              {item.title}
                            </p>
                            <div className="flex items-center gap-2 flex-wrap text-[11px] text-stoneWarm">
                              <span>
                                {item.semester === 'first' ? 'First Semester' : 'Second Semester'} ·{' '}
                                {item.units} {item.units === 1 ? 'unit' : 'units'}
                              </span>
                              {item.isMostStudentsTaking && item.mostStudentsLabel ? (
                                <span className="inline-flex px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-semibold">
                                  {item.mostStudentsLabel}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={confirming || isBusyThis}
                            onClick={() => void handleToggleItem(item)}
                            title={
                              item.isConfirmedByMe
                                ? `Remove ${item.courseCode} from your courses`
                                : isSelected
                                  ? `Unselect ${item.courseCode}`
                                  : `Select ${item.courseCode} for batch confirmation`
                            }
                            aria-label={
                              item.isConfirmedByMe
                                ? `Remove confirmed course ${item.courseCode}`
                                : isSelected
                                  ? `Remove ${item.courseCode} from selection`
                                  : `Add ${item.courseCode}`
                            }
                            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                              item.isConfirmedByMe
                                ? 'bg-emerald-600 hover:bg-wine text-white'
                                : isSelected
                                  ? 'bg-wine hover:bg-wineHover text-white'
                                  : 'bg-white border border-stoneWarm/30 text-ink hover:border-wine hover:text-wine'
                            }`}
                          >
                            {item.isConfirmedByMe || isSelected ? (
                              <Check className="w-4 h-4" />
                            ) : (
                              <Plus className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-stoneWarm/10">
                          {item.isConfirmedByMe ? (
                            <button
                              type="button"
                              disabled={confirming || isBusyThis}
                              onClick={() => void handleToggleItem(item)}
                              className="text-[11px] font-semibold text-slateWarm hover:text-wine cursor-pointer disabled:opacity-50"
                            >
                              {isBusyThis ? 'Removing...' : 'Remove from my courses'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={confirming || isBusyThis}
                              onClick={() => void handleConfirmSingle(item)}
                              className="px-3 py-1 rounded-full bg-wineSoft hover:bg-wine hover:text-white text-wineSoftInk text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              {isBusyThis ? 'Confirming...' : "Confirm — I'm taking this"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setFlaggingItem(item);
                              setFlagType('semester_change');
                              setFlagNote('');
                              setFlagError(null);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] text-stoneWarm hover:text-ink cursor-pointer"
                            aria-label={`Report incorrect info for ${item.courseCode}`}
                          >
                            <Flag className="w-3 h-3" />
                            <span>Report issue</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {pendingConfirmIds.length > 0 ? (
        <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-stoneWarm/15">
          <p className="text-xs text-slateWarm">
            <strong className="font-semibold text-ink">{pendingConfirmIds.length}</strong>{' '}
            {pendingConfirmIds.length === 1 ? 'course' : 'courses'} selected — confirm to add to your
            workspace.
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
