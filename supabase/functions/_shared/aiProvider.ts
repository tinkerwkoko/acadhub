// Model-agnostic AIProvider interface for Supabase Edge Functions
// Defaults to paid-tier @google/genai with Structured Outputs

export interface TopicNoteRequest {
  courseCode: string;
  topicTitle: string;
  sourceExcerpts: string[];
}

export interface TopicNoteResponse {
  summaryMarkdown: string;
  keyDefinitions: Array<{ term: string; definition: string }>;
  citations: string[];
  modelUsed: string;
}

export interface QuizQuestionItem {
  questionText: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  citation: string;
}

export interface QuizSetResponse {
  questions: QuizQuestionItem[];
  modelUsed: string;
}

export interface AIProvider {
  generateTopicNote(req: TopicNoteRequest): Promise<TopicNoteResponse>;
  generateQuizSet(req: TopicNoteRequest, count?: number): Promise<QuizSetResponse>;
}

export class GeminiAIProvider implements AIProvider {
  private readonly apiKey: string;
  private readonly model: string;

  constructor(apiKey: string, model = 'gemini-2.5-flash') {
    this.apiKey = apiKey;
    this.model = model;
  }

  async generateTopicNote(req: TopicNoteRequest): Promise<TopicNoteResponse> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
    const prompt = [
      `Create a clear, curriculum-grounded study note for ${req.courseCode}: ${req.topicTitle}.`,
      `Use ONLY the provided course source excerpts. Do not invent facts.`,
      `Source excerpts:\n${req.sourceExcerpts.join('\n---\n')}`
    ].join('\n\n');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              summaryMarkdown: { type: 'STRING' },
              keyDefinitions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    term: { type: 'STRING' },
                    definition: { type: 'STRING' }
                  },
                  required: ['term', 'definition']
                }
              },
              citations: { type: 'ARRAY', items: { type: 'STRING' } }
            },
            required: ['summaryMarkdown', 'keyDefinitions', 'citations']
          }
        }
      })
    });

    if (!res.ok) {
      throw new Error(`AI provider error: ${res.status}`);
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(rawText);
    return {
      summaryMarkdown: parsed.summaryMarkdown,
      keyDefinitions: parsed.keyDefinitions,
      citations: parsed.citations,
      modelUsed: this.model
    };
  }

  async generateQuizSet(req: TopicNoteRequest, count = 5): Promise<QuizSetResponse> {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
    const prompt = [
      `Generate ${count} multiple-choice exam practice questions for ${req.courseCode}: ${req.topicTitle}.`,
      `Every question must be strictly grounded in the provided course excerpts and include 4 options, the 0-based correctIndex, a clear explanation, and a source citation.`,
      `Source excerpts:\n${req.sourceExcerpts.join('\n---\n')}`
    ].join('\n\n');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              questions: {
                type: 'ARRAY',
                items: {
                  type: 'OBJECT',
                  properties: {
                    questionText: { type: 'STRING' },
                    options: { type: 'ARRAY', items: { type: 'STRING' } },
                    correctIndex: { type: 'INTEGER' },
                    explanation: { type: 'STRING' },
                    citation: { type: 'STRING' }
                  },
                  required: ['questionText', 'options', 'correctIndex', 'explanation', 'citation']
                }
              }
            },
            required: ['questions']
          }
        }
      })
    });

    if (!res.ok) {
      throw new Error(`AI provider error: ${res.status}`);
    }

    const json = await res.json();
    const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = JSON.parse(rawText);
    return {
      questions: parsed.questions,
      modelUsed: this.model
    };
  }
}
