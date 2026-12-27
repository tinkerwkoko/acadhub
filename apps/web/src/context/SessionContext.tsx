import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ACADHUB_CONFIG, calculateStudyTier, type ExamScheduleItem } from '@acadhub/shared';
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
import { clearOfflineMaterialsForUser, offlineDb } from '../lib/offlineDb';
import {
  createAuthSessionCoordinator,
  executeSupabaseSignOut,
  mergeSessionUserIntoProfile,
  type AuthSessionCoordinator,
  type SignOutResult
} from '../lib/authLifecycle';
import { invokeDeleteAccount, isSupabaseConfigured, supabase } from '../lib/supabase';
import { setAnalyticsConsent } from '../lib/analyticsClient';
import {
  apiClient,
  isApiConfigured,
  type AcademicSemester,
  type CompleteOnboardingApiPayload,
  type CoursePodSummary,
  type CourseTopicProgressSummary,
  type EnrolledCourseWithProgress,
  type ExamEntryApiResponse,
  type StudentEnrolledCourse,
  type StudentProfileApiResponse,
  type StudyAnalyticsApiResponse,
  type StudyTierApi,
  type StudyTimerApiResponse,
  type UpdateProfileApiPayload
} from '../lib/apiClient';
import {
  applyCoursesFailed,
  applyCoursesLoaded,
  applyExamsFailed,
  applyExamsLoaded,
  applyPodsFailed,
  applyPodsLoaded,
  applyStudyAnalyticsFailed,
  applyStudyAnalyticsLoaded,
  applyStudyTimersFailed,
  applyStudyTimersLoaded,
  applyTopicProgressToEnrolledList,
  createEmptyModule1BackendState,
  isFirstTimeOnboardingProfile,
  markCoursesLoading,
  markExamsLoading,
  markPodsLoading,
  markStudyAnalyticsLoading,
  markStudyTimersLoading,
  type Module1BackendState
} from '../lib/workspaceHydration';
import {
  formatApiErrorForUi,
  mapApiProfileToStudentProfile,
  mergeCachedProfileWithSessionUser,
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
  suppressNextRedirect: boolean;
  isFirstTimeOnboardingHandoff: boolean;
  consumeFirstTimeOnboardingHandoff: () => void;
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
  enrolledCoursesWithProgress: EnrolledCourseWithProgress[];
  coursesLoaded: boolean;
  coursesLoading: boolean;
  coursesError: string | null;
  refreshEnrolledCourses: () => Promise<void>;
  syncEnrolledCourses: (
    updater: (prev: EnrolledCourseWithProgress[]) => EnrolledCourseWithProgress[]
  ) => void;
  syncCourseTopicProgress: (courseSlug: string, progress: CourseTopicProgressSummary) => void;
  liveExams: ExamEntryApiResponse[];
  examsLoaded: boolean;
  examsLoading: boolean;
  examsError: string | null;
  refreshExams: () => Promise<void>;
  syncLiveExams: (items: ExamEntryApiResponse[]) => void;
  livePods: CoursePodSummary[];
  podsLoaded: boolean;
  podsLoading: boolean;
  podsError: string | null;
  refreshPods: () => Promise<void>;
  liveStudyTimers: StudyTimerApiResponse[];
  studyTimersServerOffsetMs: number;
  studyTimersLoaded: boolean;
  studyTimersLoading: boolean;
  studyTimersError: string | null;
  refreshStudyTimers: () => Promise<void>;
  syncLiveStudyTimers: (items: StudyTimerApiResponse[], serverOffsetMs?: number) => void;
  liveStudyAnalytics: StudyAnalyticsApiResponse | null;
  studyAnalyticsLoaded: boolean;
  studyAnalyticsLoading: boolean;
  studyAnalyticsError: string | null;
  refreshStudyAnalytics: () => Promise<void>;
  syncLiveStudyAnalytics: (analytics: StudyAnalyticsApiResponse) => void;
  syncVerifiedStudyTier: (tier: StudyTierApi) => void;
  refreshWorkspaceData: () => Promise<void>;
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
    programmeLabel: isApiConfigured ? 'Setup incomplete' : '300L Full-Time',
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
    courseSelectionStatus: 'not_started',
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
        onboardingCompletedSteps: Math.min(ONBOARDING_TOTAL_STEPS, mergedProfile.onboardingCompletedSteps),
        // Cached localStorage data is temporary UI state while loading, never confirmed live hydration.
        backendHydrated: false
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
  const [suppressNextRedirect, setSuppressNextRedirect] = useState<boolean>(false);
  const [isFirstTimeOnboardingHandoff, setIsFirstTimeOnboardingHandoff] = useState<boolean>(false);
  const [authSessionKey, setAuthSessionKey] = useState<number>(0);

  const [profile, setProfile] = useState<StudentProfile>(emptyInitial.profile);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [backendData, setBackendData] = useState<Module1BackendState>(() =>
    createEmptyModule1BackendState()
  );
  const [exams, setExams] = useState<ExamScheduleItem[]>(emptyInitial.exams);
  const [timers, setTimers] = useState<CourseTimerItem[]>(emptyInitial.timers);
  const [threads, setThreads] = useState<ChatThreadItem[]>(emptyInitial.threads);
  const [discoverPods, setDiscoverPods] = useState<DiscoverPodItem[]>(emptyInitial.discoverPods);
  const [partners, setPartners] = useState<StudyPartnerItem[]>(emptyInitial.partners);
  const [studyLogs, setStudyLogs] = useState<StudySessionLog[]>(emptyInitial.studyLogs);
  const [savedFiles, setSavedFiles] = useState<SavedOfflineFile[]>(emptyInitial.savedFiles);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (profile.backendHydrated) {
      setAnalyticsConsent(profile.ndpaAnalyticsConsent);
    }
  }, [profile.backendHydrated, profile.ndpaAnalyticsConsent]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
      toastTimerRef.current = null;
    }, 4500);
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
          setSuppressNextRedirect(false);
          const email = user.email ?? '';
          const normalized = normalizeEmail(email);
          const meta = user.user_metadata ?? {};
          const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';

          if (email) {
            const map = readUnverifiedMap();
            if (map[normalized]) {
              delete map[normalized];
              writeUnverifiedMap(map);
            }
          }

          if (source === 'signed_in') {
            setAuthSessionKey((k) => k + 1);
          }

          if (hydrateFromCache) {
            const cachedWs = readCachedWorkspaceForEmail(email);
            if (cachedWs) {
              const nextFull =
                metaName.trim() || (cachedWs.profile.fullName !== 'Student' ? cachedWs.profile.fullName : '');
              const base = makeEmptyProfile(email, nextFull);

              applyWorkspace(true, {
                ...cachedWs,
                profile: mergeCachedProfileWithSessionUser({
                  cachedProfile: cachedWs.profile,
                  identityBase: base,
                  userMetadata: meta,
                  preferBackendOverLegacyMetadata: isApiConfigured
                })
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
              source,
              preferBackendOverLegacyMetadata: isApiConfigured
            })
          );
        },
        onInteractiveLoginSuccess: (user, { provider, fallbackEmail, fallbackFullName }) => {
          setSuppressNextRedirect(false);
          setIsFirstTimeOnboardingHandoff(false);
          setBackendData(createEmptyModule1BackendState());
          setProfileError(null);
          setAuthSessionKey((k) => k + 1);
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

          const ws = makeEmptyWorkspace(email, metaName);
          if (!isApiConfigured) {
            const metaLevel = meta.level as string | undefined;
            const metaProg = meta.programme as 'full_time' | 'part_time' | undefined;
            const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : [];
            if (metaLevel) ws.profile.level = metaLevel;
            if (metaProg) ws.profile.programme = metaProg;
            ws.profile.programmeLabel = `${ws.profile.level} ${ws.profile.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}`;
            ws.profile.enrolledCourseCodes = metaCourses;
            if (Boolean(metaLevel && metaProg)) {
              ws.profile.onboardingCompletedSteps = ONBOARDING_TOTAL_STEPS;
            } else if (provider === 'google') {
              ws.profile.onboardingCompletedSteps = 4;
            }
          }
          applyWorkspace(true, ws);
        },
        onSignedOut: ({ clearStorage }) => {
          if (clearStorage) {
            clearClientAuthStorage();
            // Clear user-scoped offline cached materials on shared devices during sign-out
            void offlineDb.offlineMaterials.clear().catch(() => {});
          }
          setIsFirstTimeOnboardingHandoff(false);
          setProfileLoading(false);
          setProfileError(null);
          setBackendData(createEmptyModule1BackendState());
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
    async (options?: { scope?: 'local' | 'global'; silent?: boolean }): Promise<SignOutResult> => {
      setSuppressNextRedirect(true);
      const activeUserId = profile.id;
      const result = await coordinator.signOut(options);
      if (result.status === 'failed') {
        setSuppressNextRedirect(false);
      } else if (activeUserId) {
        void clearOfflineMaterialsForUser(activeUserId).catch(() => {});
      }
      return result;
    },
    [coordinator, profile.id]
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

  // Persist non-sensitive UI workspace cache while authenticated (never stores auth status or secrets).
  // Wait for backendHydrated when API is configured so an initial empty workspace after login never
  // overwrites cached user data prematurely.
  useEffect(() => {
    if (authLoading) return;
    try {
      const ws: WorkspaceData = {
        profile: { ...profile, backendHydrated: false },
        exams,
        timers,
        threads,
        discoverPods,
        partners,
        studyLogs,
        savedFiles
      };
      if (isAuthenticated && profile.email && !coordinator.isRecoveryActive()) {
        if (!isApiConfigured || profile.backendHydrated) {
          localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(ws));
        }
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

  const hydrateCoursesFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setBackendData((prev) => markCoursesLoading(prev));
      try {
        const items = await apiClient.fetchEnrolledCourses(signal);
        if (signal?.aborted) return;
        setBackendData((prev) => applyCoursesLoaded(prev, items));
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setBackendData((prev) => applyCoursesFailed(prev, formatted.error));
      }
    },
    [coordinator]
  );

  const hydrateExamsFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setBackendData((prev) => markExamsLoading(prev));
      try {
        const res = await apiClient.fetchExams(signal);
        if (signal?.aborted) return;
        setBackendData((prev) => applyExamsLoaded(prev, res.items));
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setBackendData((prev) => applyExamsFailed(prev, formatted.error));
      }
    },
    [coordinator]
  );

  const hydratePodsFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setBackendData((prev) => markPodsLoading(prev));
      try {
        const items = await apiClient.fetchPods({ scope: 'mine', signal });
        if (signal?.aborted) return;
        setBackendData((prev) => applyPodsLoaded(prev, items));
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setBackendData((prev) => applyPodsFailed(prev, formatted.error));
      }
    },
    [coordinator]
  );

  const hydrateStudyTimersFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setBackendData((prev) => markStudyTimersLoading(prev));
      try {
        const res = await apiClient.fetchStudyTimers(signal);
        if (signal?.aborted) return;
        const serverMs = Date.parse(res.serverNowIso);
        const offsetMs = Number.isFinite(serverMs) ? serverMs - Date.now() : 0;
        setBackendData((prev) => applyStudyTimersLoaded(prev, res.items, offsetMs));
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setBackendData((prev) => applyStudyTimersFailed(prev, formatted.error));
      }
    },
    [coordinator]
  );

  const hydrateStudyAnalyticsFromApi = useCallback(
    async (signal?: AbortSignal) => {
      if (!isApiConfigured || coordinator.isRecoveryActive()) {
        return;
      }
      setBackendData((prev) => markStudyAnalyticsLoading(prev));
      try {
        const data = await apiClient.fetchStudyAnalytics({ range: '7d' }, signal);
        if (signal?.aborted) return;
        setBackendData((prev) => applyStudyAnalyticsLoaded(prev, data));
        setProfile((prev) =>
          prev.tier !== data.tier.currentTier ? { ...prev, tier: data.tier.currentTier } : prev
        );
      } catch (err) {
        if (signal?.aborted) return;
        const formatted = formatApiErrorForUi(err);
        setBackendData((prev) => applyStudyAnalyticsFailed(prev, formatted.error));
      }
    },
    [coordinator]
  );

  // Hydrate authoritative profile, enrolled courses with topic progress, exams, pods,
  // study timers, and study analytics from NestJS API whenever authentication is confirmed.
  useEffect(() => {
    if (authLoading || !isAuthenticated || !isApiConfigured || coordinator.isRecoveryActive()) {
      return;
    }
    const controller = new AbortController();
    void Promise.all([
      hydrateProfileFromApi(controller.signal),
      hydrateCoursesFromApi(controller.signal),
      hydrateExamsFromApi(controller.signal),
      hydratePodsFromApi(controller.signal),
      hydrateStudyTimersFromApi(controller.signal),
      hydrateStudyAnalyticsFromApi(controller.signal)
    ]);
    return () => controller.abort();
  }, [
    authLoading,
    isAuthenticated,
    authSessionKey,
    coordinator,
    hydrateProfileFromApi,
    hydrateCoursesFromApi,
    hydrateExamsFromApi,
    hydratePodsFromApi,
    hydrateStudyTimersFromApi,
    hydrateStudyAnalyticsFromApi
  ]);

  const refreshProfile = useCallback(async () => {
    await hydrateProfileFromApi();
  }, [hydrateProfileFromApi]);

  const refreshEnrolledCourses = useCallback(async () => {
    await hydrateCoursesFromApi();
  }, [hydrateCoursesFromApi]);

  const refreshExams = useCallback(async () => {
    await hydrateExamsFromApi();
  }, [hydrateExamsFromApi]);

  const refreshPods = useCallback(async () => {
    await hydratePodsFromApi();
  }, [hydratePodsFromApi]);

  const refreshStudyTimers = useCallback(async () => {
    await hydrateStudyTimersFromApi();
  }, [hydrateStudyTimersFromApi]);

  const refreshStudyAnalytics = useCallback(async () => {
    await hydrateStudyAnalyticsFromApi();
  }, [hydrateStudyAnalyticsFromApi]);

  const refreshWorkspaceData = useCallback(async () => {
    await Promise.all([
      hydrateProfileFromApi(),
      hydrateCoursesFromApi(),
      hydrateExamsFromApi(),
      hydratePodsFromApi(),
      hydrateStudyTimersFromApi(),
      hydrateStudyAnalyticsFromApi()
    ]);
  }, [
    hydrateProfileFromApi,
    hydrateCoursesFromApi,
    hydrateExamsFromApi,
    hydratePodsFromApi,
    hydrateStudyTimersFromApi,
    hydrateStudyAnalyticsFromApi
  ]);

  const syncLiveStudyTimers = useCallback(
    (items: StudyTimerApiResponse[], serverOffsetMs?: number) => {
      setBackendData((prev) => applyStudyTimersLoaded(prev, items, serverOffsetMs));
    },
    []
  );

  const syncLiveStudyAnalytics = useCallback((analytics: StudyAnalyticsApiResponse) => {
    setBackendData((prev) => applyStudyAnalyticsLoaded(prev, analytics));
    setProfile((prev) =>
      prev.tier !== analytics.tier.currentTier
        ? { ...prev, tier: analytics.tier.currentTier }
        : prev
    );
  }, []);

  const syncVerifiedStudyTier = useCallback((tier: StudyTierApi) => {
    setProfile((prev) => (prev.tier !== tier ? { ...prev, tier } : prev));
  }, []);

  const syncEnrolledCourses = useCallback(
    (updater: (prev: EnrolledCourseWithProgress[]) => EnrolledCourseWithProgress[]) => {
      setBackendData((prev) => applyCoursesLoaded(prev, updater(prev.enrolledCourses)));
    },
    []
  );

  const syncCourseTopicProgress = useCallback(
    (courseSlug: string, progress: CourseTopicProgressSummary) => {
      setBackendData((prev) => ({
        ...prev,
        enrolledCourses: applyTopicProgressToEnrolledList(
          prev.enrolledCourses,
          courseSlug,
          progress
        )
      }));
    },
    []
  );

  const syncLiveExams = useCallback((items: ExamEntryApiResponse[]) => {
    setBackendData((prev) => applyExamsLoaded(prev, items));
  }, []);

  // Partner matching recommendations are deferred to the upcoming NestJS Matching module.
  // The legacy Supabase `match-partners` Edge Function is intentionally not auto-invoked on
  // authenticated page loads (it is not deployed on staging and caused recurring 404/CORS errors).
  // Users' `matchingOptIn` preferences remain persisted through `PATCH /api/v1/profile/me` and
  // `PUT /api/v1/profile/onboarding`, while `partners` remains empty until the NestJS module lands.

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

    setSuppressNextRedirect(true);
    try {
      await invokeDeleteAccount();
      await executeSupabaseSignOut(supabase.auth, 'local');
    } catch (err) {
      setSuppressNextRedirect(false);
      console.error('Account deletion failed:', err);
      return {
        ok: false,
        error: 'We could not confirm that your account was deleted. Please try again.'
      };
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
    setIsFirstTimeOnboardingHandoff(false);
    setBackendData(createEmptyModule1BackendState());
    applyWorkspace(false, makeEmptyWorkspace());
    showToast('Your account and all data have been permanently deleted.');
    return { ok: true };
  };

  const consumeFirstTimeOnboardingHandoff = useCallback(() => {
    setIsFirstTimeOnboardingHandoff(false);
  }, []);

  const saveOnboarding = useCallback(
    async (input: CompleteOnboardingApiPayload): Promise<OnboardingSubmitResult> => {
      if (!isApiConfigured) {
        return {
          ok: false,
          error: 'Unable to reach the AcadHub server right now. Please refresh or try again shortly.',
          messages: ['Unable to reach the AcadHub server right now. Please refresh or try again shortly.']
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

      const wasFirstTimeOnboarding = isFirstTimeOnboardingProfile(profile);

      try {
        const apiProfile = await apiClient.submitOnboarding(input);
        setProfile((prev) => mapApiProfileToStudentProfile(apiProfile, prev));
        setProfileError(null);
        setIsFirstTimeOnboardingHandoff(wasFirstTimeOnboarding);
        // Hydrate live enrolled course progress, exams, and pods before landing on Dashboard
        await Promise.all([
          hydrateCoursesFromApi(),
          hydrateExamsFromApi(),
          hydratePodsFromApi()
        ]);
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
    [coordinator, profile, hydrateCoursesFromApi, hydrateExamsFromApi, hydratePodsFromApi]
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
      suppressNextRedirect,
      isFirstTimeOnboardingHandoff,
      consumeFirstTimeOnboardingHandoff,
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
      enrolledCoursesWithProgress: backendData.enrolledCourses,
      coursesLoaded: backendData.coursesLoaded,
      coursesLoading: backendData.coursesLoading,
      coursesError: backendData.coursesError,
      refreshEnrolledCourses,
      syncEnrolledCourses,
      syncCourseTopicProgress,
      liveExams: backendData.exams,
      examsLoaded: backendData.examsLoaded,
      examsLoading: backendData.examsLoading,
      examsError: backendData.examsError,
      refreshExams,
      syncLiveExams,
      livePods: backendData.pods,
      podsLoaded: backendData.podsLoaded,
      podsLoading: backendData.podsLoading,
      podsError: backendData.podsError,
      refreshPods,
      liveStudyTimers: backendData.studyTimers,
      studyTimersServerOffsetMs: backendData.studyTimersServerOffsetMs,
      studyTimersLoaded: backendData.studyTimersLoaded,
      studyTimersLoading: backendData.studyTimersLoading,
      studyTimersError: backendData.studyTimersError,
      refreshStudyTimers,
      syncLiveStudyTimers,
      liveStudyAnalytics: backendData.studyAnalytics,
      studyAnalyticsLoaded: backendData.studyAnalyticsLoaded,
      studyAnalyticsLoading: backendData.studyAnalyticsLoading,
      studyAnalyticsError: backendData.studyAnalyticsError,
      refreshStudyAnalytics,
      syncLiveStudyAnalytics,
      syncVerifiedStudyTier,
      refreshWorkspaceData,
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
      suppressNextRedirect,
      isFirstTimeOnboardingHandoff,
      consumeFirstTimeOnboardingHandoff,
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
      refreshEnrolledCourses,
      syncEnrolledCourses,
      syncCourseTopicProgress,
      refreshExams,
      syncLiveExams,
      refreshPods,
      refreshStudyTimers,
      syncLiveStudyTimers,
      refreshStudyAnalytics,
      syncLiveStudyAnalytics,
      syncVerifiedStudyTier,
      refreshWorkspaceData,
      profile,
      profileLoading,
      profileError,
      backendData,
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
        <div
          role="status"
          aria-live="polite"
          data-testid="acadhub-toast"
          className="fixed bottom-5 right-5 z-50 px-5 py-3 rounded-full bg-ink text-body text-xs font-semibold shadow-lg"
        >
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
