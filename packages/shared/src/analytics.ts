import { z } from 'zod';

export const ANALYTICS_SCHEMA_VERSION = 1;

export const ANALYTICS_ENVIRONMENTS = ['local', 'staging', 'production'] as const;
export type AnalyticsEnvironment = (typeof ANALYTICS_ENVIRONMENTS)[number];

export const ANALYTICS_APPS = ['web', 'admin', 'api'] as const;
export type AnalyticsApp = (typeof ANALYTICS_APPS)[number];

export const ANALYTICS_SOURCES = ['client', 'server'] as const;
export type AnalyticsSource = (typeof ANALYTICS_SOURCES)[number];

export const ANALYTICS_TRAFFIC_CLASSES = [
  'real_student',
  'staging_fixture',
  'admin',
  'internal_test'
] as const;
export type AnalyticsTrafficClass = (typeof ANALYTICS_TRAFFIC_CLASSES)[number];

export const ANALYTICS_FEATURE_AREAS = [
  'auth',
  'onboarding',
  'catalogue',
  'course_bank',
  'notes',
  'quizzes',
  'study_timer',
  'course_pods',
  'matching',
  'search',
  'navigation',
  'moderation',
  'subscriptions'
] as const;
export type AnalyticsFeatureArea = (typeof ANALYTICS_FEATURE_AREAS)[number];

export interface AnalyticsEventDefinition {
  featureArea: AnalyticsFeatureArea;
  meaningfulActivity: boolean;
  description: string;
}

