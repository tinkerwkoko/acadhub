import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { calculateStudyTier, formatAuthError, type ExamScheduleItem, type StudyTier } from '@acadhub/shared';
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
import { invokeDeleteAccount, invokeMatchPartners, isSupabaseConfigured, supabase } from '../lib/supabase';

export interface StudentProfile {
  fullName: string;
  firstName: string;
  email: string;
  initials: string;
  level: string;
  programme: 'full_time' | 'part_time';
  programmeLabel: string;
  tier: StudyTier;
  enrolledCourseCodes: string[];
  matchingOptIn: boolean;
  studyStyle: 'quiet' | 'discussion' | 'mixed';
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  hasExamTimetable: boolean;
  topicProgressByCourse: Record<string, Record<string, boolean>>;
}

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

interface PersistedWorkspace extends WorkspaceData {
  isAuthenticated: boolean;
}

interface LocalAccountRecord {
  email: string;
  fullName: string;
  password: string;
  createdAtIso: string;
  workspace: WorkspaceData;
}

interface OnboardingPayload {
  level: string;
  programme: 'full_time' | 'part_time';
  enrolledCourseCodes: string[];
  matchingOptIn: boolean;
  studyStyle: 'quiet' | 'discussion' | 'mixed';
}

interface SessionContextValue {
  isAuthenticated: boolean;
  profile: StudentProfile;
  exams: ExamScheduleItem[];
  timers: CourseTimerItem[];
  threads: ChatThreadItem[];
  discoverPods: DiscoverPodItem[];
  partners: StudyPartnerItem[];
  studyLogs: StudySessionLog[];
  savedFiles: SavedOfflineFile[];
  toastMessage: string | null;
  showToast: (msg: string) => void;
  accountExistsLocally: (email: string) => boolean;
  isUnverifiedEmail: (email: string) => boolean;
  markEmailUnverified: (email: string, fullName: string) => void;
  clearEmailUnverified: (email: string) => void;
  getUnverifiedName: (email: string) => string;
  registerAccount: (input: { email: string; fullName: string; password: string }) => { ok: boolean; error?: string };
  loginWithPassword: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; needsVerification?: boolean }>;
  resetLocalPassword: (email: string, newPassword: string) => { ok: boolean; error?: string };
  signInWithGoogleIdToken: (
    credential: string,
    rawNonce: string
  ) => Promise<{ ok: boolean; error?: string; isNewUser?: boolean }>;
  signOut: () => void;
  deleteAccount: () => Promise<{ ok: boolean; error?: string }>;
  saveOnboarding: (input: OnboardingPayload) => void;
  completeMatchingOnboarding: () => void;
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

const SessionContext = createContext<SessionContextValue | null>(null);

