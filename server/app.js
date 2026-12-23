import express from 'express';
import crypto from 'node:crypto';
import { readState, mutate } from './store.js';
import { generateCards, summarize, scheduleReview, buildQuiz } from './study.js';
import { buildStudyMaterial, tutorAnswer, aiStatus } from './ai.js';

const newId = () => crypto.randomUUID();
const dir = (p) => p.replace(/^\/api/, '') || '/';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', ai: aiStatus() });
  });

  app.get('/api/state', async (_req, res) => {
    const state = await readState();
    const now = Date.now();
    // Due-ness is decided on the server: the browser clock can differ from
    // the container clock, which would hide cards that are already due.
    const cards = state.cards.map((c) => ({ ...c, due: c.dueAt <= now }));
    const due = cards.filter((c) => c.due).length;
    res.json({
      notes: state.notes,
      cards,
      tasks: state.tasks,
      chat: state.chat,
      dueCount: due,
      serverNow: now,
      ai: aiStatus(),
    });
  });

  app.post('/api/notes', async (req, res) => {
    const { title, body, subject } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Title is required' });
    }
    if (typeof body !== 'string' || body.trim().length < 20) {
      return res.status(400).json({ error: 'Note body must be at least 20 characters' });
    }

    const cleanTitle = title.trim().slice(0, 120);
    const cleanSubject = (subject || 'General').toString().trim().slice(0, 60) || 'General';
    const material = await buildStudyMaterial({ title: cleanTitle, body, subject: cleanSubject });

    const now = Date.now();
    const note = {
      id: newId(),
      title: cleanTitle,
      subject: cleanSubject,
      body: body.trim().slice(0, 20000),
      summary: material.summary || summarize(body),
      engine: material.engine,
      createdAt: now,
    };
    const cards = material.cards.map((c) => ({
      id: newId(),
      noteId: note.id,
      front: c.front,
      back: c.back,
      type: c.type,
      subject: cleanSubject,
      ease: 2.5,
      interval: 0,
      reps: 0,
      lapses: 0,
      dueAt: now,
      createdAt: now,
    }));

    await mutate((state) => {
      state.notes.push(note);
      state.cards.push(...cards);
    });

    res.status(201).json({ note, cards, engine: material.engine });
  });

  app.delete('/api/notes/:id', async (req, res) => {
    let found = false;
    await mutate((state) => {
      const before = state.notes.length;
      state.notes = state.notes.filter((n) => n.id !== req.params.id);
      found = state.notes.length !== before;
      if (found) state.cards = state.cards.filter((c) => c.noteId !== req.params.id);
    });
    if (!found) return res.status(404).json({ error: 'Note not found' });
    res.json({ ok: true });
  });

  app.post('/api/cards/:id/review', async (req, res) => {
    const { rating } = req.body || {};
    if (!['again', 'hard', 'good', 'easy'].includes(rating)) {
      return res.status(400).json({ error: 'rating must be again, hard, good or easy' });
    }
    let updated = null;
    await mutate((state) => {
      const card = state.cards.find((c) => c.id === req.params.id);
      if (!card) return;
      Object.assign(card, scheduleReview(card, rating));
      updated = card;
    });
    if (!updated) return res.status(404).json({ error: 'Card not found' });
    res.json({ card: updated });
  });

  app.post('/api/quiz', async (req, res) => {
    const count = Math.min(Math.max(Number(req.body?.count) || 5, 1), 20);
    const subject = req.body?.subject;
    const state = await readState();
    const pool = subject ? state.cards.filter((c) => c.subject === subject) : state.cards;
    if (pool.length < 2) {
      return res.status(400).json({ error: 'Add a note first so there are at least two flashcards to quiz on.' });
    }
    res.json({ questions: buildQuiz(pool, count) });
  });

  app.post('/api/tasks', async (req, res) => {
    const { title, due } = req.body || {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Task title is required' });
    }
    const task = {
      id: newId(),
      title: title.trim().slice(0, 200),
      due: typeof due === 'string' && due ? due.slice(0, 20) : null,
      done: false,
      createdAt: Date.now(),
    };
    await mutate((state) => state.tasks.push(task));
    res.status(201).json({ task });
  });

  app.patch('/api/tasks/:id', async (req, res) => {
    const { done } = req.body || {};
    let task = null;
    await mutate((state) => {
      const found = state.tasks.find((t) => t.id === req.params.id);
      if (!found) return;
      if (typeof done === 'boolean') found.done = done;
      task = found;
    });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  });

  app.delete('/api/tasks/:id', async (req, res) => {
    let found = false;
    await mutate((state) => {
      const before = state.tasks.length;
      state.tasks = state.tasks.filter((t) => t.id !== req.params.id);
      found = state.tasks.length !== before;
    });
    if (!found) return res.status(404).json({ error: 'Task not found' });
    res.json({ ok: true });
  });

  app.post('/api/chat', async (req, res) => {
    const { message } = req.body || {};
    if (typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }
    if (message.length > 2000) {
      return res.status(400).json({ error: 'Message is too long (max 2000 characters)' });
    }

    const state = await readState();
    const result = await tutorAnswer(state, message.trim());
    const now = Date.now();
    const userMsg = { id: newId(), role: 'user', content: message.trim(), at: now };
    const botMsg = { id: newId(), role: 'assistant', content: result.reply, at: now, sources: result.sources, usedAi: result.usedAi };

    await mutate((s) => {
      s.chat.push(userMsg, botMsg);
      if (s.chat.length > 200) s.chat = s.chat.slice(-200);
    });

    res.json({ reply: botMsg.content, sources: result.sources, usedAi: result.usedAi, messages: [userMsg, botMsg] });
  });

  app.delete('/api/chat', async (_req, res) => {
    await mutate((state) => {
      state.chat = [];
    });
    res.json({ ok: true });
  });

  // Serve built client in production
  app.use(async (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    try {
      const { default: expressStatic } = await import('express');
      void expressStatic;
      const path = await import('node:path');
      const fs = await import('node:fs');
      const dist = path.resolve(process.cwd(), 'dist');
      if (!fs.existsSync(dist)) return next();
      express.static(dist)(req, res, () => {
        res.sendFile(path.join(dist, 'index.html'));
      });
    } catch (err) {
      next(err);
    }
  });

  app.use((err, _req, res, _next) => {
    console.error('Server error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}

export { generateCards, scheduleReview, buildQuiz, summarize, dir };
