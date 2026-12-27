import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowLeft, Check, Plus } from 'lucide-react';
import { AuthFrame } from '../auth/AuthFrame';
import { Segments } from '../landing/components/Segments';
import { useSession } from '../../context/SessionContext';
import { resolvePostOnboardingDestination } from '../../lib/navigationGuards';
import { trackAnalyticsEvent } from '../../lib/analyticsClient';
import { isFirstTimeOnboardingProfile } from '../../lib/workspaceHydration';
import {
  apiClient,
  type AcademicCourseOffering,
  type AcademicDepartment,
  type AcademicInstitution,
  type AcademicLevel,
  type AcademicProgramme,
  type AcademicSemester,
  type CourseSuggestionItem,
  type StudyStyle
} from '../../lib/apiClient';
import { sortOnboardingOfferings } from '../courses/coursesController';
import {
  applyBackendProfileToOnboardingSelection,
  buildOnboardingApiPayload,
  buildOnboardingTrackKey,
  clearOnDepartmentChange,
  clearOnInstitutionChange,
  clearOnLevelOrSemesterChange,
  clearOnProgrammeChange,
  filterValidCourseOfferingIds,
  formatApiErrorForUi,
  toAcademicLevel,
  type OnboardingDirtySections,
  type OnboardingSelectionState
} from './onboardingController';
import { SetupCard } from './SetupCard';

const LEVEL_OPTIONS: AcademicLevel[] = ['100L', '200L', '300L', '400L', '500L'];
const SEMESTER_OPTIONS: Array<{ value: AcademicSemester; label: string }> = [
  { value: 'first', label: 'First semester' },
  { value: 'second', label: 'Second semester' }
];

const STEP_NAMES = ['Programme', 'Courses', 'Study style'];
const STYLE_OPTIONS: Array<{ value: StudyStyle; label: string; hint: string }> = [
  { value: 'quiet', label: 'Quiet', hint: 'Read side by side, talk after' },
  { value: 'discussion', label: 'Discussion', hint: 'Talk every topic through' },
  { value: 'mixed', label: 'Mixed', hint: 'A bit of both' }
];

/** Every pick on these steps looks the same: oat until chosen, then wine. */
const choice = (on: boolean) =>
  `cursor-pointer rounded-[18px] font-semibold transition-colors ${on ? 'bg-wine text-white' : 'bg-oat text-ink hover:bg-oatDeep'}`;

function RetryNote({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="auth-note flex flex-wrap items-center justify-between gap-3">
      <span>{message}</span>
      <button type="button" onClick={onRetry} className="btn btn-sm btn-primary">
        Try again
      </button>
    </div>
  );
}

