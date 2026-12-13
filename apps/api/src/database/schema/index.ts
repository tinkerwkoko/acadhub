import { departments, institutions, programmes } from './academic';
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
  departments,
  institutions,
  profiles,
  programmes,
  programmeTypeEnum,
  studyStyleEnum,
  studyTierEnum,
  userRoleEnum
};

export const databaseSchema = {
  institutions,
  departments,
  programmes,
  profiles
};

export type DatabaseSchema = typeof databaseSchema;
