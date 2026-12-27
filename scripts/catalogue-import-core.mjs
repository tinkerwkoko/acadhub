/**
 * Pure Academic Catalogue CSV parser, record validator, curriculum change detector,
 * and official reconciliation planner.
 *
 * Designed for controlled maintenance imports without accidental overwrites,
 * preserving canonical course identities and historical session offerings.
 */

const VALID_LEVELS = new Set(['100L', '200L', '300L', '400L', '500L']);
const VALID_SEMESTERS = new Set(['first', 'second']);
const VALID_PROGRAMME_TYPES = new Set(['full_time', 'part_time']);
const VALID_VERIFICATION_STATUSES = new Set(['official', 'curated', 'student_proposed']);
const SESSION_REGEX = /^[0-9]{4}\/[0-9]{4}$/;

export const PRD_MOST_STUDENTS_CONFIRMATION_THRESHOLD = 5;

export function normalizeCourseCode(code) {
  return String(code ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

export function normalizeTitleForCompare(title) {
  return String(title ?? '')
    .trim()
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugifyCourseCode(code, sessionSuffix = '') {
  const base = String(code ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!sessionSuffix) return base;
  return `${base}-${sessionSuffix.replace(/\//g, '-')}`;
}

/**
 * RFC 4180-compatible CSV parser (supports quoted commas and escaped quotes).
 */
export function parseCatalogueCsv(csvText) {
  const rows = [];
  let current = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      current.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      current.push(field.trim());
      if (current.some((cell) => cell.length > 0)) rows.push(current);
      current = [];
      field = '';
      i += 1;
    } else if (ch === '\n') {
      current.push(field.trim());
      if (current.some((cell) => cell.length > 0)) rows.push(current);
      current = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || current.length > 0) {
    current.push(field.trim());
    if (current.some((cell) => cell.length > 0)) rows.push(current);
  }

  if (rows.length < 2) {
    return { headers: rows[0] ?? [], records: [] };
  }

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const records = rows.slice(1).map((cols, idx) => {
    const obj = { __line: idx + 2 };
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cols[c] ?? '';
    }
    return obj;
  });

  return { headers, records };
}

/**
 * Validates raw CSV/JSON records, removes intra-batch duplicates, and reports exact line errors.
 */
export function validateCatalogueRecords(rawRecords) {
  const valid = [];
  const errors = [];
  const duplicates = [];
  const seenKeys = new Set();

  for (let i = 0; i < rawRecords.length; i++) {
    const raw = rawRecords[i] ?? {};
    const line = raw.__line ?? i + 2;
    const rowErrors = [];

    const institutionSlug = String(raw.institution_slug ?? '').trim().toLowerCase();
    const institutionName = String(raw.institution_name ?? '').trim();
    const institutionShortName = String(raw.institution_short_name ?? '').trim();
    const faculty = String(raw.faculty ?? '').trim() || null;
    const departmentSlug = String(raw.department_slug ?? '').trim().toLowerCase();
    const departmentName = String(raw.department_name ?? '').trim();
    const programmeSlug = String(raw.programme_slug ?? '').trim().toLowerCase();
    const programmeName = String(raw.programme_name ?? '').trim();
    const programmeType = String(raw.programme_type ?? '').trim().toLowerCase();
    const academicLevel = String(raw.academic_level ?? '').trim().toUpperCase();
    const semester = String(raw.semester ?? '').trim().toLowerCase();
    const academicSession = String(raw.academic_session ?? '').trim();
    const canonicalCode = normalizeCourseCode(raw.canonical_code || raw.course_code);
    const courseCode = normalizeCourseCode(raw.course_code);
    const title = String(raw.title ?? '').trim();
    const unitsNum = raw.units === '' || raw.units === undefined ? 3 : Number(raw.units);
    const verificationStatus = String(raw.verification_status ?? 'curated').trim().toLowerCase();
    const sourceName = String(raw.source_name ?? '').trim() || null;
    const lastVerifiedAt = String(raw.last_verified_at ?? '').trim() || null;

    if (!institutionSlug || institutionSlug.startsWith('fixture-')) {
      rowErrors.push('Invalid or fixture-namespaced institution_slug');
    }
    if (!institutionName) rowErrors.push('Missing institution_name');
    if (!institutionShortName) rowErrors.push('Missing institution_short_name');
    if (!departmentSlug) rowErrors.push('Missing department_slug');
    if (!departmentName) rowErrors.push('Missing department_name');
    if (!programmeSlug) rowErrors.push('Missing programme_slug');
    if (!programmeName) rowErrors.push('Missing programme_name');
    if (!VALID_PROGRAMME_TYPES.has(programmeType)) {
      rowErrors.push(`Invalid programme_type "${programmeType}"`);
    }
    if (!VALID_LEVELS.has(academicLevel)) {
      rowErrors.push(`Invalid academic_level "${academicLevel}"`);
    }
    if (!VALID_SEMESTERS.has(semester)) {
      rowErrors.push(`Invalid semester "${semester}"`);
    }
    if (!SESSION_REGEX.test(academicSession)) {
      rowErrors.push(`Invalid academic_session "${academicSession}" (expected YYYY/YYYY)`);
    }
    if (!canonicalCode || canonicalCode.length < 3) rowErrors.push('Invalid canonical_code');
    if (!courseCode || courseCode.length < 3) rowErrors.push('Invalid course_code');
    if (!title || title.length < 3) rowErrors.push('Invalid title');
    if (!Number.isInteger(unitsNum) || unitsNum < 1 || unitsNum > 6) {
      rowErrors.push(`Invalid units "${raw.units}" (expected integer 1-6)`);
    }
    if (!VALID_VERIFICATION_STATUSES.has(verificationStatus)) {
      rowErrors.push(`Invalid verification_status "${verificationStatus}"`);
    }

    if (rowErrors.length > 0) {
      errors.push({ line, courseCode, errors: rowErrors });
      continue;
    }

    const dedupeKey = `${programmeSlug}|${academicSession}|${courseCode}|${semester}`;
    if (seenKeys.has(dedupeKey)) {
      duplicates.push({ line, courseCode, programmeSlug, academicSession, semester });
      continue;
    }
    seenKeys.add(dedupeKey);

    valid.push({
      line,
      institutionSlug,
      institutionName,
      institutionShortName,
      faculty,
      departmentSlug,
      departmentName,
      programmeSlug,
      programmeName,
      programmeType,
      academicLevel,
      semester,
      academicSession,
      canonicalCode,
      courseCode,
      title,
      units: unitsNum,
      verificationStatus,
      sourceName,
      lastVerifiedAt
    });
  }

  return { valid, errors, duplicates };
}

/**
 * Analyzes an incoming offering against existing historical/active offerings in the SAME programme.
 *
 * Rules:
 * - Never auto-merges courses merely because titles look similar (flags `potential_equivalence` instead).
 * - Never overwrites historical session records when code/title/semester/level changes in a newer session.
 * - Detects official superseding of student_proposed records cleanly.
 */
export function planOfferingReconciliation(incoming, existingProgrammeOfferings) {
  const normIncomingCode = normalizeCourseCode(incoming.courseCode);
  const normIncomingTitle = normalizeTitleForCompare(incoming.title);
  const signals = [];

  // 1. Exact match in same programme + same session + same code
  const sameSessionMatch = existingProgrammeOfferings.find(
    (o) =>
      o.academicSession === incoming.academicSession &&
      normalizeCourseCode(o.courseCode) === normIncomingCode
  );

  if (sameSessionMatch) {
    // Never let a lower-authority record (student_proposed, or curated against official) overwrite higher authority
    const isDowngradeAttempt =
      (incoming.verificationStatus === 'student_proposed' &&
        sameSessionMatch.verificationStatus !== 'student_proposed') ||
      (sameSessionMatch.verificationStatus === 'official' &&
        incoming.verificationStatus !== 'official');
    if (isDowngradeAttempt) {
      if (sameSessionMatch.semester !== incoming.semester) {
        signals.push({
          signalType: 'semester_change',
          relatedOfferingId: sameSessionMatch.id,
          reason: `Reported semester ${incoming.semester} differs from ${sameSessionMatch.verificationStatus} ${sameSessionMatch.semester}`
        });
      }
      if (sameSessionMatch.academicLevel !== incoming.academicLevel) {
        signals.push({
          signalType: 'level_change',
          relatedOfferingId: sameSessionMatch.id,
          reason: `Reported level ${incoming.academicLevel} differs from ${sameSessionMatch.verificationStatus} ${sameSessionMatch.academicLevel}`
        });
      }
      return { action: 'skip_protected_official', targetOfferingId: sameSessionMatch.id, signals };
    }

    // Official/curated list reconciling an existing student proposal -> upgrade cleanly
    if (
      sameSessionMatch.verificationStatus === 'student_proposed' &&
      (incoming.verificationStatus === 'official' || incoming.verificationStatus === 'curated')
    ) {
      return {
        action: 'reconcile_proposal',
        targetOfferingId: sameSessionMatch.id,
        canonicalCourseId: sameSessionMatch.canonicalCourseId,
        signals
      };
    }

    const unchanged =
      sameSessionMatch.title === incoming.title &&
      sameSessionMatch.academicLevel === incoming.academicLevel &&
      sameSessionMatch.semester === incoming.semester &&
      sameSessionMatch.units === incoming.units &&
      sameSessionMatch.verificationStatus === incoming.verificationStatus;

    if (unchanged) {
      return { action: 'skip_duplicate', targetOfferingId: sameSessionMatch.id, signals };
    }

    return {
      action: 'update_same_session',
      targetOfferingId: sameSessionMatch.id,
      canonicalCourseId: sameSessionMatch.canonicalCourseId,
      signals
    };
  }

  // 2. Compare against previous sessions in the SAME programme (never overwrite historical rows!)
  const priorByCode = existingProgrammeOfferings
    .filter((o) => normalizeCourseCode(o.courseCode) === normIncomingCode)
    .sort((a, b) => b.academicSession.localeCompare(a.academicSession))[0];

  if (priorByCode) {
    if (priorByCode.semester !== incoming.semester) {
      signals.push({
        signalType: 'semester_change',
        relatedOfferingId: priorByCode.id,
        reason: `${normIncomingCode} moved from ${priorByCode.semester} (${priorByCode.academicSession}) to ${incoming.semester} (${incoming.academicSession})`
      });
    }
    if (priorByCode.academicLevel !== incoming.academicLevel) {
      signals.push({
        signalType: 'level_change',
        relatedOfferingId: priorByCode.id,
        reason: `${normIncomingCode} moved from ${priorByCode.academicLevel} (${priorByCode.academicSession}) to ${incoming.academicLevel} (${incoming.academicSession})`
      });
    }
    if (normalizeTitleForCompare(priorByCode.title) !== normIncomingTitle) {
      signals.push({
        signalType: 'title_change',
        relatedOfferingId: priorByCode.id,
        reason: `${normIncomingCode} title changed from "${priorByCode.title}" to "${incoming.title}"`
      });
    }

    return {
      action: 'insert_new_session_offering',
      preserveHistoricalOfferingId: priorByCode.id,
      linkedCanonicalCourseId: priorByCode.canonicalCourseId,
      signals
    };
  }

  // 3. New code with identical normalized title in earlier session -> flag code_change + potential_equivalence
  //    WITHOUT auto-merging canonical course identities unless explicitly linked via canonical_code.
  const priorByTitle = existingProgrammeOfferings
    .filter((o) => normalizeTitleForCompare(o.title) === normIncomingTitle)
    .sort((a, b) => b.academicSession.localeCompare(a.academicSession))[0];

  if (priorByTitle) {
    signals.push({
      signalType: 'code_change',
      relatedOfferingId: priorByTitle.id,
      reason: `Exact title "${incoming.title}" previously offered as ${priorByTitle.courseCode} (${priorByTitle.academicSession}, ${priorByTitle.semester}), now reported as ${normIncomingCode} (${incoming.academicSession}, ${incoming.semester})`
    });
    if (priorByTitle.semester !== incoming.semester) {
      signals.push({
        signalType: 'semester_change',
        relatedOfferingId: priorByTitle.id,
        reason: `Semester shifted from ${priorByTitle.semester} to ${incoming.semester} alongside code change`
      });
    }
    signals.push({
      signalType: 'potential_equivalence',
      relatedOfferingId: priorByTitle.id,
      reason: `Candidate equivalence between ${priorByTitle.courseCode} and ${normIncomingCode} requires review before canonical merge`
    });
  }

  return {
    action: 'insert_new_offering',
    preserveHistoricalOfferingId: priorByTitle?.id ?? null,
    linkedCanonicalCourseId: null,
    signals
  };
}
