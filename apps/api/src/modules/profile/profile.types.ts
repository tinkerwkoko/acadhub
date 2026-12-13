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
  programmeType: 'full_time' | 'part_time';
}

export interface StudentProfileResponse {
  id: string;
  fullName: string;
  firstName: string | null;
  role: 'student' | 'course_rep' | 'owner';
  academicLevel: string | null;
  activeSemester: 'first' | 'second' | null;
  studyStyle: 'quiet' | 'discussion' | 'mixed' | null;
  preferredSlot: string | null;
  optInMatching: boolean;
  contactHandle: string | null;
  studyTier: 'New' | 'Bronze' | 'Silver' | 'Gold';
  onboardingCompletedSteps: number;
  onboardingTotalSteps: number;
  ndpaAnalyticsConsent: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  institution: StudentInstitutionSummary | null;
  department: StudentDepartmentSummary | null;
  programme: StudentProgrammeSummary | null;
  createdAt: string;
  updatedAt: string;
}
