import {
  canonicalCourses,
  courseOfferings,
  courseTopics,
  departments,
  institutions,
  programmes,
  studentCourses
} from './academic';
import {
  academicSemesterEnum,
  programmeTypeEnum,
  studyStyleEnum,
  studyTierEnum,
  userRoleEnum
} from './enums';
import { profiles } from './profiles';

export {
  academicSemesterEnum,
  canonicalCourses,
  courseOfferings,
  courseTopics,
  departments,
  institutions,
  profiles,
  programmes,
  programmeTypeEnum,
  studentCourses,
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
  studentCourses
};

export type DatabaseSchema = typeof databaseSchema;
