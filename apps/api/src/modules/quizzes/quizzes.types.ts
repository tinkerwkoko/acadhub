import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const QUIZ_FLAG_REASONS = ['wrong_answer', 'unclear', 'off_topic', 'outdated'] as const;

export const quizIdParamSchema = z.object({
  quizId: z.string().uuid('quizId must be a valid UUID')
});

export const attemptIdParamSchema = z.object({
  attemptId: z.string().uuid('attemptId must be a valid UUID')
});

export const questionIdParamSchema = z.object({
  questionId: z.string().uuid('questionId must be a valid UUID')
});

export const listQuizzesQuerySchema = z.object({
  courseSlug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/)
    .optional(),
  canonicalCourseId: z.string().uuid().optional(),
  topicId: z.string().uuid().optional()
});
export type ListQuizzesQuery = z.infer<typeof listQuizzesQuerySchema>;

export const saveAttemptAnswersSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            questionId: z.string().uuid('questionId must be a valid UUID'),
            selectedIndex: z.number().int().min(0).max(10)
          })
          .strict()
      )
      .min(1, 'Provide at least one answer')
      .max(100)
  })
  .strict();
export type SaveAttemptAnswersInput = z.infer<typeof saveAttemptAnswersSchema>;

export const submitQuizAttemptSchema = z
  .object({
    answers: z
      .array(
        z
          .object({
            questionId: z.string().uuid('questionId must be a valid UUID'),
            selectedIndex: z.number().int().min(0).max(10)
          })
          .strict()
      )
      .max(100)
      .optional(),
    clientSubmissionId: z
      .string()
      .trim()
      .min(8, 'clientSubmissionId must be at least 8 characters')
      .max(128, 'clientSubmissionId must be 128 characters or fewer')
      .optional()
  })
  .strict();
export type SubmitQuizAttemptInput = z.infer<typeof submitQuizAttemptSchema>;

export const flagQuizQuestionSchema = z
  .object({
    reason: z.enum(QUIZ_FLAG_REASONS)
  })
  .strict();
export type FlagQuizQuestionInput = z.infer<typeof flagQuizQuestionSchema>;

// --- Response Interfaces (NEVER includes correctIndex/explanation prior to submission!) ---

export interface PracticeQuizSummaryItem {
  id: string;
  canonicalCourseId: string;
  courseCode: string;
  courseTitle: string;
  courseSlug: string;
  topicId: string | null;
  topicTitle: string | null;
  title: string;
  instructions: string;
  academicSession: string | null;
  questionCount: number;
  attemptCount: number;
  bestPercentage: number | null;
  lastPercentage: number | null;
  inProgressAttemptId: string | null;
  createdAt: string;
}

export interface PracticeQuizQuestionPublic {
  id: string;
  topicId: string | null;
  sortOrder: number;
  questionType: 'mcq' | 'true_false' | 'theory';
  sourceCategory: 'curriculum' | 'lecture_material' | 'past_question';
  prompt: string;
  options: string[];
}

export interface QuizAttemptSummary {
  id: string;
  quizId: string;
  quizTitle: string;
  courseCode: string;
  courseSlug: string;
  status: 'in_progress' | 'submitted';
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  startedAt: string;
  submittedAt: string | null;
}

export interface PracticeQuizDetailResponse {
  quiz: PracticeQuizSummaryItem;
  questions: PracticeQuizQuestionPublic[];
  previousAttempts: QuizAttemptSummary[];
}

export interface StartedQuizAttemptResponse {
  attemptId: string;
  quizId: string;
  status: 'in_progress';
  resumed: boolean;
  totalQuestions: number;
  savedAnswers: Record<string, number>;
  startedAt: string;
}

export interface GradedQuizQuestionReview {
  questionId: string;
  topicId: string | null;
  sortOrder: number;
  questionType: string;
  sourceCategory: string;
  prompt: string;
  options: string[];
  selectedIndex: number | null;
  correctIndex: number;
  isCorrect: boolean;
  explanation: string;
}

export interface QuizAttemptDetailResponse {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  courseCode: string;
  courseSlug: string;
  status: 'in_progress' | 'submitted';
  score: number | null;
  totalQuestions: number;
  percentage: number | null;
  startedAt: string;
  submittedAt: string | null;
  savedAnswers: Record<string, number>;
  review: GradedQuizQuestionReview[] | null;
}

export interface TopicQuizPerformanceItem {
  topicId: string;
  topicTitle: string;
  courseCode: string;
  answeredCount: number;
  correctCount: number;
  accuracyPercent: number;
}

export interface QuizProgressResponse {
  totalSubmittedAttempts: number;
  quizzesAttemptedCount: number;
  averagePercentage: number | null;
  recentAttempts: QuizAttemptSummary[];
  topicPerformance: TopicQuizPerformanceItem[];
}

export class SaveAttemptAnswersDto implements SaveAttemptAnswersInput {
  @ApiProperty({ type: 'array', items: { type: 'object' } })
  answers!: Array<{ questionId: string; selectedIndex: number }>;
}

export class SubmitQuizAttemptDto implements SubmitQuizAttemptInput {
  @ApiPropertyOptional({ type: 'array', items: { type: 'object' } })
  answers?: Array<{ questionId: string; selectedIndex: number }>;

  @ApiPropertyOptional({ minLength: 8, maxLength: 128 })
  clientSubmissionId?: string;
}

export class FlagQuizQuestionDto implements FlagQuizQuestionInput {
  @ApiProperty({ enum: QUIZ_FLAG_REASONS })
  reason!: (typeof QUIZ_FLAG_REASONS)[number];
}
