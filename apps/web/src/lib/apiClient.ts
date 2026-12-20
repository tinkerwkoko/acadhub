import { supabase } from './supabase';

export type AcademicLevel = '100L' | '200L' | '300L' | '400L' | '500L';
export type AcademicSemester = 'first' | 'second';
export type ProgrammeType = 'full_time' | 'part_time';
export type StudyStyle = 'quiet' | 'discussion' | 'mixed';
export type StudyTierApi = 'New' | 'Bronze' | 'Silver' | 'Gold';

export interface AcademicInstitution {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  isPilotActive: boolean;
}

export interface AcademicDepartment {
  id: string;
  institutionId: string;
  slug: string;
  name: string;
}

export interface AcademicProgramme {
  id: string;
  departmentId: string;
  slug: string;
  name: string;
  programmeType: ProgrammeType;
}

export interface AcademicCourseOffering {
  id: string;
  programmeId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: AcademicLevel;
  semester: AcademicSemester;
  units: number;
  isSuggestedWeekOne: boolean;
  isOfficialReleased: boolean;
}

export interface StudentInstitutionSummary {
  id: string;
  slug: string;
  name: string;
  shortName: string;
}

export interface StudentDepartmentSummary {
  id: string;
  slug: string;
  name: string;
}

export interface StudentProgrammeSummary {
  id: string;
  slug: string;
  name: string;
  programmeType: ProgrammeType;
}

export interface StudentEnrolledCourse {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
  units: number;
}

export interface StudentProfileApiResponse {
  id: string;
  fullName: string;
  firstName: string | null;
  role: 'student' | 'course_rep' | 'owner';
  academicLevel: string | null;
  activeSemester: AcademicSemester | null;
  studyStyle: StudyStyle | null;
  preferredSlot: string | null;
  optInMatching: boolean;
  contactHandle: string | null;
  studyTier: StudyTierApi;
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  ndpaAnalyticsConsent: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  institution: StudentInstitutionSummary | null;
  department: StudentDepartmentSummary | null;
  programme: StudentProgrammeSummary | null;
  enrolledCourses: StudentEnrolledCourse[];
  createdAt: string;
  updatedAt: string;
}

export interface UpdateProfileApiPayload {
  fullName?: string;
  academicLevel?: AcademicLevel | null;
  activeSemester?: AcademicSemester | null;
  studyStyle?: StudyStyle | null;
  preferredSlot?: string | null;
  optInMatching?: boolean;
  contactHandle?: string | null;
  ndpaAnalyticsConsent?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
}

export interface CompleteOnboardingApiPayload {
  institutionId: string;
  departmentId: string;
  programmeId: string;
  academicLevel: AcademicLevel;
  activeSemester: AcademicSemester;
  studyStyle?: StudyStyle;
  preferredSlot?: string;
  optInMatching?: boolean;
  courseOfferingIds?: string[];
}

export type PodScope = 'mine' | 'discover';
export type PodJoinPolicy = 'open' | 'approval_required';
export type PodStatus = 'active' | 'inactive';
export type PodMemberRole = 'leader' | 'member';

export interface PodCourseSummary {
  courseOfferingId: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
}

export interface PodCreatorSummary {
  id: string;
  fullName: string;
  firstName: string | null;
  studyTier: StudyTierApi;
}

export interface CoursePodMember {
  userId: string;
  fullName: string;
  firstName: string | null;
  studyTier: StudyTierApi;
  role: PodMemberRole;
  joinedAt: string;
  isCreator: boolean;
}

