import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PartnerDmMessageItem, PartnerDmThreadSummary } from '../../lib/apiClient';
import {
  countPendingPartnerActions,
  formatAcademicLine,
  formatPartnerReplySnippet,
  formatRequestExpiry,
  getCompatibilityBadgeClass,
  mergePartnerDmMessages,
  sortPartnerThreadsForInbox
} from './matchingController';

describe('Module 5 Study Partner Matching & Partner DM Frontend Controller', () => {
  it('formats academic profile summaries and compatibility badge classes cleanly', () => {
    expect(
      formatAcademicLine({
        institutionShortName: 'LASU',
        departmentName: 'Computer Science',
        academicLevel: '300L',
        programmeType: 'full_time'
      })
    ).toBe('LASU · Computer Science · 300L Full-Time');

    expect(
      formatAcademicLine({
        institutionShortName: null,
        departmentName: null,
        academicLevel: null,
        programmeType: null
      })
    ).toBe('AcadHub Student');

    expect(getCompatibilityBadgeClass('high')).toContain('bg-wineSoft');
    expect(getCompatibilityBadgeClass('good')).toContain('bg-oat');
  });

  it('formats request expiry labels and pending counts accurately', () => {
    const now = Date.parse('2026-12-26T10:00:00.000Z');
    expect(formatRequestExpiry('2026-12-26T09:00:00.000Z', now)).toBe('Expired');
    expect(formatRequestExpiry('2026-12-26T15:00:00.000Z', now)).toBe('5h left');
    expect(formatRequestExpiry('2026-12-29T10:00:00.000Z', now)).toBe('3d left');
    expect(countPendingPartnerActions({ incoming: [{} as never], outgoing: [{} as never, {} as never] })).toBe(3);
  });

  it('sorts 1-to-1 partner inbox threads by latest message activity descending', () => {
    const t1 = {
      threadId: 't1',
      lastActivityAt: '2026-12-26T08:00:00.000Z',
      latestMessage: { createdAt: '2026-12-26T08:00:00.000Z' }
    } as PartnerDmThreadSummary;
    const t2 = {
      threadId: 't2',
      lastActivityAt: '2026-12-26T09:30:00.000Z',
      latestMessage: { createdAt: '2026-12-26T09:30:00.000Z' }
    } as PartnerDmThreadSummary;

    const sorted = sortPartnerThreadsForInbox([t1, t2]);
    expect(sorted.map((t) => t.threadId)).toEqual(['t2', 't1']);
  });

  it('merges polled partner DM messages deduplicated in chronological order and formats deleted snippets', () => {
    const m1 = {
      id: 'm1',
      createdAt: '2026-12-26T08:00:00.000Z',
      body: 'Hello',
      isDeleted: false
    } as PartnerDmMessageItem;
    const m2 = {
      id: 'm2',
      createdAt: '2026-12-26T08:05:00.000Z',
      body: 'Ready for CSC 301?',
      isDeleted: false
    } as PartnerDmMessageItem;

    const res = mergePartnerDmMessages([m1], [m1, m2]);
    expect(res.newlyAddedCount).toBe(1);
    expect(res.merged.map((m) => m.id)).toEqual(['m1', 'm2']);
    expect(formatPartnerReplySnippet({ body: null, isDeleted: true })).toBe(
      'This message was deleted.'
    );
  });

  it('enforces anti-blinking, anchored composer, inline edit/delete, and Messages inbox separation in components', () => {
    const dmPanel = readFileSync(
      resolve(process.cwd(), 'src/features/matching/PartnerConversationPanel.tsx'),
      'utf8'
    );
    const partnersSection = readFileSync(
      resolve(process.cwd(), 'src/features/matching/StudyPartnersSection.tsx'),
      'utf8'
    );
    const messagesPage = readFileSync(
      resolve(process.cwd(), 'src/features/messages/MessagesPage.tsx'),
      'utf8'
    );

    // Anti-blinking ref stability + zero .scrollIntoView( + mobile visualViewport adaptation
    expect(dmPanel).toContain('onAccessRevokedRef');
    expect(dmPanel).toContain('loadSeqRef');
    expect(dmPanel).not.toContain('.scrollIntoView(');
    expect(dmPanel).toContain('window.visualViewport');
    expect(dmPanel).toContain('env(safe-area-inset-bottom)');
    expect(dmPanel).toContain('Edit');
    expect(dmPanel).toContain('Delete');
    expect(dmPanel).toContain('ConfirmDialog');

    // StudyPartnersSection covers Discover, Requests, My Partners, Preferences, and Block/Remove confirmations
    expect(partnersSection).toContain('Discover');
    expect(partnersSection).toContain('Incoming Requests');
    expect(partnersSection).toContain('Sent Requests');
    expect(partnersSection).toContain('My Partners');
    expect(partnersSection).toContain('Preferences');
    expect(partnersSection).toContain('ConfirmDialog');

    // MessagesPage cleanly integrates BOTH Pod Chats and live 1-to-1 DMs
    expect(messagesPage).toContain(".fetchPods({ scope: 'mine'");
    expect(messagesPage).toContain('.fetchPartnerThreads(');
    expect(messagesPage).toContain('PodConversationPanel');
    expect(messagesPage).toContain('PartnerConversationPanel');
    expect(messagesPage).toContain('1-to-1 DMs');
  });
});
