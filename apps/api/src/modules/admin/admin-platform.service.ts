import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  NotFoundException
} from '@nestjs/common';
import { METRIC_DICTIONARY, MIN_ANALYTICS_COHORT_SIZE } from '@acadhub/shared';
import { sql } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import { AnalyticsService } from '../analytics/analytics.service';

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}

export function buildCsv(headers: readonly string[], rows: Array<Record<string, unknown>>): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) => headers.map((h) => escapeCsvCell(row[h])).join(','));
  return [headerLine, ...bodyLines].join('\r\n');
}

@Injectable()
export class AdminPlatformService {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly analyticsService: AnalyticsService
  ) {}

  getMetricDictionary() {
    return {
      minAnalyticsCohortSize: MIN_ANALYTICS_COHORT_SIZE,
      metrics: METRIC_DICTIONARY
    };
  }

  // ---------------------------------------------------------------------------
  // B. Users Directory & Student 360 Profile (Zero Private Notes / Chat Bodies)
  // ---------------------------------------------------------------------------
  async listUsers(
    user: AuthenticatedUser,
    params: { search?: string; status?: string; isTest?: string; limit?: number; offset?: number }
  ) {
    const needle = (params.search ?? '').trim().toLowerCase();
    const limit = Math.max(1, Math.min(params.limit ?? 30, 100));
    const offset = Math.max(0, params.offset ?? 0);
    const statusFilter = params.status?.trim() || '';
    const testFilter =
      params.isTest === 'true' ? true : params.isTest === 'false' ? false : null;

    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select
          p.id,
          p.full_name,
          u.email::text as email,
          p.role::text as role,
          p.account_status,
          p.is_test_account,
          p.academic_level,
          p.active_semester::text as active_semester,
          p.course_selection_status,
          p.onboarding_completed_steps,
          p.onboarding_total_steps,
          i.short_name as institution_short_name,
          pr.name as programme_name,
          (select count(*)::int from public.student_courses sc where sc.user_id = p.id) as enrolled_courses,
          (select count(*)::int from public.course_pod_members pm where pm.user_id = p.id) as active_pods,
          (select count(*)::int from public.study_sessions ss where ss.user_id = p.id) as study_sessions,
          p.created_at,
          p.updated_at
        from public.profiles p
        left join auth.users u on u.id = p.id
        left join public.institutions i on i.id = p.institution_id
        left join public.programmes pr on pr.id = p.programme_id
        where (${needle} = '' or lower(p.full_name) like ${'%' + needle + '%'} or lower(coalesce(u.email, '')) like ${'%' + needle + '%'})
          and (${statusFilter} = '' or p.account_status = ${statusFilter})
          and (${testFilter}::boolean is null or p.is_test_account = ${testFilter}::boolean)
        order by p.created_at desc
        limit ${limit}
        offset ${offset}
      `);
      return { users: res.rows, limit, offset };
    });
  }

  async getStudentProfile360(user: AuthenticatedUser, targetUserId: string) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const profileRes = await tx.execute(sql`
        select
          p.id,
          p.full_name,
          u.email::text as email,
          u.email_confirmed_at,
          p.role::text as role,
          p.study_tier::text as study_tier,
          p.account_status,
          p.suspended_at,
          p.suspended_reason,
          p.is_test_account,
          p.academic_level,
          p.active_semester::text as active_semester,
          p.course_selection_status,
          p.onboarding_completed_steps,
          p.onboarding_total_steps,
          p.ndpa_analytics_consent,
          i.name as institution_name,
          i.short_name as institution_short_name,
          d.name as department_name,
          pr.name as programme_name,
          pr.programme_type::text as programme_type,
          p.created_at,
          p.updated_at
        from public.profiles p
        left join auth.users u on u.id = p.id
        left join public.institutions i on i.id = p.institution_id
        left join public.departments d on d.id = p.department_id
        left join public.programmes pr on pr.id = p.programme_id
        where p.id = ${targetUserId}::uuid
        limit 1
      `);
      const profile = profileRes.rows[0];
      if (!profile) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Student account not found.' });
      }

      const [
        coursesRes,
        studyRes,
        podsRes,
        matchingRes,
        contributionsRes,
        reportsRes,
        paymentsRes,
        ticketsRes,
        privacyRes,
        timelineRes
      ] = await Promise.all([
        tx.execute(sql`
          select sc.id, sc.created_at, co.course_code as code, co.title, co.semester::text as semester
          from public.student_courses sc
          join public.course_offerings co on co.id = sc.course_offering_id
          where sc.user_id = ${targetUserId}::uuid
          order by sc.created_at desc
          limit 50
        `),
        tx.execute(sql`
          select
            count(*)::int as session_count,
            coalesce(sum(duration_seconds), 0)::bigint as total_seconds,
            max(started_at) as last_studied_at
          from public.study_sessions
          where user_id = ${targetUserId}::uuid
        `),
        tx.execute(sql`
          select sp.id, sp.name, sp.status, pm.role as member_role, pm.joined_at
          from public.course_pod_members pm
          join public.course_pods sp on sp.id = pm.pod_id
          where pm.user_id = ${targetUserId}::uuid
          order by pm.joined_at desc
          limit 20
        `),
        tx.execute(sql`
          select
            count(*) filter (where requester_id = ${targetUserId}::uuid)::int as sent_requests,
            count(*) filter (where recipient_id = ${targetUserId}::uuid)::int as received_requests,
            count(*) filter (where status = 'accepted' and (requester_id = ${targetUserId}::uuid or recipient_id = ${targetUserId}::uuid))::int as accepted_partnerships
          from public.partner_match_requests
        `),
        tx.execute(sql`
          select id, title, kind::text as kind, status, created_at
          from public.material_contributions
          where submitted_by = ${targetUserId}::uuid
          order by created_at desc
          limit 20
        `),
        tx.execute(sql`
          select id, target_type, status, severity, enforcement_action, created_at
          from public.content_reports
          where reporter_id = ${targetUserId}::uuid
          order by created_at desc
          limit 20
        `),
        tx.execute(sql`
          select id, provider, provider_reference, amount_minor, currency, status, is_sandbox, created_at
          from public.payment_transactions
          where user_id = ${targetUserId}::uuid
          order by created_at desc
          limit 20
        `),
        tx.execute(sql`
          select id, ticket_number, category, subject, priority, status, created_at
          from public.support_tickets
          where user_id = ${targetUserId}::uuid
          order by created_at desc
          limit 20
        `),
        tx.execute(sql`
          select id, request_type, status, created_at, completed_at
          from public.privacy_requests
          where user_id = ${targetUserId}::uuid
          order by created_at desc
          limit 20
        `),
        tx.execute(sql`
          select event_name, feature_area, created_at
          from public.analytics_events
          where user_id = ${targetUserId}::uuid
          order by created_at desc
          limit 40
        `)
      ]);

      return {
        profile,
        courses: coursesRes.rows,
        studySummary: studyRes.rows[0] ?? { session_count: 0, total_seconds: 0, last_studied_at: null },
        pods: podsRes.rows,
        matchingSummary: matchingRes.rows[0] ?? { sent_requests: 0, received_requests: 0, accepted_partnerships: 0 },
        contributions: contributionsRes.rows,
        reportsFiled: reportsRes.rows,
        payments: paymentsRes.rows,
        supportTickets: ticketsRes.rows,
        privacyRequests: privacyRes.rows,
        activityTimeline: timelineRes.rows,
        privacyNotice: 'Private notes, personal chat messages, DMs, passwords, and tokens are never returned.'
      };
    });
  }

  async setUserTestAccountFlag(
    user: AuthenticatedUser,
    targetUserId: string,
    isTestAccount: boolean,
    reason: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const updated = await tx.execute(sql`
        update public.profiles
        set is_test_account = ${isTestAccount}, updated_at = now()
        where id = ${targetUserId}::uuid
        returning id, is_test_account
      `);
      if (updated.rows.length === 0) {
        throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Student account not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'account_test_flag_updated',
          'profiles',
          ${targetUserId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('isTestAccount', ${isTestAccount})::jsonb,
          ${reason}::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return updated.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // C. Academic Calendar & Exam Timetable
  // ---------------------------------------------------------------------------
  async listCalendarEvents(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select id, institution_id, programme_id, academic_session, semester, event_type,
               title, description, starts_on::text as starts_on, ends_on::text as ends_on,
               status, source_note, created_at, updated_at
        from public.academic_calendar_events
        order by starts_on asc, created_at desc
        limit 200
      `);
      return { events: res.rows };
    });
  }

  async createCalendarEvent(
    user: AuthenticatedUser,
    input: {
      academicSession: string;
      semester?: string | null;
      eventType: string;
      title: string;
      description?: string | null;
      startsOn: string;
      endsOn?: string | null;
      status: string;
      sourceNote?: string | null;
    },
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        insert into public.academic_calendar_events (
          academic_session, semester, event_type, title, description, starts_on, ends_on, status, source_note, created_by
        )
        values (
          ${input.academicSession}, ${input.semester ?? null}, ${input.eventType},
          ${input.title}, ${input.description ?? null}, ${input.startsOn}::date,
          ${input.endsOn ? sql`${input.endsOn}::date` : sql`null`},
          ${input.status}, ${input.sourceNote ?? null}, ${user.id}::uuid
        )
        returning id, academic_session, semester, event_type, title, starts_on::text, ends_on::text, status
      `);
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'calendar_event_created',
          'academic_calendar_events',
          ${String((res.rows[0] as { id: string }).id)}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('title', ${input.title}, 'status', ${input.status})::jsonb,
          'Academic calendar update'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  async updateCalendarEventStatus(
    user: AuthenticatedUser,
    eventId: string,
    status: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.academic_calendar_events
        set status = ${status}, updated_at = now()
        where id = ${eventId}::uuid
        returning id, status
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'CALENDAR_EVENT_NOT_FOUND', message: 'Event not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'calendar_event_status_updated',
          'academic_calendar_events',
          ${eventId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('status', ${status})::jsonb,
          'Calendar status updated'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // D. Course Pods Management (Metadata Only, Zero Message Bodies)
  // ---------------------------------------------------------------------------
  async listPods(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select
          sp.id,
          sp.name,
          sp.status,
          sp.join_policy,
          sp.max_members,
          co.course_code,
          co.title as course_title,
          (select count(*)::int from public.course_pod_members pm where pm.pod_id = sp.id) as active_members,
          (select count(*)::int from public.chat_message_attachments cma where cma.pod_id = sp.id) as message_count,
          sp.last_activity_at as last_message_at,
          (select count(*)::int from public.pod_shared_files psf where psf.pod_id = sp.id) as file_count,
          sp.created_at
        from public.course_pods sp
        left join public.course_offerings co on co.id = sp.course_offering_id
        order by sp.created_at desc
        limit 150
      `);

      const pods = (res.rows as Array<Record<string, unknown>>).map((row) => {
        const members = Number(row.active_members ?? 0);
        const max = Math.max(1, Number(row.max_members ?? 1));
        const messages = Number(row.message_count ?? 0);
        const lastMsg = row.last_message_at ? new Date(String(row.last_message_at)).getTime() : 0;
        const daysSinceMsg = lastMsg ? (Date.now() - lastMsg) / 86_400_000 : Infinity;

        let healthBand: 'healthy' | 'quiet' | 'stalled' | 'empty' = 'empty';
        if (members === 0) healthBand = 'empty';
        else if (daysSinceMsg <= 14 && (messages >= 1 || members >= 2)) healthBand = 'healthy';
        else if (daysSinceMsg <= 30 || members / max >= 0.5) healthBand = 'quiet';
        else healthBand = 'stalled';

        return { ...row, health_band: healthBand };
      });

      return { pods };
    });
  }

  async setPodStatus(
    user: AuthenticatedUser,
    podId: string,
    status: string,
    reason: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.course_pods
        set status = ${status}
        where id = ${podId}::uuid
        returning id, status
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'POD_NOT_FOUND', message: 'Course pod not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'pod_status_updated',
          'course_pods',
          ${podId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('status', ${status})::jsonb,
          ${reason}::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // E. Learning Intelligence & Quiz Question Bank
  // ---------------------------------------------------------------------------
  async getLearningOverview(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [studyRes, materialsRes, notesRes, quizzesRes] = await Promise.all([
        tx.execute(sql`
          select
            count(*)::int as total_sessions,
            coalesce(sum(duration_seconds), 0)::bigint as total_seconds,
            count(distinct user_id)::int as active_learners
          from public.study_sessions
        `),
        tx.execute(sql`
          select
            count(*)::int as total_materials,
            count(*) filter (where is_published = true)::int as published_materials,
            coalesce(sum(file_size_bytes), 0)::bigint as total_bytes
          from public.course_materials
        `),
        tx.execute(sql`
          select
            count(*)::int as total_notes,
            count(distinct user_id)::int as users_with_notes
          from public.student_topic_notes
        `),
        tx.execute(sql`
          select
            count(*)::int as total_quizzes,
            count(*) filter (where is_published = true)::int as published_quizzes
          from public.practice_quizzes
        `)
      ]);

      const quizListRes = await tx.execute(sql`
        select
          pq.id,
          pq.canonical_course_id,
          pq.title,
          pq.academic_session,
          pq.source_tag,
          pq.is_published,
          cc.code as course_code,
          (select count(*)::int from public.shared_quiz_questions qq where qq.quiz_id = pq.id and qq.is_hidden = false) as question_count,
          (select count(*)::int from public.quiz_attempts qa where qa.quiz_id = pq.id) as attempt_count,
          pq.created_at
        from public.practice_quizzes pq
        left join public.canonical_courses cc on cc.id = pq.canonical_course_id
        order by pq.created_at desc
        limit 100
      `);

      return {
        studySummary: studyRes.rows[0] ?? { total_sessions: 0, total_seconds: 0, active_learners: 0 },
        materialsSummary: materialsRes.rows[0] ?? { total_materials: 0, published_materials: 0, total_bytes: 0 },
        notesSummary: notesRes.rows[0] ?? { total_notes: 0, users_with_notes: 0 },
        quizzesSummary: quizzesRes.rows[0] ?? { total_quizzes: 0, published_quizzes: 0 },
        quizzes: quizListRes.rows,
        privacyNotice: 'Notes intelligence is strictly metadata-only (counts only, never note text).'
      };
    });
  }

  async listQuizQuestions(user: AuthenticatedUser, quizId: string) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select id, quiz_id, question_type, source_category, prompt, is_hidden, sort_order, created_at
        from public.shared_quiz_questions
        where quiz_id = ${quizId}::uuid
        order by sort_order asc, created_at asc
        limit 200
      `);
      return { questions: res.rows };
    });
  }

  async setQuizPublished(
    user: AuthenticatedUser,
    quizId: string,
    isPublished: boolean,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.practice_quizzes
        set is_published = ${isPublished}, updated_at = now()
        where id = ${quizId}::uuid
        returning id, is_published
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'QUIZ_NOT_FOUND', message: 'Practice quiz not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'quiz_publication_updated',
          'practice_quizzes',
          ${quizId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('isPublished', ${isPublished})::jsonb,
          'Quiz publication state toggled'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  async setQuizQuestionHidden(
    user: AuthenticatedUser,
    questionId: string,
    isHidden: boolean,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.shared_quiz_questions
        set is_hidden = ${isHidden}
        where id = ${questionId}::uuid
        returning id, is_hidden
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'QUESTION_NOT_FOUND', message: 'Quiz question not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'quiz_question_visibility_updated',
          'shared_quiz_questions',
          ${questionId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('isHidden', ${isHidden})::jsonb,
          'Quiz question retired/restored'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // F. Study Partner Matching Intelligence (No DM Bodies)
  // ---------------------------------------------------------------------------
  async getMatchingOverview(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const summaryRes = await tx.execute(sql`
        select
          count(*)::int as total_requests,
          count(*) filter (where status = 'pending')::int as pending_requests,
          count(*) filter (where status = 'accepted')::int as accepted_requests,
          count(*) filter (where status = 'declined')::int as declined_requests,
          count(*) filter (where status = 'cancelled')::int as cancelled_requests
        from public.partner_match_requests
      `);
      const recentRes = await tx.execute(sql`
        select
          pmr.id,
          pmr.status,
          pmr.created_at,
          pmr.updated_at,
          s.full_name as sender_name,
          r.full_name as recipient_name
        from public.partner_match_requests pmr
        left join public.profiles s on s.id = pmr.requester_id
        left join public.profiles r on r.id = pmr.recipient_id
        order by pmr.created_at desc
        limit 50
      `);
      return {
        summary: summaryRes.rows[0] ?? {
          total_requests: 0,
          pending_requests: 0,
          accepted_requests: 0,
          declined_requests: 0,
          cancelled_requests: 0
        },
        recentRelationships: recentRes.rows,
        privacyNotice: 'DM conversation bodies are strictly excluded from administrative views.'
      };
    });
  }

  // ---------------------------------------------------------------------------
  // H. Growth, Visitor Analytics, Campaigns & Referrals
  // ---------------------------------------------------------------------------
  async getGrowthOverview(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const [visitorSummary, utmRes, campaignsRes, referralsRes] = await Promise.all([
        tx.execute(sql`
          select
            count(*)::int as total_events,
            count(distinct visitor_session_id)::int as unique_visitors,
            count(*) filter (where event_name = 'landing_view')::int as landing_views,
            count(*) filter (where event_name = 'signup_page_view')::int as signup_views,
            count(*) filter (where event_name = 'cta_click')::int as cta_clicks
          from public.visitor_events
          where environment = ${env}
        `),
        tx.execute(sql`
          select
            coalesce(utm_source, 'direct') as utm_source,
            coalesce(utm_medium, 'none') as utm_medium,
            count(distinct visitor_session_id)::int as visitors
          from public.visitor_events
          where environment = ${env}
          group by 1, 2
          order by visitors desc
          limit 20
        `),
        tx.execute(sql`
          select id, campaign_code, name, channel, utm_source, utm_medium, utm_campaign, status, starts_at, ends_at, created_at
          from public.acquisition_campaigns
          order by created_at desc
          limit 50
        `),
        tx.execute(sql`
          select id, code, description, reward_description, max_uses, uses_count, is_active, expires_at, created_at
          from public.referral_codes
          order by created_at desc
          limit 50
        `)
      ]);

      return {
        environment: env,
        visitorSummary: visitorSummary.rows[0] ?? {
          total_events: 0,
          unique_visitors: 0,
          landing_views: 0,
          signup_views: 0,
          cta_clicks: 0
        },
        utmBreakdown: utmRes.rows,
        campaigns: campaignsRes.rows,
        referrals: referralsRes.rows
      };
    });
  }

  async createCampaign(
    user: AuthenticatedUser,
    input: {
      campaignCode: string;
      name: string;
      channel: string;
      utmSource?: string | null;
      utmMedium?: string | null;
      utmCampaign?: string | null;
    },
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        insert into public.acquisition_campaigns (
          campaign_code, name, channel, utm_source, utm_medium, utm_campaign, status, created_by
        )
        values (
          ${input.campaignCode}, ${input.name}, ${input.channel},
          ${input.utmSource ?? null}, ${input.utmMedium ?? null}, ${input.utmCampaign ?? null},
          'active', ${user.id}::uuid
        )
        returning id, campaign_code, name, channel, status
      `);
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'campaign_created',
          'acquisition_campaigns',
          ${String((res.rows[0] as { id: string }).id)}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('campaignCode', ${input.campaignCode})::jsonb,
          'Campaign created'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // J. Infrastructure Metric Snapshots & Operational Alerts
  // ---------------------------------------------------------------------------
  async getInfrastructureOverview(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const [snapshotsRes, alertsRes] = await Promise.all([
        tx.execute(sql`
          select id, provider, resource_name, metric_name, metric_value, unit, window_label,
                 source, value_kind, status, error_message, captured_at
          from public.infrastructure_metric_snapshots
          where environment = ${env}
          order by captured_at desc
          limit 100
        `),
        tx.execute(sql`
          select id, alert_key, title, severity, provider, metric_name, threshold_value,
                 current_value, status, acknowledged_at, resolved_at, notes, created_at
          from public.operational_alerts
          where environment = ${env}
          order by
            case when status = 'open' then 0 when status = 'acknowledged' then 1 else 2 end,
            created_at desc
          limit 100
        `)
      ]);

      return {
        environment: env,
        providerTokensConfigured: {
          cloudflareWorkers: Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID),
          cloudflareR2: Boolean(process.env.R2_MEDIA_SIGNING_SECRET),
          renderApi: Boolean(process.env.RENDER_API_KEY),
          supabase: Boolean(process.env.SUPABASE_URL)
        },
        snapshots: snapshotsRes.rows,
        alerts: alertsRes.rows
      };
    });
  }

  async collectInfrastructureSnapshot(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    const readiness = await this.databaseService.checkReadiness();

    return this.databaseService.withUserContext(user, async (tx) => {
      await tx.execute(sql`
        insert into public.infrastructure_metric_snapshots (
          provider, resource_name, metric_name, metric_value, unit, window_label, source, value_kind, status, error_message, environment
        )
        values
          ('supabase', 'acadhub-dev', 'db_readiness_latency', ${readiness.latencyMs}, 'ms', 'live_probe', 'api_readiness_probe', 'measured', ${readiness.status === 'ok' ? 'ok' : 'error'}, ${readiness.status === 'ok' ? null : 'Readiness probe unavailable'}, ${env}),
          ('render_api', 'acadhub-api-staging', 'process_uptime_seconds', ${Math.round(process.uptime())}, 'seconds', 'live_process', 'node_process', 'measured', 'ok', null, ${env}),
          ('render_api', 'acadhub-api-staging', 'rss_memory_mb', ${Math.round(process.memoryUsage().rss / 1048576)}, 'MB', 'live_process', 'node_process', 'measured', 'ok', null, ${env}),
          ('cloudflare_workers', 'acadhub-staging', 'requests_24h', null, 'requests', '24h', 'cloudflare_analytics_api', 'unavailable', ${process.env.CLOUDFLARE_API_TOKEN ? 'error' : 'not_configured'}, ${process.env.CLOUDFLARE_API_TOKEN ? 'API adapter not yet queried' : 'CLOUDFLARE_API_TOKEN not configured on API'}, ${env}),
          ('cloudflare_r2', 'acadhub-private-media-staging', 'bucket_bytes', null, 'bytes', 'snapshot', 'cloudflare_r2_api', 'unavailable', ${process.env.CLOUDFLARE_API_TOKEN ? 'error' : 'not_configured'}, ${process.env.CLOUDFLARE_API_TOKEN ? 'API adapter not yet queried' : 'CLOUDFLARE_API_TOKEN not configured on API'}, ${env})
      `);
      return { collected: true, environment: env, dbStatus: readiness.status, dbLatencyMs: readiness.latencyMs };
    });
  }

  async updateAlertStatus(
    user: AuthenticatedUser,
    alertId: string,
    status: 'acknowledged' | 'resolved',
    notes?: string | null
  ) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.operational_alerts
        set
          status = ${status},
          acknowledged_by = case when ${status} = 'acknowledged' then ${user.id}::uuid else acknowledged_by end,
          acknowledged_at = case when ${status} = 'acknowledged' then now() else acknowledged_at end,
          resolved_by = case when ${status} = 'resolved' then ${user.id}::uuid else resolved_by end,
          resolved_at = case when ${status} = 'resolved' then now() else resolved_at end,
          notes = coalesce(${notes ?? null}, notes),
          updated_at = now()
        where id = ${alertId}::uuid
        returning id, status
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'ALERT_NOT_FOUND', message: 'Alert not found.' });
      }
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // K. Support Tickets, Announcements & Notifications
  // ---------------------------------------------------------------------------
  async listSupportTickets(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select t.id, t.ticket_number, t.user_id, p.full_name as student_name, t.category,
               t.subject, t.priority, t.status, t.sla_due_at, t.resolved_at, t.created_at, t.updated_at,
               (select count(*)::int from public.support_ticket_messages m where m.ticket_id = t.id) as message_count
        from public.support_tickets t
        left join public.profiles p on p.id = t.user_id
        order by
          case when t.status in ('open', 'in_progress') then 0 else 1 end,
          t.created_at desc
        limit 100
      `);
      return { tickets: res.rows };
    });
  }

  async createSupportTicket(
    user: AuthenticatedUser,
    input: { category: string; subject: string; priority: string; body: string; targetUserId?: string | null }
  ) {
    const ticketNumber = `ACH-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    return this.databaseService.withUserContext(user, async (tx) => {
      const created = await tx.execute(sql`
        insert into public.support_tickets (ticket_number, user_id, category, subject, priority, status)
        values (${ticketNumber}, ${input.targetUserId ? sql`${input.targetUserId}::uuid` : sql`${user.id}::uuid`}, ${input.category}, ${input.subject}, ${input.priority}, 'open')
        returning id, ticket_number, category, subject, priority, status, created_at
      `);
      const ticket = created.rows[0] as { id: string };
      await tx.execute(sql`
        insert into public.support_ticket_messages (ticket_id, author_id, author_role, body, is_internal)
        values (${ticket.id}::uuid, ${user.id}::uuid, 'admin', ${input.body}, false)
      `);
      return created.rows[0];
    });
  }

  async addTicketMessage(
    user: AuthenticatedUser,
    ticketId: string,
    body: string,
    isInternal: boolean
  ) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const msg = await tx.execute(sql`
        insert into public.support_ticket_messages (ticket_id, author_id, author_role, body, is_internal)
        values (${ticketId}::uuid, ${user.id}::uuid, 'support', ${body}, ${isInternal})
        returning id, ticket_id, author_role, body, is_internal, created_at
      `);
      await tx.execute(sql`
        update public.support_tickets set updated_at = now() where id = ${ticketId}::uuid
      `);
      return msg.rows[0];
    });
  }

  async getSupportTicketDetail(user: AuthenticatedUser, ticketId: string) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const ticketRes = await tx.execute(sql`
        select t.id, t.ticket_number, t.user_id, p.full_name as student_name, t.category,
               t.subject, t.priority, t.status, t.sla_due_at, t.resolved_at, t.created_at, t.updated_at
        from public.support_tickets t
        left join public.profiles p on p.id = t.user_id
        where t.id = ${ticketId}::uuid
        limit 1
      `);
      if (ticketRes.rows.length === 0) {
        throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Support ticket not found.' });
      }
      const messagesRes = await tx.execute(sql`
        select id, ticket_id, author_role, body, is_internal, created_at
        from public.support_ticket_messages
        where ticket_id = ${ticketId}::uuid
        order by created_at asc
      `);
      return { ticket: ticketRes.rows[0], messages: messagesRes.rows };
    });
  }

  async updateSupportTicketStatus(
    user: AuthenticatedUser,
    ticketId: string,
    status: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.support_tickets
        set status = ${status},
            resolved_at = case when ${status} in ('resolved', 'closed') then now() else resolved_at end,
            updated_at = now()
        where id = ${ticketId}::uuid
        returning id, status, resolved_at
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'TICKET_NOT_FOUND', message: 'Support ticket not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'support_ticket_status_updated',
          'support_tickets',
          ${ticketId}::text,
          'support'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('status', ${status})::jsonb,
          'Ticket status updated'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  async updateAnnouncementStatus(
    user: AuthenticatedUser,
    announcementId: string,
    status: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.platform_announcements
        set status = ${status}, updated_at = now()
        where id = ${announcementId}::uuid
        returning id, status
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'ANNOUNCEMENT_NOT_FOUND', message: 'Announcement not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'announcement_status_updated',
          'platform_announcements',
          ${announcementId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('status', ${status})::jsonb,
          'Announcement status updated'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  async listAnnouncements(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select id, title, body, target_scope, target_id, severity, status, starts_at, expires_at, created_at
        from public.platform_announcements
        order by created_at desc
        limit 100
      `);
      return { announcements: res.rows };
    });
  }

  async createAnnouncement(
    user: AuthenticatedUser,
    input: { title: string; body: string; targetScope: string; severity: string; status: string },
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        insert into public.platform_announcements (title, body, target_scope, severity, status, created_by)
        values (${input.title}, ${input.body}, ${input.targetScope}, ${input.severity}, ${input.status}, ${user.id}::uuid)
        returning id, title, target_scope, severity, status, created_at
      `);
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'announcement_created',
          'platform_announcements',
          ${String((res.rows[0] as { id: string }).id)}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('title', ${input.title}, 'status', ${input.status})::jsonb,
          'Announcement created'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  async listNotificationsOverview(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [templates, logs] = await Promise.all([
        tx.execute(sql`
          select id, template_key, category, channel, subject_template, is_active, updated_at
          from public.notification_templates
          order by category asc, template_key asc
        `),
        tx.execute(sql`
          select id, template_key, channel, status, error_category, retry_count, created_at
          from public.notification_delivery_logs
          order by created_at desc
          limit 100
        `)
      ]);
      return { templates: templates.rows, logs: logs.rows };
    });
  }

  // ---------------------------------------------------------------------------
  // L. Unified Content & File Registry (Metadata Only)
  // ---------------------------------------------------------------------------
  async listUnifiedFiles(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const [courseMaterials, contributions, podFiles] = await Promise.all([
        tx.execute(sql`
          select cm.id, cm.title, cm.kind::text as kind, cm.mime_type, cm.file_size_bytes,
                 cm.is_published, cm.r2_object_key, cc.code as course_code, cm.created_at
          from public.course_materials cm
          left join public.canonical_courses cc on cc.id = cm.canonical_course_id
          order by cm.created_at desc
          limit 100
        `),
        tx.execute(sql`
          select id, title, kind::text as kind, mime_type, file_size_bytes,
                 status, quarantine_status, cleanup_status, r2_quarantine_key, created_at
          from public.material_contributions
          order by created_at desc
          limit 100
        `),
        tx.execute(sql`
          select id, pod_id, original_filename, mime_type, file_size_bytes, created_at
          from public.pod_shared_files
          order by created_at desc
          limit 100
        `)
      ]);
      return {
        courseMaterials: courseMaterials.rows,
        contributions: contributions.rows,
        podFiles: podFiles.rows
      };
    });
  }

  // ---------------------------------------------------------------------------
  // M. Settings, Feature Flags & Privacy Requests
  // ---------------------------------------------------------------------------
  async listSettings(user: AuthenticatedUser) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const [settingsRes, historyRes] = await Promise.all([
        tx.execute(sql`
          select setting_key, environment, category, value_json, description, version, updated_at
          from public.platform_settings
          where environment = ${env}
          order by category asc, setting_key asc
        `),
        tx.execute(sql`
          select id, setting_key, environment, version, previous_value, new_value, reason, changed_at
          from public.platform_setting_history
          where environment = ${env}
          order by changed_at desc
          limit 50
        `)
      ]);
      return { environment: env, settings: settingsRes.rows, history: historyRes.rows };
    });
  }

  async updateSetting(
    user: AuthenticatedUser,
    settingKey: string,
    valueJson: unknown,
    reason: string,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const prevRes = await tx.execute(sql`
        select value_json, version from public.platform_settings
        where setting_key = ${settingKey} and environment = ${env}
        limit 1
      `);
      const prev = prevRes.rows[0] as { value_json: unknown; version: number } | undefined;
      if (!prev) {
        throw new NotFoundException({ code: 'SETTING_NOT_FOUND', message: 'Setting key not found.' });
      }
      const nextVersion = Number(prev.version) + 1;

      await tx.execute(sql`
        update public.platform_settings
        set value_json = ${JSON.stringify(valueJson)}::jsonb,
            version = ${nextVersion},
            updated_by = ${user.id}::uuid,
            updated_at = now()
        where setting_key = ${settingKey} and environment = ${env}
      `);
      await tx.execute(sql`
        insert into public.platform_setting_history (setting_key, environment, version, previous_value, new_value, changed_by, reason)
        values (${settingKey}, ${env}, ${nextVersion}, ${JSON.stringify(prev.value_json)}::jsonb, ${JSON.stringify(valueJson)}::jsonb, ${user.id}::uuid, ${reason})
      `);
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'platform_setting_updated',
          'platform_settings',
          ${settingKey}::text,
          'super_admin'::text,
          ${env}::text,
          jsonb_build_object('value', ${JSON.stringify(prev.value_json)}::jsonb)::jsonb,
          jsonb_build_object('value', ${JSON.stringify(valueJson)}::jsonb, 'version', ${nextVersion})::jsonb,
          ${reason}::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);

      return { settingKey, environment: env, version: nextVersion, valueJson };
    });
  }

  async listPrivacyRequests(user: AuthenticatedUser) {
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        select pr.id, pr.user_id, p.full_name as student_name, pr.request_type, pr.status,
               pr.requested_reason, pr.resolution_notes, pr.completed_at, pr.created_at
        from public.privacy_requests pr
        left join public.profiles p on p.id = pr.user_id
        order by pr.created_at desc
        limit 100
      `);
      return { requests: res.rows };
    });
  }

  async updatePrivacyRequest(
    user: AuthenticatedUser,
    requestId: string,
    status: string,
    resolutionNotes?: string | null,
    correlationId?: string | null
  ) {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      const res = await tx.execute(sql`
        update public.privacy_requests
        set status = ${status},
            resolution_notes = coalesce(${resolutionNotes ?? null}, resolution_notes),
            handled_by = ${user.id}::uuid,
            completed_at = case when ${status} in ('completed', 'rejected') then now() else completed_at end,
            updated_at = now()
        where id = ${requestId}::uuid
        returning id, status, completed_at
      `);
      if (res.rows.length === 0) {
        throw new NotFoundException({ code: 'PRIVACY_REQUEST_NOT_FOUND', message: 'Privacy request not found.' });
      }
      await tx.execute(sql`
        select public.write_admin_audit_log(
          'privacy_request_updated',
          'privacy_requests',
          ${requestId}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('status', ${status})::jsonb,
          ${resolutionNotes ?? 'Privacy request processed'}::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);
      return res.rows[0];
    });
  }

  // ---------------------------------------------------------------------------
  // Audited CSV Exports
  // ---------------------------------------------------------------------------
  async exportDatasetCsv(
    user: AuthenticatedUser,
    dataset: string,
    correlationId?: string | null
  ): Promise<{ filename: string; csv: string }> {
    const env = this.analyticsService.getEnvironment();
    return this.databaseService.withUserContext(user, async (tx) => {
      let headers: string[] = [];
      let rows: Array<Record<string, unknown>> = [];

      if (dataset === 'audit-logs') {
        headers = ['created_at', 'actor_role', 'action', 'target_table', 'target_id', 'outcome', 'reason'];
        const res = await tx.execute(sql`
          select created_at, actor_role, action, target_table, target_id, outcome, reason
          from public.audit_logs
          order by created_at desc
          limit 1000
        `);
        rows = res.rows as Array<Record<string, unknown>>;
      } else if (dataset === 'catalogue-offerings') {
        headers = ['course_code', 'title', 'academic_level', 'semester', 'academic_session', 'verification_status', 'source_name'];
        const res = await tx.execute(sql`
          select course_code, title, academic_level, semester::text as semester, academic_session, verification_status, source_name
          from public.course_offerings
          order by academic_level asc, course_code asc
          limit 1000
        `);
        rows = res.rows as Array<Record<string, unknown>>;
      } else if (dataset === 'payments') {
        headers = ['created_at', 'provider', 'provider_reference', 'amount_minor', 'fee_minor', 'net_minor', 'currency', 'status', 'is_sandbox'];
        const res = await tx.execute(sql`
          select created_at, provider, provider_reference, amount_minor, fee_minor, net_minor, currency, status, is_sandbox
          from public.payment_transactions
          where environment = ${env}
          order by created_at desc
          limit 1000
        `);
        rows = res.rows as Array<Record<string, unknown>>;
      } else if (dataset === 'metrics-dictionary') {
        headers = ['key', 'name', 'category', 'formula', 'dataSource', 'window', 'unit', 'valueKind', 'exclusions'];
        rows = METRIC_DICTIONARY.map((m) => ({ ...m }));
      } else {
        throw new BadRequestException({
          code: 'INVALID_EXPORT_DATASET',
          message: `Unsupported export dataset "${dataset}".`
        });
      }

      await tx.execute(sql`
        select public.write_admin_audit_log(
          'admin_csv_exported',
          ${dataset}::text,
          ${dataset}::text,
          'admin'::text,
          ${env}::text,
          null::jsonb,
          jsonb_build_object('rowCount', ${rows.length})::jsonb,
          'Authorized admin CSV export'::text,
          'success'::text,
          ${correlationId ?? null}::text,
          '{}'::jsonb
        )
      `);

      return {
        filename: `acadhub-${dataset}-${env}.csv`,
        csv: buildCsv(headers, rows)
      };
    });
  }
}
