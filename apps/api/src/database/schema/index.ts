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
  programmeTypeEnum,
  studyStyleEnum,
  studyTierEnum,
  userRoleEnum
} from './enums';
import { coursePodMembers, coursePods } from './pods';
import { profiles } from './profiles';

export {
  academicSemesterEnum,
  canonicalCourses,
  courseOfferings,
  coursePodMembers,
  coursePods,
  courseTopics,
  departments,
  examTimetableEntries,
  institutions,
  profiles,
  programmes,
  programmeTypeEnum,
  studentCourses,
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
  profiles,
  studentCourses,
  studentTopicProgress,
  examTimetableEntries,
  coursePods,
  coursePodMembers
};

export type DatabaseSchema = typeof databaseSchema;
