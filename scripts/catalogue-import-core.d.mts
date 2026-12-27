export declare const PRD_MOST_STUDENTS_CONFIRMATION_THRESHOLD: number;

export interface ParsedCatalogueRecord {
  line: number;
  institutionSlug: string;
  institutionName: string;
  institutionShortName: string;
  faculty: string | null;
  departmentSlug: string;
  departmentName: string;
  programmeSlug: string;
  programmeName: string;
  programmeType: 'full_time' | 'part_time';
  academicLevel: '100L' | '200L' | '300L' | '400L' | '500L';
  semester: 'first' | 'second';
  academicSession: string;
  canonicalCode: string;
  courseCode: string;
  title: string;
  units: number;
  verificationStatus: 'official' | 'curated' | 'student_proposed';
  sourceName: string | null;
  lastVerifiedAt: string | null;
}

export interface ExistingOfferingSnapshot {
  id: string;
  canonicalCourseId: string;
  courseCode: string;
  title: string;
  academicLevel: string;
  semester: 'first' | 'second';
  academicSession: string;
  units: number;
  verificationStatus: 'official' | 'curated' | 'student_proposed';
}

export interface ReconciliationSignal {
  signalType: string;
  relatedOfferingId: string;
  reason: string;
}

export interface ReconciliationPlan {
  action:
    | 'skip_protected_official'
    | 'reconcile_proposal'
    | 'skip_duplicate'
    | 'update_same_session'
    | 'insert_new_session_offering'
    | 'insert_new_offering';
  targetOfferingId?: string;
  canonicalCourseId?: string;
  preserveHistoricalOfferingId?: string | null;
  linkedCanonicalCourseId?: string | null;
  signals: ReconciliationSignal[];
}

export declare function normalizeCourseCode(code: string): string;
export declare function normalizeTitleForCompare(title: string): string;
export declare function slugifyCourseCode(code: string, sessionSuffix?: string): string;
export declare function parseCatalogueCsv(csvText: string): {
  headers: string[];
  records: Array<Record<string, string | number>>;
};
export declare function validateCatalogueRecords(
  rawRecords: Array<Record<string, unknown>>
): {
  valid: ParsedCatalogueRecord[];
  errors: Array<{ line: number; courseCode: string; errors: string[] }>;
  duplicates: Array<{
    line: number;
    courseCode: string;
    programmeSlug: string;
    academicSession: string;
    semester: string;
  }>;
};
export declare function planOfferingReconciliation(
  incoming: ParsedCatalogueRecord,
  existingProgrammeOfferings: ExistingOfferingSnapshot[]
): ReconciliationPlan;
