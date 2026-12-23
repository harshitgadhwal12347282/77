import test from 'node:test';
import assert from 'node:assert/strict';
import { generateCards, summarize, scheduleReview, buildQuiz, splitSentences } from '../server/study.js';

test('splitSentences handles newlines and punctuation', () => {
  const out = splitSentences('First sentence here. Second one! And a third?\nNew line item');
  assert.equal(out.length, 4);
  assert.equal(out[2], 'And a third?');
});

test('generateCards extracts definition cards from key/value lines', () => {
  const body = [
    'Mitochondria: the organelle that produces ATP through cellular respiration.',
    'Osmosis - the movement of water across a semi-permeable membrane.',
  ].join('\n');
  const cards = generateCards({ title: 'Cell biology', body });
  assert.ok(cards.length >= 2);
  assert.ok(cards.some((c) => c.front === 'What is Mitochondria?' && /ATP/.test(c.back)));
  assert.ok(cards.some((c) => c.front === 'What is Osmosis?'));
});

test('generateCards handles definition sentences and cloze cards', () => {
  const body =
    'Photosynthesis is the process plants use to convert light energy into chemical energy stored in glucose. Chlorophyll absorbs light strongly in the blue and red parts of the spectrum.';
  const cards = generateCards({ title: 'Photosynthesis', body });
  assert.ok(cards.length >= 2);
  assert.ok(cards.some((c) => /Photosynthesis/i.test(c.front)), 'definition card expected');
  assert.ok(cards.some((c) => c.type === 'cloze' && c.front.includes('_____')), 'cloze card expected');
});

test('generateCards never returns duplicates and respects the limit', () => {
  const body = Array.from({ length: 40 }, (_, i) => `Term${i}: definition number ${i} with enough words.`).join('\n');
  const cards = generateCards({ title: 'Many', body }, 10);
  assert.equal(cards.length, 10);
  assert.equal(new Set(cards.map((c) => c.front)).size, cards.length);
});

test('generateCards has a fallback for very short notes', () => {
  const cards = generateCards({ title: 'Tiny note', body: 'Just a few words.' });
  assert.ok(cards.length >= 1);
  assert.ok(cards[0].back.length > 0);
});

test('summarize returns leading sentences', () => {
  const text = 'Alpha particles are positively charged. Beta particles are electrons emitted by nuclei. Gamma rays are high energy photons.';
  const summary = summarize(text, 2);
  assert.ok(summary.includes('Alpha particles'));
  assert.ok(!summary.includes('Gamma rays'));
});

test('scheduleReview grows intervals on good and resets on again', () => {
  const now = 1_700_000_000_000;
  let card = { ease: 2.5, interval: 0, reps: 0, lapses: 0 };
  card = { ...card, ...scheduleReview(card, 'good', now) };
  assert.equal(card.interval, 1);
  assert.equal(card.reps, 1);
  assert.equal(card.dueAt, now + 24 * 60 * 60 * 1000);

  card = { ...card, ...scheduleReview(card, 'good', now) };
  assert.equal(card.interval, 3);

  const reset = { ...card, ...scheduleReview(card, 'again', now) };
  assert.equal(reset.interval, 0);
  assert.equal(reset.reps, 0);
  assert.equal(reset.lapses, 1);
  assert.equal(reset.dueAt, now + 10 * 60 * 1000);

  assert.throws(() => scheduleReview(card, 'nope', now));
});

test('scheduleReview easy gives longer intervals than hard', () => {
  const now = 1_700_000_000_000;
  const base = { ease: 2.5, interval: 4, reps: 3, lapses: 0 };
  const easy = scheduleReview(base, 'easy', now);
  const hard = scheduleReview(base, 'hard', now);
  assert.ok(easy.interval > hard.interval);
  assert.ok(easy.dueAt > hard.dueAt);
});

test('buildQuiz returns questions with the answer among the options', () => {
  const cards = [
    { id: '1', front: 'Q1', back: 'A1' },
    { id: '2', front: 'Q2', back: 'A2' },
    { id: '3', front: 'Q3', back: 'A3' },
    { id: '4', front: 'Q4', back: 'A4' },
  ];
  const quiz = buildQuiz(cards, 3);
  assert.equal(quiz.length, 3);
  for (const q of quiz) {
    assert.ok(q.options.length >= 2);
    assert.equal(q.options[q.answerIndex], q.answer);
  }
  assert.deepEqual(buildQuiz([{ id: '1', front: 'Q', back: 'A' }], 3), []);
});