const WORKSPACE_STORAGE_KEY = 'acadhub_workspace_v2';
const ACCOUNTS_STORAGE_KEY = 'acadhub_local_accounts_v1';
const UNVERIFIED_EMAILS_KEY = 'acadhub_unverified_emails_v1';

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function readUnverifiedMap(): Record<string, { fullName: string; createdAtIso: string }> {
  try {
    const raw = localStorage.getItem(UNVERIFIED_EMAILS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, { fullName: string; createdAtIso: string }>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeUnverifiedMap(map: Record<string, { fullName: string; createdAtIso: string }>) {
  try {
    localStorage.setItem(UNVERIFIED_EMAILS_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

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
    level: '300L',
    programme: 'full_time',
    programmeLabel: '300L Full-Time',
    tier: 'New',
    enrolledCourseCodes: [],
    matchingOptIn: false,
    studyStyle: 'mixed',
    onboardingCompletedSteps: 4,
    onboardingTotalSteps: 7,
    hasExamTimetable: false,
    topicProgressByCourse: {}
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

function readLocalAccounts(): Record<string, LocalAccountRecord> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, LocalAccountRecord>;
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function writeLocalAccounts(accounts: Record<string, LocalAccountRecord>) {
  try {
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

function loadActiveSession(): PersistedWorkspace {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
      if (parsed && parsed.isAuthenticated && parsed.profile?.email) {
        if (!isSupabaseConfigured) {
          const accounts = readLocalAccounts();
          const key = normalizeEmail(parsed.profile.email);
          if (!accounts[key]) {
            localStorage.removeItem(WORKSPACE_STORAGE_KEY);
            return { isAuthenticated: false, ...makeEmptyWorkspace() };
          }
          const acct = accounts[key]!;
          const mergedProfile = {
            ...makeEmptyProfile(acct.email, acct.fullName),
            ...parsed.profile,
            fullName: acct.fullName,
            firstName: acct.fullName.trim().split(/\s+/)[0] || acct.fullName,
            initials:
              acct.fullName
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() ?? '')
                .join('') || 'ST'
          };
          return {
            isAuthenticated: true,
            profile: mergedProfile,
            exams: Array.isArray(parsed.exams) ? parsed.exams : [],
            timers: Array.isArray(parsed.timers) ? parsed.timers : [],
            threads: Array.isArray(parsed.threads) ? parsed.threads : [],
            discoverPods: Array.isArray(parsed.discoverPods) ? parsed.discoverPods : [],
            partners: Array.isArray(parsed.partners) ? parsed.partners : [],
            studyLogs: Array.isArray(parsed.studyLogs) ? parsed.studyLogs : [],
            savedFiles: Array.isArray(parsed.savedFiles) ? parsed.savedFiles : []
          };
        }

        return {
          isAuthenticated: true,
          profile: { ...makeEmptyProfile(parsed.profile.email, parsed.profile.fullName), ...parsed.profile },
          exams: Array.isArray(parsed.exams) ? parsed.exams : [],
          timers: Array.isArray(parsed.timers) ? parsed.timers : [],
          threads: Array.isArray(parsed.threads) ? parsed.threads : [],
          discoverPods: Array.isArray(parsed.discoverPods) ? parsed.discoverPods : [],
          partners: Array.isArray(parsed.partners) ? parsed.partners : [],
          studyLogs: Array.isArray(parsed.studyLogs) ? parsed.studyLogs : [],
          savedFiles: Array.isArray(parsed.savedFiles) ? parsed.savedFiles : []
        };
      }
    }
  } catch {
    // Fall back to signed-out clean state
  }
  return { isAuthenticated: false, ...makeEmptyWorkspace() };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const initial = useMemo(() => loadActiveSession(), []);

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(initial.isAuthenticated);
  const [profile, setProfile] = useState<StudentProfile>(initial.profile);
  const [exams, setExams] = useState<ExamScheduleItem[]>(initial.exams);
  const [timers, setTimers] = useState<CourseTimerItem[]>(initial.timers);
  const [threads, setThreads] = useState<ChatThreadItem[]>(initial.threads);
  const [discoverPods, setDiscoverPods] = useState<DiscoverPodItem[]>(initial.discoverPods);
  const [partners, setPartners] = useState<StudyPartnerItem[]>(initial.partners);
  const [studyLogs, setStudyLogs] = useState<StudySessionLog[]>(initial.studyLogs);
  const [savedFiles, setSavedFiles] = useState<SavedOfflineFile[]>(initial.savedFiles);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const applyWorkspace = (authenticated: boolean, ws: WorkspaceData) => {
    setIsAuthenticated(authenticated);
    setProfile(ws.profile);
    setExams(ws.exams);
    setTimers(ws.timers);
    setThreads(ws.threads);
    setDiscoverPods(ws.discoverPods);
    setPartners(ws.partners);
    setStudyLogs(ws.studyLogs);
    setSavedFiles(ws.savedFiles);
  };

  // Persist active session AND sync back to the user's account record in local mode
  useEffect(() => {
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
      if (isAuthenticated && profile.email) {
        const payload: PersistedWorkspace = { isAuthenticated: true, ...ws };
        localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));

        if (!isSupabaseConfigured) {
          const accounts = readLocalAccounts();
          const key = normalizeEmail(profile.email);
          if (accounts[key]) {
            accounts[key] = {
              ...accounts[key]!,
              fullName: profile.fullName,
              workspace: ws
            };
            writeLocalAccounts(accounts);
          }
        }
      } else {
        localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [isAuthenticated, profile, exams, timers, threads, discoverPods, partners, studyLogs, savedFiles]);

  // Sync live Supabase Auth session while preserving user's chosen level, programme, and courses
  useEffect(() => {
    if (!supabase) return;

    const applySessionUser = (user: { email?: string; user_metadata?: Record<string, unknown> } | null) => {
      if (!user) return;
      const email = user.email ?? '';
      const meta = user.user_metadata ?? {};
      const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';
      const metaLevel = (meta.level as string | undefined) || undefined;
      const metaProgramme = (meta.programme as 'full_time' | 'part_time' | undefined) || undefined;
      const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : undefined;

      // Clear any pending unverified flag once authenticated
      if (email) {
        const map = readUnverifiedMap();
        if (map[normalizeEmail(email)]) {
          delete map[normalizeEmail(email)];
          writeUnverifiedMap(map);
        }
      }

      setIsAuthenticated(true);
      setProfile((prev) => {
        const sameUser = normalizeEmail(prev.email) === normalizeEmail(email);
        const nextFull = metaName.trim() || (sameUser && prev.fullName !== 'Student' ? prev.fullName : '');
        const base = makeEmptyProfile(email, nextFull);
        const chosenLevel = metaLevel || (sameUser ? prev.level : base.level);
        const chosenProg = metaProgramme || (sameUser ? prev.programme : base.programme);
        const progText = chosenProg === 'full_time' ? 'Full-Time' : 'Part-Time';

        return {
          ...(sameUser ? prev : base),
          email: base.email,
          fullName: base.fullName,
          firstName: base.firstName,
          initials: base.initials,
          level: chosenLevel,
          programme: chosenProg,
          programmeLabel: `${chosenLevel} ${progText}`,
          enrolledCourseCodes: metaCourses ?? (sameUser ? prev.enrolledCourseCodes : [])
        };
      });
    };

    supabase.auth.getSession().then(({ data }) => {
      if (data.session?.user) applySessionUser(data.session.user);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        applySessionUser(session.user);
      } else if (_event === 'SIGNED_OUT') {
        applyWorkspace(false, makeEmptyWorkspace());
      }
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, []);

  // Load real partner matches from Edge Function when Supabase is connected and user opted in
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
        // Keep clean empty list until live pool & credentials are active
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, profile.matchingOptIn]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 3000);
  };

  const accountExistsLocally = (email: string): boolean => {
    const accounts = readLocalAccounts();
    return Boolean(accounts[normalizeEmail(email)]);
  };

  const isUnverifiedEmail = (email: string): boolean => {
    const map = readUnverifiedMap();
    return Boolean(map[normalizeEmail(email)]);
  };

  const markEmailUnverified = (email: string, fullName: string) => {
    const map = readUnverifiedMap();
    map[normalizeEmail(email)] = { fullName: fullName.trim(), createdAtIso: new Date().toISOString() };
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

  const registerAccount = (input: {
    email: string;
    fullName: string;
    password: string;
  }): { ok: boolean; error?: string } => {
    const cleanEmail = input.email.trim();
    const cleanName = input.fullName.trim();
    const key = normalizeEmail(cleanEmail);

    if (!cleanEmail || !cleanName) {
      return { ok: false, error: 'Full name and email are required.' };
    }

    clearEmailUnverified(cleanEmail);
    const freshWorkspace = makeEmptyWorkspace(cleanEmail, cleanName);

    if (!isSupabaseConfigured) {
      const accounts = readLocalAccounts();
      if (accounts[key]) {
        return { ok: false, error: 'An account with this email already exists. Please log in instead.' };
      }
      accounts[key] = {
        email: cleanEmail,
        fullName: cleanName,
        password: input.password,
        createdAtIso: new Date().toISOString(),
        workspace: freshWorkspace
      };
      writeLocalAccounts(accounts);
    }

    applyWorkspace(true, freshWorkspace);
    return { ok: true };
  };

  const loginWithPassword = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; needsVerification?: boolean }> => {
    const cleanEmail = email.trim();
    const key = normalizeEmail(cleanEmail);

    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password
      });
      if (error) {
        const lower = (error.message || '').toLowerCase();
        if (lower.includes('email not confirmed')) {
          return {
            ok: false,
            needsVerification: true,
            error: 'You have already registered with this email. Verify it with a 6-digit code to continue.'
          };
        }
        return { ok: false, error: formatAuthError(error.message) };
      }
      const meta = data.user?.user_metadata ?? {};
      const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';
      const metaLevel = (meta.level as string | undefined) || '300L';
      const metaProg = (meta.programme as 'full_time' | 'part_time' | undefined) || 'full_time';
      const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : [];
      const ws = makeEmptyWorkspace(cleanEmail, metaName);
      ws.profile.level = metaLevel;
      ws.profile.programme = metaProg;
      ws.profile.programmeLabel = `${metaLevel} ${metaProg === 'full_time' ? 'Full-Time' : 'Part-Time'}`;
      ws.profile.enrolledCourseCodes = metaCourses;
      applyWorkspace(true, ws);
      return { ok: true };
    }

    if (isUnverifiedEmail(cleanEmail)) {
      return {
        ok: false,
        needsVerification: true,
        error: 'You have already registered with this email. Verify it with a 6-digit code to continue.'
      };
    }

    const accounts = readLocalAccounts();
    const record = accounts[key];
    if (!record) {
      return { ok: false, error: 'No account found for that email address. Please create an account.' };
    }
    if (record.password !== password) {
      return { ok: false, error: 'Incorrect email or password.' };
    }

    const restoredProfile: StudentProfile = {
      ...makeEmptyProfile(record.email, record.fullName),
      ...record.workspace.profile,
      email: record.email,
      fullName: record.fullName,
      firstName: record.fullName.trim().split(/\s+/)[0] || record.fullName,
      initials:
        record.fullName
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((p) => p[0]?.toUpperCase() ?? '')
          .join('') || 'ST'
    };

    applyWorkspace(true, { ...record.workspace, profile: restoredProfile });
    return { ok: true };
  };

  const resetLocalPassword = (email: string, newPassword: string): { ok: boolean; error?: string } => {
    const key = normalizeEmail(email);
    const accounts = readLocalAccounts();
    const record = accounts[key];
    if (!record) {
      return { ok: false, error: 'No active account found for that email address.' };
    }
    accounts[key] = { ...record, password: newPassword };
    writeLocalAccounts(accounts);
    return { ok: true };
  };

  const signInWithGoogleIdToken = async (
    credential: string,
    rawNonce: string
  ): Promise<{ ok: boolean; error?: string; isNewUser?: boolean }> => {
    if (!supabase) {
      return {
        ok: false,
        error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in apps/web/.env.local.'
      };
    }

    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: 'google',
      token: credential,
      nonce: rawNonce
    });

    if (error) {
      return { ok: false, error: formatAuthError(error.message) };
    }

    const user = data.user;
    if (!user?.email) {
      return { ok: false, error: 'Google sign-in completed without an email address.' };
    }

    const meta = user.user_metadata ?? {};
    const metaName = (meta.full_name as string | undefined) || (meta.name as string | undefined) || '';
    const metaLevel = meta.level as string | undefined;
    const metaProg = meta.programme as 'full_time' | 'part_time' | undefined;
    const metaCourses = Array.isArray(meta.enrolled_courses) ? (meta.enrolled_courses as string[]) : [];
    const hasCompletedTrack = Boolean(metaLevel && metaProg);

    clearEmailUnverified(user.email);

    const ws = makeEmptyWorkspace(user.email, metaName);
    if (metaLevel) ws.profile.level = metaLevel;
    if (metaProg) ws.profile.programme = metaProg;
    ws.profile.programmeLabel = `${ws.profile.level} ${ws.profile.programme === 'full_time' ? 'Full-Time' : 'Part-Time'}`;
    ws.profile.enrolledCourseCodes = metaCourses;
    ws.profile.onboardingCompletedSteps = hasCompletedTrack ? 6 : 4;

    applyWorkspace(true, ws);
    return { ok: true, isNewUser: !hasCompletedTrack };
  };

  const signOut = () => {
    if (supabase) void supabase.auth.signOut();
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    applyWorkspace(false, makeEmptyWorkspace());
    showToast('Signed out of acadhub');
  };

  const deleteAccount = async (): Promise<{ ok: boolean; error?: string }> => {
    const key = normalizeEmail(profile.email);

    if (supabase) {
      try {
        await invokeDeleteAccount();
        await supabase.auth.signOut();
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Unable to delete account' };
      }
    }

    const accounts = readLocalAccounts();
    if (key && accounts[key]) {
      delete accounts[key];
      writeLocalAccounts(accounts);
    }
    clearEmailUnverified(profile.email);

    try {
      await offlineDb.offlineMaterials.clear();
      await offlineDb.queuedStudySessions.clear();
    } catch {
      // Ignore IndexedDB unavailability
    }

    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
    sessionStorage.removeItem('acadhub_pending_signup');
    applyWorkspace(false, makeEmptyWorkspace());
    showToast('Your account and all data have been permanently deleted.');
    return { ok: true };
  };

  const saveOnboarding = (input: OnboardingPayload) => {
    const progText = input.programme === 'full_time' ? 'Full-Time' : 'Part-Time';
    setProfile((prev) => ({
      ...prev,
      level: input.level,
      programme: input.programme,
      programmeLabel: `${input.level} ${progText}`,
      enrolledCourseCodes: input.enrolledCourseCodes,
      matchingOptIn: input.matchingOptIn,
      studyStyle: input.studyStyle,
      onboardingCompletedSteps: prev.hasExamTimetable ? 7 : 6
    }));

    if (supabase) {
      void supabase.auth.updateUser({
        data: {
          level: input.level,
          programme: input.programme,
          enrolled_courses: input.enrolledCourseCodes,
          study_style: input.studyStyle,
          matching_opt_in: input.matchingOptIn
        }
      });
    }
  };

  const completeMatchingOnboarding = () => {
    setProfile((prev) => ({
      ...prev,
      matchingOptIn: true,
      onboardingCompletedSteps: Math.min(prev.onboardingTotalSteps, prev.onboardingCompletedSteps + 1)
    }));
    showToast('Partner matching preferences saved');
  };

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
      hasExamTimetable: true,
      onboardingCompletedSteps: prev.hasExamTimetable
        ? prev.onboardingCompletedSteps
        : Math.min(prev.onboardingTotalSteps, prev.onboardingCompletedSteps + 1)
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
      profile,
      exams,
      timers,
      threads,
      discoverPods,
      partners,
      studyLogs,
      savedFiles,
      toastMessage,
      showToast,
      accountExistsLocally,
      isUnverifiedEmail,
      markEmailUnverified,
      clearEmailUnverified,
      getUnverifiedName,
      registerAccount,
      loginWithPassword,
      resetLocalPassword,
      signInWithGoogleIdToken,
      signOut,
      deleteAccount,
      saveOnboarding,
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
      profile,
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
