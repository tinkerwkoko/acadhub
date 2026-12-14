import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ACADHUB_CONFIG, calculateStudyTier, type ExamScheduleItem, type StudyTier } from '@acadhub/shared';
import {
  COURSE_CATALOG,
  type ChatMessageItem,
  type ChatThreadItem,
  type CourseTimerItem,
  type DiscoverPodItem,
  type SavedOfflineFile,
  type StudyPartnerItem,
  type StudySessionLog
} from '../lib/seedData';
import { offlineDb } from '../lib/offlineDb';
import {
  createAuthSessionCoordinator,
  executeSupabaseSignOut,
  mergeSessionUserIntoProfile,
  type AuthSessionCoordinator,
  type SignOutResult
} from '../lib/authLifecycle';
import { invokeDeleteAccount, invokeMatchPartners, isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  apiClient,
  isApiConfigured,
  type AcademicSemester,
  type CompleteOnboardingApiPayload,
  type StudentEnrolledCourse,
  type StudentProfileApiResponse,
  type UpdateProfileApiPayload
} from '../lib/apiClient';
import {
  formatApiErrorForUi,
  mapApiProfileToStudentProfile,
  type HydratableStudentProfile,
  type OnboardingSubmitResult
} from '../features/onboarding/onboardingController';

export type StudentProfile = HydratableStudentProfile;

interface WorkspaceData {
  profile: StudentProfile;
  exams: ExamScheduleItem[];
  timers: CourseTimerItem[];
  threads: ChatThreadItem[];
  discoverPods: DiscoverPodItem[];
  partners: StudyPartnerItem[];
  studyLogs: StudySessionLog[];
  savedFiles: SavedOfflineFile[];
}

interface SessionContextValue {
  isAuthenticated: boolean;
  authLoading: boolean;
  isRecoverySessionActive: () => boolean;
  verifyRecoveryOtp: (params: {
    ownerToken: string;
    email: string;
    token: string;
    isStillMounted: () => boolean;
  }) => Promise<{ ok: boolean; unmounted?: boolean; error?: string }>;
  completeRecoveryPasswordUpdate: (params: {
    newPassword: string;
    isStillMounted: () => boolean;
  }) => Promise<{ ok: boolean; signOutResult?: SignOutResult; stillMounted?: boolean; error?: string }>;
  handleResetPageUnmount: (params: { hasLocalRecoverySession: boolean }) => Promise<void>;
  handleRecoveryRouteChange: (prevPathname: string, nextPathname: string) => Promise<void>;
  clearRecoveryFlowIfOwner: (ownerToken: string) => boolean;
  profile: StudentProfile;
  profileLoading: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  exams: ExamScheduleItem[];
  timers: CourseTimerItem[];
  threads: ChatThreadItem[];
  discoverPods: DiscoverPodItem[];
  partners: StudyPartnerItem[];
  studyLogs: StudySessionLog[];
  savedFiles: SavedOfflineFile[];
  toastMessage: string | null;
  showToast: (msg: string) => void;
  isUnverifiedEmail: (email: string) => boolean;
  markEmailUnverified: (email: string, fullName: string) => void;
  clearEmailUnverified: (email: string) => void;
  getUnverifiedName: (email: string) => string;
  completeVerifiedSignup: (input: { email: string; fullName: string }) => void;
  loginWithPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean }>;
  signInWithGoogleIdToken: (
    credential: string,
    rawNonce: string
  ) => Promise<{ ok: boolean; error?: string; isNewUser?: boolean }>;
  signOut: (options?: { scope?: 'local' | 'global'; silent?: boolean }) => Promise<SignOutResult>;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  saveOnboarding: (input: CompleteOnboardingApiPayload) => Promise<OnboardingSubmitResult>;
  updateProfilePreferences: (
    patch: UpdateProfileApiPayload
  ) => Promise<{ ok: boolean; profile?: StudentProfileApiResponse; error?: string; messages?: string[] }>;
  completeMatchingOnboarding: () => Promise<void>;
  toggleCourseEnrollment: (courseCode: string) => void;
  toggleTopicCovered: (courseCode: string, topicTitle: string) => void;
  saveOfflineMaterial: (file: Omit<SavedOfflineFile, 'id' | 'savedAtIso'>) => void;
  clearSavedFiles: () => void;
  setHasExamTimetable: (v: boolean) => void;
  addExam: (exam: Omit<ExamScheduleItem, 'id'>) => void;
  addCourseTimer: (timer: Omit<CourseTimerItem, 'id' | 'elapsedSec'>) => void;
  recordTimerSeconds: (timerId: string | null, seconds: number, courseCodeOverride?: string) => void;
  sendMessage: (threadId: string, msg: Omit<ChatMessageItem, 'id' | 'author' | 'mine' | 'time'>) => void;
  createPod: (input: { courseCode: string; name: string; checkInSlot: string }) => string;
  joinPod: (discoverPodId: string) => void;
  toggleRequestDiscoverPod: (discoverPodId: string) => void;
  togglePartnerRequest: (partnerId: string) => void;
}

