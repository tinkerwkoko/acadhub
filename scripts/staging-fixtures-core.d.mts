export declare const ALLOWED_STAGING_PROJECT_REF: string;
export declare const FORBIDDEN_PRODUCTION_PROJECT_REF: string;
export declare const FIXTURE_MARKER: string;
export declare const FIXTURE_EMAIL_DOMAIN: string;
export declare const REQUIRED_CONFIRM_FLAG: string;

export interface ValidateStagingFixtureInput {
  command?: string;
  projectRef?: string;
  confirmFlag?: string;
  supabaseUrl?: string;
  serviceRoleKey?: string;
  databaseUrl?: string;
}

export type ValidateStagingFixtureResult =
  | {
      ok: true;
      code: 'OK';
      projectRef: string;
      supabaseUrl: string;
    }
  | {
      ok: false;
      code: 'PRODUCTION_REF_REJECTED' | 'SAFEGUARD_VALIDATION_FAILED';
      errors: string[];
    };

export interface FixtureCatalogDefinition {
  institutions: Array<{
    id: string;
    slug: string;
    name: string;
    shortName: string;
    isPilotActive: boolean;
  }>;
  departments: Array<{
    id: string;
    institutionSlug: string;
    slug: string;
    name: string;
  }>;
  programmes: Array<{
    id: string;
    departmentSlug: string;
    slug: string;
    name: string;
    programmeType: 'full_time' | 'part_time';
  }>;
  courseOfferings: Array<{
    id: string;
    programmeSlug: string;
    canonicalCourseCode: string;
    slug: string;
    courseCode: string;
    title: string;
    academicLevel: '100L' | '200L' | '300L' | '400L' | '500L';
    semester: 'first' | 'second';
    units: number;
  }>;
}

export interface FixtureStudentDefinition {
  key: string;
  email: string;
  fullName: string;
  institutionSlug: string;
  departmentSlug: string;
  programmeSlug: string;
  programmeType: 'full_time' | 'part_time';
  academicLevel: string;
  activeSemester: 'first' | 'second';
  studyStyle: 'quiet' | 'discussion' | 'mixed';
  preferredSlot: string;
  optInMatching: boolean;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  contactHandle: string | null;
  onboardingCompletedSteps: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  courseSlugs: string[];
}

export interface FixturePodMessageDefinition {
  id: string;
  senderKey: string;
  body: string;
}

export interface FixturePodDefinition {
  id: string;
  threadId: string;
  courseSlug: string;
  name: string;
  agenda: string;
  checkInSlot: string;
  joinPolicy: 'open' | 'approval_required';
  maxMembers: number;
  status: 'active' | 'inactive';
  leaderKey: string;
  memberKeys: string[];
  messages: FixturePodMessageDefinition[];
}

export interface FixtureMatchRequestDefinition {
  id: string;
  requesterKey: string;
  recipientKey: string;
  courseSlug: string;
  status: 'pending' | 'accepted' | 'declined' | 'expired';
  expiredDaysAgo?: number;
  introNote: string;
  dmThreadId?: string;
  messages?: FixturePodMessageDefinition[];
}

export interface FixtureUserBlockDefinition {
  blockerKey: string;
  blockedKey: string;
}

export interface FixtureQuizQuestionDefinition {
  id: string;
  sortOrder: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export interface FixtureQuizDefinition {
  id: string;
  canonicalCourseCode: string;
  topicSortOrder: number | null;
  title: string;
  description: string;
  instructions: string;
  sourceTag: 'staging_fixture';
  questions: FixtureQuizQuestionDefinition[];
}

export declare function extractProjectRefFromSupabaseUrl(url: string): string | null;
export declare function extractProjectRefFromJwt(token: string): string | null;
export declare function validateStagingFixtureExecution(
  params: ValidateStagingFixtureInput
): ValidateStagingFixtureResult;
export declare function isFixtureOwnedUser(user: {
  email?: string;
  app_metadata?: { fixture_marker?: string };
  user_metadata?: { fixture_marker?: string };
}): boolean;

export declare const FIXTURE_CATALOG: FixtureCatalogDefinition;
export declare const FIXTURE_STUDENTS: FixtureStudentDefinition[];
export declare const FIXTURE_PODS: FixturePodDefinition[];
export declare const FIXTURE_MATCH_REQUESTS: FixtureMatchRequestDefinition[];
export declare const FIXTURE_USER_BLOCKS: FixtureUserBlockDefinition[];
export declare const FIXTURE_QUIZZES: FixtureQuizDefinition[];
