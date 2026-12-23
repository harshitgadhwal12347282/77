// Optional LLM integration (any OpenAI-compatible chat completions endpoint)
// with a fully offline tutor/study-material fallback so the app always works.
import { generateCards, summarize, splitSentences } from './study.js';

const API_KEY = process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '';
const BASE_URL = (process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/$/, '');
const MODEL = process.env.AI_MODEL || 'gpt-4o-mini';

export function aiStatus() {
  return { configured: Boolean(API_KEY), model: API_KEY ? MODEL : null };
}

async function callModel(messages, { json = false, timeoutMs = 25000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        messages,
        temperature: 0.3,
        ...(json ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`AI request failed (${res.status}): ${detail.slice(0, 200)}`);
    }
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    if (!content) throw new Error('AI response had no content');
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

function parseJsonLoose(text) {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start !== -1 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error('Could not parse AI JSON');
  }
}

const STOPWORDS = new Set(['about', 'after', 'again', 'also', 'answer', 'because', 'between', 'could', 'does', 'explain', 'from', 'have', 'into', 'more', 'please', 'should', 'tell', 'that', 'their', 'there', 'these', 'they', 'thing', 'this', 'what', 'when', 'where', 'which', 'while', 'with', 'would', 'your']);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

/**
 * Generate study material for a note. Uses the configured LLM when available,
 * otherwise deterministic offline heuristics. Returns summary + cards.
 */
export async function buildStudyMaterial({ title, body, subject }) {
  const fallback = () => ({
    summary: summarize(body),
    cards: generateCards({ title, body }),
    engine: 'offline',
  });

  if (!API_KEY) return fallback();

  try {
    const raw = await callModel(
      [
        {
          role: 'system',
          content:
            'You help students study. Given a note, return STRICT JSON: {"summary": string (2-3 sentences), "cards": [{"front": string, "back": string, "type": "definition"|"cloze"}]} with 5 to 8 concise flashcards covering the key facts. No markdown.',
        },
        { role: 'user', content: `Subject: ${subject || 'General'}\nTitle: ${title}\nNote:\n${body.slice(0, 6000)}` },
      ],
      { json: true }
    );
    const parsed = parseJsonLoose(raw);
    const cards = (Array.isArray(parsed.cards) ? parsed.cards : [])
      .filter((c) => c && typeof c.front === 'string' && typeof c.back === 'string')
      .map((c) => ({
        front: c.front.trim(),
        back: c.back.trim(),
        type: ['definition', 'cloze'].includes(c.type) ? c.type : 'definition',
      }))
      .filter((c) => c.front && c.back)
      .slice(0, 12);
    if (cards.length === 0) return fallback();
    const summary = typeof parsed.summary === 'string' && parsed.summary.trim() ? parsed.summary.trim() : summarize(body);
    return { summary, cards, engine: 'ai' };
  } catch (err) {
    console.warn('AI study material failed, using offline generator:', err.message);
    return fallback();
  }
}

function offlineTutor(state, message) {
  const tokens = tokenize(message);
  const notes = state.notes || [];
  const cards = state.cards || [];

  const scoredNotes = notes
    .map((note) => {
      const haystack = `${note.title} ${note.subject} ${note.body}`.toLowerCase();
      const hayTokens = new Set(tokenize(haystack));
      const score = tokens.reduce((acc, t) => acc + (hayTokens.has(t) ? 1 : 0), 0);
      return { note, score };
    })
    .sort((a, b) => b.score - a.score);

  const scoredCards = cards
    .map((card) => {
      const hayTokens = new Set(tokenize(`${card.front} ${card.back}`));
      const score = tokens.reduce((acc, t) => acc + (hayTokens.has(t) ? 1 : 0), 0);
      return { card, score };
    })
    .sort((a, b) => b.score - a.score);

  const bestNote = scoredNotes[0];
  const bestCard = scoredCards[0];
  const sources = [];

  if (bestCard && bestCard.score >= Math.max(1, Math.ceil(tokens.length / 3))) {
    const note = notes.find((n) => n.id === bestCard.card.noteId);
    if (note) sources.push({ noteId: note.id, title: note.title });
    return {
      reply: `${bestCard.card.front}\n\n**${bestCard.card.back}**${
        note ? `\n\nFrom your note "${note.title}" (${note.subject}).` : ''
      }\n\nTip: mark this card "Good" in Review so it comes back tomorrow.`,
      sources,
      usedAi: false,
    };
  }

  if (bestNote && bestNote.score > 0) {
    sources.push({ noteId: bestNote.note.id, title: bestNote.note.title });
    const matched = splitSentences(bestNote.note.body)
      .map((s) => {
        const sTokens = new Set(tokenize(s));
        const score = tokens.reduce((acc, t) => acc + (sTokens.has(t) ? 1 : 0), 0);
        return { s, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((x) => x.s);
    const excerpt = matched.length ? matched.join(' ') : bestNote.note.summary || bestNote.note.body.slice(0, 400);
    return {
      reply: `Here's what your notes say about **${bestNote.note.title}** (${bestNote.note.subject}):\n\n${excerpt}\n\nWant to test yourself? Open the Quiz tab and generate questions from this deck.`,
      sources,
      usedAi: false,
    };
  }

  const subjects = [...new Set(notes.map((n) => n.subject).filter(Boolean))];
  return {
    reply: notes.length
      ? `I couldn't find that in your notes yet. Your saved subjects: ${subjects.join(', ') || 'General'}.\n\nTry rephrasing with a keyword from a topic, or add a note about it and I'll generate flashcards automatically.`
      : `You don't have any notes yet. Add your class notes in the Notes tab and I'll turn them into flashcards, quizzes and answers grounded in your material.`,
    sources,
    usedAi: false,
  };
}

/** Tutor chat grounded in the student's notes, with optional LLM enhancement. */
export async function tutorAnswer(state, message) {
  const offline = offlineTutor(state, message);
  if (!API_KEY) return offline;

  try {
    const context = (state.notes || [])
      .slice(-12)
      .map((n) => `# ${n.title} (${n.subject})\n${String(n.body).slice(0, 2500)}`)
      .join('\n\n');
    const history = (state.chat || []).slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', content: m.content }));
    const raw = await callModel([
      {
        role: 'system',
        content:
          'You are StudyMate, a friendly tutor for students. Answer clearly and concisely (max 180 words), using the student notes below when relevant. Use short bullet points or a short explanation plus a study tip. If the notes do not cover it, say so and still give a correct general answer.\n\nSTUDENT NOTES:\n' +
          (context || '(no notes yet)'),
      },
      ...history,
      { role: 'user', content: message },
    ]);
    return { reply: raw, sources: offline.sources, usedAi: true };
  } catch (err) {
    console.warn('AI tutor failed, using offline tutor:', err.message);
    return offline;
  }
}
