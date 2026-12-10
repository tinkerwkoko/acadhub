// Supabase Edge Function: ai-generate
// Curriculum-grounded AI study notes & practice quizzes with shared DB caching & daily quota.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { GeminiAIProvider } from '../_shared/aiProvider.ts';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return Response.json({ error: 'Missing Authorization header' }, { status: 401, headers: CORS_HEADERS });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
    const geminiApiKey = Deno.env.get('GEMINI_API_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const {
      data: { user },
      error: authErr
    } = await userClient.auth.getUser();

    if (authErr || !user) {
      return Response.json({ error: 'Unauthorized' }, { status: 401, headers: CORS_HEADERS });
    }

    const body = (await req.json()) as {
      topicId?: string;
      mode?: 'note' | 'quiz';
      forceRefresh?: boolean;
    };

    if (!body.topicId || (body.mode !== 'note' && body.mode !== 'quiz')) {
      return Response.json({ error: 'topicId and mode (note | quiz) are required' }, { status: 400, headers: CORS_HEADERS });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);

    // 1. Check shared generated content first so we never burn tokens twice for the same topic
    if (!body.forceRefresh && body.mode === 'note') {
      const { data: existingNote } = await admin
        .from('shared_topic_notes')
        .select('id, summary_markdown, key_definitions, citations, model_used, updated_at')
        .eq('course_topic_id', body.topicId)
        .maybeSingle();

      if (existingNote) {
        return Response.json({ reused: true, note: existingNote }, { headers: CORS_HEADERS });
      }
    }

    if (!body.forceRefresh && body.mode === 'quiz') {
      const { data: existingQuestions } = await admin
        .from('shared_quiz_questions')
        .select('id, question_text, options, correct_index, explanation, citation')
        .eq('course_topic_id', body.topicId)
        .eq('is_hidden', false)
        .limit(10);

      if (existingQuestions && existingQuestions.length >= 3) {
        return Response.json({ reused: true, questions: existingQuestions }, { headers: CORS_HEADERS });
      }
    }

    // 2. Enforce daily generation quota (1/day Free, 3/day Student Plus)
    const { data: activeSub } = await admin
      .from('subscriptions')
      .select('status')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .maybeSingle();

    const dailyLimit = activeSub ? 3 : 1;
    const todayStartIso = new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z';

    const { count: usedToday } = await admin
      .from('analytics_events')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('event_name', 'ai_generate')
      .gte('created_at', todayStartIso);

    if ((usedToday ?? 0) >= dailyLimit) {
      return Response.json(
        {
          error: `Daily AI generation limit reached (${dailyLimit}/day on your current plan). Existing course notes and quizzes remain unlimited.`
        },
        { status: 429, headers: CORS_HEADERS }
      );
    }

    if (!geminiApiKey) {
      return Response.json({ error: 'GEMINI_API_KEY secret is not configured yet' }, { status: 503, headers: CORS_HEADERS });
    }

    // 3. Load topic + curriculum context
    const { data: topic, error: topicErr } = await admin
      .from('course_topics')
      .select('id, title, syllabus_summary, course_offerings(canonical_courses(code, title))')
      .eq('id', body.topicId)
      .single();

    if (topicErr || !topic) {
      return Response.json({ error: 'Course topic not found' }, { status: 404, headers: CORS_HEADERS });
    }

    const courseCode =
      (topic.course_offerings as { canonical_courses?: { code?: string } } | null)?.canonical_courses?.code ?? 'COURSE';

    const sourceExcerpts = [
      topic.syllabus_summary ?? `${courseCode} syllabus topic: ${topic.title}`
    ];

    const provider = new GeminiAIProvider(geminiApiKey);

    if (body.mode === 'note') {
      const generated = await provider.generateTopicNote({
        courseCode,
        topicTitle: topic.title,
        sourceExcerpts
      });

      const { data: savedNote } = await admin
        .from('shared_topic_notes')
        .upsert(
          {
            course_topic_id: topic.id,
            summary_markdown: generated.summaryMarkdown,
            key_definitions: generated.keyDefinitions,
            citations: generated.citations,
            model_used: generated.modelUsed
          },
          { onConflict: 'course_topic_id' }
        )
        .select()
        .single();

      await admin.from('analytics_events').insert({
        user_id: user.id,
        event_name: 'ai_generate',
        properties: { mode: 'note', topicId: topic.id, courseCode }
      });

      return Response.json({ reused: false, note: savedNote ?? generated }, { headers: CORS_HEADERS });
    }

    const quizSet = await provider.generateQuizSet(
      {
        courseCode,
        topicTitle: topic.title,
        sourceExcerpts
      },
      5
    );

    const rowsToInsert = quizSet.questions.map((q) => ({
      course_topic_id: topic.id,
      question_text: q.questionText,
      options: q.options,
      correct_index: q.correctIndex,
      explanation: q.explanation,
      citation: q.citation,
      model_used: quizSet.modelUsed
    }));

    const { data: savedQuestions } = await admin
      .from('shared_quiz_questions')
      .insert(rowsToInsert)
      .select();

    await admin.from('analytics_events').insert({
      user_id: user.id,
      event_name: 'ai_generate',
      properties: { mode: 'quiz', topicId: topic.id, courseCode }
    });

    return Response.json({ reused: false, questions: savedQuestions ?? rowsToInsert }, { headers: CORS_HEADERS });
  } catch (err) {
    console.error('ai-generate error:', err);
    return Response.json({ error: 'Internal server error' }, { status: 500, headers: CORS_HEADERS });
  }
});
