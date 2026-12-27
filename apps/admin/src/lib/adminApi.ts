import type { AdminPermission, AdminRoleKey } from '@acadhub/shared';
import { adminSupabase } from './supabase';

export class AdminApiError extends Error {
  readonly statusCode: number;
  readonly errorCode?: string;

  constructor(message: string, statusCode: number, errorCode?: string) {
    super(message);
    this.name = 'AdminApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export interface AdminAccessProfile {
  userId: string;
  fullName: string;
  profileRole: string;
  accountStatus: string;
  isPlatformOwner: boolean;
  roles: AdminRoleKey[];
  permissions: AdminPermission[];
  scopeInstitutionIds: string[];
  scopeDepartmentIds: string[];
  scopeProgrammeIds: string[];
  environment: 'local' | 'staging' | 'production';
  minAnalyticsCohortSize: number;
}

export interface AdminOverviewResponse {
  windowDays: number;
  environment: string;
  includeFixtures: boolean;
  health: {
    apiStatus: string;
    databaseStatus: 'ok' | 'unavailable';
    databaseLatencyMs: number;
  };
  platform: {
    totalAccounts: number;
    newRegistrations: number;
    completedOnboarding: number;
    incompleteOnboarding: number;
    skippedCourseSelection: number;
    confirmedCourseSelection: number;
    suspendedAccounts: number;
    dau: number;
    wau: number;
    mau: number;
    returningUsers: number;
    newUsersInWindow: number;
  };
  activity: {
    courseConfirmations: number;
    studySessions: number;
    studyHours: number;
    quizAttempts: number;
    materialViews: number;
    activePods: number;
    podMemberships: number;
    partnerRequests: number;
    partnerMatches: number;
    messagesSentCount: number;
  };
  operations: {
    pendingCourseProposals: number;
    openCourseDiscrepancies: number;
    openMaterialReports: number;
    flaggedQuizQuestions: number;
    failedRequests24h: number;
    rateLimitEvents24h: number;
    frontendErrors24h: number;
    suspendedAccounts: number;
  };
  dailyTrend: Array<{
    date: string;
    totalEvents: number;
    activeActors: number;
  }>;
}

export interface AdminFunnelStep {
  stepIndex: number;
  eventName: string;
  entered: number;
  completed: number;
  droppedOff: number;
  stepConversionPct: number;
  overallConversionPct: number;
  dropOffPct: number;
  medianSecondsFromPrev: number | null;
}

export interface AdminFunnelResponse {
  funnelId: string;
  name: string;
  description: string;
  windowDays: number;
  environment: string;
  includeFixtures: boolean;
  cohortFiltered: boolean;
  totalEntered: number;
  totalCompleted: number;
  overallConversionPct: number;
  suppressed: boolean;
  suppressionReason: string | null;
  steps: AdminFunnelStep[];
  predefinedFunnels: Array<{
    id: string;
    name: string;
    description: string;
    steps: string[];
  }>;
}

export interface AdminRetentionResponse {
  windowDays: number;
  environment: string;
  includeFixtures: boolean;
  minCohortSize: number;
  activeUsersInWindow: number;
  cohorts: Array<{
    cohortLabel: string;
    cohortSize: number;
    suppressed: boolean;
    day1Retained: number | null;
    day1Pct: number | null;
    day7Retained: number | null;
    day7Pct: number | null;
    day30Retained: number | null;
    day30Pct: number | null;
  }>;
  featureAdoption: Array<{
    featureArea: string;
    activeUsers: number;
    adoptionRatePct: number;
    returningUsers: number;
    returningSharePct: number;
  }>;
  insights: Array<{
    category: 'drop_off' | 'low_adoption' | 'retention_correlation' | 'operational_friction';
    severity: 'high' | 'medium' | 'info';
    title: string;
    summary: string;
    evidence: Record<string, string | number>;
  }>;
}

export interface AdminFeaturesResponse {
  windowDays: number;
  environment: string;
  includeFixtures: boolean;
  byFeatureArea: Record<
    string,
    Array<{ eventName: string; eventCount: number; uniqueActors: number }>
  >;
  catalogueProvenance: Array<{ status: string; count: number }>;
}

export interface AdminOperationsResponse {
  windowDays: number;
  environment: string;
  byKind: Array<{
    eventKind: string;
    count: number;
    avgDurationMs: number | null;
    p95DurationMs: number | null;
  }>;
  endpoints: Array<{
    routePattern: string;
    httpMethod: string;
    totalRequests: number;
    errorCount: number;
    errorRatePct: number;
    avgMs: number | null;
    p95Ms: number | null;
  }>;
  recentEvents: Array<{
    id: string;
    appName: string;
    eventKind: string;
    routePattern: string | null;
    httpMethod: string | null;
    statusCode: number | null;
    errorCode: string | null;
    featureArea: string | null;
    durationMs: number | null;
    appVersion: string | null;
    deploymentVersion: string | null;
    correlationId: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }>;
}

export interface AdminAuditLogEntry {
  id: string;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetTable: string;
  targetId: string | null;
  environment: string;
  beforeMetadata: Record<string, unknown> | null;
  afterMetadata: Record<string, unknown> | null;
  reason: string | null;
  outcome: string;
  correlationId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AdminRoleAssignmentEntry {
  id: string;
  userId: string;
  fullName: string;
  email: string | null;
  roleKey: AdminRoleKey;
  permissions: AdminPermission[];
  isActive: boolean;
  grantedBy: string | null;
  grantedAt: string;
  revokedAt: string | null;
  revokeReason: string | null;
}

export function createAdminApiClient(deps: {
  baseUrl?: string;
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}) {
  const baseUrl = (deps.baseUrl ?? '').trim().replace(/\/+$/, '');
  const fetchFn = deps.fetchImpl ?? fetch;

  async function request<T>(
    path: string,
    opts?: {
      method?: string;
      query?: Record<string, string | number | boolean | undefined>;
      body?: unknown;
      reauthConfirmed?: boolean;
    }
  ): Promise<T> {
    if (!baseUrl) {
      throw new AdminApiError('VITE_API_BASE_URL is not configured.', 0);
    }
    const token = await deps.getAccessToken();
    if (!token) {
      throw new AdminApiError('Sign in to access AcadHub Administration.', 401);
    }

    const url = new URL(`${baseUrl}${path}`);
    if (opts?.query) {
      for (const [k, v] of Object.entries(opts.query)) {
        if (v !== undefined && v !== '') {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/json'
    };
    if (opts?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (opts?.reauthConfirmed) {
      headers['X-Admin-Reauth-Confirmed'] = 'true';
    }

    const res = await fetchFn(url.toString(), {
      method: opts?.method ?? 'GET',
      headers,
      body: opts?.body !== undefined ? JSON.stringify(opts.body) : undefined
    });

    const parsed = (await res.json().catch(() => null)) as {
      message?: string | string[];
      errorCode?: string;
    } | null;

    if (!res.ok) {
      const msg = Array.isArray(parsed?.message)
        ? parsed.message.join('. ')
        : typeof parsed?.message === 'string'
          ? parsed.message
          : `Request failed with HTTP ${res.status}`;
      throw new AdminApiError(msg, res.status, parsed?.errorCode);
    }
    return parsed as T;
  }

  return {
    isConfigured: Boolean(baseUrl),

    getMe(): Promise<AdminAccessProfile> {
      return request<AdminAccessProfile>('/api/v1/admin/me');
    },

    getOverview(params: { days: number; includeFixtures: boolean }): Promise<AdminOverviewResponse> {
      return request<AdminOverviewResponse>('/api/v1/admin/overview', { query: params });
    },

    getFunnels(params: {
      funnelId?: string;
      steps?: string;
      days: number;
      includeFixtures: boolean;
      academicLevel?: string;
      semester?: string;
    }): Promise<AdminFunnelResponse> {
      return request<AdminFunnelResponse>('/api/v1/admin/analytics/funnels', { query: params });
    },

    getRetention(params: {
      days: number;
      includeFixtures: boolean;
    }): Promise<AdminRetentionResponse> {
      return request<AdminRetentionResponse>('/api/v1/admin/analytics/retention', {
        query: params
      });
    },

    getFeatures(params: {
      days: number;
      includeFixtures: boolean;
    }): Promise<AdminFeaturesResponse> {
      return request<AdminFeaturesResponse>('/api/v1/admin/analytics/features', { query: params });
    },

    getOperations(params: {
      days: number;
      eventKind?: string;
      correlationId?: string;
      limit?: number;
    }): Promise<AdminOperationsResponse> {
      return request<AdminOperationsResponse>('/api/v1/admin/operations', { query: params });
    },

    listAuditLogs(params?: {
      action?: string;
      targetTable?: string;
      limit?: number;
      offset?: number;
    }): Promise<{ items: AdminAuditLogEntry[] }> {
      return request<{ items: AdminAuditLogEntry[] }>('/api/v1/admin/audit-logs', {
        query: params
      });
    },

    listRoles(): Promise<{ items: AdminRoleAssignmentEntry[] }> {
      return request<{ items: AdminRoleAssignmentEntry[] }>('/api/v1/admin/roles');
    },

    grantRole(payload: {
      email: string;
      roleKey: AdminRoleKey;
      permissions?: AdminPermission[];
      reason: string;
    }): Promise<{ assignmentId: string }> {
      return request<{ assignmentId: string }>('/api/v1/admin/roles', {
        method: 'POST',
        body: payload,
        reauthConfirmed: true
      });
    },

    revokeRole(assignmentId: string, reason: string): Promise<{ revoked: boolean }> {
      return request<{ revoked: boolean }>(`/api/v1/admin/roles/${encodeURIComponent(assignmentId)}`, {
        method: 'DELETE',
        body: { reason },
        reauthConfirmed: true
      });
    },

    // --- Module 7 Slice 2 ---

    getCatalogue(): Promise<{
      institutions: Array<{
        id: string;
        slug: string;
        name: string;
        short_name: string;
        is_pilot_active: boolean;
        department_count: number;
        programme_count: number;
      }>;
      offerings: Array<{
        id: string;
        course_code: string;
        title: string;
        academic_level: string;
        semester: string;
        academic_session: string;
        units: number;
        verification_status: 'official' | 'curated' | 'student_proposed';
        source_name: string | null;
        last_verified_at: string | null;
        programme_slug: string;
        programme_type: string;
        department_name: string;
        confirmation_count: number;
        topic_count: number;
      }>;
      signals: Array<{
        id: string;
        course_offering_id: string | null;
        academic_session: string;
        signal_type: string;
        status: string;
        evidence_summary: Record<string, unknown>;
        created_at: string;
        course_code: string | null;
        course_title: string | null;
      }>;
    }> {
      return request('/api/v1/admin/catalogue');
    },

    verifyOffering(
      offeringId: string,
      payload: {
        verificationStatus: 'official' | 'curated' | 'student_proposed';
        sourceName?: string;
        reason: string;
      }
    ): Promise<{ updated: boolean }> {
      return request(`/api/v1/admin/catalogue/offerings/${encodeURIComponent(offeringId)}/verify`, {
        method: 'PATCH',
        body: payload,
        reauthConfirmed: true
      });
    },

    resolveCourseSignal(
      signalId: string,
      payload: { status: 'resolved' | 'dismissed'; reason?: string }
    ): Promise<{ updated: boolean }> {
      return request(`/api/v1/admin/catalogue/signals/${encodeURIComponent(signalId)}`, {
        method: 'PATCH',
        body: payload
      });
    },

    getModerationQueue(): Promise<{
      contributions: Array<{
        id: string;
        submittedBy: string;
        courseCode: string;
        title: string;
        kind: string;
        academicSession: string | null;
        sourceDescription: string | null;
        fileSizeBytes: number;
        fileSha256: string;
        status: string;
        reviewFeedback: string | null;
        publishedMaterialId: string | null;
        createdAt: string;
      }>;
      contentReports: Array<{
        id: string;
        targetType: string;
        targetId: string;
        reason: string;
        details: string | null;
        status: string;
        enforcementAction: string;
        moderatorNotes: string | null;
        resolvedAt: string | null;
        createdAt: string;
      }>;
      materialReports: Array<{
        id: string;
        materialId: string;
        reason: string;
        details: string | null;
        status: string;
        createdAt: string;
        resolvedAt: string | null;
      }>;
    }> {
      return request('/api/v1/admin/moderation');
    },

    reviewContribution(
      contributionId: string,
      payload: {
        decision: 'approved_published' | 'rejected' | 'correction_requested';
        feedback?: string;
      }
    ): Promise<{ contributionId: string; status: string }> {
      return request(
        `/api/v1/admin/moderation/contributions/${encodeURIComponent(contributionId)}`,
        { method: 'PATCH', body: payload }
      );
    },

    moderateReport(
      reportId: string,
      payload: {
        status: 'in_review' | 'resolved' | 'dismissed' | 'appealed';
        enforcementAction: 'none' | 'warning' | 'content_hidden' | 'content_removed' | 'account_suspended';
        notes?: string;
      }
    ): Promise<{ updated: boolean }> {
      return request(`/api/v1/admin/moderation/reports/${encodeURIComponent(reportId)}`, {
        method: 'PATCH',
        body: payload
      });
    },

    searchAccounts(params?: {
      search?: string;
      status?: string;
      limit?: number;
      offset?: number;
    }): Promise<{
      items: Array<{
        id: string;
        fullName: string;
        email: string | null;
        role: string;
        accountStatus: string;
        suspendedReason: string | null;
        isTestAccount: boolean;
        academicLevel: string | null;
        onboardingCompletedSteps: number;
        onboardingTotalSteps: number;
        courseSelectionStatus: string;
        enrolledCourseCount: number;
        institutionShortName: string | null;
        programmeName: string | null;
        createdAt: string;
      }>;
    }> {
      return request('/api/v1/admin/accounts', { query: params });
    },

    setAccountStatus(
      userId: string,
      payload: { status: 'active' | 'suspended' | 'pending_deletion'; reason: string }
    ): Promise<{ updated: boolean }> {
      return request(`/api/v1/admin/accounts/${encodeURIComponent(userId)}/status`, {
        method: 'PATCH',
        body: payload,
        reauthConfirmed: true
      });
    },

    getBillingFoundation(): Promise<{
      paymentsActivated: boolean;
      provider: string;
      plans: Array<{
        id: string;
        plan_code: string;
        display_name: string;
        description: string | null;
        billing_interval: string;
        amount_minor: number;
        currency: string;
        is_active: boolean;
      }>;
      rewardDefinitions: Array<{
        id: string;
        reward_code: string;
        display_name: string;
        reward_type: string;
        reward_value: number;
        monthly_cap_per_user: number;
        is_active: boolean;
      }>;
      subscriptionCounts: { active: number; cancelled: number; expired: number; total: number };
      recentLedger: Array<{
        id: string;
        contribution_id: string;
        recipient_user_id: string;
        reward_type: string;
        reward_value: number;
        status: string;
        created_at: string;
      }>;
    }> {
      return request('/api/v1/admin/billing');
    },

    // --- Complete Platform Management & Intelligence ---

    getMetricDictionary(): Promise<{
      minAnalyticsCohortSize: number;
      metrics: Array<{
        key: string;
        name: string;
        category: string;
        formula: string;
        dataSource: string;
        window: string;
        unit: string;
        valueKind: string;
        exclusions: string;
        requiredPermission: string;
      }>;
    }> {
      return request('/api/v1/admin/metrics/dictionary');
    },

    listUsers(params?: {
      search?: string;
      status?: string;
      isTest?: string;
      limit?: number;
      offset?: number;
    }): Promise<{ users: Array<Record<string, unknown>>; limit: number; offset: number }> {
      return request('/api/v1/admin/users', { query: params });
    },

    getStudent360(userId: string): Promise<Record<string, unknown>> {
      return request(`/api/v1/admin/users/${encodeURIComponent(userId)}`);
    },

    setUserTestFlag(userId: string, isTestAccount: boolean, reason: string) {
      return request(`/api/v1/admin/users/${encodeURIComponent(userId)}/test-flag`, {
        method: 'PATCH',
        body: { isTestAccount, reason },
        reauthConfirmed: true
      });
    },

    listCalendar(): Promise<{ events: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/calendar');
    },

    createCalendarEvent(body: {
      academicSession: string;
      semester?: string | null;
      eventType: string;
      title: string;
      description?: string | null;
      startsOn: string;
      endsOn?: string | null;
      status: string;
      sourceNote?: string | null;
    }) {
      return request('/api/v1/admin/calendar', { method: 'POST', body });
    },

    updateCalendarStatus(eventId: string, status: 'draft' | 'published' | 'archived') {
      return request(`/api/v1/admin/calendar/${encodeURIComponent(eventId)}/status`, {
        method: 'PATCH',
        body: { status }
      });
    },

    listPods(): Promise<{ pods: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/pods');
    },

    setPodStatus(podId: string, status: 'active' | 'archived' | 'closed', reason: string) {
      return request(`/api/v1/admin/pods/${encodeURIComponent(podId)}/status`, {
        method: 'PATCH',
        body: { status, reason },
        reauthConfirmed: true
      });
    },

    getLearningOverview(): Promise<Record<string, unknown>> {
      return request('/api/v1/admin/learning/overview');
    },

    listQuizQuestions(quizId: string): Promise<{ questions: Array<Record<string, unknown>> }> {
      return request(`/api/v1/admin/quizzes/${encodeURIComponent(quizId)}/questions`);
    },

    setQuizPublished(quizId: string, isPublished: boolean) {
      return request(`/api/v1/admin/quizzes/${encodeURIComponent(quizId)}/status`, {
        method: 'PATCH',
        body: { isPublished }
      });
    },

    setQuizQuestionHidden(questionId: string, isHidden: boolean) {
      return request(`/api/v1/admin/quizzes/questions/${encodeURIComponent(questionId)}/visibility`, {
        method: 'PATCH',
        body: { isHidden }
      });
    },

    createRefund(body: { transactionId: string; amountMinor: number; reason: string }) {
      return request('/api/v1/admin/finance/refunds', {
        method: 'POST',
        body,
        reauthConfirmed: true
      });
    },

    getTicketDetail(ticketId: string): Promise<{ ticket: Record<string, unknown>; messages: Array<Record<string, unknown>> }> {
      return request(`/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}`);
    },

    updateTicketStatus(ticketId: string, status: string) {
      return request(`/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/status`, {
        method: 'PATCH',
        body: { status }
      });
    },

    addTicketMessage(ticketId: string, body: string, isInternal: boolean) {
      return request(`/api/v1/admin/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST',
        body: { body, isInternal }
      });
    },

    updateAnnouncementStatus(announcementId: string, status: string) {
      return request(`/api/v1/admin/announcements/${encodeURIComponent(announcementId)}/status`, {
        method: 'PATCH',
        body: { status }
      });
    },

    getMatchingOverview(): Promise<Record<string, unknown>> {
      return request('/api/v1/admin/matching/overview');
    },

    getFinanceOverview(): Promise<{
      environment: string;
      liveCollectionEnabled: boolean;
      providerStatus: {
        sandboxAdapterReady: boolean;
        liveProviderConfigured: boolean;
        webhookSecretConfigured: boolean;
      };
      summary: Record<string, number | string | null>;
    }> {
      return request('/api/v1/admin/finance/overview');
    },

    listFinanceTransactions(): Promise<{ transactions: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/finance/transactions');
    },

    listDisputesAndRefunds(): Promise<{
      refunds: Array<Record<string, unknown>>;
      disputes: Array<Record<string, unknown>>;
      webhooks: Array<Record<string, unknown>>;
    }> {
      return request('/api/v1/admin/finance/disputes-refunds');
    },

    getGrowthOverview(): Promise<Record<string, unknown>> {
      return request('/api/v1/admin/growth/overview');
    },

    createCampaign(body: {
      campaignCode: string;
      name: string;
      channel: string;
      utmSource?: string | null;
      utmMedium?: string | null;
      utmCampaign?: string | null;
    }) {
      return request('/api/v1/admin/growth/campaigns', { method: 'POST', body });
    },

    getInfrastructure(): Promise<Record<string, unknown>> {
      return request('/api/v1/admin/infrastructure');
    },

    collectInfrastructure() {
      return request('/api/v1/admin/infrastructure/collect', { method: 'POST' });
    },

    updateAlertStatus(alertId: string, status: 'acknowledged' | 'resolved', notes?: string) {
      return request(`/api/v1/admin/alerts/${encodeURIComponent(alertId)}`, {
        method: 'PATCH',
        body: { status, notes }
      });
    },

    listSupportTickets(): Promise<{ tickets: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/support/tickets');
    },

    createSupportTicket(body: {
      category: string;
      subject: string;
      priority: string;
      body: string;
    }) {
      return request('/api/v1/admin/support/tickets', { method: 'POST', body });
    },

    listAnnouncements(): Promise<{ announcements: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/announcements');
    },

    createAnnouncement(body: {
      title: string;
      body: string;
      targetScope: string;
      severity: string;
      status: string;
    }) {
      return request('/api/v1/admin/announcements', { method: 'POST', body });
    },

    listNotifications(): Promise<{
      templates: Array<Record<string, unknown>>;
      logs: Array<Record<string, unknown>>;
    }> {
      return request('/api/v1/admin/notifications');
    },

    listUnifiedFiles(): Promise<{
      courseMaterials: Array<Record<string, unknown>>;
      contributions: Array<Record<string, unknown>>;
      podFiles: Array<Record<string, unknown>>;
    }> {
      return request('/api/v1/admin/files');
    },

    listSettings(): Promise<{
      environment: string;
      settings: Array<Record<string, unknown>>;
      history: Array<Record<string, unknown>>;
    }> {
      return request('/api/v1/admin/settings');
    },

    updateSetting(settingKey: string, valueJson: unknown, reason: string) {
      return request(`/api/v1/admin/settings/${encodeURIComponent(settingKey)}`, {
        method: 'PATCH',
        body: { valueJson, reason },
        reauthConfirmed: true
      });
    },

    listPrivacyRequests(): Promise<{ requests: Array<Record<string, unknown>> }> {
      return request('/api/v1/admin/privacy/requests');
    },

    updatePrivacyRequest(
      requestId: string,
      status: 'received' | 'in_progress' | 'completed' | 'rejected',
      resolutionNotes?: string
    ) {
      return request(`/api/v1/admin/privacy/requests/${encodeURIComponent(requestId)}`, {
        method: 'PATCH',
        body: { status, resolutionNotes },
        reauthConfirmed: true
      });
    },

    async downloadCsvExport(dataset: string): Promise<void> {
      if (!baseUrl) throw new AdminApiError('VITE_API_BASE_URL is not configured.', 0);
      const token = await deps.getAccessToken();
      if (!token) throw new AdminApiError('Sign in required.', 401);
      const res = await fetchFn(`${baseUrl}/api/v1/admin/exports/${encodeURIComponent(dataset)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new AdminApiError(`Export failed (${res.status})`, res.status);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `acadhub-${dataset}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    }
  };
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const adminApi = createAdminApiClient({
  baseUrl: env.VITE_API_BASE_URL,
  getAccessToken: async () => {
    if (!adminSupabase) return null;
    const { data } = await adminSupabase.auth.getSession();
    return data.session?.access_token ?? null;
  }
});
