import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BrandLogo } from '../../components/BrandLogo';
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

const LEVEL_OPTIONS: AcademicLevel[] = ['100L', '200L', '300L', '400L', '500L'];
const SEMESTER_OPTIONS: Array<{ value: AcademicSemester; label: string }> = [
  { value: 'first', label: 'First Semester' },
  { value: 'second', label: 'Second Semester' }
];

export function OnboardingPage() {
  const { profile, saveOnboarding, showToast } = useSession();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const postOnboardingDestination = resolvePostOnboardingDestination(searchParams.get('next'));

  const [step, setStep] = useState<1 | 2 | 3 | 'personalizing' | 'updating'>(1);
  const [personalizePhase, setPersonalizePhase] = useState<1 | 2 | 3>(1);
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

  const firstSemCount = useMemo(
    () => offerings.filter((o) => o.semester === 'first').length,
    [offerings]
  );
  const secondSemCount = useMemo(
    () => offerings.filter((o) => o.semester === 'second').length,
    [offerings]
  );

  const selectedProgramme = useMemo(
    () => programmes.find((p) => p.id === selection.programmeId) ?? null,
    [programmes, selection.programmeId]
  );

  const programmeLabel = selectedProgramme
    ? selectedProgramme.programmeType === 'part_time'
      ? 'Part-Time'
      : 'Full-Time'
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
    setPersonalizePhase(1);
    setStep(showFirstTimePersonalization ? 'personalizing' : 'updating');

    const phaseTimer = showFirstTimePersonalization
      ? window.setTimeout(() => setPersonalizePhase(2), 350)
      : null;
    try {
      const result = await saveOnboarding(built.payload);
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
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
        setPersonalizePhase(3);
        await new Promise((resolve) => window.setTimeout(resolve, 450));
      }
      showToast(`Your ${selection.academicLevel} ${programmeLabel} workspace is ready.`);
      navigate(postOnboardingDestination, { replace: true });
    } finally {
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const progressPct =
    step === 'personalizing' || step === 'updating' ? 100 : Math.round((step / 3) * 100);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slateWarm">Quick Semester Setup</span>
        <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-bold">
          {step === 'personalizing'
            ? 'Personalizing'
            : step === 'updating'
              ? 'Saving'
              : `Step ${step} of 3`}
        </span>
      </div>

      <div className="h-1.5 w-full rounded-full bg-oat overflow-hidden">
        <div
          className="h-full bg-wine rounded-full transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      <div className="card-float p-8 sm:p-11">
        {step === 1 ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                Set up your academic track
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Tailors your course shelf, past papers, and study matches.
              </p>
            </div>

            {institutionsError ? (
              <div role="alert" className="p-4 rounded-2xl bg-oatSoft border border-wine/25 flex items-center justify-between gap-3">
                <p className="text-xs text-ink font-medium">{institutionsError}</p>
                <button
                  type="button"
                  onClick={() => setInstitutionsReloadKey((k) => k + 1)}
                  className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="onb-institution" className="block text-xs font-semibold text-ink mb-1.5">
                  Institution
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm disabled:opacity-60"
                >
                  {institutionsLoading ? (
                    <option value="">Loading institutions...</option>
                  ) : institutions.length === 0 ? (
                    <option value="">No institutions available</option>
                  ) : (
                    <>
                      <option value="">Select institution</option>
                      {institutions.map((inst) => (
                        <option key={inst.id} value={inst.id}>
                          {inst.name} ({inst.shortName})
                        </option>
                      ))}
                    </>
                  )}
                </select>
              </div>

              <div>
                <label htmlFor="onb-department" className="block text-xs font-semibold text-ink mb-1.5">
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
                  className="w-full px-3.5 py-2.5 rounded-xl bg-body border border-divider text-sm disabled:opacity-60"
                >
                  {!selection.institutionId ? (
                    <option value="">Select an institution first</option>
                  ) : departmentsLoading ? (
                    <option value="">Loading departments...</option>
                  ) : departments.length === 0 ? (
                    <option value="">No departments available</option>
                  ) : (
                    <>
                      <option value="">Select department</option>
                      {departments.map((dept) => (
                        <option key={dept.id} value={dept.id}>
                          {dept.name}
                        </option>
                      ))}
                    </>
                  )}
                </select>
                {departmentsError ? (
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-wine">
                    <span>{departmentsError}</span>
                    <button
                      type="button"
                      onClick={() => setDepartmentsReloadKey((k) => k + 1)}
                      className="underline font-semibold cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : null}
              </div>
            </div>

            <fieldset className="border-0 p-0 m-0 min-w-0">
              <legend className="block text-xs font-semibold text-ink mb-2">Programme</legend>
              {programmesError ? (
                <div role="alert" className="p-3 rounded-xl bg-oatSoft border border-wine/25 flex items-center justify-between gap-3 text-xs">
                  <span className="text-ink">{programmesError}</span>
                  <button
                    type="button"
                    onClick={() => setProgrammesReloadKey((k) => k + 1)}
                    className="px-3 py-1 rounded-full bg-wine text-white font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : programmesLoading ? (
                <p className="text-xs text-slateWarm py-2">Loading programmes...</p>
              ) : programmes.length === 0 ? (
                <p className="text-xs text-slateWarm py-2">
                  {selection.departmentId
                    ? 'No programmes available for this department yet.'
                    : 'Select your department to view available programmes.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                        className={`py-3 px-4 rounded-xl text-sm font-semibold cursor-pointer text-left ${
                          active ? 'bg-wine text-white' : 'bg-body text-slateWarm hover:bg-oatSoft'
                        }`}
                      >
                        <span className="block">{prog.name}</span>
                        <span
                          className={`text-[11px] font-medium ${
                            active ? 'text-white/80' : 'text-stoneWarm'
                          }`}
                        >
                          {prog.programmeType === 'part_time' ? 'Part-Time' : 'Full-Time'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <fieldset className="border-0 p-0 m-0 min-w-0">
                <legend className="block text-xs font-semibold text-ink mb-2">Level</legend>
                <div className="grid grid-cols-5 gap-2">
                  {LEVEL_OPTIONS.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      aria-pressed={selection.academicLevel === lvl}
                      onClick={() => {
                        dirtyRef.current.track = true;
                        dirtyRef.current.courses = true;
                        setSelection((prev) =>
                          clearOnLevelOrSemesterChange(prev, { academicLevel: lvl })
                        );
                      }}
                      className={`py-2 rounded-xl text-xs font-bold cursor-pointer ${
                        selection.academicLevel === lvl
                          ? 'bg-wine text-white'
                          : 'bg-body text-slateWarm'
                      }`}
                    >
                      {lvl}
                    </button>
                  ))}
                </div>
              </fieldset>
              <fieldset className="border-0 p-0 m-0 min-w-0">
                <legend className="block text-xs font-semibold text-ink mb-2">Semester</legend>
                <div className="grid grid-cols-2 gap-2">
                  {SEMESTER_OPTIONS.map((sem) => (
                    <button
                      key={sem.value}
                      type="button"
                      aria-pressed={selection.activeSemester === sem.value}
                      onClick={() => {
                        dirtyRef.current.track = true;
                        dirtyRef.current.courses = true;
                        setSelection((prev) =>
                          clearOnLevelOrSemesterChange(prev, { activeSemester: sem.value })
                        );
                      }}
                      className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        selection.activeSemester === sem.value
                          ? 'bg-wine text-white'
                          : 'bg-body text-slateWarm'
                      }`}
                    >
                      {sem.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="pt-3 flex justify-end">
              <button
                type="button"
                disabled={!canContinueStep1}
                onClick={() => {
                  trackAnalyticsEvent('onboarding_step_completed', { step: 1 });
                  setStep(2);
                }}
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
              >
                Continue to {selection.academicLevel} courses →
              </button>
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                  Pick your {selection.academicLevel} courses
                </h1>
                <p className="mt-1.5 text-sm text-slateWarm">
                  {suggestionReasonText ??
                    `Based on courses selected by other ${selection.academicLevel} ${
                      departments.find((d) => d.id === selection.departmentId)?.name ??
                      'Computer Science'
                    } students.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setProposalError(null);
                  setProposalOpen((prev) => !prev);
                }}
                className="px-3.5 py-1.5 rounded-full bg-oat hover:bg-divider text-ink text-xs font-semibold cursor-pointer shrink-0"
              >
                {proposalOpen ? 'Close form' : '+ Add missing course'}
              </button>
            </div>

            {proposalOpen ? (
              <form
                onSubmit={(e) => void handleProposeMissingCourse(e)}
                className="p-4 rounded-2xl bg-body border border-stoneWarm/20 space-y-3"
              >
                <div>
                  <h2 className="text-sm font-semibold text-ink">Add a missing course</h2>
                  <p className="text-xs text-slateWarm mt-0.5">
                    Missing a course from this semester? Submit it here — it will be tagged{' '}
                    <strong className="text-ink">Student Proposed</strong> (never Official) and
                    reused automatically if classmates also select it.
                  </p>
                </div>
                {proposalError ? (
                  <p role="alert" className="text-xs font-semibold text-wine">
                    {proposalError}
                  </p>
                ) : null}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="onb-prop-code" className="block text-[11px] font-semibold text-ink mb-1">
                      Course code
                    </label>
                    <input
                      id="onb-prop-code"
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
                    <label htmlFor="onb-prop-title" className="block text-[11px] font-semibold text-ink mb-1">
                      Course title
                    </label>
                    <input
                      id="onb-prop-title"
                      type="text"
                      required
                      maxLength={140}
                      value={proposalTitle}
                      onChange={(e) => setProposalTitle(e.target.value)}
                      placeholder="e.g. Compiler Construction"
                      className="w-full px-3 py-2 rounded-xl bg-white border border-stoneWarm/25 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label htmlFor="onb-prop-units" className="block text-[11px] font-semibold text-ink mb-1">
                      Units
                    </label>
                    <select
                      id="onb-prop-units"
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
                <div className="flex justify-end gap-2">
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
                    {proposalSubmitting ? 'Saving...' : 'Add course'}
                  </button>
                </div>
              </form>
            ) : null}

            {offerings.length > 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex bg-oat p-0.5 rounded-full text-xs font-semibold"
                  role="group"
                  aria-label="Filter onboarding courses by semester"
                >
                  <button
                    type="button"
                    aria-pressed={courseSemesterFilter === 'all'}
                    onClick={() => setCourseSemesterFilter('all')}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      courseSemesterFilter === 'all'
                        ? 'bg-wine text-white'
                        : 'text-slateWarm hover:text-ink'
                    }`}
                  >
                    All {selection.academicLevel} ({offerings.length})
                  </button>
                  <button
                    type="button"
                    aria-pressed={courseSemesterFilter === 'first'}
                    onClick={() => setCourseSemesterFilter('first')}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      courseSemesterFilter === 'first'
                        ? 'bg-wine text-white'
                        : 'text-slateWarm hover:text-ink'
                    }`}
                  >
                    1st Sem ({firstSemCount})
                  </button>
                  <button
                    type="button"
                    aria-pressed={courseSemesterFilter === 'second'}
                    onClick={() => setCourseSemesterFilter('second')}
                    className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                      courseSemesterFilter === 'second'
                        ? 'bg-wine text-white'
                        : 'text-slateWarm hover:text-ink'
                    }`}
                  >
                    2nd Sem ({secondSemCount})
                  </button>
                </div>
                <span className="text-xs font-semibold text-wine">
                  {selection.selectedOfferingIds.length} selected
                </span>
              </div>
            ) : null}

            {offeringsError ? (
              <div className="p-4 rounded-2xl bg-wineSoft/70 border border-wine/30 flex items-center justify-between gap-3">
                <p className="text-xs text-ink font-medium">{offeringsError}</p>
                <button
                  type="button"
                  onClick={() => setOfferingsReloadKey((k) => k + 1)}
                  className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : offeringsLoading ? (
              <div className="py-10 text-center space-y-3">
                <div className="w-7 h-7 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
                <p className="text-xs text-slateWarm">Loading courses for your track...</p>
              </div>
            ) : visibleOfferings.length === 0 ? (
              <div className="p-6 rounded-2xl bg-body text-center space-y-2">
                <p className="text-sm font-semibold text-ink">
                  No courses published for {selection.academicLevel}
                  {courseSemesterFilter !== 'all' ? ` (${courseSemesterFilter} semester)` : ''} yet
                </p>
                <p className="text-xs text-slateWarm">
                  You can continue without picking courses now and enroll once offerings are added.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {(() => {
                  const firstSem = visibleOfferings.filter((o) => o.semester !== 'second');
                  const secondSem = visibleOfferings.filter((o) => o.semester === 'second');
                  const groups = [
                    ...(firstSem.length > 0
                      ? [
                          {
                            key: 'first' as const,
                            label: 'First Semester',
                            items: firstSem
                          }
                        ]
                      : []),
                    ...(secondSem.length > 0
                      ? [
                          {
                            key: 'second' as const,
                            label: 'Second Semester',
                            items: secondSem
                          }
                        ]
                      : [])
                  ];

                  return groups.map((group) => {
                    const selectedInGroup = group.items.filter((o) =>
                      selection.selectedOfferingIds.includes(o.id)
                    );
                    const selectedUnits = selectedInGroup.reduce((sum, o) => sum + o.units, 0);
                    return (
                      <div key={group.key} className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-stoneWarm/15">
                          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                            {group.label}
                          </h2>
                          <span className="text-[11px] text-slateWarm font-semibold">
                            {selectedInGroup.length} of {group.items.length} selected
                            {selectedUnits > 0 ? ` · ${selectedUnits} units` : ''}
                          </span>
                        </div>
                        <div className="space-y-2">
                          {group.items.map((offering) => {
                            const picked = selection.selectedOfferingIds.includes(offering.id);
                            const isActiveSemester = offering.semester === selection.activeSemester;
                            const suggestionMeta = suggestionsByOfferingId.get(offering.id);
                            return (
                              <button
                                key={offering.id}
                                type="button"
                                onClick={() => toggleOffering(offering.id)}
                                className={`w-full text-left p-4 rounded-2xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                                  picked ? 'bg-wineSoft/70 border border-wine/30' : 'bg-body hover:bg-oatSoft border border-transparent'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono text-xs font-bold text-wine">
                                      {offering.courseCode}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                        picked
                                          ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                                          : 'bg-white text-slateWarm border border-stoneWarm/20'
                                      }`}
                                    >
                                      {picked ? 'Confirmed' : 'Likely'}
                                    </span>
                                    {isActiveSemester ? (
                                      <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-semibold">
                                        Active Semester
                                      </span>
                                    ) : null}
                                    {suggestionMeta?.verificationStatus === 'student_proposed' ? (
                                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                                        Student Proposed
                                      </span>
                                    ) : suggestionMeta?.verificationStatus === 'official' ? (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-semibold">
                                        Official
                                      </span>
                                    ) : (
                                      <span className="px-2 py-0.5 rounded-full bg-oat text-ink border border-stoneWarm/20 text-[10px] font-semibold">
                                        Curated
                                      </span>
                                    )}
                                  </div>
                                  <p className="mt-0.5 text-sm font-bold text-ink break-words">
                                    {offering.title}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slateWarm">
                                    <span>
                                      {offering.units} {offering.units === 1 ? 'Unit' : 'Units'} ·{' '}
                                      {offering.academicLevel} ·{' '}
                                      {offering.semester === 'first' ? 'First Semester' : 'Second Semester'}
                                    </span>
                                    {suggestionMeta?.isMostStudentsTaking &&
                                    suggestionMeta.mostStudentsLabel ? (
                                      <span className="px-2 py-0.5 rounded-full bg-wineSoft text-wineSoftInk text-[10px] font-semibold">
                                        {suggestionMeta.mostStudentsLabel}
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                                <span
                                  aria-label={picked ? `Remove ${offering.courseCode}` : `Add ${offering.courseCode}`}
                                  className={`px-3 py-1.5 rounded-full text-xs font-semibold shrink-0 ${
                                    picked ? 'bg-wine text-white' : 'bg-white text-ink shadow-sm'
                                  }`}
                                >
                                  {picked ? '✓' : '+'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            )}

            <div className="pt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer"
              >
                ← Back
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
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover text-white text-sm font-semibold cursor-pointer"
              >
                {selection.selectedOfferingIds.length > 0
                  ? `Continue with ${selection.selectedOfferingIds.length} ${
                      selection.selectedOfferingIds.length === 1 ? 'course' : 'courses'
                    } →`
                  : 'Skip courses for now →'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-6">
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                Study preferences &amp; matching
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Helps match you with study partners in {selection.academicLevel} {programmeLabel}{' '}
                who share your schedule and grit.
              </p>
            </div>

            {submitErrors.length > 0 ? (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-wineSoft/80 border border-wine/40 space-y-1"
              >
                <p className="text-xs font-bold text-wine">Could not save onboarding</p>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-ink">
                  {submitErrors.map((msg, idx) => (
                    <li key={`${idx}-${msg}`}>{msg}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="p-4 rounded-2xl bg-body flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-bold text-ink">Opt into 1-to-1 Partner Matching</p>
                <p className="text-xs text-slateWarm">
                  Contact details stay private until accepted.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  dirtyRef.current.preferences = true;
                  setSelection((prev) => ({
                    ...prev,
                    optInMatching: !(prev.optInMatching ?? false)
                  }));
                }}
                className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${
                  selection.optInMatching ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
                }`}
              >
                {selection.optInMatching ? 'Opted In' : 'Off'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  ['quiet', 'Quiet'],
                  ['discussion', 'Discussion'],
                  ['mixed', 'Mixed']
                ] as ReadonlyArray<readonly [StudyStyle, string]>
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    dirtyRef.current.preferences = true;
                    setSelection((prev) => ({ ...prev, studyStyle: val }));
                  }}
                  className={`py-2.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    selection.studyStyle === val
                      ? 'bg-wine text-white'
                      : 'bg-body text-slateWarm'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="pt-3 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep(2)}
                className="px-5 py-2.5 rounded-full bg-oat text-ink text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                ← Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleFinishSetup()}
                className="px-7 py-3 rounded-full bg-wine hover:bg-wineHover disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold cursor-pointer"
              >
                {submitting
                  ? 'Saving setup...'
                  : isFirstTimeSetup
                    ? 'Personalize dashboard'
                    : 'Save semester track'}
              </button>
            </div>
          </div>
        ) : null}

        {step === 'updating' ? (
          <div className="py-10 text-center space-y-5">
            <div className="w-8 h-8 mx-auto rounded-full border-2 border-wine/30 border-t-wine animate-spin" />
            <div>
              <h1 className="font-serif text-2xl font-semibold text-ink">
                Saving your semester track...
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Updating your {selection.academicLevel} {programmeLabel} preferences and courses.
              </p>
            </div>
          </div>
        ) : null}

        {step === 'personalizing' ? (
          <div className="py-8 text-center space-y-6">
            <div className="flex justify-center">
              <BrandLogo />
            </div>
            <div>
              <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-ink">
                Personalizing your dashboard...
              </h1>
              <p className="mt-1.5 text-sm text-slateWarm">
                Setting up your {selection.academicLevel} {programmeLabel} courses and study shelf.
              </p>
            </div>
            <div className="max-w-sm mx-auto space-y-2.5 text-left text-xs">
              <div className="p-3 rounded-xl bg-wineSoft text-wineSoftInk font-semibold">
                ✓ Organizing your {selection.academicLevel} courses ({selection.selectedOfferingIds.length} added)
              </div>
              <div
                className={`p-3 rounded-xl transition-colors ${
                  personalizePhase >= 2
                    ? 'bg-wineSoft text-wineSoftInk font-semibold'
                    : 'bg-body text-slateWarm'
                }`}
              >
                {personalizePhase >= 2
                  ? '✓ Study preferences & Course Pod access ready'
                  : 'Configuring study preferences...'}
              </div>
              <div
                className={`p-3 rounded-xl transition-colors ${
                  personalizePhase >= 3
                    ? 'bg-wineSoft text-wineSoftInk font-semibold'
                    : 'bg-body text-slateWarm'
                }`}
              >
                {personalizePhase >= 3
                  ? '✓ Dashboard & syllabus progress synced'
                  : 'Syncing your dashboard workspace...'}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
