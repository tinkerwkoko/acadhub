import {
  canonicalCourses,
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
import { courseTimers, studySessions } from './study';

export {
  academicSemesterEnum,
  canonicalCourses,
  chatMessageAttachments,
  chatMessages,
  chatThreads,
  courseMaterials,
  courseOfferings,
  coursePodMembers,
  coursePods,
  courseTimers,
  courseTopics,
  departments,
  examTimetableEntries,
  institutions,
  materialKindEnum,
  partnerMatchRequests,
  podSharedFiles,
  podSharedLinks,
  podSharedMaterials,
  podSharedNotes,
  profiles,
  programmes,
  programmeTypeEnum,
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
  courseTimers,
  studySessions
};

export type DatabaseSchema = typeof databaseSchema;
