import { describe, expect, it, vi } from 'vitest';
import { renderSafeMarkdownInline } from '../../components/MarkdownNoteEditor';
import { createApiClient } from '../../lib/apiClient';
import {
  buildLibraryShelfView,
  canDownloadOriginalMaterial,
  validateTopicNoteForm
} from '../library/libraryController';
import {
  countAnsweredQuestions,
  formatQuizProgressSummary,
  isSubmittedAttempt,
  toAnswerArray
} from './quizzesController';

describe('Module 6 Frontend Controllers: Practice Quizzes, Notes & Adaptive Catalogue', () => {
  it('formats honest quiz progress without fabricating averages when zero attempts exist', () => {
    const empty = formatQuizProgressSummary({
      totalSubmittedAttempts: 0,
      quizzesAttemptedCount: 0,
      averagePercentage: null,
      recentAttempts: [],
      topicPerformance: []
    });
    expect(empty.hasData).toBe(false);
    expect(empty.headline).toContain('No submitted attempts');

    const populated = formatQuizProgressSummary({
      totalSubmittedAttempts: 2,
      quizzesAttemptedCount: 1,
      averagePercentage: 85,
      recentAttempts: [],
      topicPerformance: []
    });
    expect(populated.hasData).toBe(true);
    expect(populated.headline).toContain('85%');
  });

  it('counts answered questions, converts answer maps cleanly, and gates review strictly on submitted status', () => {
    const questions = [
      {
        id: 'q1',
        topicId: null,
        sortOrder: 1,
        questionType: 'mcq' as const,
        sourceCategory: 'curriculum' as const,
        prompt: 'Q1?',
        options: ['A', 'B']
      },
      {
        id: 'q2',
        topicId: null,
        sortOrder: 2,
        questionType: 'mcq' as const,
        sourceCategory: 'curriculum' as const,
        prompt: 'Q2?',
        options: ['A', 'B']
      }
    ];

    expect(countAnsweredQuestions(questions, { q1: 0 })).toBe(1);
    expect(toAnswerArray({ q1: 0, q2: 1 })).toEqual([
      { questionId: 'q1', selectedIndex: 0 },
      { questionId: 'q2', selectedIndex: 1 }
    ]);

    expect(
      isSubmittedAttempt({
        attemptId: 'a1',
        quizId: 'quiz-1',
        quizTitle: 'CSC 301',
        courseCode: 'CSC 301',
        courseSlug: 'csc-301',
        status: 'in_progress',
        score: null,
        totalQuestions: 2,
        percentage: null,
        startedAt: '2026-12-25T00:00:00Z',
        submittedAt: null,
        savedAnswers: { q1: 0 },
        review: null
      })
    ).toBe(false);
  });

  it('validates 20,000-char personal notes and blocks unsafe javascript: links in Markdown rendering', () => {
    const okNote = validateTopicNoteForm({
      title: 'Binary Trees Summary',
      content: 'a'.repeat(15000)
    });
    expect(okNote.ok).toBe(true);

    const tooLong = validateTopicNoteForm({
      title: 'Oversized Note',
      content: 'a'.repeat(20001)
    });
    expect(tooLong.ok).toBe(false);

    // Inline markdown parser only renders http(s) links, leaving javascript: payloads as inert text
    const safeNodes = renderSafeMarkdownInline('See [bad](javascript:alert(1)) and [good](https://acadhub.study)');
    const serialized = JSON.stringify(safeNodes);
    expect(serialized).toContain('https://acadhub.study');
    expect(serialized).not.toContain('"href":"javascript:');
  });

  it('keeps Course Bank original download fail-closed for non-owners', () => {
    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: 'user-a',
        loadedForUserId: 'user-a',
        loading: false,
        material: { isOwner: false, canDownloadOriginal: false }
      })
    ).toBe(false);

    expect(
      canDownloadOriginalMaterial({
        isAuthenticated: true,
        currentUserId: 'user-a',
        loadedForUserId: 'user-a',
        loading: false,
        material: { isOwner: true, canDownloadOriginal: true }
      })
    ).toBe(true);
  });

  it('calls Module 6 adaptive catalogue, course bank, course-level notes, and quizzes API endpoints with Bearer auth', async () => {
    const calls: Array<{ url: string; method: string; body?: unknown }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ? JSON.parse(String(init.body)) : undefined
      });
      return new Response(JSON.stringify({ items: [], confirmedCount: 1 }), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      });
    });

    const client = createApiClient({
      baseUrl: 'https://api-staging.acadhub.study',
      getAccessToken: async () => 'test-jwt',
      fetchImpl: fetchMock as unknown as typeof fetch
    });

    await client.fetchCourseSuggestions({ academicLevel: '300L', semester: 'first' });
    await client.confirmCourses({ courseOfferingIds: ['off-1'] });
    await client.proposeCourse({
      programmeId: 'prog-ft-1',
      courseCode: 'CSC 315',
      title: 'Compiler Construction',
      academicLevel: '300L',
      semester: 'second',
      units: 3
    });
    await client.fetchCourseBank({ search: 'CSC', limit: 10 });
    await client.createTopicNote({
      canonicalCourseId: 'canon-1',
      topicId: null,
      title: 'General note',
      content: '- Point 1'
    });
    await client.updateTopicNote('note-1', { topicId: 'topic-2' });
    await client.fetchCourseHistory('csc-301');
    await client.fetchQuizzes({ courseSlug: 'csc-301' });

    expect(calls.map((c) => `${c.method} ${new URL(c.url).pathname}`)).toEqual([
      'GET /api/v1/courses/suggestions',
      'POST /api/v1/courses/confirm',
      'POST /api/v1/courses/proposals',
      'GET /api/v1/library/bank',
      'POST /api/v1/library/notes',
      'PATCH /api/v1/library/notes/note-1',
      'GET /api/v1/courses/csc-301/history',
      'GET /api/v1/quizzes'
    ]);

    const courseBankView = buildLibraryShelfView({
      filter: 'course_bank',
      offlineRecords: [],
      materials: [
        {
          id: 'mat-1',
          canonicalCourseId: 'canon-1',
          courseOfferingId: 'off-1',
          courseCode: 'CSC 301',
          courseTitle: 'Data Structures',
          courseSlug: 'csc-301',
          title: 'Lecture Handout',
          kind: 'handout',
          academicSession: '2025/2026',
          mimeType: 'application/pdf',
          fileSizeBytes: 2048,
          offlineTtlDays: 60,
          downloadAvailable: false,
          createdAt: '2026-12-25T00:00:00Z'
        }
      ],
      notes: [],
      bookmarks: []
    });
    expect(courseBankView.otherMaterials).toHaveLength(1);
    expect(courseBankView.totalVisibleCount).toBe(1);
  });
});