export const ANALYTICS_EVENT_TAXONOMY = {
  // 5.1 Registration & Onboarding
  registration_started: {
    featureArea: 'auth',
    meaningfulActivity: false,
    description: 'Student opened or initiated registration flow.'
  },
  registration_completed: {
    featureArea: 'auth',
    meaningfulActivity: true,
    description: 'Student completed registration submission.'
  },
  email_verified: {
    featureArea: 'auth',
    meaningfulActivity: true,
    description: 'Student verified their email/OTP.'
  },
  login_succeeded: {
    featureArea: 'auth',
    meaningfulActivity: false,
    description: 'Student authenticated successfully.'
  },
  login_failed: {
    featureArea: 'auth',
    meaningfulActivity: false,
    description: 'Student authentication failed (category only, never credentials).'
  },
  onboarding_started: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student entered onboarding wizard.'
  },
  onboarding_step_viewed: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student viewed a specific onboarding step.'
  },
  onboarding_step_completed: {
    featureArea: 'onboarding',
    meaningfulActivity: true,
    description: 'Student advanced past an onboarding step.'
  },
  onboarding_skipped: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student skipped an optional onboarding step.'
  },
  onboarding_resumed: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student returned to continue incomplete onboarding.'
  },
  onboarding_abandoned: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student exited onboarding before completion with explicit step reached.'
  },
  profile_completed: {
    featureArea: 'onboarding',
    meaningfulActivity: true,
    description: 'Student completed academic profile setup.'
  },
  institution_selected: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student selected an institution.'
  },
  department_selected: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student selected a department.'
  },
  programme_selected: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student selected a programme.'
  },
  level_selected: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student selected an academic level.'
  },
  course_selection_started: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student entered semester course selection.'
  },
  course_selection_completed: {
    featureArea: 'onboarding',
    meaningfulActivity: true,
    description: 'Student completed semester course selection.'
  },
  course_selection_skipped: {
    featureArea: 'onboarding',
    meaningfulActivity: false,
    description: 'Student explicitly skipped course selection for now.'
  },
  first_course_confirmed: {
    featureArea: 'onboarding',
    meaningfulActivity: true,
    description: 'Student confirmed their first course.'
  },

  // 5.2 Course Catalogue & Enrolment
  course_suggestions_viewed: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Likely semester course suggestions displayed.'
  },
  course_confirmed: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student confirmed taking a course offering.'
  },
  course_confirmation_reversed: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student reversed a prior course confirmation.'
  },
  course_added_manual: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student manually added a course.'
  },
  course_proposal_submitted: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student submitted a missing course proposal.'
  },
  course_proposal_reused: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student proposal matched and reused an existing offering.'
  },
  course_proposal_reconciled: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Admin reconciled or rejected a student course proposal.'
  },
  course_search_performed: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student searched course catalogue (categorized, never raw query).'
  },
  catalogue_filter_applied: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student applied level/semester/programme filter.'
  },
  semester_selected: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student switched active/viewed semester.'
  },
  course_detail_viewed: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student opened a course workspace.'
  },
  course_enrolled: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student enrolled in a course offering.'
  },
  course_dropped: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student dropped a course offering.'
  },
  course_history_viewed: {
    featureArea: 'catalogue',
    meaningfulActivity: false,
    description: 'Student viewed course academic session history.'
  },
  course_discrepancy_reported: {
    featureArea: 'catalogue',
    meaningfulActivity: true,
    description: 'Student flagged an incorrect course detail.'
  },

  // 5.3 Course Bank & Materials
  course_bank_opened: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student opened Course Bank / Library.'
  },
  material_search_performed: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student searched Course Bank (category & result bucket only).'
  },
  material_search_result_clicked: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student clicked a material search result.'
  },
  material_filter_applied: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student applied course/topic/semester filter in Course Bank.'
  },
  material_detail_opened: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student opened a protected material viewer.'
  },
  material_reading_started: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student began meaningful reading session on a protected material.'
  },
  material_reading_milestone: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student reached a 25%/50%/75%/100% reading progress milestone.'
  },
  material_reading_completed: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student reached the final page of a material.'
  },
  material_reading_abandoned: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student closed material reader before completion.'
  },
  material_bookmark_created: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student bookmarked a material page or topic.'
  },
  material_position_resumed: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student resumed a previously opened material from saved page.'
  },
  material_offline_save_started: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student initiated saving a material offline.'
  },
  material_offline_save_completed: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student completed saving a protected material offline.'
  },
  material_offline_opened: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student opened a saved offline material.'
  },
  material_contribution_started: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Student opened material contribution flow.'
  },
  material_contribution_submitted: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Student submitted a material contribution for review.'
  },
  material_contribution_approved: {
    featureArea: 'course_bank',
    meaningfulActivity: true,
    description: 'Moderator approved a material contribution.'
  },
  material_contribution_rejected: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Moderator rejected a material contribution.'
  },
  material_contribution_correction_requested: {
    featureArea: 'course_bank',
    meaningfulActivity: false,
    description: 'Moderator requested corrections on a material contribution.'
  },

  // 5.4 Personal Notes (Metadata Only)
  note_created: {
    featureArea: 'notes',
    meaningfulActivity: true,
    description: 'Student created a private note (metadata only).'
  },
  note_updated: {
    featureArea: 'notes',
    meaningfulActivity: true,
    description: 'Student updated a private note (metadata only).'
  },
  note_deleted: {
    featureArea: 'notes',
    meaningfulActivity: false,
    description: 'Student deleted a private note.'
  },
  note_topic_assigned: {
    featureArea: 'notes',
    meaningfulActivity: false,
    description: 'Student linked a note to a syllabus topic.'
  },
  note_topic_reassigned: {
    featureArea: 'notes',
    meaningfulActivity: false,
    description: 'Student changed a note topic link.'
  },
  note_search_performed: {
    featureArea: 'notes',
    meaningfulActivity: false,
    description: 'Student searched personal notes (count/bucket only).'
  },
  note_reopened: {
    featureArea: 'notes',
    meaningfulActivity: true,
    description: 'Student reopened an existing personal note.'
  },

  // 5.5 Practice Quizzes
  quiz_catalogue_opened: {
    featureArea: 'quizzes',
    meaningfulActivity: false,
    description: 'Student opened practice quizzes catalogue.'
  },
  quiz_started: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student started a new practice quiz attempt.'
  },
  quiz_attempt_resumed: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student resumed an in-progress quiz attempt.'
  },
  quiz_question_navigated: {
    featureArea: 'quizzes',
    meaningfulActivity: false,
    description: 'Student navigated between quiz questions.'
  },
  quiz_answer_changed: {
    featureArea: 'quizzes',
    meaningfulActivity: false,
    description: 'Student updated an answer selection.'
  },
  quiz_submitted: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student submitted a completed quiz attempt (score band only).'
  },
  quiz_abandoned: {
    featureArea: 'quizzes',
    meaningfulActivity: false,
    description: 'Student exited an unsubmitted quiz attempt.'
  },
  quiz_review_opened: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student opened graded quiz review.'
  },
  quiz_question_flagged: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student flagged a quiz question with a reason.'
  },
  quiz_retaken: {
    featureArea: 'quizzes',
    meaningfulActivity: true,
    description: 'Student retook a previously attempted quiz.'
  },

  // 5.6 Study Timer & Sessions
  study_timer_opened: {
    featureArea: 'study_timer',
    meaningfulActivity: false,
    description: 'Student opened the Study Timer workspace.'
  },
  study_block_created: {
    featureArea: 'study_timer',
    meaningfulActivity: true,
    description: 'Student scheduled a study block.'
  },
  study_block_started: {
    featureArea: 'study_timer',
    meaningfulActivity: true,
    description: 'Student started a study timer or block.'
  },
  study_timer_paused: {
    featureArea: 'study_timer',
    meaningfulActivity: false,
    description: 'Student paused an active study timer.'
  },
  study_timer_resumed: {
    featureArea: 'study_timer',
    meaningfulActivity: true,
    description: 'Student resumed a paused study timer.'
  },
  study_timer_completed: {
    featureArea: 'study_timer',
    meaningfulActivity: true,
    description: 'Student completed a study timer session.'
  },
  study_timer_abandoned: {
    featureArea: 'study_timer',
    meaningfulActivity: false,
    description: 'Student abandoned an incomplete study block.'
  },
  study_session_recorded: {
    featureArea: 'study_timer',
    meaningfulActivity: true,
    description: 'Verified study session duration recorded.'
  },
  study_schedule_conflict: {
    featureArea: 'study_timer',
    meaningfulActivity: false,
    description: 'Student encountered a study block overlap conflict.'
  },

  // 5.7 Course Pods (Metadata Only)
  pod_discovered: {
    featureArea: 'course_pods',
    meaningfulActivity: false,
    description: 'Student browsed Course Pods discovery.'
  },
  pod_opened: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Student opened a Course Pod workspace.'
  },
  pod_created: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Student created a new Course Pod.'
  },
  pod_join_requested: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Student requested to join an approval-based pod.'
  },
  pod_join_approved: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Pod leader approved a join request.'
  },
  pod_join_declined: {
    featureArea: 'course_pods',
    meaningfulActivity: false,
    description: 'Pod leader declined a join request.'
  },
  pod_joined: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Student joined a Course Pod.'
  },
  pod_left: {
    featureArea: 'course_pods',
    meaningfulActivity: false,
    description: 'Student left a Course Pod.'
  },
  pod_file_shared: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member shared a file inside a Course Pod (metadata only).'
  },
  pod_link_shared: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member shared a link inside a Course Pod.'
  },
  pod_note_shared: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member shared a note inside a Course Pod (metadata only).'
  },
  pod_message_sent: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member sent a Course Pod message (count/kind only).'
  },
  pod_message_edited: {
    featureArea: 'course_pods',
    meaningfulActivity: false,
    description: 'Member edited a Course Pod message.'
  },
  pod_message_deleted: {
    featureArea: 'course_pods',
    meaningfulActivity: false,
    description: 'Member deleted a Course Pod message.'
  },
  pod_image_sent: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member sent an image message in a Course Pod.'
  },
  pod_voice_note_sent: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member sent a voice note in a Course Pod.'
  },
  pod_message_replied: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Member replied to a Course Pod message.'
  },
  pod_activity_resumed: {
    featureArea: 'course_pods',
    meaningfulActivity: true,
    description: 'Student returned to an active Course Pod.'
  },

  // 5.8 Study Partner Matching
  matching_page_opened: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student opened Study Partners matching tab.'
  },
  matching_enabled: {
    featureArea: 'matching',
    meaningfulActivity: true,
    description: 'Student opted into 1-to-1 partner matching.'
  },
  matching_disabled: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student paused 1-to-1 partner matching.'
  },
  matching_preferences_updated: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student updated matching preferences.'
  },
  matching_candidates_generated: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Matching engine generated candidate list (pool count only).'
  },
  matching_candidate_viewed: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student opened request modal for a candidate.'
  },
  matching_request_initiated: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student started composing a partner request.'
  },
  matching_request_sent: {
    featureArea: 'matching',
    meaningfulActivity: true,
    description: 'Student sent a 1-to-1 partner request.'
  },
  matching_request_accepted: {
    featureArea: 'matching',
    meaningfulActivity: true,
    description: 'Student accepted an incoming partner request.'
  },
  matching_request_declined: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student declined an incoming partner request.'
  },
  matching_request_cancelled: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student cancelled an outgoing partner request.'
  },
  matching_request_expired: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Pending partner request expired.'
  },
  matching_partner_removed: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student ended a study partnership.'
  },
  matching_partner_blocked: {
    featureArea: 'matching',
    meaningfulActivity: false,
    description: 'Student blocked another user.'
  },
  partner_dm_initiated: {
    featureArea: 'matching',
    meaningfulActivity: true,
    description: 'Partner sent first DM message (count only).'
  },
  partner_dm_resumed: {
    featureArea: 'matching',
    meaningfulActivity: true,
    description: 'Partner resumed an existing 1-to-1 DM conversation.'
  },

  // 5.9 Search & Navigation
  feature_search_performed: {
    featureArea: 'search',
    meaningfulActivity: false,
    description: 'Categorized search initiated.'
  },
  search_zero_results: {
    featureArea: 'search',
    meaningfulActivity: false,
    description: 'Search returned zero matching items.'
  },
  search_result_selected: {
    featureArea: 'search',
    meaningfulActivity: true,
    description: 'Student clicked a search result.'
  },
  feature_filter_applied: {
    featureArea: 'navigation',
    meaningfulActivity: false,
    description: 'Student applied a view filter.'
  },
  feature_navigated: {
    featureArea: 'navigation',
    meaningfulActivity: false,
    description: 'Student navigated to an application module.'
  },
  dead_end_encountered: {
    featureArea: 'navigation',
    meaningfulActivity: false,
    description: 'Student encountered an unavailable or dead-end action.'
  },

  // 5.10 Moderation & Subscriptions
  content_reported: {
    featureArea: 'moderation',
    meaningfulActivity: true,
    description: 'Student submitted a content moderation report.'
  },
  moderation_action_taken: {
    featureArea: 'moderation',
    meaningfulActivity: false,
    description: 'Moderator recorded a moderation decision.'
  },
  subscription_activated: {
    featureArea: 'subscriptions',
    meaningfulActivity: true,
    description: 'Subscription became active.'
  },
  subscription_cancelled: {
    featureArea: 'subscriptions',
    meaningfulActivity: false,
    description: 'Subscription was cancelled.'
  },
  reward_issued: {
    featureArea: 'subscriptions',
    meaningfulActivity: false,
    description: 'Contribution reward issued.'
  }
} as const satisfies Record<string, AnalyticsEventDefinition>;

