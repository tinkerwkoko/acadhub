import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { COURSE_CATALOG } from '../../lib/seedData';
import { useSession } from '../../context/SessionContext';
import { WatermarkedPdfReader } from '../../components/WatermarkedPdfReader';

const DEFAULT_TOPICS = [
  'Arrays, Stacks & Queues',
  'Linked Lists & Recursion',
  'AVL & Red-Black Trees',
  'Shortest Path & Graphs'
];

export function CourseDetailPage() {
  const { courseSlug } = useParams();
  const [searchParams] = useSearchParams();
  const { profile, savedFiles, toggleTopicCovered, saveOfflineMaterial, showToast } = useSession();

  const course = COURSE_CATALOG.find((c) => c.slug === courseSlug) ?? COURSE_CATALOG[0]!;
  const [subTab, setSubTab] = useState<'materials' | 'quiz'>(
    searchParams.get('tab') === 'quiz' ? 'quiz' : 'materials'
  );
  const [selectedPaper, setSelectedPaper] = useState('2023/2024 First Semester Exam');
  const [quizAnswer, setQuizAnswer] = useState<number | null>(null);

  const topicMap = profile.topicProgressByCourse[course.code] ?? {};
  const coveredCount = DEFAULT_TOPICS.filter((t) => Boolean(topicMap[t])).length;
  const isCurrentPaperSaved = savedFiles.some(
    (f) => f.courseCode === course.code && f.title === selectedPaper
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link to="/app/courses" className="text-xs font-semibold text-wine hover:underline mb-2 inline-block">
            ← Back to Courses
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk font-mono text-xs font-bold">
              {course.code}
            </span>
            <span className="px-3 py-1 rounded-full bg-oat text-slateWarm text-xs font-semibold">
              {course.level} · {course.units} Units
            </span>
          </div>
          <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-ink">{course.title}</h1>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() =>
              saveOfflineMaterial({
                courseCode: course.code,
                courseSlug: course.slug,
                title: selectedPaper,
                kind: 'papers',
                sizeMb: 1.8,
                bookmarked: false
              })
            }
            className="px-5 py-2.5 rounded-full bg-white card-float text-xs font-semibold text-ink cursor-pointer"
          >
            {isCurrentPaperSaved ? 'Saved offline ✓' : 'Save offline'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('quiz')}
            className="px-5 py-2.5 rounded-full bg-wine hover:bg-wineHover text-white text-xs font-semibold cursor-pointer"
          >
            Start Practice Quiz
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-divider pb-3">
        <button
          type="button"
          onClick={() => setSubTab('materials')}
          className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
            subTab === 'materials' ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
          }`}
        >
          Topic Checklist &amp; Past Papers
        </button>
        <button
          type="button"
          onClick={() => setSubTab('quiz')}
          className={`px-4 py-2 rounded-full text-xs font-semibold cursor-pointer ${
            subTab === 'quiz' ? 'bg-wine text-white' : 'bg-oat text-slateWarm'
          }`}
        >
          Practice Quiz &amp; Exam Mode
        </button>
      </div>

      {subTab === 'materials' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-6">
            <div className="card-float p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-bold text-ink">Topic Checklist</h2>
                <span className="text-xs font-semibold text-wine">
                  {coveredCount} of {DEFAULT_TOPICS.length} covered
                </span>
              </div>
              <div className="space-y-2.5 text-xs">
                {DEFAULT_TOPICS.map((topic) => {
                  const done = Boolean(topicMap[topic]);
                  return (
                    <label
                      key={topic}
                      className={`flex items-center justify-between p-3 rounded-xl cursor-pointer ${
                        done ? 'bg-wineSoft/50' : 'bg-body'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 font-medium text-ink">
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => toggleTopicCovered(course.code, topic)}
                          className="accent-wine"
                        />
                        {topic}
                      </span>
                      <span className="text-wine font-semibold">Notes · Quiz</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="card-float p-6">
              <h2 className="text-sm font-bold text-ink mb-4">Verified Past Papers</h2>
              <div className="space-y-2.5">
                {['2023/2024 First Semester Exam', '2022/2023 First Semester Exam'].map((paper) => {
                  const active = selectedPaper === paper;
                  const saved = savedFiles.some((f) => f.courseCode === course.code && f.title === paper);
                  return (
                    <button
                      key={paper}
                      type="button"
                      onClick={() => setSelectedPaper(paper)}
                      className={`w-full text-left p-3.5 rounded-xl flex items-center justify-between cursor-pointer ${
                        active ? 'bg-wineSoft/60' : 'bg-body hover:bg-oatSoft'
                      }`}
                    >
                      <div>
                        <p className="text-sm font-bold text-ink">{paper}</p>
                        <p className="text-xs text-slateWarm">
                          {saved ? 'Saved offline on device' : 'Watermarked in-app reader'}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                          active ? 'bg-white text-wineSoftInk' : 'text-wine'
                        }`}
                      >
                        {active ? 'Viewing' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7">
            <WatermarkedPdfReader
              courseCode={course.code}
              documentTitle={selectedPaper}
              watermarkOwner={profile.fullName}
              watermarkEmail={profile.email || 'student@acadhub.study'}
              offlineDaysLeft={60}
            />
          </div>
        </div>
      ) : (
        <div className="max-w-3xl card-float p-7 sm:p-8 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <span className="px-3 py-1 rounded-full bg-wineSoft text-wineSoftInk text-xs font-semibold">
              Study Mode · Grounded in Course Material
            </span>
            <button
              type="button"
              onClick={() => showToast('Flag submitted for review (3 flags auto-hide)')}
              className="text-xs font-semibold text-stoneWarm hover:text-wine cursor-pointer"
            >
              Report question
            </button>
          </div>
          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-ink">
            Why does an AVL tree guarantee O(log n) lookup time even when keys arrive in strictly ascending order?
          </h3>
          <div className="space-y-3">
            {[
              'A. It moves all keys into a flat hash table whenever height exceeds four.',
              'B. It enforces a height balance factor of -1, 0, or +1 at every node via rotations.',
              'C. It sorts leaf nodes alphabetically after every deletion.'
            ].map((opt, idx) => (
              <button
                key={opt}
                type="button"
                onClick={() => setQuizAnswer(idx)}
                className={`w-full text-left p-4 rounded-xl text-sm transition-colors cursor-pointer ${
                  quizAnswer === idx ? 'bg-wineSoft text-wineSoftInk font-semibold' : 'bg-body hover:bg-oatSoft text-ink'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          {quizAnswer !== null ? (
            <div className="p-4 rounded-xl bg-wineSoft text-sm text-wineSoftInk">
              {quizAnswer === 1 ? (
                <>
                  <strong>Correct.</strong> Every AVL node enforces a balance factor of -1, 0, or +1 via single or double rotations, preserving logarithmic height.
                </>
              ) : (
                <>
                  <strong>Not quite.</strong> Choice B is correct: rotations preserve logarithmic height after insertions and deletions.
                </>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
