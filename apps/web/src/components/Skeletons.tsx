/**
 * Reusable, accessible, reduced-motion skeleton loading components that mirror
 * actual AcadHub editorial layouts, card dimensions, spacing, and typography hierarchy.
 *
 * All pulse animations respect `prefers-reduced-motion` via `motion-reduce:animate-none`.
 */

interface SkeletonBoneProps {
  className?: string;
  tone?: 'oat' | 'wine';
}

export function SkeletonBone({ className = '', tone = 'oat' }: SkeletonBoneProps) {
  const surfaceClass =
    tone === 'wine' || className.includes('bg-wineSoft')
      ? 'skeleton-shimmer-wine'
      : 'skeleton-shimmer';
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg ${surfaceClass} motion-reduce:animate-none ${className}`.trim()}
    />
  );
}

/**
 * Mirrors DashboardPage: Greeting + CTA buttons, Upcoming Exams banner,
 * 3-card metrics row, 4-card Your Courses overview, and Pods & Partner split.
 * Distinct from first-time onboarding personalization.
 */
export function DashboardWorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading your dashboard"
      data-testid="dashboard-workspace-loading"
      className="space-y-11"
    >
      {/* Chapter 1: Greeting + CTA pills */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-2.5">
            <SkeletonBone className="h-9 sm:h-10 w-64 sm:w-80 rounded-xl" />
            <SkeletonBone className="h-4 w-72 sm:w-96 max-w-full" />
          </div>
          <div className="flex items-center gap-2.5">
            <SkeletonBone className="h-9 w-36 rounded-full" />
            <SkeletonBone className="h-9 w-40 rounded-full bg-wineSoft/70" />
          </div>
        </div>

        {/* Upcoming Exams Banner Skeleton */}
        <div className="card-float p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <SkeletonBone className="w-8 h-8 rounded-xl bg-wineSoft/70" />
              <div className="space-y-1.5">
                <SkeletonBone className="h-4 w-32" />
                <SkeletonBone className="h-3 w-52" />
              </div>
            </div>
            <SkeletonBone className="h-8 w-28 rounded-full" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {[1, 2, 3].map((idx) => (
              <div key={idx} className="p-3.5 rounded-2xl bg-body flex items-center justify-between gap-3">
                <div className="space-y-1.5 flex-1">
                  <SkeletonBone className="h-3 w-16 bg-wineSoft/70" />
                  <SkeletonBone className="h-3.5 w-36" />
                  <SkeletonBone className="h-3 w-28" />
                </div>
                <SkeletonBone className="h-6 w-12 rounded-full bg-wineSoft/70 shrink-0" />
              </div>
            ))}
          </div>
        </div>

        {/* 3 Metrics Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="card-soft-wine p-6 space-y-4">
            <div className="flex justify-between">
              <SkeletonBone className="h-3.5 w-28 bg-white/70" />
              <SkeletonBone className="h-3.5 w-16 bg-white/70" />
            </div>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <SkeletonBone key={d} className="h-6 w-10 rounded-full bg-white/70" />
              ))}
            </div>
          </div>
          {[1, 2].map((idx) => (
            <div key={idx} className="card-float p-6 space-y-3">
              <div className="flex justify-between">
                <SkeletonBone className="h-3.5 w-24" />
                <SkeletonBone className="h-3.5 w-12" />
              </div>
              <SkeletonBone className="h-8 w-28 rounded-xl" />
              <SkeletonBone className="h-3 w-48" />
            </div>
          ))}
        </div>
      </section>

      {/* Chapter 2: 4-Card Courses Grid */}
      <section className="space-y-5">
        <div className="flex items-end justify-between gap-3">
          <div className="space-y-1.5">
            <SkeletonBone className="h-7 w-40 rounded-xl" />
            <SkeletonBone className="h-3.5 w-72 max-w-full" />
          </div>
          <SkeletonBone className="h-8 w-36 rounded-full bg-wineSoft/70" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className="card-float p-5 space-y-4">
              <div className="flex justify-between">
                <SkeletonBone className="h-3.5 w-16 bg-wineSoft/70" />
                <SkeletonBone className="h-3.5 w-14" />
              </div>
              <div className="space-y-2">
                <SkeletonBone className="h-4 w-full" />
                <SkeletonBone className="h-3 w-28" />
              </div>
              <div className="space-y-1.5 pt-1">
                <SkeletonBone className="h-1.5 w-full rounded-full" />
                <SkeletonBone className="h-3 w-32" />
              </div>
              <SkeletonBone className="h-9 w-full rounded-full" />
            </div>
          ))}
        </div>
      </section>

      {/* Chapter 3: Pods & Partner Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-7">
        <div className="lg:col-span-7 card-float p-6 space-y-4">
          <div className="flex justify-between">
            <SkeletonBone className="h-5 w-36" />
            <SkeletonBone className="h-3.5 w-28" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[1, 2].map((idx) => (
              <div key={idx} className="p-4 rounded-2xl bg-body space-y-2.5">
                <div className="flex justify-between">
                  <SkeletonBone className="h-3 w-16 bg-wineSoft/70" />
                  <SkeletonBone className="h-3 w-10" />
                </div>
                <SkeletonBone className="h-4 w-40" />
                <SkeletonBone className="h-3 w-28" />
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-5 card-float p-6 space-y-4">
          <SkeletonBone className="h-5 w-40" />
          <SkeletonBone className="h-3.5 w-60 max-w-full" />
          <div className="p-4 rounded-2xl bg-body space-y-2">
            <SkeletonBone className="h-3.5 w-full" />
            <SkeletonBone className="h-3.5 w-4/5" />
          </div>
          <SkeletonBone className="h-10 w-full rounded-full" />
        </div>
      </section>
      <span className="sr-only">Loading your dashboard...</span>
    </div>
  );
}

/** Mirrors CoursesPage enrolled course cards */
export function CoursesGridSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading enrolled courses"
      data-testid="courses-grid-skeleton"
      className="grid grid-cols-1 md:grid-cols-3 gap-6"
    >
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="card-float p-6 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex justify-between">
              <SkeletonBone className="h-3.5 w-16 bg-wineSoft/70" />
              <SkeletonBone className="h-4 w-20 rounded-full" />
            </div>
            <SkeletonBone className="h-5 w-5/6" />
            <SkeletonBone className="h-3 w-40" />
            <div className="space-y-1.5 pt-2">
              <SkeletonBone className="h-1.5 w-full rounded-full" />
              <SkeletonBone className="h-3 w-44" />
            </div>
          </div>
          <div className="flex gap-2">
            <SkeletonBone className="h-9 flex-1 rounded-full bg-wineSoft/70" />
            <SkeletonBone className="h-9 w-24 rounded-full" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading enrolled courses...</span>
    </div>
  );
}

/** Mirrors CoursesPage available catalogue grid */
export function CatalogOfferingsSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading course catalogue"
      data-testid="catalog-offerings-skeleton"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="p-4 rounded-2xl bg-white border border-divider/60 flex items-center justify-between gap-3"
        >
          <div className="space-y-2 flex-1">
            <SkeletonBone className="h-3 w-16 bg-wineSoft/70" />
            <SkeletonBone className="h-4 w-44 max-w-full" />
            <SkeletonBone className="h-3 w-32" />
          </div>
          <SkeletonBone className="h-8 w-16 rounded-full bg-wineSoft/70 shrink-0" />
        </div>
      ))}
      <span className="sr-only">Loading course catalogue...</span>
    </div>
  );
}

/** Mirrors CourseDetailPage header, tabs, syllabus checklist, and course summary */
export function CourseDetailSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading course details"
      data-testid="course-detail-skeleton"
      className="space-y-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-3 flex-1 min-w-[260px]">
          <SkeletonBone className="h-3.5 w-28" />
          <div className="flex gap-2">
            <SkeletonBone className="h-6 w-20 rounded-full bg-wineSoft/70" />
            <SkeletonBone className="h-6 w-48 rounded-full" />
          </div>
          <SkeletonBone className="h-9 w-80 max-w-full rounded-xl" />
          <SkeletonBone className="h-4 w-96 max-w-full" />
        </div>
        <SkeletonBone className="h-10 w-32 rounded-full" />
      </div>

      <div className="flex gap-2 border-b border-divider pb-3">
        <SkeletonBone className="h-9 w-44 rounded-full bg-wineSoft/70" />
        <SkeletonBone className="h-9 w-48 rounded-full" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 card-float p-6 space-y-5">
          <div className="flex justify-between gap-3">
            <div className="space-y-1.5">
              <SkeletonBone className="h-5 w-44" />
              <SkeletonBone className="h-3 w-64" />
            </div>
            <SkeletonBone className="h-7 w-24 rounded-full bg-wineSoft/70" />
          </div>
          <SkeletonBone className="h-2 w-full rounded-full" />
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-body flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1">
                  <SkeletonBone className="w-4 h-4 rounded" />
                  <SkeletonBone className="h-3.5 w-3/4" />
                </div>
                <SkeletonBone className="h-3 w-16" />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <div className="card-float p-6 space-y-3">
            <SkeletonBone className="h-4 w-32" />
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="flex justify-between">
                <SkeletonBone className="h-3 w-24" />
                <SkeletonBone className="h-3 w-28" />
              </div>
            ))}
          </div>
          <div className="card-float p-6 space-y-2.5">
            <SkeletonBone className="h-4 w-48" />
            <SkeletonBone className="h-3 w-full" />
            <SkeletonBone className="h-3 w-5/6" />
          </div>
        </div>
      </div>
      <span className="sr-only">Loading course details and syllabus topics...</span>
    </div>
  );
}

/** Mirrors Exam Timetable cards on CoursesPage and rows in ExamTimetableModal */
export function ExamTimetableSkeleton({ variant = 'cards' }: { variant?: 'cards' | 'rows' }) {
  if (variant === 'rows') {
    return (
      <div
        role="status"
        aria-label="Loading exam timetable"
        data-testid="exam-timetable-skeleton"
        className="space-y-2.5"
      >
        {[1, 2, 3].map((idx) => (
          <div key={idx} className="p-3.5 rounded-xl bg-body flex items-center justify-between gap-3">
            <div className="space-y-1.5 flex-1">
              <div className="flex gap-2">
                <SkeletonBone className="h-4 w-16 rounded-full bg-wineSoft/70" />
                <SkeletonBone className="h-4 w-20" />
                <SkeletonBone className="h-4 w-32" />
              </div>
              <SkeletonBone className="h-3 w-36" />
            </div>
            <div className="flex gap-2">
              <SkeletonBone className="h-6 w-12 rounded-full" />
              <SkeletonBone className="h-6 w-12 rounded-full" />
            </div>
          </div>
        ))}
        <span className="sr-only">Loading your exam timetable...</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading exam timetable"
      data-testid="exam-timetable-skeleton"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      {[1, 2, 3].map((idx) => (
        <div key={idx} className="p-4 rounded-2xl bg-body space-y-3">
          <div className="flex justify-between gap-2">
            <div className="space-y-1.5 flex-1">
              <SkeletonBone className="h-3.5 w-28 bg-wineSoft/70" />
              <SkeletonBone className="h-4 w-40" />
              <SkeletonBone className="h-3 w-32" />
            </div>
            <SkeletonBone className="h-6 w-12 rounded-full bg-wineSoft/70" />
          </div>
          <div className="flex gap-2 pt-2 border-t border-divider/50">
            <SkeletonBone className="h-7 flex-1 rounded-full bg-white" />
            <SkeletonBone className="h-7 flex-1 rounded-full bg-white" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading exam timetable...</span>
    </div>
  );
}

/** Mirrors PodsPartnersPage 2-column Course Pod cards */
export function PodsGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading Course Pods"
      data-testid="pods-grid-skeleton"
      className="grid grid-cols-1 md:grid-cols-2 gap-6"
    >
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="card-float p-6 space-y-4">
          <div className="flex justify-between">
            <SkeletonBone className="h-3.5 w-20 bg-wineSoft/70" />
            <SkeletonBone className="h-5 w-24 rounded-full bg-wineSoft/70" />
          </div>
          <div className="space-y-2">
            <SkeletonBone className="h-5 w-48" />
            <SkeletonBone className="h-3.5 w-full" />
            <SkeletonBone className="h-3 w-56" />
          </div>
          <div className="flex justify-between gap-2 pt-3 border-t border-divider/60">
            <SkeletonBone className="h-8 w-24 rounded-full" />
            <SkeletonBone className="h-8 w-24 rounded-full bg-wineSoft/70" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading Course Pods...</span>
    </div>
  );
}

/** Mirrors Pod Details modal body */
export function PodDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading pod details" className="space-y-4">
      <div className="flex gap-2">
        <SkeletonBone className="h-6 w-24 rounded-full bg-wineSoft/70" />
        <SkeletonBone className="h-6 w-16 rounded-full" />
        <SkeletonBone className="h-6 w-24 rounded-full" />
      </div>
      <div className="p-4 rounded-2xl bg-body space-y-2">
        <SkeletonBone className="h-3.5 w-24" />
        <SkeletonBone className="h-3.5 w-full" />
        <SkeletonBone className="h-3 w-2/3" />
      </div>
      <div className="space-y-2">
        {[1, 2].map((idx) => (
          <div key={idx} className="p-3 rounded-xl bg-body flex items-center gap-3">
            <SkeletonBone className="w-8 h-8 rounded-full bg-wineSoft/70 shrink-0" />
            <div className="space-y-1.5 flex-1">
              <SkeletonBone className="h-3.5 w-36" />
              <SkeletonBone className="h-3 w-28" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading pod details and members...</span>
    </div>
  );
}

/** Mirrors SettingsPage profile summary card while hydrating */
export function SettingsProfileSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading account profile"
      data-testid="settings-profile-skeleton"
      className="card-float p-6 sm:p-7 flex flex-wrap items-center justify-between gap-4"
    >
      <div className="flex items-center gap-4">
        <SkeletonBone className="w-14 h-14 rounded-full bg-wineSoft/70 shrink-0" />
        <div className="space-y-2">
          <SkeletonBone className="h-6 w-44 rounded-lg" />
          <SkeletonBone className="h-3.5 w-60" />
        </div>
      </div>
      <SkeletonBone className="h-9 w-24 rounded-full" />
      <span className="sr-only">Loading your profile details...</span>
    </div>
  );
}

/** Mirrors StudyTimerPage: Scheduled Study Block clock + allocated study block cards */
export function StudyTimerSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading study blocks"
      data-testid="study-timer-skeleton"
      className="space-y-6"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="card-float p-5 flex flex-col justify-between gap-4 border border-divider/40"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <SkeletonBone tone="wine" className="h-4 w-20 rounded-full" />
                <SkeletonBone className="h-5 w-16 rounded-full" />
              </div>
              <div className="space-y-1.5">
                <SkeletonBone className="h-5 w-4/5" />
                <SkeletonBone className="h-3.5 w-36" />
              </div>
              <SkeletonBone className="h-3 w-48" />
              <SkeletonBone className="h-2 w-full rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-divider/50">
              <SkeletonBone className="h-4 w-24" />
              <div className="flex items-center gap-1.5">
                <SkeletonBone className="w-8 h-8 rounded-full" />
                <SkeletonBone className="w-8 h-8 rounded-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">Loading your scheduled study blocks...</span>
    </div>
  );
}

/** Mirrors AnalyticsPage: 4 KPI cards, SVG trend chart card, course breakdown, and session rows */
export function AnalyticsWorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading study analytics"
      data-testid="analytics-workspace-skeleton"
      className="space-y-8"
    >
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className={idx === 3 ? 'rounded-2xl bg-wineSoft p-6 space-y-3' : 'card-float p-6 space-y-3'}
          >
            <div className="flex items-center justify-between">
              <SkeletonBone tone={idx === 3 ? 'wine' : 'oat'} className="h-3 w-24" />
              <SkeletonBone tone={idx === 3 ? 'wine' : 'oat'} className="w-4 h-4 rounded-md" />
            </div>
            <SkeletonBone tone={idx === 3 ? 'wine' : 'oat'} className="h-8 w-28 rounded-xl" />
            <SkeletonBone tone={idx === 3 ? 'wine' : 'oat'} className="h-3 w-40 max-w-full" />
          </div>
        ))}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 card-float p-6 sm:p-7 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1.5">
              <SkeletonBone className="h-5 w-44" />
              <SkeletonBone className="h-3 w-56" />
            </div>
            <SkeletonBone tone="wine" className="h-6 w-28 rounded-full" />
          </div>
          <div className="space-y-6 pt-2">
            {[1, 2, 3, 4].map((line) => (
              <div key={line} className="flex items-center gap-3">
                <SkeletonBone className="h-2.5 w-8 shrink-0" />
                <div className="h-px flex-1 bg-divider/60" />
              </div>
            ))}
            <div className="flex items-center justify-between pl-11 pt-1">
              {[1, 2, 3, 4, 5, 6, 7].map((tick) => (
                <SkeletonBone key={tick} className="h-3 w-7" />
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 card-float p-6 sm:p-7 space-y-5">
          <div className="space-y-1.5">
            <SkeletonBone className="h-5 w-36" />
            <SkeletonBone className="h-3 w-48" />
          </div>
          <div className="space-y-4">
            {[1, 2, 3].map((row) => (
              <div key={row} className="space-y-2">
                <div className="flex justify-between gap-2">
                  <SkeletonBone className="h-3.5 w-32" />
                  <SkeletonBone tone="wine" className="h-3.5 w-12" />
                </div>
                <SkeletonBone className="h-2.5 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="card-float p-6 sm:p-7 space-y-4">
        <div className="space-y-1.5">
          <SkeletonBone className="h-5 w-44" />
          <SkeletonBone className="h-3 w-56" />
        </div>
        <div className="divide-y divide-divider/60">
          {[1, 2, 3].map((row) => (
            <div key={row} className="py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 flex-1 min-w-0">
                <SkeletonBone tone="wine" className="w-9 h-9 rounded-xl shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <SkeletonBone className="h-3.5 w-48 max-w-full" />
                  <SkeletonBone className="h-3 w-32" />
                </div>
              </div>
              <SkeletonBone className="h-6 w-16 rounded-full shrink-0" />
            </div>
          ))}
        </div>
      </section>
      <span className="sr-only">Loading your study analytics...</span>
    </div>
  );
}

/** Mirrors LibraryPage shelf rows (offline items, course materials, notes, bookmarks) */
export function LibraryShelfSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading your saved library"
      data-testid="library-shelf-skeleton"
      className="space-y-3"
    >
      {[1, 2, 3].map((idx) => (
        <div
          key={idx}
          className="p-4 rounded-xl bg-body flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-2 flex-1 min-w-[200px]">
            <div className="flex items-center gap-2">
              <SkeletonBone tone="wine" className="h-4 w-16 rounded-full" />
              <SkeletonBone className="h-4 w-24 rounded-full" />
            </div>
            <SkeletonBone className="h-4 w-64 max-w-full" />
            <SkeletonBone className="h-3 w-44" />
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <SkeletonBone tone="wine" className="h-8 w-28 rounded-full" />
            <SkeletonBone className="h-8 w-20 rounded-full" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading your saved library...</span>
    </div>
  );
}

/** Mirrors PodWorkspacePage header, 6-tab bar, and workspace cards */
export function PodWorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading Course Pod workspace"
      data-testid="pod-workspace-skeleton"
      className="space-y-7"
    >
      <div className="space-y-4">
        <SkeletonBone className="h-3.5 w-32" />
        <div className="card-float p-6 sm:p-7 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-3 flex-1 min-w-[240px]">
              <div className="flex flex-wrap gap-2">
                <SkeletonBone tone="wine" className="h-6 w-20 rounded-full" />
                <SkeletonBone className="h-6 w-36 rounded-full" />
                <SkeletonBone className="h-6 w-24 rounded-full" />
              </div>
              <SkeletonBone className="h-8 w-72 max-w-full rounded-xl" />
              <SkeletonBone className="h-4 w-96 max-w-full" />
              <SkeletonBone className="h-3.5 w-48" />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <SkeletonBone className="h-9 w-24 rounded-full" />
              <SkeletonBone className="h-9 w-28 rounded-full" />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 border-b border-divider pb-3">
        {[1, 2, 3, 4, 5, 6].map((tab) => (
          <SkeletonBone
            key={tab}
            tone={tab === 1 ? 'wine' : 'oat'}
            className="h-9 w-24 rounded-full shrink-0"
          />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 card-float p-6 space-y-4">
          <SkeletonBone className="h-5 w-40" />
          <div className="space-y-2.5">
            <SkeletonBone className="h-3.5 w-full" />
            <SkeletonBone className="h-3.5 w-5/6" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            {[1, 2, 3, 4].map((stat) => (
              <div key={stat} className="p-3.5 rounded-xl bg-body space-y-2">
                <SkeletonBone className="h-3 w-16" />
                <SkeletonBone className="h-6 w-10" />
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-4 card-float p-6 space-y-3">
          <SkeletonBone className="h-5 w-32" />
          {[1, 2, 3].map((member) => (
            <div key={member} className="p-3 rounded-xl bg-body flex items-center gap-3">
              <SkeletonBone tone="wine" className="w-8 h-8 rounded-full shrink-0" />
              <div className="space-y-1.5 flex-1">
                <SkeletonBone className="h-3.5 w-28" />
                <SkeletonBone className="h-3 w-20" />
              </div>
            </div>
          ))}
        </div>
      </div>
      <span className="sr-only">Loading Course Pod workspace...</span>
    </div>
  );
}

/** Mirrors Pod conversation message bubbles while initial chat loads */
export function PodMessagesSkeleton() {
  return (
    <div role="status" aria-live="polite" aria-label="Loading messages" className="space-y-4">
      {[
        { mine: false, width: 'w-3/4' },
        { mine: true, width: 'w-2/3' },
        { mine: false, width: 'w-3/5' }
      ].map((item, idx) => (
        <div key={idx} className={`flex flex-col ${item.mine ? 'items-end' : 'items-start'}`}>
          <div
            className={`${item.width} max-w-[420px] rounded-2xl p-4 space-y-2 ${
              item.mine ? 'bg-wineSoft/70 rounded-br-md' : 'bg-white border border-divider/60 rounded-bl-md'
            }`}
          >
            <div className="flex items-center justify-between gap-4">
              <SkeletonBone tone={item.mine ? 'wine' : 'oat'} className="h-3 w-20" />
              <SkeletonBone tone={item.mine ? 'wine' : 'oat'} className="h-2.5 w-12" />
            </div>
            <SkeletonBone tone={item.mine ? 'wine' : 'oat'} className="h-3.5 w-full" />
            <SkeletonBone tone={item.mine ? 'wine' : 'oat'} className="h-3.5 w-4/5" />
          </div>
        </div>
      ))}
      <span className="sr-only">Loading conversation...</span>
    </div>
  );
}
