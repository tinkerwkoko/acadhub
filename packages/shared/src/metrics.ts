import type { AdminPermission } from './admin.js';

export type MetricValueKind = 'measured' | 'derived' | 'estimate' | 'unavailable';

export interface MetricDefinition {
  key: string;
  name: string;
  category:
    | 'Platform'
    | 'Growth'
    | 'Academic'
    | 'Community'
    | 'Learning'
    | 'Finance'
    | 'Moderation'
    | 'Operations';
  formula: string;
  dataSource: string;
  window: string;
  unit: string;
  valueKind: MetricValueKind;
  exclusions: string;
  requiredPermission: AdminPermission;
}

export const METRIC_DICTIONARY: readonly MetricDefinition[] = [
  {
    key: 'total_students',
    name: 'Total Student Accounts',
    category: 'Platform',
    formula: 'COUNT(profiles) WHERE account_status != deleted AND role = student',
    dataSource: 'public.profiles',
    window: 'All-time snapshot',
    unit: 'accounts',
    valueKind: 'measured',
    exclusions: 'Excludes staging fixtures by default unless includeFixtures=true.',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'active_students_window',
    name: 'Active Students (Window)',
    category: 'Platform',
    formula: 'COUNT(DISTINCT user_id) with meaningful analytics_events in selected window',
    dataSource: 'public.analytics_events',
    window: '7 / 14 / 30 / 90 days (WAT)',
    unit: 'students',
    valueKind: 'measured',
    exclusions: 'Excludes admin/internal traffic and staging fixtures by default.',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'unique_visitors',
    name: 'Unique Website Visitors',
    category: 'Growth',
    formula: 'COUNT(DISTINCT visitor_session_id) in visitor_events',
    dataSource: 'public.visitor_events',
    window: '7 / 30 / 90 days',
    unit: 'sessions',
    valueKind: 'measured',
    exclusions: 'No IP addresses or cross-site fingerprinting stored.',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'onboarding_completion_rate',
    name: 'Onboarding Completion Rate',
    category: 'Growth',
    formula: 'Students completing profile + first course confirmation / Students starting onboarding',
    dataSource: 'public.analytics_events',
    window: 'Selected cohort window',
    unit: '%',
    valueKind: 'derived',
    exclusions: 'Suppressed when denominator < 5 (k-anonymity threshold).',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'd1_d7_d30_retention',
    name: 'D1 / D7 / D30 Cohort Retention',
    category: 'Growth',
    formula: 'Cohort users active on target day / Cohort size',
    dataSource: 'public.analytics_events',
    window: 'Africa/Lagos calendar days',
    unit: '%',
    valueKind: 'derived',
    exclusions: 'Suppressed when cohort size < 5.',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'scheduled_vs_actual_study_ratio',
    name: 'Scheduled vs Actual Study Ratio',
    category: 'Learning',
    formula: 'SUM(actual logged study minutes) / SUM(scheduled study block minutes)',
    dataSource: 'public.study_sessions, public.study_blocks',
    window: 'Selected window',
    unit: 'ratio',
    valueKind: 'derived',
    exclusions: 'Excludes cancelled study blocks.',
    requiredPermission: 'analytics.read'
  },
  {
    key: 'pod_health_score',
    name: 'Course Pod Health Indicator',
    category: 'Community',
    formula: 'Weighted indicator from member fill ratio, recent message activity, and shared resources',
    dataSource: 'public.study_pods, public.pod_memberships, public.pod_messages',
    window: 'Last 14 days',
    unit: 'band (healthy / quiet / stalled / empty)',
    valueKind: 'derived',
    exclusions: 'Strictly metadata-only; never reads message bodies.',
    requiredPermission: 'pods.read'
  },
  {
    key: 'partner_match_acceptance_rate',
    name: 'Partner Match Acceptance Rate',
    category: 'Community',
    formula: 'Accepted partner_match_requests / (Accepted + Declined)',
    dataSource: 'public.partner_match_requests',
    window: 'Selected window',
    unit: '%',
    valueKind: 'derived',
    exclusions: 'Respects FT/PT cohort isolation; never exposes DM bodies.',
    requiredPermission: 'matching.read'
  },
  {
    key: 'net_verified_revenue',
    name: 'Net Verified Revenue',
    category: 'Finance',
    formula: 'SUM(amount_minor - fee_minor) for succeeded, non-sandbox payment_transactions minus succeeded refunds',
    dataSource: 'public.payment_transactions, public.payment_refunds',
    window: 'Selected window',
    unit: 'NGN (minor units / kobo)',
    valueKind: 'measured',
    exclusions: 'Excludes sandbox charges and inactive plans. Zero when payments are inactive.',
    requiredPermission: 'finance.read'
  },
  {
    key: 'mrr_arr',
    name: 'MRR / ARR',
    category: 'Finance',
    formula: 'Active recurring non-sandbox paid subscriptions normalized to monthly/annual run rate',
    dataSource: 'public.subscriptions, public.payment_transactions',
    window: 'Monthly / Annual',
    unit: 'NGN',
    valueKind: 'derived',
    exclusions: 'Reported as unavailable (not 0) while live payment collection is disabled.',
    requiredPermission: 'finance.read'
  },
  {
    key: 'moderation_sla_breaches',
    name: 'Moderation Backlog > SLA',
    category: 'Moderation',
    formula: 'COUNT(content_reports) in received/in_review older than configured SLA hours',
    dataSource: 'public.content_reports',
    window: 'Live snapshot',
    unit: 'reports',
    valueKind: 'measured',
    exclusions: 'Excludes resolved and dismissed reports.',
    requiredPermission: 'moderation.read'
  },
  {
    key: 'api_error_rate',
    name: 'API Error Rate',
    category: 'Operations',
    formula: 'api_error + db_error + storage_error events / total api_request telemetry events',
    dataSource: 'public.operational_telemetry_events',
    window: 'Last 24h / 7d / 30d',
    unit: '%',
    valueKind: 'derived',
    exclusions: 'Separate from product analytics; excludes secret values and stack traces.',
    requiredPermission: 'operations.read'
  }
];
