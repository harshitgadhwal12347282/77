import { useMemo, useState } from 'react';
import { api } from '../api.js';

const RATINGS = [
  { id: 'again', label: 'Again', hint: 'Forgot it' },
  { id: 'hard', label: 'Hard', hint: 'Took effort' },
  { id: 'good', label: 'Good', hint: 'Recalled it' },
  { id: 'easy', label: 'Easy', hint: 'Instant' },
];

export default function Review({ state, refresh, dueCards }) {
  // Only the ids rated in this session are kept; the queue itself is derived
  // from the live app state so freshly generated cards show up immediately.
  const [done, setDone] = useState([]);
  const [aheadMode, setAheadMode] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(0);

  const queue = useMemo(() => {
    const base = aheadMode
      ? [...state.cards].sort((a, b) => a.dueAt - b.dueAt)
      : dueCards;
    return base.filter((c) => !done.includes(c.id));
  }, [aheadMode, state.cards, dueCards, done]);

  const current = queue[0] || null;

  async function rate(rating) {
    if (!current) return;
    setError('');
    try {
      await api.review(current.id, rating);
      setDone((d) => [...d, current.id]);
      setRevealed(false);
      setReviewed((n) => n + 1);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  function studyAhead() {
    setAheadMode(true);
    setDone([]);
    setReviewed(0);
    setRevealed(false);
  }

  if (state.cards.length === 0) {
    return (
      <div className="page">
        <section className="empty card">
          <h2>Nothing to review yet</h2>
          <p className="muted">Add a note first — StudyMate turns it into flashcards automatically.</p>
        </section>
      </div>
    );
  }

  if (!current) {
    return (
      <div className="page">
        <section className="empty card">
          <span className="big-icon">✓</span>
          <h2>{reviewed > 0 ? `Reviewed ${reviewed} card${reviewed === 1 ? '' : 's'}` : 'All caught up'}</h2>
          <p className="muted">
            {reviewed > 0
              ? 'Nice work. Cards you rated will come back exactly when you are about to forget them.'
              : 'No cards are due right now. You can still study ahead if a test is coming up.'}
          </p>
          <button className="primary" onClick={studyAhead}>
            Study ahead
          </button>
        </section>
      </div>
    );
  }

  const progress = aheadMode
    ? 0
    : dueCards.length
      ? Math.round(((dueCards.length - queue.length) / dueCards.length) * 100)
      : 0;

  return (
    <div className="page">
      <div className="review-top">
        <span className="muted">
          {aheadMode ? 'Study ahead' : 'Due today'}: {queue.length} card{queue.length === 1 ? '' : 's'} left
        </span>
        {!aheadMode && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      <section className="flashcard" onClick={() => !revealed && setRevealed(true)}>
        <span className="tag">{current.subject}</span>
        <h2>{current.front}</h2>
        {revealed ? (
          <p className="answer">{current.back}</p>
        ) : (
          <button className="ghost" onClick={() => setRevealed(true)}>
            Show answer
          </button>
        )}
      </section>

      {error && <p className="error">{error}</p>}

      {revealed && (
        <div className="rating-row">
          {RATINGS.map((r) => (
            <button key={r.id} className={`rate rate-${r.id}`} onClick={() => rate(r.id)}>
              <strong>{r.label}</strong>
              <span>{r.hint}</span>
            </button>
          ))}
        </div>
      )}
      {!revealed && <p className="muted center">Answer it in your head, then reveal to rate yourself.</p>}
    </div>
  );
}
