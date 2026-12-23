import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import Dashboard from './components/Dashboard.jsx';
import Notes from './components/Notes.jsx';
import Review from './components/Review.jsx';
import Quiz from './components/Quiz.jsx';
import Planner from './components/Planner.jsx';
import Tutor from './components/Tutor.jsx';

const TABS = [
  { id: 'dashboard', label: 'Dashboard', icon: '◈' },
  { id: 'notes', label: 'Notes', icon: '✎' },
  { id: 'review', label: 'Review', icon: '↻' },
  { id: 'quiz', label: 'Quiz', icon: '?' },
  { id: 'planner', label: 'Planner', icon: '✓' },
  { id: 'tutor', label: 'Tutor', icon: '✦' },
];

export default function App() {
  const [tab, setTab] = useState('dashboard');
  const [state, setState] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await api.state();
      setState(data);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // The server marks each card with `due` so card scheduling never depends on
  // the browser's clock.
  const dueCards = useMemo(() => {
    if (!state) return [];
    const now = state.serverNow ?? Date.now();
    return state.cards
      .filter((c) => (typeof c.due === 'boolean' ? c.due : c.dueAt <= now))
      .sort((a, b) => a.dueAt - b.dueAt);
  }, [state]);

  const subjects = useMemo(() => {
    if (!state) return [];
    return [...new Set(state.notes.map((n) => n.subject).filter(Boolean))].sort();
  }, [state]);

  if (error && !state) {
    return (
      <div className="app-loading">
        <h1>StudyMate</h1>
        <p className="error">{error}</p>
        <button onClick={refresh}>Retry</button>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="app-loading">
        <h1>StudyMate</h1>
        <p>Loading your study space…</p>
      </div>
    );
  }

  const shared = { state, refresh, subjects, dueCards };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">SM</span>
          <div>
            <strong>StudyMate</strong>
            <span className="brand-sub">AI study assistant for students</span>
          </div>
        </div>
        <nav className="tabs" aria-label="Main navigation">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
              aria-current={tab === t.id ? 'page' : undefined}
            >
              <span aria-hidden="true">{t.icon}</span>
              {t.label}
              {t.id === 'review' && dueCards.length > 0 && <span className="pill">{dueCards.length}</span>}
            </button>
          ))}
        </nav>
      </header>

      {error && <div className="banner error">{error}</div>}

      <main className="content">
        {tab === 'dashboard' && <Dashboard {...shared} onNavigate={setTab} />}
        {tab === 'notes' && <Notes {...shared} />}
        {tab === 'review' && <Review {...shared} />}
        {tab === 'quiz' && <Quiz {...shared} />}
        {tab === 'planner' && <Planner {...shared} />}
        {tab === 'tutor' && <Tutor {...shared} />}
      </main>

      <footer className="footer">
        <span>
          {state.ai?.configured
            ? `AI model connected: ${state.ai.model}`
            : 'Running on the built-in offline study engine — add an AI key to upgrade tutor answers'}
        </span>
      </footer>
    </div>
  );
}
