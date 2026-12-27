import { MIN_ANALYTICS_COHORT_SIZE, type AnalyticsEventName } from '@acadhub/shared';

export interface FunnelRawEvent {
  actorKey: string;
  eventName: string;
  createdAtMs: number;
}

export interface FunnelStepMetric {
  stepIndex: number;
  eventName: string;
  entered: number;
  completed: number;
  droppedOff: number;
  stepConversionPct: number;
  overallConversionPct: number;
  dropOffPct: number;
  medianSecondsFromPrev: number | null;
}

export interface ComputedFunnelResult {
  totalEntered: number;
  totalCompleted: number;
  overallConversionPct: number;
  suppressed: boolean;
  suppressionReason: string | null;
  steps: FunnelStepMetric[];
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
  }
  return Math.round(sorted[mid]! * 10) / 10;
}

function roundPct(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 1000) / 10;
}

/**
 * Computes strictly ordered per-actor progression across funnel steps.
 * An actor counts at step i only if they completed step i-1 at or before step i.
 */
export function computeFunnelMetrics(
  events: readonly FunnelRawEvent[],
  steps: readonly AnalyticsEventName[],
  options?: { enforceSmallCohortSuppression?: boolean; minCohortSize?: number }
): ComputedFunnelResult {
  if (steps.length === 0) {
    return {
      totalEntered: 0,
      totalCompleted: 0,
      overallConversionPct: 0,
      suppressed: false,
      suppressionReason: null,
      steps: []
    };
  }

  const eventsByActor = new Map<string, Map<string, number[]>>();
  for (const ev of events) {
    let byEvent = eventsByActor.get(ev.actorKey);
    if (!byEvent) {
      byEvent = new Map();
      eventsByActor.set(ev.actorKey, byEvent);
    }
    let times = byEvent.get(ev.eventName);
    if (!times) {
      times = [];
      byEvent.set(ev.eventName, times);
    }
    times.push(ev.createdAtMs);
  }

  for (const byEvent of eventsByActor.values()) {
    for (const times of byEvent.values()) {
      times.sort((a, b) => a - b);
    }
  }

  const stepReachedCounts = new Array<number>(steps.length).fill(0);
  const stepDurationsSec: number[][] = steps.map(() => []);

  for (const byEvent of eventsByActor.values()) {
    let prevTime = -Infinity;
    for (let i = 0; i < steps.length; i += 1) {
      const times = byEvent.get(steps[i]!);
      if (!times) break;
      const nextTime = times.find((t) => t >= prevTime);
      if (nextTime === undefined) break;
      stepReachedCounts[i] = (stepReachedCounts[i] ?? 0) + 1;
      if (i > 0 && Number.isFinite(prevTime)) {
        stepDurationsSec[i]!.push(Math.max(0, (nextTime - prevTime) / 1000));
      }
      prevTime = nextTime;
    }
  }

  const totalEntered = stepReachedCounts[0] ?? 0;
  const totalCompleted = stepReachedCounts[steps.length - 1] ?? 0;
  const minCohort = options?.minCohortSize ?? MIN_ANALYTICS_COHORT_SIZE;

  if (options?.enforceSmallCohortSuppression && totalEntered > 0 && totalEntered < minCohort) {
    return {
      totalEntered: 0,
      totalCompleted: 0,
      overallConversionPct: 0,
      suppressed: true,
      suppressionReason: `Cohort has fewer than ${minCohort} unique students and is suppressed for privacy.`,
      steps: steps.map((eventName, idx) => ({
        stepIndex: idx,
        eventName,
        entered: 0,
        completed: 0,
        droppedOff: 0,
        stepConversionPct: 0,
        overallConversionPct: 0,
        dropOffPct: 0,
        medianSecondsFromPrev: null
      }))
    };
  }

  const computedSteps: FunnelStepMetric[] = steps.map((eventName, idx) => {
    const completed = stepReachedCounts[idx] ?? 0;
    const entered = idx === 0 ? completed : (stepReachedCounts[idx - 1] ?? 0);
    const droppedOff = idx === 0 ? 0 : Math.max(0, entered - completed);
    return {
      stepIndex: idx,
      eventName,
      entered,
      completed,
      droppedOff,
      stepConversionPct: idx === 0 ? (completed > 0 ? 100 : 0) : roundPct(completed, entered),
      overallConversionPct: roundPct(completed, totalEntered),
      dropOffPct: idx === 0 ? 0 : roundPct(droppedOff, entered),
      medianSecondsFromPrev: idx === 0 ? null : median(stepDurationsSec[idx] ?? [])
    };
  });

  return {
    totalEntered,
    totalCompleted,
    overallConversionPct: roundPct(totalCompleted, totalEntered),
    suppressed: false,
    suppressionReason: null,
    steps: computedSteps
  };
}

export interface CohortRegistration {
  userId: string;
  registeredAtMs: number;
  cohortLabel: string;
}

export interface CohortActivityRecord {
  userId: string;
  activityAtMs: number;
}