export type { CompleteOnboardingApiPayload as OnboardingPayload, StudentEnrolledCourse, AcademicSemester };

interface UnverifiedEmailEntry {
  fullName: string;
  expiresAtMs: number;
}

const SessionContext = createContext<SessionContextValue | null>(null);

const WORKSPACE_STORAGE_KEY = 'acadhub_workspace_v2';
const UNVERIFIED_EMAILS_SESSION_KEY = 'acadhub_unverified_emails_session_v1';
const LEGACY_UNVERIFIED_EMAILS_KEY = 'acadhub_unverified_emails_v1';
const LEGACY_LOCAL_STORE_KEY = ['acadhub', 'local', 'accounts', 'v1'].join('_');
const UNVERIFIED_TTL_MS = ACADHUB_CONFIG.otpExpiryMinutes * 60 * 1000;

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function readUnverifiedMap(): Record<string, UnverifiedEmailEntry> {
  try {
    const raw = sessionStorage.getItem(UNVERIFIED_EMAILS_SESSION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, UnverifiedEmailEntry>;
    if (!parsed || typeof parsed !== 'object') return {};

    const now = Date.now();
    const active: Record<string, UnverifiedEmailEntry> = {};
    let pruned = false;
    for (const [key, entry] of Object.entries(parsed)) {
      if (entry && typeof entry.expiresAtMs === 'number' && entry.expiresAtMs > now) {
        active[key] = entry;
      } else {
        pruned = true;
      }
    }
    if (pruned) {
      writeUnverifiedMap(active);
    }
    return active;
  } catch {
    return {};
  }
}

function writeUnverifiedMap(map: Record<string, UnverifiedEmailEntry>) {
  try {
    if (Object.keys(map).length === 0) {
      sessionStorage.removeItem(UNVERIFIED_EMAILS_SESSION_KEY);
    } else {
      sessionStorage.setItem(UNVERIFIED_EMAILS_SESSION_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota errors
  }
}

const ONBOARDING_TOTAL_STEPS = 6;

function makeEmptyProfile(email = '', fullName = ''): StudentProfile {
  const trimmedName = fullName.trim();
  const cleanName = trimmedName || (email ? email.split('@')[0] ?? 'Student' : 'Student');
  const parts = cleanName.split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? 'Student';
  const initials =
    parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'ST';

  return {
    fullName: cleanName,
    firstName,
    email: email.trim(),
    initials,
    institutionId: null,
    institutionName: null,
    institutionShortName: null,
    departmentId: null,
    departmentName: null,
    programmeId: null,
    programmeName: null,
    level: '300L',
    programme: 'full_time',
    programmeLabel: '300L Full-Time',
    activeSemester: 'first',
    tier: 'New',
    enrolledCourses: [],
    enrolledCourseCodes: [],
    matchingOptIn: false,
    studyStyle: 'mixed',
    preferredSlot: null,
    contactHandle: null,
    ndpaAnalyticsConsent: true,
    quietHoursStart: '22:00',
    quietHoursEnd: '06:00',
    onboardingCompletedSteps: isApiConfigured ? 0 : 4,
    onboardingTotalSteps: ONBOARDING_TOTAL_STEPS,
    hasExamTimetable: false,
    topicProgressByCourse: {},
    backendHydrated: false
  };
}

function makeEmptyWorkspace(email = '', fullName = ''): WorkspaceData {
  return {
    profile: makeEmptyProfile(email, fullName),
    exams: [],
    timers: [],
    threads: [],
    discoverPods: [],
    partners: [],
    studyLogs: [],
    savedFiles: []
  };
}

function readCachedWorkspaceForEmail(email: string): WorkspaceData | null {
  try {
    if (!isSupabaseConfigured || !email) return null;
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WorkspaceData>;
    if (!parsed?.profile?.email || normalizeEmail(parsed.profile.email) !== normalizeEmail(email)) {
      return null;
    }
    const mergedProfile = { ...makeEmptyProfile(parsed.profile.email, parsed.profile.fullName), ...parsed.profile };
    return {
      profile: {
        ...mergedProfile,
        onboardingTotalSteps: ONBOARDING_TOTAL_STEPS,
        onboardingCompletedSteps: Math.min(ONBOARDING_TOTAL_STEPS, mergedProfile.onboardingCompletedSteps)
      },
      exams: Array.isArray(parsed.exams) ? parsed.exams : [],
      timers: Array.isArray(parsed.timers) ? parsed.timers : [],
      threads: Array.isArray(parsed.threads) ? parsed.threads : [],
      discoverPods: Array.isArray(parsed.discoverPods) ? parsed.discoverPods : [],
      partners: Array.isArray(parsed.partners) ? parsed.partners : [],
      studyLogs: Array.isArray(parsed.studyLogs) ? parsed.studyLogs : [],
      savedFiles: Array.isArray(parsed.savedFiles) ? parsed.savedFiles : []
    };
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const emptyInitial = useMemo(() => makeEmptyWorkspace(), []);

  // Never infer authentication from localStorage; wait for Supabase Auth confirmation.
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(Boolean(supabase));

  const [profile, setProfile] = useState<StudentProfile>(emptyInitial.profile);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [exams, setExams] = useState<ExamScheduleItem[]>(emptyInitial.exams);
  const [timers, setTimers] = useState<CourseTimerItem[]>(emptyInitial.timers);
  const [threads, setThreads] = useState<ChatThreadItem[]>(emptyInitial.threads);
  const [discoverPods, setDiscoverPods] = useState<DiscoverPodItem[]>(emptyInitial.discoverPods);
  const [partners, setPartners] = useState<StudyPartnerItem[]>(emptyInitial.partners);
  const [studyLogs, setStudyLogs] = useState<StudySessionLog[]>(emptyInitial.studyLogs);
  const [savedFiles, setSavedFiles] = useState<SavedOfflineFile[]>(emptyInitial.savedFiles);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const applyWorkspace = useCallback((authenticated: boolean, ws: WorkspaceData) => {
    setIsAuthenticated(authenticated);
    setProfile(ws.profile);
    setExams(ws.exams);
    setTimers(ws.timers);
    setThreads(ws.threads);
    setDiscoverPods(ws.discoverPods);
    setPartners(ws.partners);
    setStudyLogs(ws.studyLogs);
    setSavedFiles(ws.savedFiles);
  }, []);

  const clearClientAuthStorage = useCallback(() => {
    try {
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      sessionStorage.removeItem('acadhub_pending_signup');
      sessionStorage.removeItem(UNVERIFIED_EMAILS_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const coordinatorRef = useRef<AuthSessionCoordinator | null>(null);
  if (!coordinatorRef.current) {
    coordinatorRef.current = createAuthSessionCoordinator({
      authClient: supabase ? supabase.auth : null,
      callbacks: {
        onSessionUser: (user, { source, hydrateFromCache }) => {
          const email = user.email ?? '';
          const normalized = normalizeEmail(email);
          const meta = user.user_metadata ?? {};
          const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';
          const metaLevel = (meta.level as string | undefined) || undefined;
          const metaProgramme = (meta.programme as 'full_time' | 'part_time' | undefined) || undefined;
          const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : undefined;
          const metaStudyStyle =
            meta.study_style === 'quiet' || meta.study_style === 'discussion' || meta.study_style === 'mixed'
              ? (meta.study_style as 'quiet' | 'discussion' | 'mixed')
              : undefined;
          const metaMatchingOptIn = typeof meta.matching_opt_in === 'boolean' ? meta.matching_opt_in : undefined;

          if (email) {
            const map = readUnverifiedMap();
            if (map[normalized]) {
              delete map[normalized];
              writeUnverifiedMap(map);
            }
          }

          if (hydrateFromCache) {
            const cachedWs = readCachedWorkspaceForEmail(email);
            if (cachedWs) {
              const nextFull =
                metaName.trim() || (cachedWs.profile.fullName !== 'Student' ? cachedWs.profile.fullName : '');
              const base = makeEmptyProfile(email, nextFull);
              const chosenLevel = metaLevel || cachedWs.profile.level || base.level;
              const chosenProg = metaProgramme || cachedWs.profile.programme || base.programme;
              const progText = chosenProg === 'full_time' ? 'Full-Time' : 'Part-Time';

              applyWorkspace(true, {
                ...cachedWs,
                profile: {
                  ...cachedWs.profile,
                  email: base.email,
                  fullName: base.fullName,
                  firstName: base.firstName,
                  initials: base.initials,
                  level: chosenLevel,
                  programme: chosenProg,
                  programmeLabel: `${chosenLevel} ${progText}`,
                  enrolledCourseCodes: metaCourses ?? cachedWs.profile.enrolledCourseCodes,
                  studyStyle: metaStudyStyle ?? cachedWs.profile.studyStyle,
                  matchingOptIn: metaMatchingOptIn ?? cachedWs.profile.matchingOptIn
                }
              });
              return;
            }
          }

          setIsAuthenticated(true);
          setProfile((prev) =>
            mergeSessionUserIntoProfile({
              prev,
              fallbackBase: makeEmptyProfile(email, metaName),
              user,
              source
            })
          );
        },
        onInteractiveLoginSuccess: (user, { provider, fallbackEmail, fallbackFullName }) => {
          const email = (user.email ?? fallbackEmail).trim();
          const meta = user.user_metadata ?? {};
          const metaName =
            (meta.full_name as string | undefined) ||
            (meta.name as string | undefined) ||
            fallbackFullName ||
            '';

          if (email) {
            const map = readUnverifiedMap();
            const key = normalizeEmail(email);
            if (map[key]) {
              delete map[key];
              writeUnverifiedMap(map);
            }
          }

          if (provider === 'signup_otp') {
            applyWorkspace(true, makeEmptyWorkspace(email, metaName));
            return;
          }

          const metaLevel = meta.level as string | undefined;
          const metaProg = meta.programme as 'full_time' | 'part_time' | undefined;
          const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : [];
          const ws = makeEmptyWorkspace(email, metaName);
          if (metaLevel) ws.profile.level = metaLevel;
          if (metaProg) ws.profile.programme = metaProg;
          ws.profile.programmeLabel = `${ws.profile.level} ${ws.profile.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}`;
          ws.profile.enrolledCourseCodes = metaCourses;
          if (Boolean(metaLevel && metaProg)) {
            ws.profile.onboardingCompletedSteps = ONBOARDING_TOTAL_STEPS;
          } else if (provider === 'google') {
            ws.profile.onboardingCompletedSteps = 4;
          }
          applyWorkspace(true, ws);
        },
        onSignedOut: ({ clearStorage }) => {
          if (clearStorage) {
            clearClientAuthStorage();
          }
          setProfileLoading(false);
          setProfileError(null);
          applyWorkspace(false, makeEmptyWorkspace());
        },
        onAuthLoadingChange: (loading) => {
          setAuthLoading(loading);
        },
        onToast: (msg) => {
          showToast(msg);
        }
      }
    });
  }
  const coordinator = coordinatorRef.current;

  const isRecoverySessionActive = useCallback((): boolean => {
    return coordinator.isRecoverySessionEstablished();
  }, [coordinator]);

  const clearRecoveryFlowIfOwner = useCallback(
    (ownerToken: string): boolean => coordinator.clearRecoveryFlowIfOwner(ownerToken),
    [coordinator]
  );

  const verifyRecoveryOtp = useCallback(
    (verifyParams: {
      ownerToken: string;
      email: string;
      token: string;
      isStillMounted: () => boolean;
    }) => coordinator.verifyRecoveryOtp(verifyParams),
    [coordinator]
  );

  const completeRecoveryPasswordUpdate = useCallback(
    (updateParams: { newPassword: string; isStillMounted: () => boolean }) =>
      coordinator.completeRecoveryPasswordUpdate(updateParams),
    [coordinator]
  );

  const handleResetPageUnmount = useCallback(
    (unmountParams: { hasLocalRecoverySession: boolean }) => coordinator.handleResetPageUnmount(unmountParams),
    [coordinator]
  );

  const handleRecoveryRouteChange = useCallback(
    (prevPathname: string, nextPathname: string) => coordinator.handleRouteChange(prevPathname, nextPathname),
    [coordinator]
  );

  const signOut = useCallback(
    (options?: { scope?: 'local' | 'global'; silent?: boolean }): Promise<SignOutResult> =>
      coordinator.signOut(options),
    [coordinator]
  );

  // One-time cleanup of deprecated localStorage keys
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_LOCAL_STORE_KEY);
      localStorage.removeItem(LEGACY_UNVERIFIED_EMAILS_KEY);
      if (!isSupabaseConfigured) {
        localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  // Persist non-sensitive UI workspace cache while authenticated (never stores auth status or secrets)
  useEffect(() => {
    if (authLoading) return;
    try {
      const ws: WorkspaceData = {
        profile,
        exams,
        timers,
        threads,
        discoverPods,
        partners,
        studyLogs,
        savedFiles
      };
      if (isAuthenticated && profile.email && !coordinator.isRecoveryActive()) {
        localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
      } else if (!isAuthenticated) {
        localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [
    authLoading,
    coordinator,
    isAuthenticated,
    profile,
    exams,
    timers,
    threads,
    discoverPods,
    partners,
    studyLogs,
    savedFiles
  ]);

  // Mount live Supabase Auth session coordinator (handles hydration, recovery reloads,
  // StrictMode remounts, TOKEN_REFRESHED/USER_UPDATED, and getSession() races).
  useEffect(() => {
    return coordinator.mount();
  }, [coordinator]);

  const hydrateProfileFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setProfileLoading(true);
      setProfileError(null);
      try {
        const apiProfile = await apiClient.fetchMyProfile(signal);
        if (signal?.aborted) return;
        setProfile((prev) => mapApiProfileToStudentProfile(apiProfile, prev));
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setProfileError(formatted.error);
      } finally {
        if (!signal?.aborted) {
          setProfileLoading(false);
        }
      }
    },
    [coordinator]
  );

  // Hydrate authoritative profile & enrolledCourses from NestJS API once authenticated.
  useEffect(() => {
    if (authLoading || !isAuthenticated || !isApiConfigured || coordinator.isRecoveryActive()) {
      return;
    }
    const controller = new AbortController();
    void hydrateProfileFromApi(controller.signal);
    return () => controller.abort();
  }, [authLoading, isAuthenticated, coordinator, hydrateProfileFromApi]);

  const refreshProfile = useCallback(async () => {
    await hydrateProfileFromApi();
  }, [hydrateProfileFromApi]);

  // Load real partner matches from backend when Supabase is connected and user opted in
  useEffect(() => {
    if (!isAuthenticated || !isSupabaseConfigured || !profile.matchingOptIn) return;
    let cancelled = false;
    invokeMatchPartners()
      .then((res) => {
        if (cancelled || !res?.matches) return;
        const mapped: StudyPartnerItem[] = (
          res.matches as Array<{
            candidateId: string;
            alias: string;
            initials: string;
            levelLabel: string;
            tier: StudyTier;
            sharedCourses: string[];
            whyMatch: string;
          }>
        ).map((m) => ({
          id: m.candidateId,
          dmThreadId: null,
          accepted: false,
          initials: m.initials,
          name: m.alias,
          levelLabel: m.levelLabel,
          tier: m.tier,
          sharedCourses: m.sharedCourses.join(', '),
          whyMatch: m.whyMatch,
          requested: false
        }));
        setPartners(mapped);
      })
      .catch(() => {
        // Keep clean empty list until live matching API is deployed
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, profile.matchingOptIn]);

  const isUnverifiedEmail = (email: string): boolean => {
    const map = readUnverifiedMap();
    return Boolean(map[normalizeEmail(email)]);
  };

  const markEmailUnverified = (email: string, fullName: string) => {
    const map = readUnverifiedMap();
    map[normalizeEmail(email)] = {
      fullName: fullName.trim(),
      expiresAtMs: Date.now() + UNVERIFIED_TTL_MS
    };
    writeUnverifiedMap(map);
  };

  const clearEmailUnverified = (email: string) => {
    const map = readUnverifiedMap();
    const key = normalizeEmail(email);
    if (map[key]) {
      delete map[key];
      writeUnverifiedMap(map);
    }
  };

  const getUnverifiedName = (email: string): string => {
    const map = readUnverifiedMap();
    return map[normalizeEmail(email)]?.fullName ?? '';
  };

  const completeVerifiedSignup = useCallback(
    (input: { email: string; fullName: string }) => {
      coordinator.completeVerifiedSignup(input);
    },
    [coordinator]
  );

  const loginWithPassword = useCallback(
    (email: string, password: string) => coordinator.loginWithPassword(email, password),
    [coordinator]
  );

  const signInWithGoogleIdToken = useCallback(
    (credential: string, rawNonce: string) => coordinator.signInWithGoogleIdToken(credential, rawNonce),
    [coordinator]
  );

  const deleteAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!supabase) {
      return { ok: false, error: 'Authentication service is not configured.' };
    }

    try {
      await invokeDeleteAccount();
      await executeSupabaseSignOut(supabase.auth, 'local');
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Unable to delete account' };
    }

    coordinator.markAccountDeleted();
    clearEmailUnverified(profile.email);

    try {
      await offlineDb.offlineMaterials.clear();
      await offlineDb.queuedStudySessions.clear();
    } catch {
      // Ignore IndexedDB unavailability
    }

    clearClientAuthStorage();
    applyWorkspace(false, makeEmptyWorkspace());
    showToast('Your account and all data have been permanently deleted.');
    return { ok: true };
  };

  const saveOnboarding = useCallback(
    async (input: CompleteOnboardingApiPayload): Promise<OnboardingSubmitResult> => {
      if (!isApiConfigured) {
        return {
          ok: false,
          error: 'API base URL (VITE_API_BASE_URL) is not configured.',
          messages: ['API base URL (VITE_API_BASE_URL) is not configured.']
        };
      }
      if (coordinator.isRecoveryActive()) {
        return {
          ok: false,
          error: 'Complete your password reset before updating onboarding.',
          messages: ['Complete your password reset before updating onboarding.'],
          unauthorized: true
        };
      }

      try {
        const apiProfile = await apiClient.submitOnboarding(input);
        setProfile((prev) => mapApiProfileToStudentProfile(apiProfile, prev));
        setProfileError(null);
        return { ok: true, profile: apiProfile };
      } catch (err) {
        const formatted = formatApiErrorForUi(err);
        return {
          ok: false,
          error: formatted.error,
          messages: formatted.messages,
          unauthorized: formatted.unauthorized
        };
      }
    },
    [coordinator]
  );

  const updateProfilePreferences = useCallback(
    async (
      patch: UpdateProfileApiPayload
    ): Promise<{ ok: boolean; profile?: StudentProfileApiResponse; error?: string; messages?: string[] }> => {
      if (!isApiConfigured) {
        setProfile((prev) => ({
          ...prev,
          ...(patch.optInMatching !== undefined ? { matchingOptIn: patch.optInMatching } : {}),
          ...(patch.studyStyle !== undefined && patch.studyStyle !== null ? { studyStyle: patch.studyStyle } : {}),
          ...(patch.ndpaAnalyticsConsent !== undefined
            ? { ndpaAnalyticsConsent: patch.ndpaAnalyticsConsent }
            : {}),
          ...(patch.quietHoursStart !== undefined ? { quietHoursStart: patch.quietHoursStart } : {}),
          ...(patch.quietHoursEnd !== undefined ? { quietHoursEnd: patch.quietHoursEnd } : {})
        }));
        return { ok: true };
      }

      if (coordinator.isRecoveryActive()) {
        return {
          ok: false,
          error: 'Complete your password reset before updating profile preferences.',
          messages: ['Complete your password reset before updating profile preferences.']
        };
      }

      try {
        const apiProfile = await apiClient.updateMyProfile(patch);
        setProfile((prev) => mapApiProfileToStudentProfile(apiProfile, prev));
        setProfileError(null);
        return { ok: true, profile: apiProfile };
      } catch (err) {
        const formatted = formatApiErrorForUi(err);
        return {
          ok: false,
          error: formatted.error,
          messages: formatted.messages
        };
      }
    },
    [coordinator]
  );

  const completeMatchingOnboarding = useCallback(async () => {
    const res = await updateProfilePreferences({ optInMatching: true });
    if (res.ok) {
      showToast('Partner matching preferences saved');
    } else {
      showToast(res.error ?? 'Unable to save partner matching preference');
    }
  }, [updateProfilePreferences, showToast]);

  const toggleCourseEnrollment = (courseCode: string) => {
    setProfile((prev) => {
      const exists = prev.enrolledCourseCodes.includes(courseCode);
      const enrolledCourseCodes = exists
        ? prev.enrolledCourseCodes.filter((c) => c !== courseCode)
        : [...prev.enrolledCourseCodes, courseCode];
      if (supabase) {
        void supabase.auth.updateUser({ data: { enrolled_courses: enrolledCourseCodes } });
      }
      return { ...prev, enrolledCourseCodes };
    });
  };

  const toggleTopicCovered = (courseCode: string, topicTitle: string) => {
    setProfile((prev) => {
      const currentCourse = prev.topicProgressByCourse[courseCode] ?? {};
      return {
        ...prev,
        topicProgressByCourse: {
          ...prev.topicProgressByCourse,
          [courseCode]: {
            ...currentCourse,
            [topicTitle]: !currentCourse[topicTitle]
          }
        }
      };
    });
  };

  const saveOfflineMaterial = (file: Omit<SavedOfflineFile, 'id' | 'savedAtIso'>) => {
    setSavedFiles((prev) => {
      if (prev.some((f) => f.courseCode === file.courseCode && f.title === file.title)) {
        return prev;
      }
      return [
        {
          ...file,
          id: `sf-${Date.now()}`,
          savedAtIso: new Date().toISOString()
        },
        ...prev
      ];
    });
    showToast(`Saved ${file.courseCode} file offline on your device`);
  };

  const clearSavedFiles = () => {
    setSavedFiles([]);
    showToast('Cleared all saved offline materials from this device');
  };

  const setHasExamTimetable = (v: boolean) => {
    setProfile((prev) => ({ ...prev, hasExamTimetable: v }));
  };

  const addExam = (exam: Omit<ExamScheduleItem, 'id'>) => {
    setExams((prev) => [...prev, { ...exam, id: `ex-${Date.now()}` }]);
    setProfile((prev) => ({
      ...prev,
      hasExamTimetable: true
    }));
    showToast(`Added ${exam.courseCode} to your Exam Timetable`);
  };

  const addCourseTimer = (timer: Omit<CourseTimerItem, 'id' | 'elapsedSec'>) => {
    setTimers((prev) => {
      if (prev.length >= 5) return prev;
      return [...prev, { ...timer, id: `t-${Date.now()}`, elapsedSec: 0 }];
    });
    showToast(`Added ${timer.code} timer (${timer.targetMin} min goal)`);
  };

  const recordTimerSeconds = (timerId: string | null, seconds: number, courseCodeOverride?: string) => {
    if (seconds <= 0) return;
    let resolvedCourse = courseCodeOverride ?? 'OPEN';
    if (timerId) {
      setTimers((prev) =>
        prev.map((t) => {
          if (t.id === timerId) {
            resolvedCourse = t.code;
            return { ...t, elapsedSec: t.elapsedSec + seconds };
          }
          return t;
        })
      );
    }

    const newLog: StudySessionLog = {
      id: `log-${Date.now()}`,
      courseCode: resolvedCourse,
      durationSeconds: seconds,
      recordedAtIso: new Date().toISOString()
    };

    setStudyLogs((prev) => {
      const updated = [...prev, newLog];
      const uniqueDays = new Set(updated.map((l) => l.recordedAtIso.slice(0, 10))).size;
      const nextTier = calculateStudyTier({
        rollingFourWeekQualifyingDays: uniqueDays,
        accountAgeDays: 1
      });
      setProfile((p) => ({ ...p, tier: nextTier }));
      return updated;
    });
  };

  const sendMessage = (
    threadId: string,
    msg: Omit<ChatMessageItem, 'id' | 'author' | 'mine' | 'time'>
  ) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              messages: [
                ...t.messages,
                { ...msg, id: `m-${Date.now()}`, author: profile.fullName, mine: true, time: 'Just now' }
              ]
            }
          : t
      )
    );
  };

  const createPod = (input: { courseCode: string; name: string; checkInSlot: string }): string => {
    const id = `pod-${Date.now()}`;
    const newThread: ChatThreadItem = {
      id,
      kind: 'pod',
      code: `${input.courseCode} GC`,
      name: input.name,
      subtitle: `1/5 members · Next ${input.checkInSlot}`,
      members: [profile.initials],
      cap: 5,
      nextSession: input.checkInSlot,
      agenda: 'Kickoff check-in: pick key past questions for this week.',
      messages: [
        {
          id: `m-${Date.now()}`,
          author: profile.fullName,
          mine: true,
          time: 'Just now',
          kind: 'text',
          text: `Started ${input.name} for ${input.courseCode}. 4 spots open for classmates.`,
          replyTo: null
        }
      ]
    };
    setThreads((prev) => [newThread, ...prev]);
    showToast(`Created ${input.name} (1/5 members)`);
    return id;
  };

  const joinPod = (discoverPodId: string) => {
    const target = discoverPods.find((p) => p.id === discoverPodId);
    if (!target || target.members.length >= target.cap) return;
    setDiscoverPods((prev) => prev.filter((p) => p.id !== discoverPodId));
    const joined: ChatThreadItem = {
      id: target.id,
      kind: 'pod',
      code: `${target.code} GC`,
      name: target.name,
      subtitle: `${target.members.length + 1}/${target.cap} members · Next ${target.nextSession}`,
      members: [...target.members, profile.initials],
      cap: target.cap,
      nextSession: target.nextSession,
      agenda: target.agenda,
      messages: [
        {
          id: `m-${Date.now()}`,
          author: profile.fullName,
          mine: true,
          time: 'Just now',
          kind: 'text',
          text: `Joined the pod. Looking forward to ${target.nextSession}.`,
          replyTo: null
        }
      ]
    };
    setThreads((prev) => [joined, ...prev]);
    showToast(`Joined ${target.name}. Group chat added to Messages.`);
  };

  const toggleRequestDiscoverPod = (discoverPodId: string) => {
    setDiscoverPods((prev) =>
      prev.map((p) => (p.id === discoverPodId ? { ...p, requested: !p.requested } : p))
    );
    showToast('Pod join request updated');
  };

  const togglePartnerRequest = (partnerId: string) => {
    setPartners((prev) =>
      prev.map((p) => (p.id === partnerId ? { ...p, requested: !p.requested } : p))
    );
    showToast('1-to-1 partner request updated');
  };

  void COURSE_CATALOG;

  const value = useMemo<SessionContextValue>(
    () => ({
      isAuthenticated,
      authLoading,
      isRecoverySessionActive,
      verifyRecoveryOtp,
      completeRecoveryPasswordUpdate,
      handleResetPageUnmount,
      handleRecoveryRouteChange,
      clearRecoveryFlowIfOwner,
      profile,
      profileLoading,
      profileError,
      refreshProfile,
      exams,
      timers,
      threads,
      discoverPods,
      partners,
      studyLogs,
      savedFiles,
      toastMessage,
      showToast,
      isUnverifiedEmail,
      markEmailUnverified,
      clearEmailUnverified,
      getUnverifiedName,
      completeVerifiedSignup,
      loginWithPassword,
      signInWithGoogleIdToken,
      signOut,
      deleteAccount,
      saveOnboarding,
      updateProfilePreferences,
      completeMatchingOnboarding,
      toggleCourseEnrollment,
      toggleTopicCovered,
      saveOfflineMaterial,
      clearSavedFiles,
      setHasExamTimetable,
      addExam,
      addCourseTimer,
      recordTimerSeconds,
      sendMessage,
      createPod,
      joinPod,
      toggleRequestDiscoverPod,
      togglePartnerRequest
    }),
    [
      isAuthenticated,
      authLoading,
      isRecoverySessionActive,
      verifyRecoveryOtp,
      completeRecoveryPasswordUpdate,
      handleResetPageUnmount,
      handleRecoveryRouteChange,
      clearRecoveryFlowIfOwner,
      completeVerifiedSignup,
      loginWithPassword,
      signInWithGoogleIdToken,
      showToast,
      signOut,
      saveOnboarding,
      updateProfilePreferences,
      completeMatchingOnboarding,
      refreshProfile,
      profile,
      profileLoading,
      profileError,
      exams,
      timers,
      threads,
      discoverPods,
      partners,
      studyLogs,
      savedFiles,
      toastMessage
    ]
  );

  return (
    <SessionContext.Provider value={value}>
      {children}
      {toastMessage ? (
        <div className="fixed bottom-5 right-5 z-50 px-5 py-3 rounded-full bg-ink text-body text-xs font-semibold shadow-lg">
          {toastMessage}
        </div>
      ) : null}
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside SessionProvider');
  return ctx;
}