export type AnalyticsEventName = keyof typeof ANALYTICS_EVENT_TAXONOMY;

export const ANALYTICS_EVENT_NAMES = Object.keys(
  ANALYTICS_EVENT_TAXONOMY
) as AnalyticsEventName[];

export const MEANINGFUL_ACTIVITY_EVENTS: readonly AnalyticsEventName[] = (
  Object.entries(ANALYTICS_EVENT_TAXONOMY) as Array<[AnalyticsEventName, AnalyticsEventDefinition]>
)
  .filter(([, def]) => def.meaningfulActivity)
  .map(([name]) => name);

export interface PredefinedFunnelDefinition {
  id: string;
  name: string;
  description: string;
  steps: readonly AnalyticsEventName[];
}

export const PREDEFINED_FUNNELS: readonly PredefinedFunnelDefinition[] = [
  {
    id: 'registration',
    name: 'Registration & Verification',
    description: 'Tracks students from opening sign-up through verification and first login.',
    steps: ['registration_started', 'registration_completed', 'email_verified', 'login_succeeded']
  },
  {
    id: 'onboarding',
    name: 'Onboarding & First Course Confirmation',
    description: 'Identifies exact drop-off across onboarding setup and course confirmation.',
    steps: [
      'onboarding_started',
      'onboarding_step_completed',
      'profile_completed',
      'course_confirmed'
    ]
  },
  {
    id: 'course_selection',
    name: 'Adaptive Course Selection',
    description: 'Measures how students progress from viewing likely courses to confirming them.',
    steps: ['course_suggestions_viewed', 'course_confirmed', 'course_detail_viewed']
  },
  {
    id: 'material_reading',
    name: 'Course Material Discovery & Reading',
    description: 'Separates passive material opens from meaningful reading milestones.',
    steps: [
      'course_bank_opened',
      'material_detail_opened',
      'material_reading_started',
      'material_reading_milestone',
      'material_reading_completed'
    ]
  },
  {
    id: 'quiz_participation',
    name: 'Practice Quiz Participation',
    description: 'Tracks quiz discovery, attempt start, submission, and graded review.',
    steps: ['quiz_catalogue_opened', 'quiz_started', 'quiz_submitted', 'quiz_review_opened']
  },
  {
    id: 'partner_matching',
    name: '1-to-1 Study Partner Matching',
    description: 'Tracks opt-in, candidate discovery, request sending, acceptance, and DM start.',
    steps: [
      'matching_page_opened',
      'matching_candidates_generated',
      'matching_request_sent',
      'matching_request_accepted',
      'partner_dm_initiated'
    ]
  },
  {
    id: 'course_pods',
    name: 'Course Pod Discovery & Participation',
    description: 'Tracks pod discovery through joining, opening workspace, and active messaging.',
    steps: ['pod_discovered', 'pod_joined', 'pod_opened', 'pod_message_sent']
  },
  {
    id: 'contributions',
    name: 'Student Material Contributions',
    description: 'Tracks contribution starts, submissions, and moderator approvals.',
    steps: [
      'material_contribution_started',
      'material_contribution_submitted',
      'material_contribution_approved'
    ]
  }
];

