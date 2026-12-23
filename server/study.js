// Pure study-material logic: sentence splitting, flashcard generation and
// spaced-repetition scheduling. No I/O here so it is easy to test.

const STOPWORDS = new Set([
  'about', 'after', 'again', 'also', 'although', 'another', 'because', 'before',
  'between', 'could', 'during', 'every', 'however', 'instead', 'itself', 'might',
  'often', 'other', 'really', 'should', 'since', 'still', 'their', 'there',
  'these', 'thing', 'think', 'those', 'through', 'under', 'until', 'using',
  'usually', 'where', 'which', 'while', 'would', 'without', 'within', 'because',
]);

const PRONOUN_SUBJECTS = new Set(['this', 'that', 'it', 'they', 'these', 'those', 'there', 'he', 'she']);

export function splitSentences(text) {
  return String(text || '')
    .replace(/\r/g, '')
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function cleanKey(key) {
  return key.replace(/^[-*\d.)\s]+/, '').replace(/[:\-–—]\s*$/, '').trim();
}

function titleCase(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function isSubstantive(sentence) {
  return sentence.length >= 25 && sentence.split(/\s+/).length >= 5;
}

/**
 * Turn a note into study flashcards. Works fully offline with heuristics:
 * 1. "Term: definition" lines -> direct question
 * 2. "... is/are/means ..." sentences -> definition question
 * 3. Remaining substantial sentences -> cloze (fill in the blank)
 */
export function generateCards({ title = '', body = '' } = {}, limit = 12) {
  const cards = [];
  const seen = new Set();

  const push = (front, back, type) => {
    const f = front.replace(/\s+/g, ' ').trim();
    const b = back.replace(/\s+/g, ' ').trim();
    if (!f || !b || cards.length >= limit) return;
    const key = f.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    cards.push({ front: f, back: b, type });
  };

  const lines = String(body || '').replace(/\r/g, '').split(/\n+/);

  // 1) Key/value lines
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const match = line.match(/^([^:\-–—]{2,70}?)\s*[:–—-]\s+(.{12,})$/);
    if (!match) continue;
    const key = cleanKey(match[1]);
    const value = match[2].trim();
    if (!key || value.split(/\s+/).length < 3) continue;
    push(`What is ${key}?`, titleCase(value), 'definition');
  }

  // 2) Definition sentences
  const sentences = splitSentences(body);
  for (const sentence of sentences) {
    const match = sentence.match(/^(.+?)\s+(is defined as|refers to|means|is|are)\s+(.{15,})$/i);
    if (!match) continue;
    const subject = cleanKey(match[1]);
    if (!subject || subject.split(/\s+/).length > 7) continue;
    if (PRONOUN_SUBJECTS.has(subject.toLowerCase())) continue;
    const verb = match[2].toLowerCase();
    const definition = match[3].replace(/[.;]+$/, '');
    push(`What ${verb} ${subject}?`, titleCase(definition), 'definition');
  }

  // 3) Cloze cards from remaining substantive sentences
  for (const sentence of sentences) {
    if (!isSubstantive(sentence)) continue;
    const words = sentence.match(/[A-Za-z][A-Za-z-]{5,}/g) || [];
    const candidates = words.filter((w) => !STOPWORDS.has(w.toLowerCase()));
    if (candidates.length === 0) continue;
    const target = candidates.sort((a, b) => b.length - a.length)[0];
    const blanked = sentence.replace(new RegExp(`\\b${target}\\b`), '_____');
    if (blanked === sentence) continue;
    push(`Fill in the blank: ${blanked}`, target, 'cloze');
  }

  // 4) Last-resort fallback so every note yields at least one card
  if (cards.length === 0) {
    const fallbackBody = splitSentences(body).join(' ') || title || 'No content yet.';
    push(`What is this note about?`, title || 'Untitled note', 'summary');
    if (fallbackBody.length > 30) push('Explain the main idea in your own words.', fallbackBody.slice(0, 300), 'summary');
  }

  return cards;
}

export function summarize(text, maxSentences = 3) {
  const sentences = splitSentences(text).filter((s) => s.length > 15);
  const picked = sentences.slice(0, maxSentences);
  const summary = picked.join(' ');
  return summary.length > 600 ? `${summary.slice(0, 597)}...` : summary;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;

/**
 * Spaced-repetition scheduler (SM-2 style, simplified).
 * rating: 'again' | 'hard' | 'good' | 'easy'
 */
export function scheduleReview(card, rating, now = Date.now()) {
  const base = {
    ease: typeof card.ease === 'number' ? card.ease : 2.5,
    interval: typeof card.interval === 'number' ? card.interval : 0,
    reps: typeof card.reps === 'number' ? card.reps : 0,
    lapses: typeof card.lapses === 'number' ? card.lapses : 0,
  };

  let { ease, interval, reps, lapses } = base;
  let dueAt;

  switch (rating) {
    case 'again':
      reps = 0;
      lapses += 1;
      interval = 0;
      ease = Math.max(1.3, ease - 0.2);
      dueAt = now + TEN_MIN_MS;
      break;
    case 'hard':
      reps += 1;
      ease = Math.max(1.3, ease - 0.15);
      interval = Math.max(1, Math.round((interval || 1) * 1.2));
      dueAt = now + interval * DAY_MS;
      break;
    case 'easy':
      reps += 1;
      ease = Math.min(3.2, ease + 0.15);
      interval = reps <= 1 ? 3 : reps === 2 ? 6 : Math.max(4, Math.round((interval || 1) * ease * 1.3));
      dueAt = now + interval * DAY_MS;
      break;
    case 'good':
    default:
      reps += 1;
      interval = reps === 1 ? 1 : reps === 2 ? 3 : Math.max(2, Math.round((interval || 1) * ease));
      dueAt = now + interval * DAY_MS;
      break;
  }

  if (!['again', 'hard', 'good', 'easy'].includes(rating)) {
    throw new Error('Invalid rating');
  }

  return {
    ease: Number(ease.toFixed(2)),
    interval,
    reps,
    lapses,
    dueAt,
    lastReviewedAt: now,
    lastRating: rating,
  };
}

/** Build a multiple-choice quiz from cards. Needs at least 2 cards. */
export function buildQuiz(cards, count = 5) {
  const pool = cards.filter((c) => c.front && c.back);
  if (pool.length < 2) return [];
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  const picked = shuffled.slice(0, Math.min(count, shuffled.length));
  return picked.map((card) => {
    const distractors = pool
      .filter((c) => c.id !== card.id && c.back.toLowerCase() !== card.back.toLowerCase())
      .sort(() => Math.random() - 0.5)
      .slice(0, 3)
      .map((c) => c.back);
    const options = [card.back, ...distractors].sort(() => Math.random() - 0.5);
    return {
      cardId: card.id,
      question: card.front,
      options,
      answerIndex: options.indexOf(card.back),
      answer: card.back,
    };
  });
}
