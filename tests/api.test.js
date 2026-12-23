import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'studymate-test-'));
process.env.DATA_FILE = path.join(tmpDir, 'study.json');

const { createApp } = await import('../server/app.js');

let server;
let baseUrl;

test.before(async () => {
  const app = createApp();
  await new Promise((resolve) => {
    server = app.listen(0, '0.0.0.0', resolve);
  });
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
  await fs.rm(tmpDir, { recursive: true, force: true });
});

async function call(method, url, body) {
  const res = await fetch(baseUrl + url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

const NOTE_BODY = `Mitochondria: the organelle that produces ATP through cellular respiration.
Photosynthesis is the process plants use to convert light energy into glucose.
Chlorophyll absorbs light strongly in the blue and red regions of the visible spectrum.`;

test('health reports AI status without leaking secrets', async () => {
  const { status, data } = await call('GET', '/api/health');
  assert.equal(status, 200);
  assert.equal(data.status, 'ok');
  assert.equal(typeof data.ai.configured, 'boolean');
  assert.equal(JSON.stringify(data).includes('sk-'), false);
});

test('POST /api/notes creates a note with generated flashcards', async () => {
  const { status, data } = await call('POST', '/api/notes', {
    title: 'Cell biology',
    subject: 'Biology',
    body: NOTE_BODY,
  });
  assert.equal(status, 201);
  assert.equal(data.note.title, 'Cell biology');
  assert.ok(data.note.summary.length > 0);
  assert.ok(data.cards.length >= 2, 'expected generated cards');
  assert.ok(data.cards.some((c) => /Mitochondria/i.test(c.front)));
  assert.equal(typeof data.engine, 'string');

  const state = await call('GET', '/api/state');
  assert.equal(state.data.notes.length, 1);
  assert.equal(state.data.cards.length, data.cards.length);
  assert.equal(state.data.dueCount, data.cards.length);
});

test('POST /api/notes validates input', async () => {
  const empty = await call('POST', '/api/notes', { title: '', body: NOTE_BODY });
  assert.equal(empty.status, 400);
  const short = await call('POST', '/api/notes', { title: 'x', body: 'too short' });
  assert.equal(short.status, 400);
});

test('reviewing a card reschedules it and it leaves the due queue', async () => {
  const state = await call('GET', '/api/state');
  const card = state.data.cards[0];
  const { status, data } = await call('POST', `/api/cards/${card.id}/review`, { rating: 'good' });
  assert.equal(status, 200);
  assert.equal(data.card.interval, 1);
  assert.ok(data.card.dueAt > Date.now());

  const after = await call('GET', '/api/state');
  assert.equal(after.data.dueCount, after.data.cards.length - 1);

  const bad = await call('POST', `/api/cards/${card.id}/review`, { rating: 'nope' });
  assert.equal(bad.status, 400);
  const missing = await call('POST', '/api/cards/does-not-exist/review', { rating: 'good' });
  assert.equal(missing.status, 404);
});

test('quiz returns multiple-choice questions built from cards', async () => {
  const { status, data } = await call('POST', '/api/quiz', { count: 2 });
  assert.equal(status, 200);
  assert.equal(data.questions.length, 2);
  for (const q of data.questions) {
    assert.equal(q.options[q.answerIndex], q.answer);
    assert.ok(q.options.length >= 2);
  }
});

test('tasks can be created, completed and removed', async () => {
  const created = await call('POST', '/api/tasks', { title: 'Revise chapter 4', due: '2030-01-01' });
  assert.equal(created.status, 201);
  const id = created.data.task.id;

  const toggled = await call('PATCH', `/api/tasks/${id}`, { done: true });
  assert.equal(toggled.status, 200);
  assert.equal(toggled.data.task.done, true);

  const state = await call('GET', '/api/state');
  assert.equal(state.data.tasks.find((t) => t.id === id).done, true);

  const removed = await call('DELETE', `/api/tasks/${id}`);
  assert.equal(removed.status, 200);
  const state2 = await call('GET', '/api/state');
  assert.equal(state2.data.tasks.find((t) => t.id === id), undefined);

  const bad = await call('POST', '/api/tasks', { title: '' });
  assert.equal(bad.status, 400);
});

test('tutor answers using the student notes and cites the source', async () => {
  const { status, data } = await call('POST', '/api/chat', { message: 'What is mitochondria?' });
  assert.equal(status, 200);
  assert.equal(typeof data.reply, 'string');
  assert.ok(/ATP|Mitochondria/i.test(data.reply), `reply should be grounded in the note: ${data.reply}`);
  assert.ok(Array.isArray(data.sources));
  assert.equal(data.sources[0].title, 'Cell biology');

  const state = await call('GET', '/api/state');
  assert.equal(state.data.chat.length, 2);
  assert.equal(state.data.chat[1].role, 'assistant');

  const cleared = await call('DELETE', '/api/chat');
  assert.equal(cleared.status, 200);
  const state2 = await call('GET', '/api/state');
  assert.equal(state2.data.chat.length, 0);
});

test('deleting a note also deletes its flashcards', async () => {
  const state = await call('GET', '/api/state');
  const note = state.data.notes[0];
  const removed = await call('DELETE', `/api/notes/${note.id}`);
  assert.equal(removed.status, 200);
  const after = await call('GET', '/api/state');
  assert.equal(after.data.notes.length, 0);
  assert.equal(after.data.cards.length, 0);

  const missing = await call('DELETE', '/api/notes/nope');
  assert.equal(missing.status, 404);
});

test('quiz refuses when there are fewer than two cards', async () => {
  const { status, data } = await call('POST', '/api/quiz', { count: 5 });
  assert.equal(status, 400);
  assert.match(data.error, /note/i);
});

test('GET /api/state marks fresh cards as due using server time', async () => {
  const created = await call('POST', '/api/notes', {
    title: 'Fresh cards',
    subject: 'Physics',
    body: NOTE_BODY,
  });
  assert.equal(created.status, 201);
  const { status, data } = await call('GET', '/api/state');
  assert.equal(status, 200);
  assert.equal(typeof data.serverNow, 'number');
  assert.ok(data.cards.length > 0);
  for (const card of data.cards) {
    assert.equal(typeof card.due, 'boolean');
    assert.equal(card.due, card.dueAt <= data.serverNow);
  }
  assert.equal(data.dueCount, data.cards.filter((c) => c.due).length);
});