export const OPERATIONAL_TELEMETRY_KINDS = [
  'api_request',
  'api_error',
  'frontend_error',
  'auth_failure',
  'db_error',
  'storage_error',
  'rate_limit',
  'upload_failure',
  'offline_save_failure',
  'quiz_failure',
  'matching_failure'
] as const;
export type OperationalTelemetryKind = (typeof OPERATIONAL_TELEMETRY_KINDS)[number];

/**
 * Keys strictly forbidden inside product analytics and operational telemetry properties
 * to prevent accidental capture of private notes, messages, credentials, or raw queries.
 */
export const FORBIDDEN_ANALYTICS_KEYS = new Set([
  'password',
  'passwd',
  'token',
  'access_token',
  'refresh_token',
  'jwt',
  'authorization',
  'secret',
  'api_key',
  'apikey',
  'body',
  'message',
  'message_body',
  'messagebody',
  'content',
  'content_markdown',
  'markdown',
  'note',
  'note_text',
  'notetext',
  'note_title',
  'notetitle',
  'title_body',
  'signed_url',
  'signedurl',
  'email',
  'phone',
  'contact_handle',
  'contacthandle',
  'raw_query',
  'rawquery',
  'search_query',
  'searchquery',
  'query_text',
  'querytext',
  'file_bytes',
  'filebytes',
  'audio',
  'voice_note',
  'intro_note',
  'intronote'
]);

