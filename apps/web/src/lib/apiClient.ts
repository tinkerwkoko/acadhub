import { supabase } from './supabase';

export type AcademicLevel = '100L' | '200L' | '300L' | '400L' | '500L';
export type AcademicSemester = 'first' | 'second';
export type ProgrammeType = 'full_time' | 'part_time';
export type StudyStyle = 'quiet' | 'discussion' | 'mixed';
export type StudyTierApi = 'New' | 'Bronze' | 'Silver' | 'Gold';
export type CourseSelectionStatus = 'not_started' | 'skipped' | 'confirmed';
export type CourseFlagSignalType =
  | 'semester_change'
  | 'level_change'
  | 'title_change'
  | 'code_change'
  | 'potential_equivalence'
  | 'missing_course';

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
  academicSession?: string;
  verificationStatus?: CourseVerificationStatus;
  sourceName?: string | null;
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
  matchingCrossInstitution?: boolean;
  matchingPreferredCourses?: string[];
  contactHandle: string | null;
  studyTier: StudyTierApi;
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  courseSelectionStatus?: CourseSelectionStatus;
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
  matchingCrossInstitution?: boolean;
  matchingPreferredCourses?: string[];
  contactHandle?: string | null;
  ndpaAnalyticsConsent?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  courseSelectionStatus?: 'not_started' | 'skipped';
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

export type MatchingScope = 'all' | 'programme' | 'institution';
export type CompatibilityTier = 'high' | 'good' | 'partial';
export type PartnerRequestStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'cancelled'
  | 'expired'
  | 'unmatched';

export interface MatchingPreferencesApiResponse {
  optInMatching: boolean;
  studyStyle: StudyStyle;
  preferredSlot: string;
  matchingCrossInstitution: boolean;
  matchingPreferredCourses: string[];
  contactHandle: string | null;
  onboardingComplete: boolean;
}

export interface UpdateMatchingPreferencesApiPayload {
  optInMatching?: boolean;
  studyStyle?: StudyStyle;
  preferredSlot?: string;
  matchingCrossInstitution?: boolean;
  matchingPreferredCourses?: string[];
  contactHandle?: string | null;
}

export interface PartnerSuggestionItem {
  candidateId: string;
  displayName: string;
  firstName: string;
  initials: string;
  institutionName: string | null;
  institutionShortName: string | null;
  departmentName: string | null;
  programmeType: ProgrammeType | null;
  academicLevel: string | null;
  activeSemester: AcademicSemester | null;
  studyStyle: StudyStyle | null;
  preferredSlot: string | null;
  studyTier: StudyTierApi;
  sameInstitution: boolean;
  sameDepartment: boolean;
  sameProgramme: boolean;
  sharedCourses: string[];
  preferredCourseMatches: string[];
  compatibilityTier: CompatibilityTier;
  compatibilityLabel: string;
  compatibilityReasons: string[];
}

export interface PartnerSuggestionsApiResponse {
  matchingEnabled: boolean;
  onboardingComplete: boolean;
  programmePoolReady: boolean;
  programmeCohortCount: number;
  minProgrammeCohortSize: number;
  scope: MatchingScope;
  totalCandidates: number;
  hasMore: boolean;
  items: PartnerSuggestionItem[];
}

export interface PartnerPersonSummary {
  userId: string;
  displayName: string;
  firstName: string;
  initials: string;
  institutionShortName: string | null;
  departmentName: string | null;
  programmeType: ProgrammeType | null;
  academicLevel: string | null;
  studyStyle: StudyStyle | null;
  preferredSlot: string | null;
  studyTier: StudyTierApi;
  contactHandle: string | null;
}

export interface PartnerLatestMessagePreview {
  id: string;
  bodyPreview: string;
  senderFirstName: string;
  isMine: boolean;
  isDeleted: boolean;
  createdAt: string;
}

export interface PartnerRequestItem {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: PartnerRequestStatus;
  introNote: string | null;
  courseOfferingId: string | null;
  courseCode: string | null;
  threadId: string | null;
  expiresAt: string;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  partner: PartnerPersonSummary;
  latestMessage?: PartnerLatestMessagePreview | null;
}

export interface PartnerRequestsOverviewApiResponse {
  incoming: PartnerRequestItem[];
  outgoing: PartnerRequestItem[];
  partners: PartnerRequestItem[];
  history: PartnerRequestItem[];
}

export interface AcceptPartnerRequestApiResponse {
  requestId: string;
  status: 'accepted';
  threadId: string;
}

export interface BlockedUserItem {
  blockedUserId: string;
  displayName: string;
  initials: string;
  institutionShortName: string | null;
  academicLevel: string | null;
  blockedAt: string;
}

export interface PartnerDmThreadSummary {
  threadId: string;
  matchRequestId: string;
  courseCode: string | null;
  partner: PartnerPersonSummary;
  latestMessage: PartnerLatestMessagePreview | null;
  lastActivityAt: string;
  createdAt: string;
}

export interface PartnerDmMessageReplyPreview {
  id: string;
  senderFirstName: string;
  bodyPreview: string;
  isDeleted: boolean;
}

