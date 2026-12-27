import {
  analyticsEvents,
  canonicalCourses,
  courseChangeSignals,
  courseOfferingConfirmations,
  courseOfferingHistory,
  courseOfferings,
  courseTopics,
  departments,
  examTimetableEntries,
  institutions,
  programmes,
  studentCourses,
  studentTopicProgress
} from './academic';
import {
  adminRoleAssignments,
  analyticsDailyRollups,
  auditLogs,
  operationalTelemetryEvents
} from './admin';
import {
  academicSemesterEnum,
  materialKindEnum,
  programmeTypeEnum,
  studyStyleEnum,
  studyTierEnum,
  userRoleEnum
} from './enums';
import { courseMaterials, studentTopicBookmarks, studentTopicNotes } from './library';
import { partnerMatchRequests, userBlocks } from './matching';
import {
  chatMessageAttachments,
  chatMessages,
  chatThreads,
  coursePodMembers,
  coursePods,
  podSharedFiles,
  podSharedLinks,
  podSharedMaterials,
  podSharedNotes
} from './pods';
import { profiles } from './profiles';
import {
  practiceQuizzes,
  quizAttemptAnswers,
  quizAttempts,
  quizQuestionFlags,
  sharedQuizQuestions
} from './quizzes';
import { courseTimers, studySessions } from './study';

export {
  academicSemesterEnum,
  adminRoleAssignments,
  analyticsDailyRollups,
  analyticsEvents,
  auditLogs,
  canonicalCourses,
  chatMessageAttachments,
  chatMessages,
  chatThreads,
  courseChangeSignals,
  courseMaterials,
  courseOfferingConfirmations,
  courseOfferingHistory,
  courseOfferings,
  coursePodMembers,
  coursePods,
  courseTimers,
  courseTopics,
  departments,
  examTimetableEntries,
  institutions,
  materialKindEnum,
  operationalTelemetryEvents,
  partnerMatchRequests,
  podSharedFiles,
  podSharedLinks,
  podSharedMaterials,
  podSharedNotes,
  practiceQuizzes,
  profiles,
  programmes,
  programmeTypeEnum,
  quizAttemptAnswers,
  quizAttempts,
  quizQuestionFlags,
  sharedQuizQuestions,
  studentCourses,
  studentTopicBookmarks,
  studentTopicNotes,
  studentTopicProgress,
  studySessions,
  studyStyleEnum,
  studyTierEnum,
  userBlocks,
  userRoleEnum
};

export const databaseSchema = {
  institutions,
  departments,
  programmes,
  canonicalCourses,
  courseOfferings,
  courseOfferingHistory,
  courseOfferingConfirmations,
  courseChangeSignals,
  analyticsEvents,
  analyticsDailyRollups,
  adminRoleAssignments,
  auditLogs,
  operationalTelemetryEvents,
  courseTopics,
  courseMaterials,
  profiles,
  studentCourses,
  studentTopicProgress,
  studentTopicBookmarks,
  studentTopicNotes,
  examTimetableEntries,
  coursePods,
  coursePodMembers,
  partnerMatchRequests,
  userBlocks,
  chatThreads,
  chatMessages,
  chatMessageAttachments,
  podSharedFiles,
  podSharedLinks,
  podSharedNotes,
  podSharedMaterials,
  practiceQuizzes,
  sharedQuizQuestions,
  quizQuestionFlags,
  quizAttempts,
  quizAttemptAnswers,
  courseTimers,
  studySessions
};

export type DatabaseSchema = typeof databaseSchema;
