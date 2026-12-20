import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CoursePodDetail, CoursePodSummary } from '../../lib/apiClient';
import {
  buildCreatePodPayload,
  buildUpdatePodPayload,
  canJoinPod,
  canLeavePod,
  canRemoveMember,
  filterPodsForUi,
  getDisplayInitials,
  getJoinPolicyLabel
} from './podsController';

const COURSE_301_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COURSE_305_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const POD_1_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CREATOR_ID = '11111111-1111-4111-8111-111111111111';
const MEMBER_ID = '22222222-2222-4222-8222-222222222222';

function makePodSummary(overrides?: Partial<CoursePodSummary>): CoursePodSummary {
  return {
    id: POD_1_ID,
    name: 'CSC 301 Algorithms Sprint',
    description: 'Past questions & recursion drills.',
    checkInSlot: 'Tue & Thu · 7:00 PM',
    joinPolicy: 'open',
    maxMembers: 5,
    memberCount: 2,
    isFull: false,
    status: 'active',
    course: {
      courseOfferingId: COURSE_301_ID,
      courseCode: 'CSC 301',
      title: 'Data Structures & Algorithms',
      academicLevel: '300L',
      semester: 'first'
    },
    creator: {
      id: CREATOR_ID,
      fullName: 'Adaeze Okafor',
      firstName: 'Adaeze',
      studyTier: 'Silver'
    },
    isCreator: false,
    isMember: false,
    myRole: null,
    lastActivityAt: '2026-12-14T10:00:00.000Z',
    createdAt: '2026-12-14T10:00:00.000Z',
    ...overrides
  };
}

function makePodDetail(overrides?: Partial<CoursePodDetail>): CoursePodDetail {
  return {
    ...makePodSummary(),
    isCreator: true,
    isMember: true,
    myRole: 'leader',
    members: [
      {
        userId: CREATOR_ID,
        fullName: 'Adaeze Okafor',
        firstName: 'Adaeze',
        studyTier: 'Silver',
        role: 'leader',
        joinedAt: '2026-12-14T10:00:00.000Z',
        isCreator: true
      },
      {
        userId: MEMBER_ID,
        fullName: 'Tunde Bakare',
        firstName: 'Tunde',
        studyTier: 'Bronze',
        role: 'member',
        joinedAt: '2026-12-14T10:05:00.000Z',
        isCreator: false
      }
    ],
    ...overrides
  };
}

