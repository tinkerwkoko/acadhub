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
import {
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

export {
  academicSemesterEnum,
  canonicalCourses,
  chatMessages,
  chatThreads,
  courseMaterials,
  courseOfferings,
  coursePodMembers,
  coursePods,
  courseTopics,
  departments,
  examTimetableEntries,
  institutions,
  materialKindEnum,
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
  studyStyleEnum,
  studyTierEnum,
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
  chatThreads,
  chatMessages,
  podSharedFiles,
  podSharedLinks,
  podSharedNotes,
  podSharedMaterials
};

export type DatabaseSchema = typeof databaseSchema;
