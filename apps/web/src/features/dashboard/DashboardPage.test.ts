import { describe, expect, it } from 'vitest';
import { formatDashboardAcademicContext } from './DashboardPage';

describe('formatDashboardAcademicContext', () => {
  it('removes duplicated institution short name when programmeLabel already includes it', () => {
    expect(
      formatDashboardAcademicContext({
        institutionShortName: 'LASU',
        departmentName: 'Computer Science',
        programmeName: 'B.Sc. Computer Science (Full-Time)',
        programmeLabel: 'LASU · 300L Full-Time'
      })
    ).toBe('LASU · Computer Science · 300L Full-Time');
  });

  it('preserves institution and track when department is absent without duplicating institution', () => {
    expect(
      formatDashboardAcademicContext({
        institutionShortName: 'LASU',
        departmentName: null,
        programmeName: 'B.Sc. Computer Science (Part-Time)',
        programmeLabel: 'LASU · 200L Part-Time'
      })
    ).toBe('LASU · 200L Part-Time');
  });

  it('formats track cleanly when programmeLabel does not include an institution prefix', () => {
    expect(
      formatDashboardAcademicContext({
        institutionShortName: 'LASU',
        departmentName: 'Computer Science',
        programmeName: 'B.Sc. Computer Science (Full-Time)',
        programmeLabel: '300L Full-Time'
      })
    ).toBe('LASU · Computer Science · 300L Full-Time');
  });

  it('handles missing institution when programmeName is populated', () => {
    expect(
      formatDashboardAcademicContext({
        institutionShortName: null,
        departmentName: 'Computer Science',
        programmeName: 'B.Sc. Computer Science (Full-Time)',
        programmeLabel: '300L Full-Time'
      })
    ).toBe('Computer Science · 300L Full-Time');
  });

  it('returns null when neither institution nor programme has been hydrated', () => {
    expect(
      formatDashboardAcademicContext({
        institutionShortName: null,
        departmentName: null,
        programmeName: null,
        programmeLabel: '300L Full-Time'
      })
    ).toBeNull();
  });
});
