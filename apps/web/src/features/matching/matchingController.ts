import type {
  CompatibilityTier,
  PartnerDmMessageItem,
  PartnerDmThreadSummary,
  PartnerRequestItem
} from '../../lib/apiClient';

export const STUDY_SLOT_PRESETS = [
  'Early Mornings',
  'Weekday Afternoons',
  'Weekday Evenings',
  'Weekend Afternoons',
  'Late Nights'
] as const;

export const STUDY_STYLE_LABELS: Record<'quiet' | 'discussion' | 'mixed', string> = {
  quiet: 'Quiet solo alongside',
  discussion: 'Active discussion & drills',
  mixed: 'Mixed (quiet + recap)'
};

export function formatStudyMode(mode: 'full_time' | 'part_time' | null): string {
  if (mode === 'full_time') return 'Full-Time';
  if (mode === 'part_time') return 'Part-Time';
  return '';
}

export function formatAcademicLine(person: {
  institutionShortName: string | null;
  departmentName: string | null;
  academicLevel: string | null;
  programmeType: 'full_time' | 'part_time' | null;
}): string {
  const parts: string[] = [];
  if (person.institutionShortName) parts.push(person.institutionShortName);
  if (person.departmentName) parts.push(person.departmentName);
  const levelMode = [person.academicLevel, formatStudyMode(person.programmeType)]
    .filter(Boolean)
    .join(' ');
  if (levelMode) parts.push(levelMode);
  return parts.join(' · ') || 'AcadHub Student';
}

export function getCompatibilityBadgeClass(tier: CompatibilityTier): string {
  if (tier === 'high') return 'bg-wineSoft text-wineSoftInk';
  if (tier === 'good') return 'bg-oat text-ink';
  return 'bg-body text-slateWarm border border-divider/60';
}

export function formatRequestExpiry(expiresAt: string, nowMs: number = Date.now()): string {
  const diffMs = Date.parse(expiresAt) - nowMs;
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expired';
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) return `${Math.max(1, hours)}h left`;
  const days = Math.ceil(hours / 24);
  return `${days}d left`;
}

export function sortPartnerThreadsForInbox(
  threads: PartnerDmThreadSummary[]
): PartnerDmThreadSummary[] {
  return [...threads].sort((a, b) => {
    const tA = Date.parse(a.latestMessage?.createdAt ?? a.lastActivityAt) || 0;
    const tB = Date.parse(b.latestMessage?.createdAt ?? b.lastActivityAt) || 0;
    return tB - tA;
  });
}

export function mergePartnerDmMessages(
  existing: PartnerDmMessageItem[],
  incoming: PartnerDmMessageItem[]
): { merged: PartnerDmMessageItem[]; newlyAddedCount: number } {
  const byId = new Map<string, PartnerDmMessageItem>();
  for (const m of existing) byId.set(m.id, m);

  let newlyAddedCount = 0;
  for (const m of incoming) {
    if (!byId.has(m.id)) newlyAddedCount += 1;
    byId.set(m.id, m);
  }

  const merged = Array.from(byId.values()).sort((a, b) => {
    const diff = Date.parse(a.createdAt) - Date.parse(b.createdAt);
    if (diff !== 0) return diff;
    return a.id.localeCompare(b.id);
  });

  return { merged, newlyAddedCount };
}

export function formatPartnerReplySnippet(msg: {
  body: string | null;
  isDeleted: boolean;
}): string {
  if (msg.isDeleted) return 'This message was deleted.';
  const text = (msg.body ?? '').trim();
  if (!text) return 'Message';
  return text.length > 96 ? `${text.slice(0, 95)}…` : text;
}

export function countPendingPartnerActions(requests: {
  incoming: PartnerRequestItem[];
  outgoing: PartnerRequestItem[];
}): number {
  return requests.incoming.length + requests.outgoing.length;
}