export interface CohortRetentionRow {
  cohortLabel: string;
  cohortSize: number;
  suppressed: boolean;
  day1Retained: number | null;
  day1Pct: number | null;
  day7Retained: number | null;
  day7Pct: number | null;
  day30Retained: number | null;
  day30Pct: number | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeCohortRetention(
  registrations: readonly CohortRegistration[],
  activities: readonly CohortActivityRecord[],
  minCohortSize: number = MIN_ANALYTICS_COHORT_SIZE
): CohortRetentionRow[] {
  const activitiesByUser = new Map<string, number[]>();
  for (const act of activities) {
    let list = activitiesByUser.get(act.userId);
    if (!list) {
      list = [];
      activitiesByUser.set(act.userId, list);
    }
    list.push(act.activityAtMs);
  }

  const byCohort = new Map<string, CohortRegistration[]>();
  for (const reg of registrations) {
    let list = byCohort.get(reg.cohortLabel);
    if (!list) {
      list = [];
      byCohort.set(reg.cohortLabel, list);
    }
    list.push(reg);
  }

  const rows: CohortRetentionRow[] = [];
  const sortedLabels = Array.from(byCohort.keys()).sort((a, b) => b.localeCompare(a));

  for (const cohortLabel of sortedLabels) {
    const members = byCohort.get(cohortLabel) ?? [];
    const size = members.length;

    if (size < minCohortSize) {
      rows.push({
        cohortLabel,
        cohortSize: size,
        suppressed: true,
        day1Retained: null,
        day1Pct: null,
        day7Retained: null,
        day7Pct: null,
        day30Retained: null,
        day30Pct: null
      });
      continue;
    }

    let d1 = 0;
    let d7 = 0;
    let d30 = 0;

    for (const member of members) {
      const times = activitiesByUser.get(member.userId) ?? [];
      const hasD1 = times.some(
        (t) => t >= member.registeredAtMs + DAY_MS && t < member.registeredAtMs + 2 * DAY_MS
      );
      const hasD7 = times.some(
        (t) => t >= member.registeredAtMs + 6 * DAY_MS && t <= member.registeredAtMs + 8 * DAY_MS
      );
      const hasD30 = times.some(
        (t) => t >= member.registeredAtMs + 28 * DAY_MS && t <= member.registeredAtMs + 32 * DAY_MS
      );
      if (hasD1) d1 += 1;
      if (hasD7) d7 += 1;
      if (hasD30) d30 += 1;
    }

    rows.push({
      cohortLabel,
      cohortSize: size,
      suppressed: false,
      day1Retained: d1,
      day1Pct: roundPct(d1, size),
      day7Retained: d7,
      day7Pct: roundPct(d7, size),
      day30Retained: d30,
      day30Pct: roundPct(d30, size)
    });
  }

  return rows;
}

export interface ProductInsightItem {
  category: 'drop_off' | 'low_adoption' | 'retention_correlation' | 'operational_friction';
  severity: 'high' | 'medium' | 'info';
  title: string;
  summary: string;
  evidence: Record<string, string | number>;
}

/**
 * Generates transparent, evidence-backed product intelligence insights from real metrics.
 * Explicitly distinguishes correlation from causation and never fabricates numbers.
 */
export function buildTransparentProductInsights(params: {
  onboardingFunnel: ComputedFunnelResult;
  featureAdoption: Array<{
    featureArea: string;
    activeUsers: number;
    adoptionRatePct: number;
    returningSharePct: number;
  }>;
  topErrors: Array<{ routeOrKind: string; count: number }>;
}): ProductInsightItem[] {
  const insights: ProductInsightItem[] = [];

  if (!params.onboardingFunnel.suppressed && params.onboardingFunnel.totalEntered > 0) {
    const worstStep = params.onboardingFunnel.steps
      .slice(1)
      .sort((a, b) => b.dropOffPct - a.dropOffPct)[0];
    if (worstStep && worstStep.dropOffPct > 0) {
      insights.push({
        category: 'drop_off',
        severity: worstStep.dropOffPct >= 40 ? 'high' : 'medium',
        title: `Highest onboarding drop-off before "${worstStep.eventName}"`,
        summary: `${worstStep.droppedOff} of ${worstStep.entered} students (${worstStep.dropOffPct}%) did not progress to ${worstStep.eventName}.`,
        evidence: {
          entered: worstStep.entered,
          completed: worstStep.completed,
          droppedOff: worstStep.droppedOff,
          dropOffPct: worstStep.dropOffPct
        }
      });
    }
  }

  const lowAdoption = params.featureAdoption
    .filter((f) => f.adoptionRatePct < 20)
    .sort((a, b) => a.adoptionRatePct - b.adoptionRatePct)[0];
  if (lowAdoption) {
    insights.push({
      category: 'low_adoption',
      severity: 'info',
      title: `Lowest feature adoption: ${lowAdoption.featureArea}`,
      summary: `${lowAdoption.activeUsers} active students (${lowAdoption.adoptionRatePct}% of active users) engaged with ${lowAdoption.featureArea} in the selected window.`,
      evidence: {
        featureArea: lowAdoption.featureArea,
        activeUsers: lowAdoption.activeUsers,
        adoptionRatePct: lowAdoption.adoptionRatePct
      }
    });
  }

  const topCorrelated = params.featureAdoption
    .filter((f) => f.activeUsers >= MIN_ANALYTICS_COHORT_SIZE)
    .sort((a, b) => b.returningSharePct - a.returningSharePct)[0];
  if (topCorrelated) {
    insights.push({
      category: 'retention_correlation',
      severity: 'info',
      title: `Strongest returning-user association: ${topCorrelated.featureArea}`,
      summary: `${topCorrelated.returningSharePct}% of users active in ${topCorrelated.featureArea} were returning students (observational correlation, not proven causation).`,
      evidence: {
        featureArea: topCorrelated.featureArea,
        activeUsers: topCorrelated.activeUsers,
        returningSharePct: topCorrelated.returningSharePct
      }
    });
  }

  const topError = params.topErrors[0];
  if (topError && topError.count > 0) {
    insights.push({
      category: 'operational_friction',
      severity: topError.count >= 10 ? 'high' : 'medium',
      title: `Most frequent operational failure: ${topError.routeOrKind}`,
      summary: `Recorded ${topError.count} occurrences in operational telemetry during the selected window.`,
      evidence: {
        target: topError.routeOrKind,
        occurrences: topError.count
      }
    });
  }

  return insights;
}