describe('Course Pods frontend controller and page hygiene', () => {
  it('validates create pod form inputs and builds normalized API payloads', () => {
    expect(
      buildCreatePodPayload({
        courseOfferingId: '',
        name: 'Valid Pod',
        description: '',
        checkInSlot: 'Mon 7pm',
        maxMembers: 5
      }).ok
    ).toBe(false);

    expect(
      buildCreatePodPayload({
        courseOfferingId: COURSE_301_ID,
        name: 'AB',
        description: '',
        checkInSlot: 'Mon 7pm',
        maxMembers: 5
      }).ok
    ).toBe(false);

    expect(
      buildCreatePodPayload({
        courseOfferingId: COURSE_301_ID,
        name: 'Valid Pod',
        description: '',
        checkInSlot: 'Mon 7pm',
        maxMembers: 6
      }).ok
    ).toBe(false);

    const built = buildCreatePodPayload({
      courseOfferingId: COURSE_301_ID,
      name: '  CSC 301 Recursion Pod  ',
      description: '   ',
      checkInSlot: ' Tue & Thu · 7:00 PM ',
      maxMembers: 4
    });
    expect(built).toEqual({
      ok: true,
      payload: {
        courseOfferingId: COURSE_301_ID,
        name: 'CSC 301 Recursion Pod',
        description: null,
        checkInSlot: 'Tue & Thu · 7:00 PM',
        maxMembers: 4,
        joinPolicy: 'open'
      }
    });
  });

  it('builds minimal update diffs, blocks shrinking maxMembers below memberCount, and never silently converts approval_required pods to open', () => {
    const detail = makePodDetail({ memberCount: 3, maxMembers: 5, joinPolicy: 'approval_required' });

    // Unchanged form rejected
    expect(
      buildUpdatePodPayload(detail, {
        name: detail.name,
        description: detail.description ?? '',
        checkInSlot: detail.checkInSlot,
        maxMembers: detail.maxMembers,
        status: detail.status
      }).ok
    ).toBe(false);

    // Reducing maxMembers below current memberCount (3) rejected
    const shrinkRes = buildUpdatePodPayload(detail, {
      name: detail.name,
      description: detail.description ?? '',
      checkInSlot: detail.checkInSlot,
      maxMembers: 2,
      status: detail.status
    });
    expect(shrinkRes.ok).toBe(false);

    // Partial change produces minimal patch WITHOUT touching joinPolicy
    const validRes = buildUpdatePodPayload(detail, {
      name: 'CSC 301 Exam Sprint',
      description: detail.description ?? '',
      checkInSlot: detail.checkInSlot,
      maxMembers: 4,
      status: 'inactive'
    });
    expect(validRes).toEqual({
      ok: true,
      payload: {
        name: 'CSC 301 Exam Sprint',
        maxMembers: 4,
        status: 'inactive'
      }
    });
    if (validRes.ok) {
      expect('joinPolicy' in validRes.payload).toBe(false);
    }
  });

  it('filters pods by enrolled courseOfferingId and search terms and enforces membership action guards', () => {
    const pod301 = makePodSummary();
    const pod305 = makePodSummary({
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      name: 'OS Kernel Circle',
      description: 'Paging and deadlock drills',
      course: {
        courseOfferingId: COURSE_305_ID,
        courseCode: 'CSC 305',
        title: 'Operating Systems',
        academicLevel: '300L',
        semester: 'first'
      }
    });

    expect(filterPodsForUi([pod301, pod305], { courseOfferingId: COURSE_305_ID })).toEqual([
      pod305
    ]);
    expect(filterPodsForUi([pod301, pod305], { search: 'recursion' })).toEqual([pod301]);
    expect(filterPodsForUi([pod301, pod305], { search: 'adaeze' })).toHaveLength(2);

    // Membership capability checks
    expect(canJoinPod(pod301)).toBe(true);
    expect(canJoinPod(makePodSummary({ isFull: true }))).toBe(false);
    expect(canJoinPod(makePodSummary({ joinPolicy: 'approval_required' }))).toBe(false);
    expect(canJoinPod(makePodSummary({ status: 'inactive' }))).toBe(false);
    expect(canJoinPod(makePodSummary({ isMember: true }))).toBe(false);

    expect(canLeavePod(makePodSummary({ isMember: true, isCreator: false }))).toBe(true);
    expect(canLeavePod(makePodSummary({ isMember: true, isCreator: true }))).toBe(false);
    expect(canLeavePod(makePodSummary({ isMember: false }))).toBe(false);

    const creatorDetail = makePodDetail({ isCreator: true });
    expect(canRemoveMember(creatorDetail, creatorDetail.members[0]!)).toBe(false);
    expect(canRemoveMember(creatorDetail, creatorDetail.members[1]!)).toBe(true);

    const memberDetail = makePodDetail({ isCreator: false });
    expect(canRemoveMember(memberDetail, memberDetail.members[1]!)).toBe(false);

    expect(getDisplayInitials('Adaeze Okafor')).toBe('AO');
    expect(getJoinPolicyLabel('open')).toBe('Open to coursemates');
    expect(getJoinPolicyLabel('approval_required')).toBe(
      'Approval required · Direct join unavailable'
    );
  });

  it('removes hardcoded COURSE_CATALOG and unsupported approval-based form controls while keeping all form labels associated', () => {
    const pageSource = readFileSync(
      resolve(process.cwd(), 'src/features/pods/PodsPartnersPage.tsx'),
      'utf8'
    );

    expect(pageSource).not.toContain('COURSE_CATALOG');
    expect(pageSource).not.toContain('pod-create-policy');
    expect(pageSource).not.toContain('pod-edit-policy');
    expect(pageSource).not.toContain('<option value="approval_required">');
    expect(pageSource).toContain('Direct Join Unavailable');
    expect(pageSource).toContain('apiClient.fetchPods');
    expect(pageSource).toContain('apiClient.createPod');
    expect(pageSource).toContain('apiClient.joinPod');
    expect(pageSource).toContain('apiClient.leavePod');
    expect(pageSource).toContain('apiClient.removePodMember');

    const labelTags = pageSource.match(/<label\b[^>]*>/g) ?? [];
    expect(labelTags.length).toBeGreaterThan(0);
    for (const tag of labelTags) {
      expect(tag).toMatch(/\bhtmlFor=/);
    }
  });
});