export function OnboardingPage() {
  const { profile, saveOnboarding, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const postOnboardingDestination = resolvePostOnboardingDestination(searchParams.get('next'));

  const [step, setStep] = useState<1 | 2 | 3 | 'personalizing' | 'updating'>(1);
  const [saved, setSaved] = useState(false);
  const stepRef = useRef<HTMLDivElement>(null);
  const lastStepRef = useRef(step);
  const [courseSemesterFilter, setCourseSemesterFilter] = useState<'all' | AcademicSemester>('all');
  const isFirstTimeSetup = isFirstTimeOnboardingProfile(profile);

  const [selection, setSelection] = useState<OnboardingSelectionState>(() => {
    const initialLevel = toAcademicLevel(profile.level);
    const initialSemester = profile.activeSemester ?? 'first';
    const initialIds = profile.enrolledCourses.map((c) => c.courseOfferingId);
    const initialTrackKey = profile.programmeId
      ? buildOnboardingTrackKey({
          programmeId: profile.programmeId,
          academicLevel: initialLevel,
          activeSemester: initialSemester
        })
      : '';
    return {
      institutionId: profile.institutionId ?? '',
      departmentId: profile.departmentId ?? '',
      programmeId: profile.programmeId ?? '',
      academicLevel: initialLevel,
      activeSemester: initialSemester,
      selectedOfferingIds: initialIds,
      draftCoursesByTrack: initialTrackKey ? { [initialTrackKey]: initialIds } : {},
      studyStyle: profile.studyStyle,
      preferredSlot: profile.preferredSlot ?? undefined,
      optInMatching: profile.matchingOptIn
    };
  });

  // Track which sections the user explicitly edited so background hydration never clobbers edits.
  const dirtyRef = useRef<OnboardingDirtySections>({
    track: false,
    courses: false,
    preferences: false
  });
  const hydratedPrefillApplied = useRef(profile.backendHydrated);
  const hydratedUserIdRef = useRef<string | undefined>(profile.id);

  useEffect(() => {
    trackAnalyticsEvent('onboarding_started', { isFirstTimeSetup });
  }, [isFirstTimeSetup]);

  useEffect(() => {
    if (step === 1 || step === 2 || step === 3) {
      trackAnalyticsEvent('onboarding_step_viewed', { step });
      if (step === 2) {
        trackAnalyticsEvent('course_selection_started', {
          academicLevel: selection.academicLevel
        });
      }
    }
  }, [step, selection.academicLevel]);

  // Each step starts at its own heading, not wherever the last one was scrolled to.
  useEffect(() => {
    if (lastStepRef.current === step) return;
    lastStepRef.current = step;
    window.scrollTo(0, 0);
    stepRef.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, [step]);

  // Sync authoritative backend profile once fresh GET /api/v1/profile/me hydration completes.
  useEffect(() => {
    if (profile.id && hydratedUserIdRef.current && profile.id !== hydratedUserIdRef.current) {
      hydratedPrefillApplied.current = false;
      dirtyRef.current = { track: false, courses: false, preferences: false };
    }
    if (!profile.backendHydrated || hydratedPrefillApplied.current) return;
    hydratedPrefillApplied.current = true;
    hydratedUserIdRef.current = profile.id;
    setSelection((prev) =>
      applyBackendProfileToOnboardingSelection({
        prev,
        profile,
        dirty: dirtyRef.current
      })
    );
  }, [profile]);

  // Live catalog state (zero hardcoded LASU fallback)
  const [institutions, setInstitutions] = useState<AcademicInstitution[]>([]);
  const [institutionsLoading, setInstitutionsLoading] = useState(true);
  const [institutionsError, setInstitutionsError] = useState<string | null>(null);
  const [institutionsReloadKey, setInstitutionsReloadKey] = useState(0);

  const [departments, setDepartments] = useState<AcademicDepartment[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(false);
  const [departmentsError, setDepartmentsError] = useState<string | null>(null);
  const [departmentsReloadKey, setDepartmentsReloadKey] = useState(0);

  const [programmes, setProgrammes] = useState<AcademicProgramme[]>([]);
  const [programmesLoading, setProgrammesLoading] = useState(false);
  const [programmesError, setProgrammesError] = useState<string | null>(null);
  const [programmesReloadKey, setProgrammesReloadKey] = useState(0);

  const [offerings, setOfferings] = useState<AcademicCourseOffering[]>([]);
  const [offeringsLoading, setOfferingsLoading] = useState(false);
  const [offeringsError, setOfferingsError] = useState<string | null>(null);
  const [offeringsReloadKey, setOfferingsReloadKey] = useState(0);
  const [suggestionsByOfferingId, setSuggestionsByOfferingId] = useState<
    Map<string, CourseSuggestionItem>
  >(() => new Map());
  const [suggestionReasonText, setSuggestionReasonText] = useState<string | null>(null);
  const [proposalOpen, setProposalOpen] = useState(false);
  const [proposalCode, setProposalCode] = useState('');
  const [proposalTitle, setProposalTitle] = useState('');
  const [proposalUnits, setProposalUnits] = useState(3);
  const [proposalSubmitting, setProposalSubmitting] = useState(false);
  const [proposalError, setProposalError] = useState<string | null>(null);

  // Submission state with duplicate-submit guard
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitErrors, setSubmitErrors] = useState<string[]>([]);

  // 1. Load institutions
  useEffect(() => {
    const controller = new AbortController();
    setInstitutionsLoading(true);
    setInstitutionsError(null);

    apiClient
      .fetchInstitutions({ pilotOnly: true, signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return;
        setInstitutions(items);
        setSelection((prev) => {
          if (prev.institutionId && items.some((i) => i.id === prev.institutionId)) {
            return prev;
          }
          if (items.length === 1) {
            return { ...prev, institutionId: items[0]!.id };
          }
          return clearOnInstitutionChange(prev, '');
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setInstitutions([]);
        setInstitutionsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInstitutionsLoading(false);
        }
      });

    return () => controller.abort();
  }, [institutionsReloadKey]);

  // 2. Load departments when institutionId changes
  useEffect(() => {
    if (!selection.institutionId) {
      setDepartments([]);
      setDepartmentsError(null);
      setDepartmentsLoading(false);
      return;
    }

    const controller = new AbortController();
    setDepartmentsLoading(true);
    setDepartmentsError(null);

    apiClient
      .fetchDepartments({ institutionId: selection.institutionId, signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return;
        setDepartments(items);
        setSelection((prev) => {
          if (prev.departmentId && items.some((d) => d.id === prev.departmentId)) {
            return prev;
          }
          if (items.length === 1) {
            return { ...prev, departmentId: items[0]!.id };
          }
          return clearOnDepartmentChange(prev, '');
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setDepartments([]);
        setDepartmentsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDepartmentsLoading(false);
        }
      });

    return () => controller.abort();
  }, [selection.institutionId, departmentsReloadKey]);

  // 3. Load programmes when departmentId changes
  useEffect(() => {
    if (!selection.departmentId) {
      setProgrammes([]);
      setProgrammesError(null);
      setProgrammesLoading(false);
      return;
    }

    const controller = new AbortController();
    setProgrammesLoading(true);
    setProgrammesError(null);

    apiClient
      .fetchProgrammes({ departmentId: selection.departmentId, signal: controller.signal })
      .then((items) => {
        if (controller.signal.aborted) return;
        setProgrammes(items);
        setSelection((prev) => {
          if (prev.programmeId && items.some((p) => p.id === prev.programmeId)) {
            return prev;
          }
          const preferred =
            items.find((p) => p.programmeType === profile.programme) ?? items[0];
          if (preferred) {
            return { ...prev, programmeId: preferred.id };
          }
          return clearOnProgrammeChange(prev, '');
        });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setProgrammes([]);
        setProgrammesError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setProgrammesLoading(false);
        }
      });

    return () => controller.abort();
  }, [selection.departmentId, profile.programme, programmesReloadKey]);

  // 4. Load ALL eligible course offerings for the selected programme & academic level
  // (using the same underlying catalogue API as CoursesPage so students see all eligible
  // courses for their level, with active-semester courses prioritized first).
  useEffect(() => {
    if (!selection.programmeId) {
      setOfferings([]);
      setOfferingsError(null);
      setOfferingsLoading(false);
      return;
    }

    const controller = new AbortController();
    setOfferingsLoading(true);
    setOfferingsError(null);

    apiClient
      .fetchCourseOfferings({
        programmeId: selection.programmeId,
        academicLevel: selection.academicLevel,
        signal: controller.signal
      })
      .then((items) => {
        if (controller.signal.aborted) return;
        setOfferings(items);
        setSelection((prev) => ({
          ...prev,
          selectedOfferingIds: filterValidCourseOfferingIds(prev.selectedOfferingIds, items)
        }));
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setOfferings([]);
        setOfferingsError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setOfferingsLoading(false);
        }
      });

    // Best-effort adaptive suggestions (PRD F1.3: Likely badge, confirmation counts, >=5 threshold)
    apiClient
      .fetchCourseSuggestions({
        programmeId: selection.programmeId,
        academicLevel: selection.academicLevel,
        semester: selection.activeSemester,
        signal: controller.signal
      })
      .then((res) => {
        if (controller.signal.aborted) return;
        setSuggestionReasonText(res.suggestionReason);
        setSuggestionsByOfferingId(
          new Map(res.items.map((item) => [item.courseOfferingId, item]))
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSuggestionsByOfferingId(new Map());
        setSuggestionReasonText(null);
      });

    return () => controller.abort();
  }, [selection.programmeId, selection.academicLevel, selection.activeSemester, offeringsReloadKey]);

  const handleProposeMissingCourse = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (proposalSubmitting || !selection.programmeId) return;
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
          programmeId: selection.programmeId,
          courseCode: code,
          title,
          academicLevel: selection.academicLevel,
          semester: selection.activeSemester,
          units: proposalUnits
        });
        setProposalCode('');
        setProposalTitle('');
        setProposalOpen(false);
        dirtyRef.current.courses = true;
        setSelection((prev) => ({
          ...prev,
          selectedOfferingIds: Array.from(
            new Set([...prev.selectedOfferingIds, res.courseOfferingId])
          )
        }));
        setOfferingsReloadKey((k) => k + 1);
        showToast(
          res.wasReused
            ? `Added existing course ${res.courseCode}`
            : `Added ${res.courseCode} as a student-proposed course`
        );
      } catch (err) {
        setProposalError(formatApiErrorForUi(err).error);
      } finally {
        setProposalSubmitting(false);
      }
    },
    [
      proposalSubmitting,
      selection.programmeId,
      selection.academicLevel,
      selection.activeSemester,
      proposalCode,
      proposalTitle,
      proposalUnits,
      showToast
    ]
  );

  const orderedOfferings = useMemo(
    () => sortOnboardingOfferings(offerings, selection.activeSemester),
    [offerings, selection.activeSemester]
  );

  const visibleOfferings = useMemo(() => {
    if (courseSemesterFilter === 'all') return orderedOfferings;
    return orderedOfferings.filter((o) => o.semester === courseSemesterFilter);
  }, [orderedOfferings, courseSemesterFilter]);

  const pickedOfferings = useMemo(
    () => orderedOfferings.filter((o) => selection.selectedOfferingIds.includes(o.id)),
    [orderedOfferings, selection.selectedOfferingIds]
  );

  const selectedProgramme = useMemo(
    () => programmes.find((p) => p.id === selection.programmeId) ?? null,
    [programmes, selection.programmeId]
  );

  const programmeLabel = selectedProgramme
    ? selectedProgramme.programmeType === 'part_time'
      ? 'Part-time'
      : 'Full-time'
    : 'Selected Track';

  const canContinueStep1 = Boolean(
    selection.institutionId &&
      selection.departmentId &&
      selection.programmeId &&
      !institutionsLoading &&
      !departmentsLoading &&
      !programmesLoading
  );

  const toggleOffering = useCallback((offeringId: string) => {
    dirtyRef.current.courses = true;
    setSelection((prev) => {
      const exists = prev.selectedOfferingIds.includes(offeringId);
      let nextIds: string[];
      if (exists) {
        nextIds = prev.selectedOfferingIds.filter((id) => id !== offeringId);
      } else if (prev.selectedOfferingIds.length >= 20) {
        return prev;
      } else {
        nextIds = [...prev.selectedOfferingIds, offeringId];
      }
      const nextDrafts = { ...(prev.draftCoursesByTrack ?? {}) };
      if (prev.programmeId) {
        nextDrafts[buildOnboardingTrackKey(prev)] = nextIds;
      }
      return {
        ...prev,
        selectedOfferingIds: nextIds,
        draftCoursesByTrack: nextDrafts
      };
    });
  }, []);

  const handleFinishSetup = async () => {
    if (submittingRef.current) return;

    const built = buildOnboardingApiPayload(selection);
    if (!built.ok) {
      setSubmitErrors([built.error]);
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitErrors([]);
    const showFirstTimePersonalization = isFirstTimeOnboardingProfile(profile);
    setSaved(false);
    setStep(showFirstTimePersonalization ? 'personalizing' : 'updating');

    try {
      const result = await saveOnboarding(built.payload);
      if (!result.ok) {
        setStep(3);
        setSubmitErrors(
          result.messages && result.messages.length > 0
            ? result.messages
            : [result.error ?? 'Unable to save your onboarding details. Please try again.']
        );
        if (result.unauthorized) {
          showToast('Your session expired. Please sign in again.');
        }
        return;
      }

      if (showFirstTimePersonalization) {
        setSaved(true);
        await new Promise((resolve) => window.setTimeout(resolve, 700));
      }
      showToast(`Your ${selection.academicLevel} ${programmeLabel} workspace is ready.`);
      navigate(postOnboardingDestination, { replace: true });
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const shownStep = typeof step === 'number' ? step : 4;
  const finishing = step === 'personalizing' || step === 'updating';
  const reason = [...suggestionsByOfferingId.values()].some((s) => s.isMostStudentsTaking) ? suggestionReasonText : null;
  const groups = SEMESTER_OPTIONS.map((sem) => ({
    ...sem,
    items: visibleOfferings.filter((o) => (o.semester === 'second' ? 'second' : 'first') === sem.value)
  })).filter((group) => group.items.length > 0);

  return (
    <AuthFrame
      wide
      aside={
        <SetupCard
          name={profile.fullName}
          track={selectedProgramme ? `${selection.academicLevel} ${selectedProgramme.name}, ${programmeLabel.toLowerCase()}` : null}
          courses={pickedOfferings}
        />
      }
    >
      <ol aria-label="Set-up steps" className="grid grid-cols-3 gap-2 sm:gap-3">
        {STEP_NAMES.map((name, i) => (
          <li key={name} aria-current={i + 1 === shownStep ? 'step' : undefined}>
            <span className="block h-2 overflow-hidden rounded-full bg-oat">
              <span
                className="block h-full origin-left rounded-full bg-wine transition-transform duration-500"
                style={{ transform: `scaleX(${i + 1 <= shownStep ? 1 : 0})` }}
              />
            </span>
            <span className={`mt-2 block text-sm font-semibold ${i + 1 === shownStep ? 'text-ink' : 'text-slateWarm'}`}>{name}</span>
          </li>
        ))}
      </ol>

      <div key={step} ref={stepRef} className="step-enter mt-8 [&_h1]:outline-none">
        {step === 1 ? (
          <div className="space-y-7">
            <div>
              <h1 tabIndex={-1} className="t-title text-oxblood">What are you studying?</h1>
              <p className="mt-3 text-slateWarm">This decides which courses and past questions you see first.</p>
            </div>

            {institutionsError ? (
              <RetryNote message={institutionsError} onRetry={() => setInstitutionsReloadKey((k) => k + 1)} />
            ) : null}

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="onb-institution" className="mb-2 block font-semibold">
                  School
                </label>
                <select
                  id="onb-institution"
                  value={selection.institutionId}
                  disabled={institutionsLoading || institutions.length === 0}
                  onChange={(e) => {
                    dirtyRef.current.track = true;
                    dirtyRef.current.courses = true;
                    setSelection((prev) => clearOnInstitutionChange(prev, e.target.value));
                  }}
                  className="auth-field"
                >
                  {institutionsLoading ? (
                    <option value="">Loading schools…</option>
                  ) : institutions.length === 0 ? (
                    <option value="">No schools available</option>
                  ) : (
                    <>
                      <option value="">Choose your school</option>
                      {institutions.map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div className="min-w-0">
                <label htmlFor="onb-department" className="mb-2 block font-semibold">
                  Department
                </label>
                <select
                  id="onb-department"
                  value={selection.departmentId}
                  disabled={!selection.institutionId || departmentsLoading || departments.length === 0}
                  onChange={(e) => {
                    dirtyRef.current.track = true;
                    dirtyRef.current.courses = true;
                    setSelection((prev) => clearOnDepartmentChange(prev, e.target.value));
                  }}
                  className="auth-field"
                >
                  {!selection.institutionId ? (
                    <option value="">Choose your school first</option>
                  ) : departmentsLoading ? (
                    <option value="">Loading departments…</option>
                  ) : departments.length === 0 ? (
                    <option value="">No departments available</option>
                  ) : (
                    <>
                      <option value="">Choose your department</option>
                      {departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name}
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>
            </div>
            {departmentsError ? (
              <RetryNote message={departmentsError} onRetry={() => setDepartmentsReloadKey((k) => k + 1)} />
            ) : null}

            <fieldset className="min-w-0">
              <legend className="mb-2 block font-semibold">Programme</legend>
              {programmesError ? (
                <RetryNote message={programmesError} onRetry={() => setProgrammesReloadKey((k) => k + 1)} />
              ) : programmesLoading ? (
                <p className="py-2 text-slateWarm">Loading programmes…</p>
              ) : programmes.length === 0 ? (
                <p className="py-2 text-slateWarm">
                  {selection.departmentId
                    ? 'No programmes for this department yet.'
                    : 'Choose your department to see its programmes.'}
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {programmes.map((prog) => {
                    const active = selection.programmeId === prog.id;
                    return (
                      <button
                        key={prog.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          dirtyRef.current.track = true;
                          dirtyRef.current.courses = true;
                          setSelection((prev) => clearOnProgrammeChange(prev, prog.id));
                        }}
                        className={`${choice(active)} px-5 py-3.5 text-left`}
                      >
                        <span className="block">{prog.name}</span>
                        <span className={`block text-sm font-normal ${active ? 'text-white/90' : 'text-slateWarm'}`}>
                          {prog.programmeType === 'part_time' ? 'Part-time' : 'Full-time'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <fieldset className="min-w-0">
              <legend className="mb-2 block font-semibold">Level</legend>
              <div className="grid grid-cols-5 gap-2 sm:gap-3">
                {LEVEL_OPTIONS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={selection.academicLevel === lvl}
                    onClick={() => {
                      dirtyRef.current.track = true;
                      dirtyRef.current.courses = true;
                      setSelection((prev) => clearOnLevelOrSemesterChange(prev, { academicLevel: lvl }));
                    }}
                    className={`${choice(selection.academicLevel === lvl)} min-h-13`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="min-w-0">
              <legend className="mb-2 block font-semibold">Semester</legend>
              <div className="grid grid-cols-2 gap-2 sm:gap-3">
                {SEMESTER_OPTIONS.map((sem) => (
                  <button
                    key={sem.value}
                    type="button"
                    aria-pressed={selection.activeSemester === sem.value}
                    onClick={() => {
                      dirtyRef.current.track = true;
                      dirtyRef.current.courses = true;
                      setSelection((prev) => clearOnLevelOrSemesterChange(prev, { activeSemester: sem.value }));
                    }}
                    className={`${choice(selection.activeSemester === sem.value)} min-h-13`}
                  >
                    {sem.label}
                  </button>
                ))}
              </div>
            </fieldset>

            <button
              type="button"
              disabled={!canContinueStep1}
              onClick={() => {
                trackAnalyticsEvent('onboarding_step_completed', { step: 1 });
                setStep(2);
              }}
              className="btn btn-primary w-full"
            >
              See {selection.academicLevel} courses
            </button>
          </div>
        ) : null}

        {step === 2 ? (
          <div>
            <h1 tabIndex={-1} className="t-title text-oxblood">Which courses are you taking?</h1>
            <p className="mt-3 text-slateWarm">{reason ?? 'Tap the ones on your course form. You can change them later.'}</p>

            {offerings.length > 0 ? (
              <Segments
                label="Show courses from"
                options={[{ value: 'all' as const, label: 'All' }, { value: 'first' as const, label: 'First' }, { value: 'second' as const, label: 'Second' }]}
                value={courseSemesterFilter}
                onChange={setCourseSemesterFilter}
                className="mt-6 bg-oat"
              />
            ) : null}

            <div className="mt-6">
              {offeringsError ? (
                <RetryNote message={offeringsError} onRetry={() => setOfferingsReloadKey((k) => k + 1)} />
              ) : offeringsLoading ? (
                <p role="status" className="flex items-center gap-3 py-8 text-slateWarm">
                  <span className="size-6 animate-spin rounded-full border-[3px] border-wineSoft border-t-wine motion-reduce:animate-none" />
                  Loading your courses…
                </p>
              ) : groups.length === 0 ? (
                <div className="rounded-[24px] bg-oat p-6">
                  <p className="t-subheading">
                    No {selection.academicLevel} courses
                    {courseSemesterFilter !== 'all' ? ` for ${courseSemesterFilter} semester` : ''} yet
                  </p>
                  <p className="mt-2 text-slateWarm">Skip this for now and add them later, or put in the first one yourself below.</p>
                </div>
              ) : (
                <div className="space-y-8">
                  {groups.map((group) => {
                    const picked = group.items.filter((o) => selection.selectedOfferingIds.includes(o.id));
                    return (
                      <section key={group.value} aria-label={group.label}>
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                          <h2 className="t-subheading">{group.label}</h2>
                          <span className="text-sm text-slateWarm">
                            {picked.length} of {group.items.length} picked
                          </span>
                        </div>
                        <div className="mt-3 space-y-2.5">
                          {group.items.map((offering) => {
                            const on = selection.selectedOfferingIds.includes(offering.id);
                            const meta = suggestionsByOfferingId.get(offering.id);
                            const from = meta?.verificationStatus;
                            return (
                              <button
                                key={offering.id}
                                type="button"
                                aria-pressed={on}
                                onClick={() => toggleOffering(offering.id)}
                                className={`flex w-full cursor-pointer items-center gap-4 rounded-[20px] p-4 text-left transition-colors ${
                                  on ? 'bg-wineSoft' : 'bg-white shadow-[var(--shadow-card)] hover:bg-oatSoft'
                                }`}
                              >
                                <span
                                  aria-hidden="true"
                                  className={`grid size-10 shrink-0 place-items-center rounded-full transition-colors ${on ? 'bg-wine text-white' : 'bg-oat text-ink'}`}
                                >
                                  {on ? <Check size={20} strokeWidth={3} /> : <Plus size={20} />}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block font-semibold text-wine">{offering.courseCode}</span>
                                  <span className="block break-words text-lg font-semibold leading-snug">{offering.title}</span>
                                  <span className="mt-0.5 block text-sm text-slateWarm">
                                    {offering.units} {offering.units === 1 ? 'unit' : 'units'}
                                    {from === 'official' ? ', official' : from === 'student_proposed' ? ', student proposed' : ''}
                                    {meta?.isMostStudentsTaking && meta.mostStudentsLabel ? `. ${meta.mostStudentsLabel}` : ''}
                                  </span>
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="mt-6 rounded-[24px] bg-oat p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-semibold">Cannot find a course?</h2>
                <button
                  type="button"
                  aria-expanded={proposalOpen}
                  onClick={() => {
                    setProposalError(null);
                    setProposalOpen((prev) => !prev);
                  }}
                  className="btn btn-sm btn-light"
                >
                  {proposalOpen ? 'Never mind' : 'Add it yourself'}
                </button>
              </div>
              {proposalOpen ? (
                <form onSubmit={(e) => void handleProposeMissingCourse(e)} className="mt-4 space-y-4">
                  <p className="text-slateWarm">It will be marked as student proposed, and your classmates can pick it too.</p>
                  {proposalError ? (
                    <p role="alert" className="auth-note">
                      {proposalError}
                    </p>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="onb-prop-code" className="mb-2 block font-semibold">
                        Course code
                      </label>
                      <input
                        id="onb-prop-code"
                        type="text"
                        required
                        maxLength={24}
                        value={proposalCode}
                        onChange={(e) => setProposalCode(e.target.value)}
                        placeholder="CSC 315"
                        className="auth-field on-oat"
                      />
                    </div>
                    <div>
                      <label htmlFor="onb-prop-units" className="mb-2 block font-semibold">
                        Units
                      </label>
                      <select
                        id="onb-prop-units"
                        value={proposalUnits}
                        onChange={(e) => setProposalUnits(Number(e.target.value))}
                        className="auth-field on-oat"
                      >
                        {[1, 2, 3, 4, 5, 6].map((u) => (
                          <option key={u} value={u}>
                            {u} {u === 1 ? 'unit' : 'units'}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label htmlFor="onb-prop-title" className="mb-2 block font-semibold">
                        Course title
                      </label>
                      <input
                        id="onb-prop-title"
                        type="text"
                        required
                        maxLength={140}
                        value={proposalTitle}
                        onChange={(e) => setProposalTitle(e.target.value)}
                        placeholder="Compiler Construction"
                        className="auth-field on-oat"
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={proposalSubmitting} className="btn btn-primary">
                    {proposalSubmitting ? 'Adding…' : 'Add course'}
                  </button>
                </form>
              ) : null}
            </div>

            <div className="sticky bottom-0 z-10 mt-4 flex items-center gap-3 bg-body py-4">
              <button type="button" onClick={() => setStep(1)} className="btn btn-quiet shrink-0">
                <ArrowLeft size={18} aria-hidden="true" /> Back
              </button>
              <button
                type="button"
                onClick={() => {
                  trackAnalyticsEvent('onboarding_step_completed', {
                    step: 2,
                    selectedCount: selection.selectedOfferingIds.length
                  });
                  setSubmitErrors([]);
                  setStep(3);
                }}
                className="btn btn-primary flex-1"
              >
                {selection.selectedOfferingIds.length > 0
                  ? `Continue with ${selection.selectedOfferingIds.length} ${
                      selection.selectedOfferingIds.length === 1 ? 'course' : 'courses'
                    }`
                  : 'Skip for now'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-7">
            <div>
              <h1 tabIndex={-1} className="t-title text-oxblood">How do you like to study?</h1>
              <p className="mt-3 text-slateWarm">We use this when we suggest coursemates to study with.</p>
            </div>

            {submitErrors.length > 0 ? (
              <div role="alert" className="auth-note">
                <p>Your set-up was not saved</p>
                <ul className="mt-1 space-y-1 font-normal">
                  {submitErrors.map((msg, idx) => (
                    <li key={`${idx}-${msg}`}>{msg}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div role="group" aria-label="Study style" className="grid gap-3 sm:grid-cols-3">
              {STYLE_OPTIONS.map((style) => {
                const on = selection.studyStyle === style.value;
                return (
                  <button
                    key={style.value}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      dirtyRef.current.preferences = true;
                      setSelection((prev) => ({ ...prev, studyStyle: style.value }));
                    }}
                    className={`${choice(on)} flex flex-col justify-start p-5 text-left`}
                  >
                    <span className="block text-lg">{style.label}</span>
                    <span className={`mt-1 block font-normal ${on ? 'text-white/90' : 'text-slateWarm'}`}>{style.hint}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={selection.optInMatching ?? false}
              onClick={() => {
                dirtyRef.current.preferences = true;
                setSelection((prev) => ({
                  ...prev,
                  optInMatching: !(prev.optInMatching ?? false)
                }));
              }}
              className="flex w-full cursor-pointer items-center justify-between gap-5 rounded-[24px] bg-white p-5 text-left shadow-[var(--shadow-card)] sm:p-6"
            >
              <span>
                <span className="block text-lg font-semibold">Suggest me to coursemates</span>
                <span className="mt-1 block text-slateWarm">Your contact details stay hidden until you both say yes.</span>
              </span>
              <span
                aria-hidden="true"
                className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${selection.optInMatching ? 'bg-wine' : 'bg-stoneWarm'}`}
              >
                <span
                  className={`absolute left-1 top-1 size-6 rounded-full bg-white transition-transform ${selection.optInMatching ? 'translate-x-6' : ''}`}
                />
              </span>
            </button>

            <div className="flex items-center gap-3">
              <button type="button" disabled={submitting} onClick={() => setStep(2)} className="btn btn-quiet shrink-0">
                <ArrowLeft size={18} aria-hidden="true" /> Back
              </button>
              <button type="button" disabled={submitting} onClick={() => void handleFinishSetup()} className="btn btn-primary flex-1">
                {submitting ? 'Saving…' : isFirstTimeSetup ? 'Open my dashboard' : 'Save changes'}
              </button>
            </div>
          </div>
        ) : null}

        {finishing ? (
          <div role="status" aria-live="polite" className="py-8">
            {saved ? (
              <span className="grid size-16 place-items-center rounded-full bg-wineSoft text-wine">
                <Check size={30} strokeWidth={2.5} aria-hidden="true" />
              </span>
            ) : (
              <span className="block size-10 animate-spin rounded-full border-4 border-wineSoft border-t-wine motion-reduce:animate-none" />
            )}
            <h1 tabIndex={-1} className="t-title mt-6 text-oxblood">
              {saved ? 'You are all set' : step === 'updating' ? 'Saving your changes…' : 'Setting up your semester…'}
            </h1>
            <p className="mt-3 text-slateWarm">
              {saved ? 'Opening your dashboard.' : `${selection.academicLevel} ${programmeLabel.toLowerCase()}, ${selection.selectedOfferingIds.length} ${selection.selectedOfferingIds.length === 1 ? 'course' : 'courses'}.`}
            </p>
          </div>
        ) : null}
      </div>
    </AuthFrame>
  );
}