export interface CoursePodSummary {
  id: string;
  name: string;
  description: string | null;
  checkInSlot: string;
  joinPolicy: PodJoinPolicy;
  maxMembers: number;
  memberCount: number;
  isFull: boolean;
  status: PodStatus;
  course: PodCourseSummary;
  creator: PodCreatorSummary;
  isCreator: boolean;
  isMember: boolean;
  myRole: PodMemberRole | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface CoursePodDetail extends CoursePodSummary {
  members: CoursePodMember[];
}

export interface CreateCoursePodPayload {
  courseOfferingId: string;
  name: string;
  description?: string | null;
  checkInSlot: string;
  maxMembers?: number;
  joinPolicy?: PodJoinPolicy;
}

export interface UpdateCoursePodPayload {
  name?: string;
  description?: string | null;
  checkInSlot?: string;
  maxMembers?: number;
  joinPolicy?: PodJoinPolicy;
  status?: PodStatus;
}

export interface LeaveCoursePodResponse {
  left: true;
  podId: string;
}

export interface CourseTopicProgressSummary {
  totalTopics: number;
  completedTopics: number;
  progressPercent: number;
}

export interface EnrolledCourseWithProgress {
  courseOfferingId: string;
  canonicalCourseId: string;
  programmeId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: AcademicSemester;
  units: number;
  totalTopics: number;
  completedTopics: number;
  progressPercent: number;
  enrolledAt: string;
}

export interface DropCourseResponse {
  dropped: true;
  courseOfferingId: string;
}

export interface CourseTopicItem {
  id: string;
  sortOrder: number;
  title: string;
  youtubeUrl: string | null;
  completed: boolean;
  updatedAt: string | null;
}

export interface CourseDetailResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  programmeId: string;
  slug: string;
  courseCode: string;
  title: string;
  description: string | null;
  academicLevel: string;
  semester: AcademicSemester;
  units: number;
  isEnrolled: boolean;
  isSuggestedWeekOne: boolean;
  isOfficialReleased: boolean;
  topics: CourseTopicItem[];
  progress: CourseTopicProgressSummary;
}

export interface UpdateTopicProgressResponse {
  topic: CourseTopicItem;
  progress: CourseTopicProgressSummary;
}

export interface ExamEntryApiResponse {
  id: string;
  courseCode: string;
  courseTitle: string;
  examDate: string;
  examTime: string;
  daysUntilExam: number;
  isExamWeek: boolean;
  isPast: boolean;
  createdAt: string;
}

export interface ListExamsApiResponse {
  items: ExamEntryApiResponse[];
  referenceDateWat: string;
}

export interface CreateExamApiPayload {
  courseCode: string;
  courseTitle: string;
  examDate: string;
  examTime?: string;
}

export interface UpdateExamApiPayload {
  courseCode?: string;
  courseTitle?: string;
  examDate?: string;
  examTime?: string;
}

export interface DeleteExamApiResponse {
  deleted: true;
  id: string;
}

export interface ApiClientErrorOptions {
  statusCode: number;
  error: string;
  messages: string[];
  isNetworkError?: boolean;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly error: string;
  readonly messages: string[];
  readonly isNetworkError: boolean;
  readonly isUnauthorized: boolean;
  readonly isValidationError: boolean;

