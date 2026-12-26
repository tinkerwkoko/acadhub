import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  HelpCircle,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  XCircle
} from 'lucide-react';
import {
  apiClient,
  isApiConfigured,
  type PracticeQuizDetailApiResponse,
  type PracticeQuizSummaryItem,
  type QuizAttemptDetailApiResponse,
  type QuizFlagReason,
  type QuizProgressApiResponse
} from '../../lib/apiClient';
import { formatShortDate } from '../library/libraryController';
import { formatApiErrorForUi } from '../onboarding/onboardingController';
import {
  countAnsweredQuestions,
  formatQuizProgressSummary,
  isSubmittedAttempt,
  toAnswerArray
} from './quizzesController';

export interface PracticeQuizPanelProps {
  courseSlug?: string;
  canonicalCourseId?: string;
  topics?: Array<{ id: string; title: string; sortOrder: number }>;
  showToast?: (message: string) => void;
}

const FLAG_REASON_OPTIONS: Array<{ value: QuizFlagReason; label: string }> = [
  { value: 'wrong_answer', label: 'Incorrect answer key' },
  { value: 'unclear', label: 'Unclear wording' },
  { value: 'off_topic', label: 'Off topic' },
  { value: 'outdated', label: 'Outdated curriculum' }
];

function createClientSubmissionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `sub-${crypto.randomUUID()}`;
  }
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function PracticeQuizPanel({
  courseSlug,
  canonicalCourseId,
  topics = [],
  showToast
}: PracticeQuizPanelProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [quizzes, setQuizzes] = useState<PracticeQuizSummaryItem[]>([]);
  const [progress, setProgress] = useState<QuizProgressApiResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(isApiConfigured);
  const [error, setError] = useState<string | null>(null);
  const [selectedCourseFilter, setSelectedCourseFilter] = useState<string>('all');
  const [selectedTopicFilter, setSelectedTopicFilter] = useState<string>('all');
  const [reloadTick, setReloadTick] = useState(0);
  const restoredAttemptParamRef = useRef<string | null>(null);

  // Active quiz detail / runner / review state
  const [activeDetail, setActiveDetail] = useState<PracticeQuizDetailApiResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [answerMap, setAnswerMap] = useState<Record<string, number>>({});
  const [currentIdx, setCurrentIdx] = useState(0);
  const [reviewStep, setReviewStep] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitGuardRef = useRef(false);
  const clientSubmissionIdRef = useRef<string | null>(null);

  const [reviewedAttempt, setReviewedAttempt] = useState<QuizAttemptDetailApiResponse | null>(null);
  const [flaggingQuestionId, setFlaggingQuestionId] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState<QuizFlagReason>('unclear');
  const [flaggedIds, setFlaggedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!isApiConfigured) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    Promise.all([
      apiClient.fetchQuizzes({
        courseSlug: courseSlug ?? (selectedCourseFilter !== 'all' ? selectedCourseFilter : undefined),
        canonicalCourseId,
        topicId: selectedTopicFilter !== 'all' ? selectedTopicFilter : undefined,
        signal: controller.signal
      }),
      apiClient.fetchQuizProgress(controller.signal).catch(() => null)
    ])
      .then(([quizList, prog]) => {
        if (controller.signal.aborted) return;
        setQuizzes(quizList);
        setProgress(prog);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(formatApiErrorForUi(err).error);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [courseSlug, selectedCourseFilter, canonicalCourseId, selectedTopicFilter, reloadTick]);

  // Automatically restore a submitted attempt review when refreshing the page with ?attempt=<id>
  useEffect(() => {
    const attemptParam = searchParams.get('attempt');
    if (!isApiConfigured || !attemptParam || restoredAttemptParamRef.current === attemptParam) {
      return;
    }
    restoredAttemptParamRef.current = attemptParam;
    setDetailLoading(true);
    apiClient
      .fetchQuizAttempt(attemptParam)
      .then((detail) => {
        if (detail.status === 'submitted') {
          setReviewedAttempt(detail);
          setActiveAttemptId(null);
        }
      })
      .catch(() => {
        // Ignore stale attempt parameter
      })
      .finally(() => setDetailLoading(false));
  }, [searchParams]);

  const availableCourses = useMemo(() => {
    const map = new Map<string, { slug: string; label: string }>();
    for (const q of quizzes) {
      if (!map.has(q.courseSlug)) {
        map.set(q.courseSlug, { slug: q.courseSlug, label: `${q.courseCode} · ${q.courseTitle}` });
      }
    }
    return Array.from(map.values());
  }, [quizzes]);

  const availableTopicOptions = useMemo(() => {
    if (topics.length > 0) {
      return topics.map((t) => ({ id: t.id, label: `${t.sortOrder}. ${t.title}` }));
    }
    const map = new Map<string, { id: string; label: string }>();
    for (const q of quizzes) {
      if (q.topicId && q.topicTitle && !map.has(q.topicId)) {
        map.set(q.topicId, { id: q.topicId, label: `${q.courseCode} · ${q.topicTitle}` });
      }
    }
    return Array.from(map.values());
  }, [topics, quizzes]);

  const progressCopy = useMemo(() => formatQuizProgressSummary(progress), [progress]);

  const openQuizDetail = useCallback(
    async (quizId: string) => {
      setDetailLoading(true);
      setError(null);
      setReviewedAttempt(null);
      setActiveAttemptId(null);
      setReviewStep(false);
      setCurrentIdx(0);
      try {
        const detail = await apiClient.fetchQuizDetail(quizId);
        setActiveDetail(detail);
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setError(msg);
        showToast?.(msg);
      } finally {
        setDetailLoading(false);
      }
    },
    [showToast]
  );

  const startOrResumeAttempt = useCallback(
    async (quizId: string) => {
      setDetailLoading(true);
      setError(null);
      setReviewedAttempt(null);
      try {
        const detail =
          activeDetail?.quiz.id === quizId
            ? activeDetail
            : await apiClient.fetchQuizDetail(quizId);
        const started = await apiClient.startOrResumeQuizAttempt(quizId);
        setActiveDetail(detail);
        setActiveAttemptId(started.attemptId);
        setAnswerMap(started.savedAnswers ?? {});
        setCurrentIdx(0);
        setReviewStep(false);
        clientSubmissionIdRef.current = createClientSubmissionId();
        if (started.resumed) {
          showToast?.('Resumed your in-progress quiz attempt.');
        }
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setError(msg);
        showToast?.(msg);
      } finally {
        setDetailLoading(false);
      }
    },
    [activeDetail, showToast]
  );

  const handleSelectOption = useCallback(
    (questionId: string, optionIndex: number) => {
      setAnswerMap((prev) => {
        const next = { ...prev, [questionId]: optionIndex };
        if (activeAttemptId) {
          setSavingDraft(true);
          void apiClient
            .saveQuizAttemptAnswers(activeAttemptId, [{ questionId, selectedIndex: optionIndex }])
            .catch(() => {
              // Draft save retries on submit; keep local selection responsive
            })
            .finally(() => setSavingDraft(false));
        }
        return next;
      });
    },
    [activeAttemptId]
  );

  const handleSubmitAttempt = useCallback(async () => {
    if (!activeAttemptId || submitGuardRef.current) return;
    submitGuardRef.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const submissionId = clientSubmissionIdRef.current ?? createClientSubmissionId();
      clientSubmissionIdRef.current = submissionId;
      const graded = await apiClient.submitQuizAttempt(activeAttemptId, {
        answers: toAnswerArray(answerMap),
        clientSubmissionId: submissionId
      });
      setReviewedAttempt(graded);
      setActiveAttemptId(null);
      setReviewStep(false);
      restoredAttemptParamRef.current = graded.attemptId;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('attempt', graded.attemptId);
          return next;
        },
        { replace: true }
      );
      setReloadTick((t) => t + 1);
      showToast?.(
        `Submitted! You scored ${graded.score ?? 0}/${graded.totalQuestions} (${graded.percentage ?? 0}%).`
      );
    } catch (err) {
      const msg = formatApiErrorForUi(err).error;
      setError(msg);
      showToast?.(msg);
    } finally {
      submitGuardRef.current = false;
      setSubmitting(false);
    }
  }, [activeAttemptId, answerMap, showToast]);

  const handleOpenPastAttempt = useCallback(
    async (attemptId: string) => {
      setDetailLoading(true);
      setError(null);
      try {
        const detail = await apiClient.fetchQuizAttempt(attemptId);
        setReviewedAttempt(detail);
        setActiveAttemptId(null);
        restoredAttemptParamRef.current = detail.attemptId;
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('attempt', detail.attemptId);
            return next;
          },
          { replace: true }
        );
      } catch (err) {
        const msg = formatApiErrorForUi(err).error;
        setError(msg);
        showToast?.(msg);
      } finally {
        setDetailLoading(false);
      }
    },
    [showToast]
  );

  const handleSubmitFlag = useCallback(
    async (questionId: string) => {
      try {
        await apiClient.flagQuizQuestion(questionId, flagReason);
        setFlaggedIds((prev) => new Set(prev).add(questionId));
        setFlaggingQuestionId(null);
        showToast?.('Question flagged for review. Thank you.');
      } catch (err) {
        showToast?.(formatApiErrorForUi(err).error);
      }
    },
    [flagReason, showToast]
  );

  const handleBackToList = () => {
    setActiveDetail(null);
    setActiveAttemptId(null);
    setReviewedAttempt(null);
    setReviewStep(false);
    restoredAttemptParamRef.current = null;
    if (searchParams.has('attempt')) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('attempt');
          return next;
        },
        { replace: true }
      );
    }
  };

  if (!isApiConfigured) {
    return (
      <div className="card-float p-6 text-xs text-slateWarm">
        Connect to the AcadHub API to browse and submit practice quizzes.
      </div>
    );
  }

  // --- VIEW 1: Post-Submission Graded Review (Answers & Explanations Unlocked Only Here) ---
  if (isSubmittedAttempt(reviewedAttempt) && reviewedAttempt) {
    return (
      <div className="space-y-5" data-testid="quiz-attempt-review">
        <button
          type="button"
          onClick={handleBackToList}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to practice quizzes
        </button>

        <div className="card-float p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-wine">
              {reviewedAttempt.courseCode} · Graded server-side
            </span>
            <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-ink">
              {reviewedAttempt.quizTitle}
            </h2>
            {reviewedAttempt.submittedAt ? (
              <p className="mt-1 text-xs text-stoneWarm inline-flex items-center gap-1.5 flex-wrap">
                <Lock className="w-3 h-3 text-wine shrink-0" />
                <span>
                  Submitted {formatShortDate(reviewedAttempt.submittedAt)} · Attempt locked
                  (read-only, cannot be edited)
                </span>
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="font-serif text-3xl font-bold text-wine">
                {reviewedAttempt.percentage ?? 0}%
              </p>
              <p className="text-xs text-slateWarm">
                {reviewedAttempt.score ?? 0} of {reviewedAttempt.totalQuestions} correct
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startOrResumeAttempt(reviewedAttempt.quizId)}
              className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retake quiz
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {(reviewedAttempt.review ?? []).map((item, idx) => (
            <article key={item.questionId} className="card-float p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {item.isCorrect ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-wine shrink-0 mt-0.5" />
                  )}
                  <p className="text-sm font-semibold text-ink leading-snug">
                    {idx + 1}. {item.prompt}
                  </p>
                </div>

                {!flaggedIds.has(item.questionId) ? (
                  <button
                    type="button"
                    onClick={() =>
                      setFlaggingQuestionId((prev) =>
                        prev === item.questionId ? null : item.questionId
                      )
                    }
                    className="text-[11px] font-medium text-stoneWarm hover:text-wine inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Flag className="w-3 h-3" />
                    Flag
                  </button>
                ) : (
                  <span className="text-[11px] text-stoneWarm shrink-0">Flagged</span>
                )}
              </div>

              <div className="space-y-1.5 pl-6">
                {item.options.map((opt, optIdx) => {
                  const isCorrectOpt = optIdx === item.correctIndex;
                  const isPickedOpt = optIdx === item.selectedIndex;
                  return (
                    <div
                      key={optIdx}
                      className={`px-3 py-2 rounded-xl text-xs border flex items-center justify-between gap-2 ${
                        isCorrectOpt
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                          : isPickedOpt
                            ? 'bg-wine/10 border-wine/30 text-wine font-medium'
                            : 'bg-body/60 border-stoneWarm/15 text-slateWarm'
                      }`}
                    >
                      <span>{opt}</span>
                      {isCorrectOpt ? (
                        <span className="text-[10px] uppercase tracking-wide text-emerald-700">
                          Correct answer
                        </span>
                      ) : isPickedOpt ? (
                        <span className="text-[10px] uppercase tracking-wide text-wine">
                          Your answer
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {item.explanation ? (
                <div className="ml-6 p-3 rounded-xl bg-oatSoft/80 border border-stoneWarm/15 text-xs text-ink">
                  <span className="font-semibold">Explanation: </span>
                  <span className="text-slateWarm">{item.explanation}</span>
                </div>
              ) : null}

              {flaggingQuestionId === item.questionId ? (
                <div className="ml-6 p-3 rounded-xl bg-body border border-stoneWarm/20 flex flex-wrap items-center gap-2">
                  <select
                    value={flagReason}
                    onChange={(e) => setFlagReason(e.target.value as QuizFlagReason)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-stoneWarm/25 text-xs text-ink"
                  >
                    {FLAG_REASON_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleSubmitFlag(item.questionId)}
                    className="px-3 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
                  >
                    Submit flag
                  </button>
                  <button
                    type="button"
                    onClick={() => setFlaggingQuestionId(null)}
                    className="px-2.5 py-1.5 text-xs text-slateWarm cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      </div>
    );
  }

  // --- VIEW 2: Active In-Progress Quiz Runner (No Answer Keys Ever Present) ---
  if (activeDetail && activeAttemptId) {
    const questions = activeDetail.questions;
    const currentQuestion = questions[currentIdx];
    const answeredCount = countAnsweredQuestions(questions, answerMap);

    return (
      <div className="space-y-5" data-testid="quiz-attempt-runner">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBackToList}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Save & exit (resume anytime)
          </button>
          <span className="text-xs text-stoneWarm">
            {answeredCount}/{questions.length} answered {savingDraft ? '· Saving...' : '· Saved'}
          </span>
        </div>

        <div className="card-float p-5 sm:p-6 space-y-5">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-wine">
              {activeDetail.quiz.courseCode}
            </span>
            <h2 className="mt-1 font-serif text-xl font-semibold text-ink">
              {activeDetail.quiz.title}
            </h2>
          </div>

          {/* Question jump strip */}
          <div className="flex flex-wrap gap-1.5" role="navigation" aria-label="Quiz questions">
            {questions.map((q, idx) => {
              const isAnswered = typeof answerMap[q.id] === 'number';
              const isCurrent = !reviewStep && idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setReviewStep(false);
                    setCurrentIdx(idx);
                  }}
                  className={`w-8 h-8 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    isCurrent
                      ? 'bg-wine text-white'
                      : isAnswered
                        ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                        : 'bg-body text-slateWarm border border-stoneWarm/20 hover:bg-oatSoft'
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>

          {reviewStep ? (
            <div className="p-5 rounded-2xl bg-body border border-stoneWarm/20 space-y-4">
              <div>
                <h3 className="font-serif text-lg font-semibold text-ink">
                  Review before submitting
                </h3>
                <p className="text-xs text-slateWarm mt-1">
                  You have answered <strong className="text-ink">{answeredCount}</strong> of{' '}
                  <strong className="text-ink">{questions.length}</strong> questions. Once
                  submitted, this attempt is graded server-side and locked so you can inspect
                  explanations.
                </p>
              </div>
              {answeredCount < questions.length ? (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  {questions.length - answeredCount}{' '}
                  {questions.length - answeredCount === 1 ? 'question is' : 'questions are'} still
                  unanswered. You can go back to answer them or submit now.
                </p>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReviewStep(false)}
                  className="px-4 py-2 rounded-full bg-white border border-stoneWarm/25 text-xs font-semibold text-ink cursor-pointer"
                >
                  Back to questions
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSubmitAttempt()}
                  className="px-6 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Grading attempt...' : 'Submit quiz for grading'}
                </button>
              </div>
            </div>
          ) : currentQuestion ? (
            <div className="space-y-4">
              <div className="text-xs font-semibold text-stoneWarm">
                Question {currentIdx + 1} of {questions.length}
              </div>
              <p className="text-sm sm:text-base font-semibold text-ink leading-relaxed">
                {currentQuestion.prompt}
              </p>

              <div className="space-y-2" role="radiogroup" aria-label={currentQuestion.prompt}>
                {currentQuestion.options.map((opt, optIdx) => {
                  const selected = answerMap[currentQuestion.id] === optIdx;
                  return (
                    <button
                      key={optIdx}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelectOption(currentQuestion.id, optIdx)}
                      className={`w-full text-left px-4 py-3 rounded-xl border text-xs sm:text-sm transition-colors cursor-pointer flex items-start gap-3 ${
                        selected
                          ? 'bg-wine/10 border-wine text-ink font-semibold'
                          : 'bg-body/60 border-stoneWarm/20 text-slateWarm hover:border-wine/40 hover:text-ink'
                      }`}
                    >
                      <span
                        className={`mt-0.5 w-4 h-4 rounded-full border shrink-0 flex items-center justify-center ${
                          selected ? 'border-wine bg-wine' : 'border-stoneWarm/40 bg-white'
                        }`}
                      >
                        {selected ? <span className="w-1.5 h-1.5 rounded-full bg-white" /> : null}
                      </span>
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 flex items-center justify-between gap-2 border-t border-stoneWarm/15">
                <button
                  type="button"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-full bg-body hover:bg-oatSoft text-xs font-semibold text-ink disabled:opacity-40 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Previous
                </button>

                {currentIdx < questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
                    className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    Next
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReviewStep(true)}
                    className="px-5 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    Review & Submit
                  </button>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // --- VIEW 3: Quiz Intro & Past Attempts ---
  if (activeDetail) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={handleBackToList}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-wine hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          All practice quizzes
        </button>

        <div className="card-float p-6 space-y-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-wine">
                {activeDetail.quiz.courseCode}
              </span>
              {activeDetail.quiz.topicTitle ? (
                <span className="px-2.5 py-0.5 rounded-full bg-oat text-[11px] font-medium text-ink">
                  {activeDetail.quiz.topicTitle}
                </span>
              ) : null}
            </div>
            <h2 className="mt-1 font-serif text-xl sm:text-2xl font-semibold text-ink">
              {activeDetail.quiz.title}
            </h2>
            <p className="mt-2 text-xs sm:text-sm text-slateWarm leading-relaxed">
              {activeDetail.quiz.instructions}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-stoneWarm">
            <span>{activeDetail.quiz.questionCount} questions</span>
            {activeDetail.quiz.bestPercentage !== null ? (
              <span className="text-ink font-semibold">
                Best score: {activeDetail.quiz.bestPercentage}%
              </span>
            ) : null}
            <span>Answers & explanations unlock after submission</span>
          </div>

          <div>
            <button
              type="button"
              disabled={detailLoading || activeDetail.quiz.questionCount === 0}
              onClick={() => void startOrResumeAttempt(activeDetail.quiz.id)}
              className="px-6 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4" />
              {activeDetail.quiz.inProgressAttemptId ? 'Resume attempt' : 'Start practice quiz'}
            </button>
          </div>
        </div>

        {activeDetail.previousAttempts.length > 0 ? (
          <div className="card-float p-5 space-y-3">
            <h3 className="font-serif text-base font-semibold text-ink">Past attempts</h3>
            <div className="divide-y divide-stoneWarm/15">
              {activeDetail.previousAttempts.map((att) => (
                <div key={att.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      {att.status === 'submitted'
                        ? `${att.percentage ?? 0}% (${att.score ?? 0}/${att.totalQuestions})`
                        : 'In progress'}
                    </p>
                    <p className="text-[11px] text-stoneWarm">
                      {att.submittedAt
                        ? `Submitted ${formatShortDate(att.submittedAt)}`
                        : `Started ${formatShortDate(att.startedAt)}`}
                    </p>
                  </div>
                  {att.status === 'submitted' ? (
                    <button
                      type="button"
                      onClick={() => void handleOpenPastAttempt(att.id)}
                      className="px-3.5 py-1.5 rounded-full bg-oatSoft hover:bg-oat text-xs font-semibold text-ink cursor-pointer"
                    >
                      View review
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startOrResumeAttempt(activeDetail.quiz.id)}
                      className="px-3.5 py-1.5 rounded-full bg-wine text-white text-xs font-semibold cursor-pointer"
                    >
                      Resume
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  // --- VIEW 4: Browse Practice Quizzes + Honest Progress Summary ---
  return (
    <div className="space-y-5" data-testid="practice-quizzes-list">
      {/* Honest progress banner */}
      <div className="card-float p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-full bg-wine/10 text-wine flex items-center justify-center shrink-0">
            <Award className="w-4 h-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-ink">{progressCopy.headline}</p>
            <p className="text-xs text-slateWarm mt-0.5">{progressCopy.subline}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setReloadTick((t) => t + 1)}
          disabled={loading}
          className="px-3 py-1.5 rounded-full bg-body hover:bg-oatSoft text-xs font-semibold text-slateWarm inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* Topic performance breakdown (only shown when real attempts >= 2 questions per topic) */}
      {progress && progress.topicPerformance.length > 0 ? (
        <div className="card-float p-4 space-y-2.5">
          <p className="text-xs font-semibold text-ink">Topic accuracy (server-verified)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {progress.topicPerformance.slice(0, 6).map((tp) => (
              <div
                key={tp.topicId}
                className="p-3 rounded-xl bg-body flex items-center justify-between gap-2 text-xs min-w-0"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-ink truncate">{tp.topicTitle}</p>
                  <p className="text-[11px] text-stoneWarm">
                    {tp.courseCode} · {tp.correctCount}/{tp.answeredCount} correct
                  </p>
                </div>
                <span className="font-bold text-wine shrink-0">{tp.accuracyPercent}%</span>
              </div>
            ))}
          </div>
        </div>
      ) : progress && progress.totalSubmittedAttempts > 0 ? (
        <p className="text-[11px] text-stoneWarm px-1">
          Topic-level accuracy appears once you answer at least 2 questions in a topic.
        </p>
      ) : null}

      {/* Course & Topic Filters */}
      {(!courseSlug && availableCourses.length > 1) || availableTopicOptions.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2.5">
          {!courseSlug && availableCourses.length > 1 ? (
            <select
              aria-label="Filter quizzes by course"
              value={selectedCourseFilter}
              onChange={(e) => {
                setSelectedCourseFilter(e.target.value);
                setSelectedTopicFilter('all');
              }}
              className="w-full sm:w-auto max-w-full px-3 py-1.5 rounded-full bg-white border border-stoneWarm/25 text-xs text-ink"
            >
              <option value="all">All courses</option>
              {availableCourses.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.label}
                </option>
              ))}
            </select>
          ) : null}

          {availableTopicOptions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <label htmlFor="quiz-topic-filter" className="text-xs font-semibold text-ink">
                Topic:
              </label>
              <select
                id="quiz-topic-filter"
                value={selectedTopicFilter}
                onChange={(e) => setSelectedTopicFilter(e.target.value)}
                className="w-full sm:w-auto max-w-full px-3 py-1.5 rounded-full bg-white border border-stoneWarm/25 text-xs text-ink"
              >
                <option value="all">All topics</option>
                {availableTopicOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-oatSoft border border-wine/25 text-xs text-ink"
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="card-float p-5 h-36 animate-pulse bg-oat/30" />
          <div className="card-float p-5 h-36 animate-pulse bg-oat/30" />
        </div>
      ) : quizzes.length === 0 ? (
        <div className="card-float p-7 text-center space-y-2">
          <HelpCircle className="w-6 h-6 text-stoneWarm mx-auto" />
          <p className="text-sm font-semibold text-ink">No practice quizzes available here yet</p>
          <p className="text-xs text-slateWarm max-w-md mx-auto">
            Published MCQ practice drills for your enrolled courses will appear here automatically.
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {quizzes.map((quiz) => (
            <article key={quiz.id} className="card-float p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-wine">{quiz.courseCode}</span>
                  {quiz.topicTitle ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-oat text-ink">
                      {quiz.topicTitle}
                    </span>
                  ) : null}
                  {quiz.inProgressAttemptId ? (
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      In progress
                    </span>
                  ) : null}
                </div>
                <h3 className="font-serif text-base font-semibold text-ink leading-snug">
                  {quiz.title}
                </h3>
                <p className="text-xs text-slateWarm line-clamp-2">{quiz.instructions}</p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-stoneWarm/15">
                <div className="text-[11px] text-stoneWarm space-y-0.5">
                  <p>{quiz.questionCount} questions</p>
                  {quiz.bestPercentage !== null ? (
                    <p className="text-ink font-semibold">
                      Best: {quiz.bestPercentage}% ({quiz.attemptCount}{' '}
                      {quiz.attemptCount === 1 ? 'attempt' : 'attempts'})
                    </p>
                  ) : (
                    <p>Not attempted yet</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void openQuizDetail(quiz.id)}
                  className="px-4 py-2 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
                >
                  {quiz.inProgressAttemptId ? 'Resume' : 'Open quiz'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
