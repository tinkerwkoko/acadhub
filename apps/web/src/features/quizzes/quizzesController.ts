import type {
  PracticeQuizQuestionPublic,
  QuizAttemptDetailApiResponse,
  QuizProgressApiResponse
} from '../../lib/apiClient';

export function toAnswerArray(
  answerMap: Record<string, number>
): Array<{ questionId: string; selectedIndex: number }> {
  return Object.entries(answerMap)
    .filter(([, idx]) => typeof idx === 'number' && Number.isInteger(idx) && idx >= 0)
    .map(([questionId, selectedIndex]) => ({ questionId, selectedIndex }));
}

export function countAnsweredQuestions(
  questions: PracticeQuizQuestionPublic[],
  answerMap: Record<string, number>
): number {
  let count = 0;
  for (const q of questions) {
    if (typeof answerMap[q.id] === 'number') {
      count += 1;
    }
  }
  return count;
}

export function isSubmittedAttempt(
  attempt: QuizAttemptDetailApiResponse | null
): boolean {
  return Boolean(attempt && attempt.status === 'submitted' && Array.isArray(attempt.review));
}

export function formatQuizProgressSummary(progress: QuizProgressApiResponse | null): {
  headline: string;
  subline: string;
  hasData: boolean;
} {
  if (!progress || progress.totalSubmittedAttempts === 0 || progress.averagePercentage === null) {
    return {
      headline: 'No submitted attempts yet',
      subline: 'Complete your first practice quiz to start tracking honest topic accuracy.',
      hasData: false
    };
  }

  return {
    headline: `${progress.averagePercentage}% average across ${progress.totalSubmittedAttempts} ${
      progress.totalSubmittedAttempts === 1 ? 'attempt' : 'attempts'
    }`,
    subline: `${progress.quizzesAttemptedCount} ${
      progress.quizzesAttemptedCount === 1 ? 'quiz' : 'quizzes'
    } practiced · graded server-side.`,
    hasData: true
  };
}