  constructor(options: ApiClientErrorOptions) {
    super(options.messages[0] ?? options.error ?? 'Request failed.');
    this.name = 'ApiClientError';
    this.statusCode = options.statusCode;
    this.error = options.error;
    this.messages = options.messages;
    this.isNetworkError = Boolean(options.isNetworkError);
    this.isUnauthorized = options.statusCode === 401;
    this.isValidationError = options.statusCode === 400;
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export interface ApiRequestOptions {
  method?: HttpMethod;
  auth?: boolean;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ApiClientDeps {
  baseUrl: string | undefined;
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  defaultTimeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 45_000;

export function normalizeApiBaseUrl(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '';
  if (!/^https?:\/\//i.test(trimmed)) return '';
  return trimmed.replace(/\/+$/, '');
}

function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | undefined>
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${baseUrl}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const statusCode = response.status;
  const fallbackLabel = response.statusText || (statusCode >= 500 ? 'Server Error' : 'Request Error');
  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.toLowerCase().includes('application/json')) {
    try {
      const payload = (await response.json()) as {
        error?: unknown;
        message?: unknown;
      };
      const errorLabel = typeof payload?.error === 'string' && payload.error ? payload.error : fallbackLabel;
      if (Array.isArray(payload?.message)) {
        const stringMsgs = payload.message.filter((m): m is string => typeof m === 'string' && m.trim().length > 0);
        if (stringMsgs.length > 0) {
          return new ApiClientError({ statusCode, error: errorLabel, messages: stringMsgs });
        }
      }
      if (typeof payload?.message === 'string' && payload.message.trim().length > 0) {
        return new ApiClientError({
          statusCode,
          error: errorLabel,
          messages: [payload.message.trim()]
        });
      }
      return new ApiClientError({ statusCode, error: errorLabel, messages: [fallbackLabel] });
    } catch {
      // Fall through to generic message when JSON parsing fails
    }
  }

  if (statusCode === 401) {
    return new ApiClientError({
      statusCode,
      error: 'Unauthorized',
      messages: ['Your session has expired. Please sign in again.']
    });
  }

  if (statusCode >= 500) {
    return new ApiClientError({
      statusCode,
      error: 'Internal Server Error',
      messages: ['The AcadHub server is temporarily unavailable. Please try again.']
    });
  }

  return new ApiClientError({
    statusCode,
    error: fallbackLabel,
    messages: [`Request failed with status ${statusCode}.`]
  });
}

export function createApiClient(deps: ApiClientDeps) {
  const baseUrl = normalizeApiBaseUrl(deps.baseUrl);
  const fetchFn = deps.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const defaultTimeoutMs = deps.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function executeFetch(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    externalSignal?: AbortSignal
  ): Promise<Response> {
    const controller = new AbortController();
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    const timeoutId = globalThis.setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (externalSignal?.aborted) {
        throw new ApiClientError({
          statusCode: 0,
          error: 'Aborted',
          messages: ['Request was cancelled.'],
          isNetworkError: true
        });
      }
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new ApiClientError({
        statusCode: 0,
        error: isAbort ? 'Timeout' : 'Network Error',
        messages: [
          isAbort
            ? 'The server took too long to respond. Please retry.'
            : 'Unable to reach the AcadHub API. Check your connection and try again.'
        ],
        isNetworkError: true
      });
    } finally {
      globalThis.clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    if (!baseUrl) {
      throw new ApiClientError({
        statusCode: 0,
        error: 'Configuration Error',
        messages: ['API base URL (VITE_API_BASE_URL) is not configured.'],
        isNetworkError: true
      });
    }

    const method: HttpMethod = options.method ?? 'GET';
    const headers: Record<string, string> = {
      Accept: 'application/json'
    };

    if (options.auth) {
      const token = await deps.getAccessToken();
      if (!token) {
        throw new ApiClientError({
          statusCode: 401,
          error: 'Unauthorized',
          messages: ['Your session has expired. Please sign in again.']
        });
      }
      headers.Authorization = `Bearer ${token}`;
    }

    let serializedBody: string | undefined;
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(options.body);
    }

    const url = buildUrl(baseUrl, path, options.query);
    const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
    const init: RequestInit = {
      method,
      headers,
      ...(serializedBody !== undefined ? { body: serializedBody } : {})
    };

    let response: Response;
    try {
      response = await executeFetch(url, init, timeoutMs, options.signal);
    } catch (err) {
      // Single retry for idempotent GET network/cold-start timeouts (unless caller aborted)
      if (
        method === 'GET' &&
        err instanceof ApiClientError &&
        err.isNetworkError &&
        !options.signal?.aborted
      ) {
        response = await executeFetch(url, init, timeoutMs, options.signal);
      } else {
        throw err;
      }
    }

    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    if (response.status === 204) {
      return undefined as T;
    }

    const contentType = response.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().includes('application/json')) {
      throw new ApiClientError({
        statusCode: response.status,
        error: 'Invalid Response',
        messages: ['Received an unexpected non-JSON response from the server.']
      });
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiClientError({
        statusCode: response.status,
        error: 'Invalid Response',
        messages: ['Unable to parse JSON response from the server.']
      });
    }
  }

  return {
    baseUrl,
    isConfigured: baseUrl.length > 0,
    request,

    async fetchInstitutions(params?: {
      pilotOnly?: boolean;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<AcademicInstitution[]> {
      const res = await request<{ items: AcademicInstitution[] }>('/api/v1/academic/institutions', {
        method: 'GET',
        query: {
          pilotOnly: params?.pilotOnly,
          limit: params?.limit
        },
        signal: params?.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    async fetchDepartments(params: {
      institutionId: string;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<AcademicDepartment[]> {
      const res = await request<{ items: AcademicDepartment[] }>('/api/v1/academic/departments', {
        method: 'GET',
        query: {
          institutionId: params.institutionId,
          limit: params.limit
        },
        signal: params.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    async fetchProgrammes(params: {
      departmentId: string;
      programmeType?: ProgrammeType;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<AcademicProgramme[]> {
      const res = await request<{ items: AcademicProgramme[] }>('/api/v1/academic/programmes', {
        method: 'GET',
        query: {
          departmentId: params.departmentId,
          programmeType: params.programmeType,
          limit: params.limit
        },
        signal: params.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    async fetchCourseOfferings(params: {
      programmeId: string;
      academicLevel?: AcademicLevel;
      semester?: AcademicSemester;
      suggestedWeekOneOnly?: boolean;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<AcademicCourseOffering[]> {
      const res = await request<{ items: AcademicCourseOffering[] }>(
        '/api/v1/academic/course-offerings',
        {
          method: 'GET',
          query: {
            programmeId: params.programmeId,
            academicLevel: params.academicLevel,
            semester: params.semester,
            suggestedWeekOneOnly: params.suggestedWeekOneOnly,
            limit: params.limit
          },
          signal: params.signal
        }
      );
      return Array.isArray(res.items) ? res.items : [];
    },

    fetchMyProfile(signal?: AbortSignal): Promise<StudentProfileApiResponse> {
      return request<StudentProfileApiResponse>('/api/v1/profile/me', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    updateMyProfile(payload: UpdateProfileApiPayload): Promise<StudentProfileApiResponse> {
      return request<StudentProfileApiResponse>('/api/v1/profile/me', {
        method: 'PATCH',
        auth: true,
        body: payload
      });
    },

    submitOnboarding(payload: CompleteOnboardingApiPayload): Promise<StudentProfileApiResponse> {
      // Never send an empty courseOfferingIds array: backend rejects [] with HTTP 400
      // and treats an omitted field as preserving existing enrollments.
      const sanitized: CompleteOnboardingApiPayload = {
        institutionId: payload.institutionId,
        departmentId: payload.departmentId,
        programmeId: payload.programmeId,
        academicLevel: payload.academicLevel,
        activeSemester: payload.activeSemester,
        ...(payload.studyStyle !== undefined ? { studyStyle: payload.studyStyle } : {}),
        ...(payload.preferredSlot !== undefined ? { preferredSlot: payload.preferredSlot } : {}),
        ...(payload.optInMatching !== undefined ? { optInMatching: payload.optInMatching } : {}),
        ...(payload.courseOfferingIds && payload.courseOfferingIds.length > 0
          ? { courseOfferingIds: Array.from(new Set(payload.courseOfferingIds)) }
          : {})
      };

      return request<StudentProfileApiResponse>('/api/v1/profile/onboarding', {
        method: 'PUT',
        auth: true,
        body: sanitized
      });
    },

    async fetchPods(params?: {
      scope?: PodScope;
      courseOfferingId?: string;
      search?: string;
      limit?: number;
      signal?: AbortSignal;
    }): Promise<CoursePodSummary[]> {
      const res = await request<{ items: CoursePodSummary[] }>('/api/v1/pods', {
        method: 'GET',
        auth: true,
        query: {
          scope: params?.scope,
          courseOfferingId: params?.courseOfferingId,
          search: params?.search,
          limit: params?.limit
        },
        signal: params?.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    fetchPodDetail(podId: string, signal?: AbortSignal): Promise<CoursePodDetail> {
      return request<CoursePodDetail>(`/api/v1/pods/${encodeURIComponent(podId)}`, {
        method: 'GET',
        auth: true,
        signal
      });
    },

    createPod(payload: CreateCoursePodPayload): Promise<CoursePodDetail> {
      return request<CoursePodDetail>('/api/v1/pods', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updatePod(podId: string, payload: UpdateCoursePodPayload): Promise<CoursePodDetail> {
      return request<CoursePodDetail>(`/api/v1/pods/${encodeURIComponent(podId)}`, {
        method: 'PATCH',
        auth: true,
        body: payload
      });
    },

    joinPod(podId: string): Promise<CoursePodDetail> {
      return request<CoursePodDetail>(`/api/v1/pods/${encodeURIComponent(podId)}/join`, {
        method: 'POST',
        auth: true
      });
    },

    leavePod(podId: string): Promise<LeaveCoursePodResponse> {
      return request<LeaveCoursePodResponse>(`/api/v1/pods/${encodeURIComponent(podId)}/members/me`, {
        method: 'DELETE',
        auth: true
      });
    },

    removePodMember(podId: string, memberUserId: string): Promise<CoursePodDetail> {
      return request<CoursePodDetail>(
        `/api/v1/pods/${encodeURIComponent(podId)}/members/${encodeURIComponent(memberUserId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    async fetchEnrolledCourses(signal?: AbortSignal): Promise<EnrolledCourseWithProgress[]> {
      const res = await request<{ items: EnrolledCourseWithProgress[] }>(
        '/api/v1/courses/enrollments',
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
      return Array.isArray(res.items) ? res.items : [];
    },

    enrollInCourse(courseOfferingId: string): Promise<EnrolledCourseWithProgress> {
      return request<EnrolledCourseWithProgress>('/api/v1/courses/enrollments', {
        method: 'POST',
        auth: true,
        body: { courseOfferingId }
      });
    },

    dropCourse(courseOfferingId: string): Promise<DropCourseResponse> {
      return request<DropCourseResponse>(
        `/api/v1/courses/enrollments/${encodeURIComponent(courseOfferingId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    fetchCourseDetail(slug: string, signal?: AbortSignal): Promise<CourseDetailResponse> {
      return request<CourseDetailResponse>(`/api/v1/courses/${encodeURIComponent(slug)}`, {
        method: 'GET',
        auth: true,
        signal
      });
    },

    updateTopicProgress(
      slug: string,
      topicId: string,
      completed: boolean
    ): Promise<UpdateTopicProgressResponse> {
      return request<UpdateTopicProgressResponse>(
        `/api/v1/courses/${encodeURIComponent(slug)}/topics/${encodeURIComponent(topicId)}/progress`,
        {
          method: 'PUT',
          auth: true,
          body: { completed }
        }
      );
    },

    fetchExams(signal?: AbortSignal): Promise<ListExamsApiResponse> {
      return request<ListExamsApiResponse>('/api/v1/exams', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    createExam(payload: CreateExamApiPayload): Promise<ExamEntryApiResponse> {
      return request<ExamEntryApiResponse>('/api/v1/exams', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updateExam(id: string, payload: UpdateExamApiPayload): Promise<ExamEntryApiResponse> {
      return request<ExamEntryApiResponse>(`/api/v1/exams/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        auth: true,
        body: payload
      });
    },

    deleteExam(id: string): Promise<DeleteExamApiResponse> {
      return request<DeleteExamApiResponse>(`/api/v1/exams/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        auth: true
      });
    }
  };
}

export type AcadhubApiClient = ReturnType<typeof createApiClient>;

async function getSupabaseSessionAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.access_token) {
      return null;
    }
    return data.session.access_token;
  } catch {
    return null;
  }
}

const envApiBaseUrl = (import.meta as unknown as { env?: Record<string, string | undefined> }).env
  ?.VITE_API_BASE_URL;

export const apiClient = createApiClient({
  baseUrl: envApiBaseUrl,
  getAccessToken: getSupabaseSessionAccessToken
});

export const isApiConfigured = apiClient.isConfigured;
