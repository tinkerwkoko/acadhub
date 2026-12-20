/**
 * Reusable, accessible, reduced-motion skeleton loading components that mirror
 * actual AcadHub editorial layouts, card dimensions, spacing, and typography hierarchy.
 *
 * All pulse animations respect `prefers-reduced-motion` via `motion-reduce:animate-none`.
 */

interface SkeletonBoneProps {
  className?: string;
}

export function SkeletonBone({ className = '' }: SkeletonBoneProps) {
  return (
    <div
      aria-hidden="true"
      className={`rounded-lg bg-oat/80 animate-pulse motion-reduce:animate-none ${className}`.trim()}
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
