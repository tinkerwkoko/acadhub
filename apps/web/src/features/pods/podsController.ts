import type {
  CoursePodDetail,
  CoursePodMember,
  CoursePodSummary,
  CreateCoursePodPayload,
  PodJoinPolicy,
  PodStatus,
  UpdateCoursePodPayload
} from '../../lib/apiClient';

export interface CreatePodFormState {
  courseOfferingId: string;
  name: string;
  description: string;
  checkInSlot: string;
  maxMembers: number;
}

export interface EditPodFormState {
  name: string;
  description: string;
  checkInSlot: string;
  maxMembers: number;
  status: PodStatus;
}

export function getJoinPolicyLabel(joinPolicy: PodJoinPolicy): string {
  return joinPolicy === 'approval_required'
    ? 'Approval required · Direct join unavailable'
    : 'Open to coursemates';
}

export function buildCreatePodPayload(
  form: CreatePodFormState
): { ok: true; payload: CreateCoursePodPayload } | { ok: false; error: string } {
  if (!form.courseOfferingId.trim()) {
    return { ok: false, error: 'Please choose one of your enrolled courses.' };
  }

  const name = form.name.trim();
  if (name.length < 3 || name.length > 80) {
    return { ok: false, error: 'Pod name must be between 3 and 80 characters.' };
  }

  const checkInSlot = form.checkInSlot.trim();
  if (checkInSlot.length < 2 || checkInSlot.length > 80) {
    return { ok: false, error: 'Check-in slot must be between 2 and 80 characters.' };
  }

  const description = form.description.trim();
  if (description.length > 280) {
    return { ok: false, error: 'Description must be at most 280 characters.' };
  }

  if (!Number.isInteger(form.maxMembers) || form.maxMembers < 2 || form.maxMembers > 5) {
    return { ok: false, error: 'Maximum members must be between 2 and 5.' };
  }

  return {
    ok: true,
    payload: {
      courseOfferingId: form.courseOfferingId.trim(),
      name,
      description: description.length > 0 ? description : null,
      checkInSlot,
      maxMembers: form.maxMembers,
      joinPolicy: 'open'
    }
  };
}

export function buildUpdatePodPayload(
  original: CoursePodDetail,
  form: EditPodFormState
): { ok: true; payload: UpdateCoursePodPayload } | { ok: false; error: string } {
  const name = form.name.trim();
  if (name.length < 3 || name.length > 80) {
    return { ok: false, error: 'Pod name must be between 3 and 80 characters.' };
  }

  const checkInSlot = form.checkInSlot.trim();
  if (checkInSlot.length < 2 || checkInSlot.length > 80) {
    return { ok: false, error: 'Check-in slot must be between 2 and 80 characters.' };
  }

  const descriptionTrimmed = form.description.trim();
  if (descriptionTrimmed.length > 280) {
    return { ok: false, error: 'Description must be at most 280 characters.' };
  }
  const normalizedDescription = descriptionTrimmed.length > 0 ? descriptionTrimmed : null;

  if (!Number.isInteger(form.maxMembers) || form.maxMembers < 2 || form.maxMembers > 5) {
    return { ok: false, error: 'Maximum members must be between 2 and 5.' };
  }
  if (form.maxMembers < original.memberCount) {
    return {
      ok: false,
      error: `Maximum members cannot be less than the current member count (${original.memberCount}).`
    };
  }

  // Intentionally omit `joinPolicy` from edits so existing `approval_required` pods
  // are never silently converted to `open` while approval workflows are unavailable.
  const patch: UpdateCoursePodPayload = {};
  if (name !== original.name) patch.name = name;
  if (normalizedDescription !== (original.description ?? null)) {
    patch.description = normalizedDescription;
  }
  if (checkInSlot !== original.checkInSlot) patch.checkInSlot = checkInSlot;
  if (form.maxMembers !== original.maxMembers) patch.maxMembers = form.maxMembers;
  if (form.status !== original.status) patch.status = form.status;

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No changes to save.' };
  }

  return { ok: true, payload: patch };
}

export function filterPodsForUi(
  pods: readonly CoursePodSummary[],
  filters: { courseOfferingId?: string; search?: string }
): CoursePodSummary[] {
  const courseFilter = filters.courseOfferingId?.trim() || '';
  const searchLower = filters.search?.trim().toLowerCase() || '';

  return pods.filter((pod) => {
    if (courseFilter && pod.course.courseOfferingId !== courseFilter) {
      return false;
    }
    if (!searchLower) {
      return true;
    }
    const haystack = [
      pod.course.courseCode,
      pod.course.title,
      pod.name,
      pod.description ?? '',
      pod.checkInSlot,
      pod.creator.fullName
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(searchLower);
  });
}

export function getDisplayInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || 'ST'
  );
}

export function canJoinPod(pod: CoursePodSummary): boolean {
  return !pod.isMember && pod.status === 'active' && pod.joinPolicy === 'open' && !pod.isFull;
}

export function canLeavePod(pod: CoursePodSummary): boolean {
  return pod.isMember && !pod.isCreator;
}

export function canRemoveMember(pod: CoursePodDetail, member: CoursePodMember): boolean {
  return pod.isCreator && !member.isCreator;
}
