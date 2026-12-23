import express from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { readState, mutate } from './store.js';
import { generateCards, summarize, scheduleReview, buildQuiz } from './study.js';
import { buildStudyMaterial, tutorAnswer, aiStatus } from './ai.js';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const id = () => crypto.randomUUID();
  const bad = (res, message, code = 400) => res.status(code).json({ error: message });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', ai: aiStatus() });
  });

  app.get('/api/state', async (_req, res) => {
    const state = await readState();
    const now = Date.now();
    res.json({
      notes: state.notes,
      cards: state.cards,
      tasks: state.tasks,
      chat: state.chat,
      dueCount: state.cards.filter((c) => c.dueAt <= now).length,
      ai: aiStatus(),
    });
  });

  // Notes -> auto-generated summary + flashcards
  app.post('/api/notes', async (req, res) => {
    const { title, body, subject = 'General' } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) return bad(res, 'Title is required');
    if (typeof body !== 'string' || body.trim().length < 20) return bad(res, 'Note body must be at least 20 characters');

    const material = await buildStudyMaterial({ title: title.trim(), body, subject });
    const now = Date.now();
    const note = {
      id: id(),
      title: title.trim().slice(0, 120),
      subject: String(subject || 'General').trim().slice(0, 60) || 'General',
      body: body.trim().slice(0, 20000),
      summary: material.summary || summarize(body),
      createdAt: now,
    };
    const newCards = material.cards.map((c) => ({
      id: id(),
      noteId: note.id,
      front: c.front,
      back: c.back,
      type: c.type,
      subject: note.subject,
      ease: 2.5,
      interval: 0,
      reps: 0,
      lapses: 0,
      dueAt: now,
      createdAt: now,
    }));

    await mutate((state) => {
      state.notes.push(note);
      state.cards.push(...newCards);
    });

    res.status(201).json({ note, cards: newCards, engine: material.engine });
  });

  app.post('/api/notes', async () => {});

  app.delete('/api/notes/:id', async (req, res) => {
    const { id: noteId } = req.params;
    let removed = false;
    await mutate((state) => {
      const before = state.notes.length;
      state.notes = state.notes.filter((n) => n.id !== noteId);
      removed = state.notes.length !== before;
      state.cards = state.cards.filter((c) => c.noteId !== noteId);
    });
    if (!removed) return bad(res, 'Note not found', 404);
    res.json({ ok: true });
  });

  app.post('/api/cards/:id/review', async (req, res) => {
    const { rating } = req.body || {};
    if (!['again', 'hard', 'good', 'easy'].includes(rating)) return bad(res, 'rating must be again, hard, good or easy');
    const { id: cardId } = req.params;
    let updated = null;
    let found = false;
    await mutate((state) => {
      const card = state.cards.find((c) => c.id === cardId);
      if (!card) return;
      found = true;
      updated = { ...card, ...scheduleReview(card, rating) };
      Object.assign(card, updated);
    });
    if (!found) return bad(res, 'Card not found', 404);
    res.json({ card: updated });
  });

  // Manual card creation inside an existing note (useful when reviewing)
  app.post('/api/notes/:id/cards', async (req, res) => {
    const { id: noteId } = req.params;
    const { front, back } = req.body || {};
    if (!front || !back) return bad(res, 'front and back are required');
    let card = null;
    await mutate((state) => {
      const note = state.notes.find((n) => n.id === noteId);
      if (!note) return;
      const now = Date.now();
      card = {
        id: id(),
        noteId,
        front: String(front).trim().slice(0, 300),
        back: String(back).trim().slice(0, 1000),
        type: 'manual',
        subject: note.subject,
        ease: 2.5,
        interval: 0,
        reps: 0,
        lapses: 0,
        dueAt: now,
        createdAt: now,
      };
      state.cards.push(card);
    });
    if (!card) return bad(res, 'Note not found', 404);
    res.status(201).json({ card });
  });

  app.post('/api/quiz', async (req, res) => {
    const count = Math.min(Math.max(Number(req.body?.count) || 5, 1), 20);
    const subject = req.body?.subject;
    const state = await readState();
    const pool = subject && subject !== 'All' ? state.cards.filter((c) => c.subject === subject) : state.cards;
    if (pool.length < 2) return bad(res, 'Add at least two flashcards (add a note) before taking a quiz');
    res.json({ questions: buildQuiz(pool, count) });
  });

  app.post('/api/tasks', async (req, res) => {
    const { title, due } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) return bad(res, 'Task title is required');
    const task = {
      id: id(),
      title: title.trim().slice(0, 200),
      due: due ? String(due).slice(0, 20) : null,
      done: false,
      createdAt: Date.now(),
    };
    await mutate((state) => state.tasks.push(task));
    res.status(201).json({ task });
  });

  app.patch('/api/tasks/:id', async (req, res) => {
    const { id: taskId } = req.params;
    const { done } = req.body || {};
    let task = null;
    await mutate((state) => {
      const found = state.tasks.find((t) => t.id === taskId);
      if (!found) return;
      if (typeof done === 'boolean') found.done = done;
      task = found;
    });
    if (!task) return bad(res, 'Task not found', 404);
    res.json({ task });
  });

  app.delete('/api/tasks/:id', async (req, res) => {
    const { id: taskId } = req.params;
    let removed = false;
    await mutate((state) => {
      const before = state.tasks.length;
      state.tasks = state.tasks.filter((t) => t.id !== taskId);
      removed = state.tasks.length !== before;
    });
    if (!removed) return bad(res, 'Task not found', 404);
    res.json({ ok: true });
  });

  app.post('/api/chat', async (req, res) => {
    const { message } = req.body || {};
    if (typeof message !== 'string' || !message.trim()) return bad(res, 'Message is required');
    if (message.length > 2000) return bad(res, 'Message is too long (max 2000 characters)');

    const state = await readState();
    const result = await tutorAnswer(state, message.trim());
    const now = Date.now();
    const userMsg = { id: id(), role: 'user', content: message.trim(), at: now };
    const botMsg = { id: id(), role: 'assistant', content: result.reply, at: now, sources: result.sources || [], usedAi: Boolean(result.usedAi) };

    await mutate((s) => {
      s.chat.push(userMsg, botMsg);
      if (s.chat.length > 200) s.chat = s.chat.slice(-200);
    });

    res.json({ reply: botMsg.content, sources: botMsg.sources, usedAi: botMsg.usedAi, messages: [userMsg, botMsg] });
  });

  app.delete('/api/chat', async (_req, res) => {
    await mutate((state) => {
      state.chat = [];
    });
    res.json({ ok: true });
  });

  // Serve the built client (production) with SPA fallback.
  const distDir = path.resolve(process.cwd(), 'dist');
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('Unhandled error:', err.message);
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    res.status(500).json({ error: 'Something went wrong on the server' });
  });

  return app;
}

export { generateCards, scheduleReview, buildQuiz, summarize };