const ALLOWED_PRIMITIVE_PROP = z.union([
  z.string().max(120),
  z.number().finite(),
  z.boolean(),
  z.null()
]);

export function sanitizeAnalyticsProperties(
  input: Record<string, unknown> | undefined | null
): Record<string, string | number | boolean | null> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {};
  }
  const out: Record<string, string | number | boolean | null> = {};
  let count = 0;

  for (const [rawKey, rawVal] of Object.entries(input)) {
    if (count >= 24) break;
    const key = rawKey.trim();
    if (!key || key.length > 64) continue;
    const lower = key.toLowerCase();
    if (FORBIDDEN_ANALYTICS_KEYS.has(lower)) continue;
    if (
      lower.includes('password') ||
      lower.includes('token') ||
      lower.includes('secret') ||
      lower.includes('markdown') ||
      lower.includes('message_body') ||
      lower.includes('signed_url')
    ) {
      continue;
    }

    const parsed = ALLOWED_PRIMITIVE_PROP.safeParse(rawVal);
    if (parsed.success) {
      out[key] = parsed.data;
      count += 1;
    }
  }
  return out;
}

export const analyticsEventInputSchema = z
  .object({
    eventId: z.string().uuid('eventId must be a valid UUID'),
    eventName: z.enum(ANALYTICS_EVENT_NAMES as [AnalyticsEventName, ...AnalyticsEventName[]]),
    schemaVersion: z.number().int().min(1).max(10).default(ANALYTICS_SCHEMA_VERSION),
    anonymousId: z.string().trim().min(6).max(80).optional().nullable(),
    sessionId: z.string().trim().min(6).max(80).optional().nullable(),
    appName: z.enum(ANALYTICS_APPS).default('web'),
    properties: z.record(z.unknown()).optional(),
    timestamp: z.string().datetime().optional()
  })
  .strict();

export type AnalyticsEventInput = z.infer<typeof analyticsEventInputSchema>;

export const analyticsBatchInputSchema = z
  .object({
    events: z.array(analyticsEventInputSchema).min(1).max(25)
  })
  .strict();

export type AnalyticsBatchInput = z.infer<typeof analyticsBatchInputSchema>;

export const operationalTelemetryInputSchema = z
  .object({
    eventKind: z.enum(OPERATIONAL_TELEMETRY_KINDS),
    appName: z.enum(ANALYTICS_APPS).default('web'),
    routePattern: z.string().trim().max(160).optional().nullable(),
    statusCode: z.number().int().min(0).max(599).optional().nullable(),
    errorCode: z.string().trim().max(80).optional().nullable(),
    featureArea: z.enum(ANALYTICS_FEATURE_AREAS).optional().nullable(),
    durationMs: z.number().int().min(0).max(600_000).optional().nullable(),
    appVersion: z.string().trim().max(64).optional().nullable(),
    correlationId: z.string().trim().max(120).optional().nullable(),
    metadata: z.record(z.unknown()).optional()
  })
  .strict();

export type OperationalTelemetryInput = z.infer<typeof operationalTelemetryInputSchema>;