export interface PartnerDmMessageItem {
  id: string;
  threadId: string;
  senderId: string;
  senderFirstName: string;
  senderDisplayName: string;
  senderInitials: string;
  isMine: boolean;
  body: string | null;
  isDeleted: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  replyToMessageId: string | null;
  replyTo: PartnerDmMessageReplyPreview | null;
  clientMutationId: string | null;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface PartnerDmMessagesPageResponse {
  threadId: string;
  matchRequestId: string;
  partner: PartnerPersonSummary;
  items: PartnerDmMessageItem[];
  hasMoreOlder: boolean;
  hasMoreNewer: boolean;
  nextBeforeCursor: { createdAt: string; id: string } | null;
}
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

export interface PodLatestMessagePreview {
  id: string;
  kind: 'text' | 'voice_note' | 'image';
  bodyPreview: string;
  senderFirstName: string;
  isMine: boolean;
  isDeleted: boolean;
  createdAt: string;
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
  latestMessage?: PodLatestMessagePreview | null;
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
  academicSession?: string;
  verificationStatus?: CourseVerificationStatus;
  sourceName?: string | null;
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
  academicSession?: string;
  verificationStatus?: CourseVerificationStatus;
  sourceName?: string | null;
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

export interface LibraryBookmarkItem {
  topicId: string;
  topicTitle: string;
  topicSortOrder: number;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  createdAt: string;
}

export interface LibraryNoteItem {
  id: string;
  topicId: string | null;
  topicTitle: string | null;
  topicSortOrder: number | null;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryMaterialItem {
  id: string;
  canonicalCourseId: string;
  courseOfferingId: string | null;
  topicId?: string | null;
  topicTitle?: string | null;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  semester?: AcademicSemester | null;
  academicSession: string | null;
  uploaderDisplayName?: string | null;
  mimeType: string;
  fileSizeBytes: number;
  offlineTtlDays: number;
  isOwner?: boolean;
  canView?: boolean;
  canSaveOffline?: boolean;
  canDownloadOriginal?: boolean;
  downloadAvailable: boolean;
  createdAt: string;
}

export interface CourseBankFilterCourse {
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
}

export interface CourseBankApiResponse {
  total: number;
  limit: number;
  offset: number;
  offlineStorageConfigured: boolean;
  items: LibraryMaterialItem[];
  filters: {
    courses: CourseBankFilterCourse[];
    sessions: string[];
  };
}

export type CourseVerificationStatus = 'official' | 'curated' | 'student_proposed';

export interface CourseSuggestionItem {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
  academicSession: string;
  units: number;
  verificationStatus: CourseVerificationStatus;
  sourceName: string | null;
  lastVerifiedAt: string | null;
  confirmationCount: number;
  isEnrolled: boolean;
  isConfirmedByMe: boolean;
  statusBadge: 'Confirmed' | 'Likely';
  isMostStudentsTaking: boolean;
  mostStudentsLabel: string | null;
}

export interface CourseSuggestionsApiResponse {
  academicLevel: string;
  semester: AcademicSemester;
  academicSession: string;
  departmentName: string;
  programmeName: string | null;
  suggestionReason: string;
  mostStudentsThreshold: number;
  items: CourseSuggestionItem[];
}

export interface ConfirmCoursesApiResponse {
  confirmedCount: number;
  courseOfferingIds: string[];
  academicSession: string;
}

export interface ProposeCourseApiPayload {
  programmeId?: string;
  courseCode: string;
  title: string;
  academicLevel: AcademicLevel;
  semester: AcademicSemester;
  academicSession?: string;
  units?: number;
}

export interface ProposeCourseApiResponse {
  courseOfferingId: string;
  canonicalCourseId: string;
  slug: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
  academicSession: string;
  units: number;
  verificationStatus: CourseVerificationStatus;
  wasReused: boolean;
  detectedSignalType: string | null;
}

export interface CourseHistoryEntry {
  id: string;
  academicSession: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: AcademicSemester;
  units: number;
  verificationStatus: CourseVerificationStatus;
  sourceName: string | null;
  recordedAt: string;
}

export interface CourseHistoryApiResponse {
  canonicalCourseId: string;
  courseCode: string;
  title: string;
  items: CourseHistoryEntry[];
}

export type QuizFlagReason = 'wrong_answer' | 'unclear' | 'off_topic' | 'outdated';

export interface PracticeQuizSummaryItem {
  id: string;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  topicId: string | null;
  topicTitle: string | null;
  title: string;
  instructions: string;
  academicSession: string | null;
  questionCount: number;
  attemptCount: number;
  bestPercentage: number | null;
  lastPercentage: number | null;
  inProgressAttemptId: string | null;
  createdAt: string;
}

export interface PracticeQuizQuestionPublic {
  id: string;
  topicId: string | null;
  sortOrder: number;
  questionType: 'mcq' | 'true_false' | 'theory';
  sourceCategory: 'curriculum' | 'lecture_material' | 'past_question';
  prompt: string;
  options: string[];
}

export interface QuizAttemptSummary {
  id: string;
  quizId: string;
  quizTitle: string;
  courseCode: string;
  courseSlug: string;
  status: 'in_progress' | 'submitted';
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  startedAt: string;
  submittedAt: string | null;
}

export interface PracticeQuizDetailApiResponse {
  quiz: PracticeQuizSummaryItem;
  questions: PracticeQuizQuestionPublic[];
  previousAttempts: QuizAttemptSummary[];
}

export interface StartQuizAttemptApiResponse {
  attemptId: string;
  quizId: string;
  status: 'in_progress';
  resumed: boolean;
  totalQuestions: number;
  savedAnswers: Record<string, number>;
  startedAt: string;
}

export interface GradedQuizQuestionReview {
  questionId: string;
  topicId: string | null;
  sortOrder: number;
  questionType: string;
  sourceCategory: string;
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface QuizAttemptDetailApiResponse {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  courseCode: string;
  courseSlug: string;
  status: 'in_progress' | 'submitted';
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  startedAt: string;
  submittedAt: string | null;
  savedAnswers: Record<string, number>;
  review: GradedQuizQuestionReview[] | null;
}

export interface TopicQuizPerformanceItem {
  topicId: string;
  topicTitle: string;
  courseCode: string;
  answeredCount: number;
  correctCount: number;
  accuracyPercent: number;
}

export interface QuizProgressApiResponse {
  totalSubmittedAttempts: number;
  quizzesAttemptedCount: number;
  averagePercentage: number | null;
  recentAttempts: QuizAttemptSummary[];
  topicPerformance: TopicQuizPerformanceItem[];
}

export interface LibraryOverviewSummary {
  bookmarkedTopicCount: number;
  personalNoteCount: number;
  availableMaterialCount: number;
  enrolledCourseCount: number;
}

export interface LibraryOverviewResponse {
  summary: LibraryOverviewSummary;
  offlineStorageConfigured?: boolean;
  bookmarks: LibraryBookmarkItem[];
  notes: LibraryNoteItem[];
  materials: LibraryMaterialItem[];
}

export interface LibraryMaterialAccessResponse {
  materialId: string;
  url: string;
  expiresAt: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}

export interface DeleteLibraryItemResponse {
  id: string;
  removed: boolean;
}

export interface PodAuthorSummary {
  id: string;
  fullName: string;
  firstName: string;
  studyTier: StudyTierApi;
}

export interface PodSharedLinkItem {
  id: string;
  podId: string;
  title: string;
  url: string;
  description: string | null;
  sharedBy: PodAuthorSummary;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PodSharedNoteItem {
  id: string;
  podId: string;
  title: string;
  content: string;
  author: PodAuthorSummary;
  canEdit: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PodSharedMaterialItem {
  id: string;
  podId: string;
  materialId: string;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  semester?: AcademicSemester | null;
  academicSession: string | null;
  mimeType: string;
  fileSizeBytes: number;
  offlineTtlDays: number;
  isOwner?: boolean;
  canView?: boolean;
  canSaveOffline?: boolean;
  canDownloadOriginal?: boolean;
  downloadAvailable: boolean;
  topicId: string | null;
  topicTitle: string | null;
  note: string | null;
  sharedBy: PodAuthorSummary;
  canRemove: boolean;
  createdAt: string;
}

export interface PodAvailableCourseMaterial {
  id: string;
  title: string;
  kind: 'past_question' | 'lecture_note' | 'handout' | 'media';
  semester?: AcademicSemester | null;
  academicSession: string | null;
  fileSizeBytes: number;
  downloadAvailable: boolean;
  alreadyShared: boolean;
}

export interface ListPodMaterialsResponse {
  items: PodSharedMaterialItem[];
  availableCourseMaterials: PodAvailableCourseMaterial[];
}

export interface PodMessageAttachmentItem {
  id: string;
  kind: 'image' | 'voice_note';
  mimeType:
    | 'image/png'
    | 'image/jpeg'
    | 'image/webp'
    | 'audio/webm'
    | 'audio/ogg'
    | 'audio/mp4'
    | 'audio/mpeg'
    | 'audio/wav';
  originalFilename: string;
  fileSizeBytes: number;
  durationSec: number | null;
  width: number | null;
  height: number | null;
  sortOrder: number;
}

export interface UploadedPodMessageMediaResponse extends PodMessageAttachmentItem {
  podId: string;
  createdAt: string;
}

export interface PodMessageReplySummary {
  id: string;
  senderName: string;
  kind?: 'text' | 'voice_note' | 'image';
  attachmentCount?: number;
  bodyPreview: string;
  deleted?: boolean;
  unavailable?: boolean;
}

export interface PodMessageItem {
  id: string;
  podId: string;
  threadId: string;
  kind: 'text' | 'voice_note' | 'image';
  body: string;
  attachments: PodMessageAttachmentItem[];
  sender: PodAuthorSummary;
  isMine: boolean;
  canEdit: boolean;
  canDelete: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  isDeleted: boolean;
  replyTo: PodMessageReplySummary | null;
  createdAt: string;
}

export interface ListPodMessagesResponse {
  threadId: string;
  items: PodMessageItem[];
  hasMoreOlder: boolean;
  hasMoreNewer?: boolean;
  nextBeforeCursor: {
    createdAt: string;
    id: string;
  } | null;
  mediaUploadConfigured?: boolean;
  maxImageSizeBytes?: number;
  maxVoiceSizeBytes?: number;
  maxImagesPerMessage?: number;
  maxVoiceDurationSec?: number;
}

export interface PodSharedFileItem {
  id: string;
  podId: string;
  title: string;
  originalFilename: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'text/plain';
  fileSizeBytes: number;
  description: string | null;
  uploadedBy: PodAuthorSummary;
  isOwner?: boolean;
  canView?: boolean;
  canSaveOffline?: boolean;
  canDownloadOriginal?: boolean;
  canDelete: boolean;
  createdAt: string;
}

export interface ListPodFilesResponse {
  items: PodSharedFileItem[];
  uploadConfigured: boolean;
  maxFileSizeBytes: number;
  allowedExtensions: string[];
}

export interface PodFileAccessResponse {
  fileId: string;
  url: string;
  expiresAt: string;
  filename: string;
  mimeType: string;
  fileSizeBytes: number;
}

export type StudyTimerStatusApi = 'idle' | 'running' | 'paused' | 'completed' | 'abandoned';
export type StudyTimerModeApi = 'countdown' | 'stopwatch';
export type StudySessionModeApi = 'course_timer' | 'open_stopwatch';
export type StudyAnalyticsRangeApi = 'yesterday' | '7d' | '30d' | 'custom';

export interface StudyTimerApiResponse {
  id: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  name: string | null;
  scheduledDateWat?: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
  scheduledStartMinute?: number | null;
  scheduledEndMinute?: number | null;
  timerMode: StudyTimerModeApi;
  allocatedMinutes: number;
  allocatedSeconds: number;
  status: StudyTimerStatusApi;
  loggedSeconds: number;
  accumulatedSeconds: number;
  unloggedElapsedSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  completedSegmentsCount: number;
  startedAt: string | null;
  pausedAt: string | null;
  completedAt: string | null;
  abandonedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ListStudyTimersResponse {
  items: StudyTimerApiResponse[];
  maxTimers: number;
  serverNowIso: string;
}

export interface DeleteStudyTimerResponse {
  deleted: true;
  timerId: string;
}

export interface StudySessionApiResponse {
  id: string;
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  timerId: string | null;
  mode: StudySessionModeApi;
  status: 'completed';
  startedAt: string;
  endedAt: string;
  durationSeconds: number;
  studyDateWat: string;
  createdAt: string;
}

export interface ListStudySessionsResponse {
  items: StudySessionApiResponse[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export interface StudyTierProgressApiResponse {
  currentTier: StudyTierApi;
  accountAgeDays: number;
  newUserGraceDays: number;
  rollingFourWeekQualifyingDays: number;
  nextTier: StudyTierApi | null;
  qualifyingDaysToNextTier: number;
  thresholds: {
    qualifyingMinutesPerDay: number;
    weeklyTargetDays: number;
    silverRolling28dDays: number;
    goldRolling28dDays: number;
    newUserGraceDays: number;
  };
}

export interface LogStudyTimerSegmentResponse {
  timer: StudyTimerApiResponse;
  session: StudySessionApiResponse;
  tier: StudyTierProgressApiResponse;
  duplicate: boolean;
  blockCompleted: boolean;
}

export interface CompleteStudyTimerResponse {
  timer: StudyTimerApiResponse;
  session: StudySessionApiResponse | null;
  tier: StudyTierProgressApiResponse;
  duplicate: boolean;
}

export interface CreateStudySessionPayload {
  mode: StudySessionModeApi;
  courseOfferingId?: string | null;
  startedAt: string;
  endedAt: string;
  idempotencyKey?: string;
}

export interface CreateStudySessionResponse {
  session: StudySessionApiResponse;
  tier: StudyTierProgressApiResponse;
  duplicate: boolean;
}

export interface StudyAnalyticsSeriesPoint {
  key: string;
  label: string;
  seconds: number;
  hours: number;
  sessions: number;
}

export interface StudyCourseBreakdownItem {
  courseOfferingId: string | null;
  courseCode: string;
  courseTitle: string;
  totalSeconds: number;
  hours: number;
  sessionCount: number;
  sharePercent: number;
}

export interface StudyAnalyticsApiResponse {
  range: StudyAnalyticsRangeApi;
  fromDateWat: string;
  toDateWat: string;
  todayDateWat: string;
  timeZone: 'Africa/Lagos';
  overview: {
    totalAllTimeSeconds: number;
    totalAllTimeSessions: number;
    todaySeconds: number;
    todaySessions: number;
    currentWeekSeconds: number;
    currentWeekQualifyingDays: number;
    currentWeekTargetDays: number;
    currentWeekActiveWeekdays: string[];
    last7DaysSeconds: number;
    last30DaysSeconds: number;
  };
  streaks: {
    currentStreakDays: number;
    longestStreakDays: number;
    qualifyingDayThresholdMinutes: number;
  };
  tier: StudyTierProgressApiResponse;
  selectedRange: {
    totalSeconds: number;
    sessionCount: number;
    activeQualifyingDays: number;
    windowDays: number;
    series: StudyAnalyticsSeriesPoint[];
    courseBreakdown: StudyCourseBreakdownItem[];
    mostStudiedCourse: StudyCourseBreakdownItem | null;
    leastStudiedEnrolledCourse: StudyCourseBreakdownItem | null;
  };
  recentSessions: StudySessionApiResponse[];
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
        error: 'Service Unavailable',
        messages: ['Unable to reach the AcadHub server right now. Please refresh or try again shortly.'],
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
      ...(options.auth ? { cache: 'no-store' } : {}),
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

    /** Public contact form. Resend the same requestId on retry so a message is never saved twice. */
    submitContactMessage(payload: {
      requestId: string;
      name: string;
      email: string;
      message: string;
    }): Promise<{ reference: string }> {
      return request<{ reference: string }>('/api/v1/support/contact', { method: 'POST', body: payload });
    },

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
    },

    // --- Library: Bookmarks, Personal Topic Notes & Published Materials ---

    fetchLibraryOverview(signal?: AbortSignal): Promise<LibraryOverviewResponse> {
      return request<LibraryOverviewResponse>('/api/v1/library/overview', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    async fetchAuthenticatedBinary(
      path: string,
      options?: { signal?: AbortSignal; timeoutMs?: number }
    ): Promise<Response> {
      if (!baseUrl) {
        throw new ApiClientError({
          statusCode: 0,
          error: 'Configuration Error',
          messages: ['API base URL is not configured.'],
          isNetworkError: true
        });
      }
      const token = await deps.getAccessToken();
      if (!token) {
        throw new ApiClientError({
          statusCode: 401,
          error: 'Unauthorized',
          messages: ['Your session has expired. Please log in again.']
        });
      }
      const response = await executeFetch(
        `${baseUrl}${path}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: '*/*'
          },
          cache: 'no-store',
          signal: options?.signal
        },
        options?.timeoutMs ?? 60_000
      );
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      return response;
    },

    fetchLibraryMaterialViewResponse(
      materialId: string,
      signal?: AbortSignal
    ): Promise<Response> {
      return this.fetchAuthenticatedBinary(
        `/api/v1/library/materials/${encodeURIComponent(materialId)}/view`,
        { signal, timeoutMs: 60_000 }
      );
    },

    fetchLibraryMaterialOfflineResponse(
      materialId: string,
      signal?: AbortSignal
    ): Promise<Response> {
      return this.fetchAuthenticatedBinary(
        `/api/v1/library/materials/${encodeURIComponent(materialId)}/offline`,
        { signal, timeoutMs: 120_000 }
      );
    },

    async downloadLibraryMaterialOriginal(
      materialId: string,
      fallbackFilename = 'course-material.pdf'
    ): Promise<{ blob: Blob; filename: string }> {
      const response = await this.fetchAuthenticatedBinary(
        `/api/v1/library/materials/${encodeURIComponent(materialId)}/download`,
        { timeoutMs: 120_000 }
      );
      const blob = await response.blob();
      const disp = response.headers.get('content-disposition') ?? '';
      const match = /filename="([^"]+)"/i.exec(disp);
      const filename = match?.[1]?.trim() || fallbackFilename;
      return { blob, filename };
    },

    getLibraryMaterialAccessUrl(
      materialId: string,
      download = true
    ): Promise<LibraryMaterialAccessResponse> {
      return request<LibraryMaterialAccessResponse>(
        `/api/v1/library/materials/${encodeURIComponent(materialId)}/access`,
        {
          method: 'GET',
          auth: true,
          query: { download: download ? '1' : '0' }
        }
      );
    },

    addTopicBookmark(topicId: string): Promise<LibraryBookmarkItem> {
      return request<LibraryBookmarkItem>('/api/v1/library/bookmarks', {
        method: 'POST',
        auth: true,
        body: { topicId }
      });
    },

    removeTopicBookmark(topicId: string): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/library/bookmarks/${encodeURIComponent(topicId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    fetchCourseBank(params?: {
      courseSlug?: string;
      canonicalCourseId?: string;
      topicId?: string;
      kind?: 'past_question' | 'lecture_note' | 'handout' | 'media';
      academicSession?: string;
      semester?: AcademicSemester;
      search?: string;
      limit?: number;
      offset?: number;
      signal?: AbortSignal;
    }): Promise<CourseBankApiResponse> {
      return request<CourseBankApiResponse>('/api/v1/library/bank', {
        method: 'GET',
        auth: true,
        query: {
          courseSlug: params?.courseSlug,
          canonicalCourseId: params?.canonicalCourseId,
          topicId: params?.topicId,
          kind: params?.kind,
          semester: params?.semester,
          academicSession: params?.academicSession,
          search: params?.search,
          limit: params?.limit,
          offset: params?.offset
        },
        signal: params?.signal
      });
    },

    async listTopicNotes(params?: {
      topicId?: string;
      canonicalCourseId?: string;
      courseSlug?: string;
      search?: string;
      unassignedOnly?: boolean;
      signal?: AbortSignal;
    }): Promise<LibraryNoteItem[]> {
      const res = await request<{ items: LibraryNoteItem[] }>('/api/v1/library/notes', {
        method: 'GET',
        auth: true,
        query: {
          topicId: params?.topicId,
          canonicalCourseId: params?.canonicalCourseId,
          courseSlug: params?.courseSlug,
          search: params?.search,
          unassignedOnly: params?.unassignedOnly
        },
        signal: params?.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    createTopicNote(payload: {
      topicId?: string | null;
      canonicalCourseId?: string;
      title: string;
      content: string;
    }): Promise<LibraryNoteItem> {
      return request<LibraryNoteItem>('/api/v1/library/notes', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updateTopicNote(
      noteId: string,
      payload: { topicId?: string | null; title?: string; content?: string }
    ): Promise<LibraryNoteItem> {
      return request<LibraryNoteItem>(`/api/v1/library/notes/${encodeURIComponent(noteId)}`, {
        method: 'PATCH',
        auth: true,
        body: payload
      });
    },

    deleteTopicNote(noteId: string): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/library/notes/${encodeURIComponent(noteId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    // --- Course Pod Workspace: Materials, Links, Notes & Paginated Messaging ---

    fetchPodMaterials(podId: string, signal?: AbortSignal): Promise<ListPodMaterialsResponse> {
      return request<ListPodMaterialsResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/materials`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
    },

    sharePodMaterial(
      podId: string,
      payload: { materialId: string; topicId?: string | null; note?: string | null }
    ): Promise<PodSharedMaterialItem> {
      return request<PodSharedMaterialItem>(
        `/api/v1/pods/${encodeURIComponent(podId)}/materials`,
        {
          method: 'POST',
          auth: true,
          body: payload
        }
      );
    },

    removePodSharedMaterial(
      podId: string,
      sharedMaterialId: string
    ): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/materials/${encodeURIComponent(sharedMaterialId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    async fetchPodLinks(podId: string, signal?: AbortSignal): Promise<PodSharedLinkItem[]> {
      const res = await request<{ items: PodSharedLinkItem[] }>(
        `/api/v1/pods/${encodeURIComponent(podId)}/links`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
      return Array.isArray(res.items) ? res.items : [];
    },

    createPodLink(
      podId: string,
      payload: { title: string; url: string; description?: string | null }
    ): Promise<PodSharedLinkItem> {
      return request<PodSharedLinkItem>(`/api/v1/pods/${encodeURIComponent(podId)}/links`, {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updatePodLink(
      podId: string,
      linkId: string,
      payload: { title?: string; url?: string; description?: string | null }
    ): Promise<PodSharedLinkItem> {
      return request<PodSharedLinkItem>(
        `/api/v1/pods/${encodeURIComponent(podId)}/links/${encodeURIComponent(linkId)}`,
        {
          method: 'PATCH',
          auth: true,
          body: payload
        }
      );
    },

    deletePodLink(podId: string, linkId: string): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/links/${encodeURIComponent(linkId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    async fetchPodNotes(podId: string, signal?: AbortSignal): Promise<PodSharedNoteItem[]> {
      const res = await request<{ items: PodSharedNoteItem[] }>(
        `/api/v1/pods/${encodeURIComponent(podId)}/notes`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
      return Array.isArray(res.items) ? res.items : [];
    },

    createPodNote(
      podId: string,
      payload: { title: string; content: string }
    ): Promise<PodSharedNoteItem> {
      return request<PodSharedNoteItem>(`/api/v1/pods/${encodeURIComponent(podId)}/notes`, {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updatePodNote(
      podId: string,
      noteId: string,
      payload: { title?: string; content?: string }
    ): Promise<PodSharedNoteItem> {
      return request<PodSharedNoteItem>(
        `/api/v1/pods/${encodeURIComponent(podId)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: 'PATCH',
          auth: true,
          body: payload
        }
      );
    },

    deletePodNote(podId: string, noteId: string): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/notes/${encodeURIComponent(noteId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    fetchPodMessages(
      podId: string,
      params?: {
        limit?: number;
        beforeCreatedAt?: string;
        beforeId?: string;
        afterCreatedAt?: string;
        aroundMessageId?: string;
        signal?: AbortSignal;
      }
    ): Promise<ListPodMessagesResponse> {
      return request<ListPodMessagesResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/messages`,
        {
          method: 'GET',
          auth: true,
          query: {
            limit: params?.limit,
            beforeCreatedAt: params?.beforeCreatedAt,
            beforeId: params?.beforeId,
            afterCreatedAt: params?.afterCreatedAt,
            aroundMessageId: params?.aroundMessageId
          },
          signal: params?.signal
        }
      );
    },

    sendPodMessage(
      podId: string,
      payload: {
        body?: string;
        replyToMessageId?: string | null;
        attachmentIds?: string[];
        clientMutationId?: string | null;
      }
    ): Promise<PodMessageItem> {
      return request<PodMessageItem>(`/api/v1/pods/${encodeURIComponent(podId)}/messages`, {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    editPodMessage(
      podId: string,
      messageId: string,
      payload: { body: string }
    ): Promise<PodMessageItem> {
      return request<PodMessageItem>(
        `/api/v1/pods/${encodeURIComponent(podId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'PATCH',
          auth: true,
          body: payload
        }
      );
    },

    deletePodMessage(podId: string, messageId: string): Promise<PodMessageItem> {
      return request<PodMessageItem>(
        `/api/v1/pods/${encodeURIComponent(podId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    async uploadPodMessageMedia(
      podId: string,
      payload: {
        file: Blob;
        filename: string;
        mediaKind: 'image' | 'voice_note';
        durationSec?: number | null;
        width?: number | null;
        height?: number | null;
        onProgress?: (percent: number) => void;
      }
    ): Promise<UploadedPodMessageMediaResponse> {
      if (!baseUrl) {
        throw new ApiClientError({
          statusCode: 0,
          error: 'Configuration Error',
          messages: ['API base URL is not configured.'],
          isNetworkError: true
        });
      }
      const token = await deps.getAccessToken();
      if (!token) {
        throw new ApiClientError({
          statusCode: 401,
          error: 'Unauthorized',
          messages: ['Your session has expired. Please log in again.']
        });
      }

      const url = `${baseUrl}/api/v1/pods/${encodeURIComponent(podId)}/messages/media`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/octet-stream',
        'X-AcadHub-Media-Kind': payload.mediaKind,
        'X-AcadHub-Filename': encodeURIComponent(payload.filename)
      };
      if (typeof payload.durationSec === 'number' && Number.isFinite(payload.durationSec)) {
        headers['X-AcadHub-Duration-Sec'] = String(Math.max(1, Math.round(payload.durationSec)));
      }
      if (typeof payload.width === 'number' && Number.isFinite(payload.width) && payload.width > 0) {
        headers['X-AcadHub-Width'] = String(Math.round(payload.width));
      }
      if (typeof payload.height === 'number' && Number.isFinite(payload.height) && payload.height > 0) {
        headers['X-AcadHub-Height'] = String(Math.round(payload.height));
      }

      if (typeof XMLHttpRequest !== 'undefined') {
        return new Promise<UploadedPodMessageMediaResponse>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', url, true);
          for (const [k, v] of Object.entries(headers)) {
            xhr.setRequestHeader(k, v);
          }

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              payload.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
            }
          };

          xhr.onerror = () => {
            reject(
              new ApiClientError({
                statusCode: 0,
                error: 'Network Error',
                messages: ['Upload interrupted. Check your connection and try again.'],
                isNetworkError: true
              })
            );
          };

          xhr.ontimeout = () => {
            reject(
              new ApiClientError({
                statusCode: 504,
                error: 'Timeout',
                messages: ['Upload timed out. Please try again.'],
                isNetworkError: true
              })
            );
          };

          xhr.onload = () => {
            let parsed: unknown = null;
            try {
              parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
            } catch {
              parsed = null;
            }
            if (xhr.status >= 200 && xhr.status < 300) {
              payload.onProgress?.(100);
              resolve(parsed as UploadedPodMessageMediaResponse);
            } else {
              const body = parsed as { error?: unknown; message?: unknown } | null;
              const errorLabel =
                typeof body?.error === 'string' && body.error
                  ? body.error
                  : xhr.statusText || (xhr.status >= 500 ? 'Server Error' : 'Request Error');
              const messages = Array.isArray(body?.message)
                ? body.message.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
                : typeof body?.message === 'string' && body.message.trim().length > 0
                  ? [body.message.trim()]
                  : [`Request failed with status ${xhr.status}.`];
              reject(
                new ApiClientError({
                  statusCode: xhr.status || 500,
                  error: errorLabel,
                  messages: messages.length > 0 ? messages : [errorLabel]
                })
              );
            }
          };

          xhr.timeout = 120_000;
          xhr.send(payload.file);
        });
      }

      const response = await executeFetch(
        url,
        {
          method: 'POST',
          headers,
          body: payload.file
        },
        120_000
      );
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      const parsed = await response.json();
      payload.onProgress?.(100);
      return parsed as UploadedPodMessageMediaResponse;
    },

    discardPodMessageMedia(
      podId: string,
      attachmentId: string
    ): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/messages/media/${encodeURIComponent(attachmentId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    fetchPodMessageMediaResponse(
      podId: string,
      attachmentId: string,
      signal?: AbortSignal
    ): Promise<Response> {
      return this.fetchAuthenticatedBinary(
        `/api/v1/pods/${encodeURIComponent(podId)}/messages/media/${encodeURIComponent(attachmentId)}/stream`,
        { signal, timeoutMs: 60_000 }
      );
    },

    fetchPodFiles(podId: string, signal?: AbortSignal): Promise<ListPodFilesResponse> {
      return request<ListPodFilesResponse>(`/api/v1/pods/${encodeURIComponent(podId)}/files`, {
        method: 'GET',
        auth: true,
        signal
      });
    },

    async uploadPodFile(
      podId: string,
      payload: {
        file: File;
        title?: string;
        description?: string;
        onProgress?: (percent: number) => void;
      }
    ): Promise<PodSharedFileItem> {
      if (!baseUrl) {
        throw new ApiClientError({
          statusCode: 0,
          error: 'Configuration Error',
          messages: ['API base URL is not configured.'],
          isNetworkError: true
        });
      }
      const token = await deps.getAccessToken();
      if (!token) {
        throw new ApiClientError({
          statusCode: 401,
          error: 'Unauthorized',
          messages: ['Your session has expired. Please log in again.']
        });
      }

      const url = `${baseUrl}/api/v1/pods/${encodeURIComponent(podId)}/files`;
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'Content-Type': 'application/octet-stream',
        'X-AcadHub-Filename': encodeURIComponent(payload.file.name)
      };
      if (payload.title?.trim()) {
        headers['X-AcadHub-Title'] = encodeURIComponent(payload.title.trim());
      }
      if (payload.description?.trim()) {
        headers['X-AcadHub-Description'] = encodeURIComponent(payload.description.trim());
      }

      if (typeof XMLHttpRequest !== 'undefined') {
        return new Promise<PodSharedFileItem>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('POST', url, true);
          for (const [k, v] of Object.entries(headers)) {
            xhr.setRequestHeader(k, v);
          }

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable && event.total > 0) {
              payload.onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
            }
          };

          xhr.onerror = () => {
            reject(
              new ApiClientError({
                statusCode: 0,
                error: 'Network Error',
                messages: ['Upload interrupted. Check your connection and try again.'],
                isNetworkError: true
              })
            );
          };

          xhr.ontimeout = () => {
            reject(
              new ApiClientError({
                statusCode: 504,
                error: 'Timeout',
                messages: ['Upload timed out. Please try again.'],
                isNetworkError: true
              })
            );
          };

          xhr.onload = () => {
            let parsed: unknown = null;
            try {
              parsed = xhr.responseText ? JSON.parse(xhr.responseText) : null;
            } catch {
              parsed = null;
            }
            if (xhr.status >= 200 && xhr.status < 300) {
              payload.onProgress?.(100);
              resolve(parsed as PodSharedFileItem);
            } else {
              const body = parsed as { error?: unknown; message?: unknown } | null;
              const errorLabel =
                typeof body?.error === 'string' && body.error
                  ? body.error
                  : xhr.statusText || (xhr.status >= 500 ? 'Server Error' : 'Request Error');
              const messages = Array.isArray(body?.message)
                ? body.message.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
                : typeof body?.message === 'string' && body.message.trim().length > 0
                  ? [body.message.trim()]
                  : [`Request failed with status ${xhr.status}.`];
              reject(
                new ApiClientError({
                  statusCode: xhr.status || 500,
                  error: errorLabel,
                  messages: messages.length > 0 ? messages : [errorLabel]
                })
              );
            }
          };

          xhr.timeout = 120_000;
          xhr.send(payload.file);
        });
      }

      // Node/test fallback using fetchImpl
      const response = await executeFetch(
        url,
        {
          method: 'POST',
          headers,
          body: payload.file
        },
        120_000
      );
      if (!response.ok) {
        throw await parseErrorResponse(response);
      }
      const parsed = await response.json();
      payload.onProgress?.(100);
      return parsed as PodSharedFileItem;
    },

    fetchPodFileViewResponse(
      podId: string,
      fileId: string,
      signal?: AbortSignal
    ): Promise<Response> {
      return this.fetchAuthenticatedBinary(
        `/api/v1/pods/${encodeURIComponent(podId)}/files/${encodeURIComponent(fileId)}/view`,
        { signal, timeoutMs: 60_000 }
      );
    },

    fetchPodFileOfflineResponse(
      podId: string,
      fileId: string,
      signal?: AbortSignal
    ): Promise<Response> {
      return this.fetchAuthenticatedBinary(
        `/api/v1/pods/${encodeURIComponent(podId)}/files/${encodeURIComponent(fileId)}/offline`,
        { signal, timeoutMs: 120_000 }
      );
    },

    async downloadPodFileOriginal(
      podId: string,
      fileId: string,
      fallbackFilename = 'pod-file'
    ): Promise<{ blob: Blob; filename: string }> {
      const response = await this.fetchAuthenticatedBinary(
        `/api/v1/pods/${encodeURIComponent(podId)}/files/${encodeURIComponent(fileId)}/download`,
        { timeoutMs: 120_000 }
      );
      const blob = await response.blob();
      const disp = response.headers.get('content-disposition') ?? '';
      const match = /filename="([^"]+)"/i.exec(disp);
      const filename = match?.[1]?.trim() || fallbackFilename;
      return { blob, filename };
    },

    getPodFileAccessUrl(
      podId: string,
      fileId: string,
      download = true
    ): Promise<PodFileAccessResponse> {
      return request<PodFileAccessResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/files/${encodeURIComponent(fileId)}/access`,
        {
          method: 'GET',
          auth: true,
          query: { download: download ? '1' : '0' }
        }
      );
    },

    deletePodFile(podId: string, fileId: string): Promise<DeleteLibraryItemResponse> {
      return request<DeleteLibraryItemResponse>(
        `/api/v1/pods/${encodeURIComponent(podId)}/files/${encodeURIComponent(fileId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    // --- Study Timers, Sessions & Analytics (Module 2) ---

    fetchStudyTimers(signal?: AbortSignal): Promise<ListStudyTimersResponse> {
      return request<ListStudyTimersResponse>('/api/v1/study/timers', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    createStudyTimer(payload: {
      courseOfferingId: string;
      name?: string;
      scheduledDateWat?: string;
      scheduledStartTime?: string;
      scheduledEndTime?: string;
      timerMode?: StudyTimerModeApi;
      allocatedMinutes?: number;
    }): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>('/api/v1/study/timers', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    updateStudyTimer(
      timerId: string,
      payload: {
        name?: string | null;
        scheduledDateWat?: string | null;
        scheduledStartTime?: string | null;
        scheduledEndTime?: string | null;
        timerMode?: StudyTimerModeApi;
        allocatedMinutes?: number;
      }
    ): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}`,
        {
          method: 'PATCH',
          auth: true,
          body: payload
        }
      );
    },

    startStudyTimer(timerId: string): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/start`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    pauseStudyTimer(timerId: string): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/pause`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    resumeStudyTimer(timerId: string): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/resume`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    resetStudyTimer(timerId: string): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/reset`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    abandonStudyTimer(timerId: string): Promise<StudyTimerApiResponse> {
      return request<StudyTimerApiResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/abandon`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    logStudyTimerSegment(
      timerId: string,
      idempotencyKey?: string
    ): Promise<LogStudyTimerSegmentResponse> {
      return request<LogStudyTimerSegmentResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/segments`,
        {
          method: 'POST',
          auth: true,
          body: idempotencyKey ? { idempotencyKey } : {}
        }
      );
    },

    completeStudyTimer(
      timerId: string,
      idempotencyKey?: string
    ): Promise<CompleteStudyTimerResponse> {
      return request<CompleteStudyTimerResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}/complete`,
        {
          method: 'POST',
          auth: true,
          body: idempotencyKey ? { idempotencyKey } : {}
        }
      );
    },

    deleteStudyTimer(timerId: string): Promise<DeleteStudyTimerResponse> {
      return request<DeleteStudyTimerResponse>(
        `/api/v1/study/timers/${encodeURIComponent(timerId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    fetchStudySessions(
      query?: { limit?: number; offset?: number; courseCode?: string },
      signal?: AbortSignal
    ): Promise<ListStudySessionsResponse> {
      return request<ListStudySessionsResponse>('/api/v1/study/sessions', {
        method: 'GET',
        auth: true,
        query: {
          limit: query?.limit,
          offset: query?.offset,
          courseCode: query?.courseCode
        },
        signal
      });
    },

    createStudySession(payload: CreateStudySessionPayload): Promise<CreateStudySessionResponse> {
      return request<CreateStudySessionResponse>('/api/v1/study/sessions', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    fetchStudyAnalytics(
      query: { range?: StudyAnalyticsRangeApi; from?: string; to?: string } = {},
      signal?: AbortSignal
    ): Promise<StudyAnalyticsApiResponse> {
      return request<StudyAnalyticsApiResponse>('/api/v1/study/analytics', {
        method: 'GET',
        auth: true,
        query: {
          range: query.range ?? '7d',
          from: query.from,
          to: query.to
        },
        signal
      });
    },

    // --- Module 5: 1-to-1 Study Partner Matching & Partner DMs ---

    fetchMatchingSuggestions(
      query: {
        scope?: MatchingScope;
        courseCode?: string;
        studyStyle?: StudyStyle;
        limit?: number;
        offset?: number;
        signal?: AbortSignal;
      } = {}
    ): Promise<PartnerSuggestionsApiResponse> {
      return request<PartnerSuggestionsApiResponse>('/api/v1/matching/suggestions', {
        method: 'GET',
        auth: true,
        query: {
          scope: query.scope,
          courseCode: query.courseCode,
          studyStyle: query.studyStyle,
          limit: query.limit,
          offset: query.offset
        },
        signal: query.signal
      });
    },

    fetchMatchingPreferences(signal?: AbortSignal): Promise<MatchingPreferencesApiResponse> {
      return request<MatchingPreferencesApiResponse>('/api/v1/matching/preferences', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    updateMatchingPreferences(
      payload: UpdateMatchingPreferencesApiPayload
    ): Promise<MatchingPreferencesApiResponse> {
      return request<MatchingPreferencesApiResponse>('/api/v1/matching/preferences', {
        method: 'PATCH',
        auth: true,
        body: payload
      });
    },

    fetchPartnerRequests(signal?: AbortSignal): Promise<PartnerRequestsOverviewApiResponse> {
      return request<PartnerRequestsOverviewApiResponse>('/api/v1/matching/requests', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    createPartnerRequest(payload: {
      recipientId: string;
      courseOfferingId?: string | null;
      introNote?: string | null;
    }): Promise<PartnerRequestItem> {
      return request<PartnerRequestItem>('/api/v1/matching/requests', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    acceptPartnerRequest(requestId: string): Promise<AcceptPartnerRequestApiResponse> {
      return request<AcceptPartnerRequestApiResponse>(
        `/api/v1/matching/requests/${encodeURIComponent(requestId)}/accept`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    declinePartnerRequest(requestId: string): Promise<{ requestId: string; status: 'declined' }> {
      return request<{ requestId: string; status: 'declined' }>(
        `/api/v1/matching/requests/${encodeURIComponent(requestId)}/decline`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    cancelPartnerRequest(requestId: string): Promise<{ requestId: string; status: 'cancelled' }> {
      return request<{ requestId: string; status: 'cancelled' }>(
        `/api/v1/matching/requests/${encodeURIComponent(requestId)}/cancel`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    removeStudyPartner(requestId: string): Promise<{ requestId: string; status: 'unmatched' }> {
      return request<{ requestId: string; status: 'unmatched' }>(
        `/api/v1/matching/partners/${encodeURIComponent(requestId)}/remove`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    async fetchBlockedUsers(signal?: AbortSignal): Promise<BlockedUserItem[]> {
      const res = await request<{ items: BlockedUserItem[] }>('/api/v1/matching/blocks', {
        method: 'GET',
        auth: true,
        signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    blockPartnerUser(
      blockedUserId: string
    ): Promise<{ blockedUserId: string; revokedRequests: number }> {
      return request<{ blockedUserId: string; revokedRequests: number }>(
        '/api/v1/matching/blocks',
        {
          method: 'POST',
          auth: true,
          body: { blockedUserId }
        }
      );
    },

    unblockPartnerUser(
      blockedUserId: string
    ): Promise<{ blockedUserId: string; unblocked: boolean }> {
      return request<{ blockedUserId: string; unblocked: boolean }>(
        `/api/v1/matching/blocks/${encodeURIComponent(blockedUserId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    async fetchPartnerThreads(signal?: AbortSignal): Promise<PartnerDmThreadSummary[]> {
      const res = await request<{ items: PartnerDmThreadSummary[] }>('/api/v1/matching/threads', {
        method: 'GET',
        auth: true,
        signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    fetchPartnerDmMessages(
      threadId: string,
      params?: {
        limit?: number;
        beforeCreatedAt?: string;
        beforeId?: string;
        afterCreatedAt?: string;
        afterId?: string;
        aroundMessageId?: string;
        signal?: AbortSignal;
      }
    ): Promise<PartnerDmMessagesPageResponse> {
      return request<PartnerDmMessagesPageResponse>(
        `/api/v1/matching/threads/${encodeURIComponent(threadId)}/messages`,
        {
          method: 'GET',
          auth: true,
          query: {
            limit: params?.limit,
            beforeCreatedAt: params?.beforeCreatedAt,
            beforeId: params?.beforeId,
            afterCreatedAt: params?.afterCreatedAt,
            afterId: params?.afterId,
            aroundMessageId: params?.aroundMessageId
          },
          signal: params?.signal
        }
      );
    },

    sendPartnerDmMessage(
      threadId: string,
      payload: {
        body: string;
        replyToMessageId?: string | null;
        clientMutationId?: string;
      }
    ): Promise<PartnerDmMessageItem> {
      return request<PartnerDmMessageItem>(
        `/api/v1/matching/threads/${encodeURIComponent(threadId)}/messages`,
        {
          method: 'POST',
          auth: true,
          body: payload
        }
      );
    },

    editPartnerDmMessage(
      threadId: string,
      messageId: string,
      payload: { body: string }
    ): Promise<PartnerDmMessageItem> {
      return request<PartnerDmMessageItem>(
        `/api/v1/matching/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'PATCH',
          auth: true,
          body: payload
        }
      );
    },

    deletePartnerDmMessage(threadId: string, messageId: string): Promise<PartnerDmMessageItem> {
      return request<PartnerDmMessageItem>(
        `/api/v1/matching/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}`,
        {
          method: 'DELETE',
          auth: true
        }
      );
    },

    // --- Module 6: Adaptive Academic Catalogue & Semester Course Suggestions ---

    fetchCourseSuggestions(params?: {
      programmeId?: string;
      academicLevel?: AcademicLevel;
      semester?: AcademicSemester;
      academicSession?: string;
      signal?: AbortSignal;
    }): Promise<CourseSuggestionsApiResponse> {
      return request<CourseSuggestionsApiResponse>('/api/v1/courses/suggestions', {
        method: 'GET',
        auth: true,
        query: {
          programmeId: params?.programmeId,
          academicLevel: params?.academicLevel,
          semester: params?.semester,
          academicSession: params?.academicSession
        },
        signal: params?.signal
      });
    },

    confirmCourses(payload: {
      courseOfferingIds: string[];
      academicSession?: string;
    }): Promise<ConfirmCoursesApiResponse> {
      return request<ConfirmCoursesApiResponse>('/api/v1/courses/confirm', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    proposeCourse(payload: ProposeCourseApiPayload): Promise<ProposeCourseApiResponse> {
      return request<ProposeCourseApiResponse>('/api/v1/courses/proposals', {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    flagCourseIssue(
      courseOfferingId: string,
      payload: { signalType: CourseFlagSignalType; note: string }
    ): Promise<{
      signalId: string;
      courseOfferingId: string;
      signalType: CourseFlagSignalType;
      createdAt: string;
    }> {
      return request<{
        signalId: string;
        courseOfferingId: string;
        signalType: CourseFlagSignalType;
        createdAt: string;
      }>(`/api/v1/courses/${encodeURIComponent(courseOfferingId)}/flag`, {
        method: 'POST',
        auth: true,
        body: payload
      });
    },

    fetchCourseHistory(slug: string, signal?: AbortSignal): Promise<CourseHistoryApiResponse> {
      return request<CourseHistoryApiResponse>(
        `/api/v1/courses/${encodeURIComponent(slug)}/history`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
    },

    // --- Module 6: Practice Quizzes ---

    async fetchQuizzes(params?: {
      courseSlug?: string;
      canonicalCourseId?: string;
      topicId?: string;
      signal?: AbortSignal;
    }): Promise<PracticeQuizSummaryItem[]> {
      const res = await request<{ items: PracticeQuizSummaryItem[] }>('/api/v1/quizzes', {
        method: 'GET',
        auth: true,
        query: {
          courseSlug: params?.courseSlug,
          canonicalCourseId: params?.canonicalCourseId,
          topicId: params?.topicId
        },
        signal: params?.signal
      });
      return Array.isArray(res.items) ? res.items : [];
    },

    fetchQuizDetail(quizId: string, signal?: AbortSignal): Promise<PracticeQuizDetailApiResponse> {
      return request<PracticeQuizDetailApiResponse>(
        `/api/v1/quizzes/${encodeURIComponent(quizId)}`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
    },

    startOrResumeQuizAttempt(quizId: string): Promise<StartQuizAttemptApiResponse> {
      return request<StartQuizAttemptApiResponse>(
        `/api/v1/quizzes/${encodeURIComponent(quizId)}/attempts`,
        {
          method: 'POST',
          auth: true
        }
      );
    },

    fetchQuizAttempt(attemptId: string, signal?: AbortSignal): Promise<QuizAttemptDetailApiResponse> {
      return request<QuizAttemptDetailApiResponse>(
        `/api/v1/quizzes/attempts/${encodeURIComponent(attemptId)}`,
        {
          method: 'GET',
          auth: true,
          signal
        }
      );
    },

    saveQuizAttemptAnswers(
      attemptId: string,
      answers: Array<{ questionId: string; selectedIndex: number }>
    ): Promise<{ attemptId: string; savedCount: number }> {
      return request<{ attemptId: string; savedCount: number }>(
        `/api/v1/quizzes/attempts/${encodeURIComponent(attemptId)}/answers`,
        {
          method: 'PUT',
          auth: true,
          body: { answers }
        }
      );
    },

    submitQuizAttempt(
      attemptId: string,
      payload?: {
        answers?: Array<{ questionId: string; selectedIndex: number }>;
        clientSubmissionId?: string;
      }
    ): Promise<QuizAttemptDetailApiResponse> {
      return request<QuizAttemptDetailApiResponse>(
        `/api/v1/quizzes/attempts/${encodeURIComponent(attemptId)}/submit`,
        {
          method: 'POST',
          auth: true,
          body: payload ?? {}
        }
      );
    },

    fetchQuizProgress(signal?: AbortSignal): Promise<QuizProgressApiResponse> {
      return request<QuizProgressApiResponse>('/api/v1/quizzes/progress', {
        method: 'GET',
        auth: true,
        signal
      });
    },

    flagQuizQuestion(
      questionId: string,
      reason: QuizFlagReason
    ): Promise<{ questionId: string; flagged: boolean }> {
      return request<{ questionId: string; flagged: boolean }>(
        `/api/v1/quizzes/questions/${encodeURIComponent(questionId)}/flags`,
        {
          method: 'POST',
          auth: true,
          body: { reason }
        }
      );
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
