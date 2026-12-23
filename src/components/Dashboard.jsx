import { useMemo } from 'react';

function fmtDue(dueAt, serverNow) {
  const diff = dueAt - (serverNow ?? Date.now());
  if (diff <= 0) return 'Due now';
  const hours = Math.round(diff / 3600000);
  if (hours < 24) return `In ${hours}h`;
  return `In ${Math.round(hours / 24)}d`;
}

export default function Dashboard({ state, dueCards, onNavigate }) {
  const { notes, cards, tasks, chat } = state;
  const openTasks = tasks.filter((t) => !t.done);
  const doneTasks = tasks.filter((t) => t.done);
  const mastered = cards.filter((c) => c.interval >= 7).length;

  const subjectStats = useMemo(() => {
    const map = new Map();
    for (const n of notes) {
      const entry = map.get(n.subject) || { subject: n.subject, notes: 0, cards: 0, due: 0 };
      entry.notes += 1;
      map.set(n.subject, entry);
    }
    for (const c of cards) {
      const entry = map.get(c.subject) || { subject: c.subject, notes: 0, cards: 0, due: 0 };
      entry.cards += 1;
      if (c.due === true || (c.due === undefined && c.dueAt <= (state.serverNow ?? Date.now()))) entry.due += 1;
      map.set(c.subject, entry);
    }
    return [...map.values()].sort((a, b) => b.cards - a.cards);
  }, [notes, cards, state.serverNow]);

  return (
    <div className="page">
      <section className="hero card">
        <div>
          <h1>Your study space</h1>
          <p className="muted">
            Turn class notes into flashcards, review them with spaced repetition and ask the tutor for explanations.
          </p>
        </div>
        <div className="hero-actions">
          <button className="primary" onClick={() => onNavigate('notes')}>
            Add notes
          </button>
          <button className="ghost" onClick={() => onNavigate('review')} disabled={dueCards.length === 0}>
            {dueCards.length ? `Review ${dueCards.length} due card${dueCards.length > 1 ? 's' : ''}` : 'Nothing due'}
          </button>
        </div>
      </section>

      {notes.length === 0 ? (
        <section className="empty card">
          <h2>Start with one note</h2>
          <p className="muted">
            Paste a paragraph from your class notes (definitions, key terms, timeline facts). StudyMate will write a
            summary and build flashcards, then quiz and tutor you on them.
          </p>
          <button className="primary" onClick={() => onNavigate('notes')}>
            Add your first note
          </button>
        </section>
      ) : (
        <>
          <section className="stats">
            <div className="stat">
              <span className="stat-value">{notes.length}</span>
              <span className="stat-label">Notes saved</span>
            </div>
            <div className="stat">
              <span className="stat-value">{cards.length}</span>
              <span className="stat-label">Flashcards</span>
            </div>
            <div className="stat">
              <span className="stat-value">{dueCards.length}</span>
              <span className="stat-label">Cards due now</span>
            </div>
            <div className="stat">
              <span className="stat-value">{mastered}</span>
              <span className="stat-label">Cards in long-term memory</span>
            </div>
            <div className="stat">
              <span className="stat-value">
                {doneTasks.length}/{tasks.length || 0}
              </span>
              <span className="stat-label">Tasks completed</span>
            </div>
          </section>

          <div className="grid-2">
            <section className="card">
              <div className="card-head">
                <h2>Study queue</h2>
                <button className="link" onClick={() => onNavigate('review')}>
                  Open review →
                </button>
              </div>
              {dueCards.length === 0 ? (
                <p className="muted">All caught up. New cards from your notes will appear here when they are due.</p>
              ) : (
                <ul className="queue">
                  {dueCards.slice(0, 5).map((card) => (
                    <li key={card.id}>
                      <span className="queue-front">{card.front}</span>
                      <span className="tag">{card.subject}</span>
                      <span className="due">{fmtDue(card.dueAt, state.serverNow)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card">
              <div className="card-head">
                <h2>Subjects</h2>
                <button className="link" onClick={() => onNavigate('notes')}>
                  Manage notes →
                </button>
              </div>
              <ul className="subjects">
                {subjectStats.map((s) => (
                  <li key={s.subject}>
                    <span className="subject-name">{s.subject}</span>
                    <span className="subject-meta">
                      {s.notes} note{s.notes > 1 ? 's' : ''} · {s.cards} card{s.cards !== 1 ? 's' : ''}
                      {s.due > 0 ? ` · ${s.due} due` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <section className="card">
            <div className="card-head">
              <h2>Open tasks</h2>
              <button className="link" onClick={() => onNavigate('planner')}>
                Open planner →
              </button>
            </div>
            {openTasks.length === 0 ? (
              <p className="muted">No tasks scheduled. Add homework, reading or exam revision to your planner.</p>
            ) : (
              <ul className="queue">
                {openTasks.slice(0, 5).map((t) => (
                  <li key={t.id}>
                    <span className="queue-front">{t.title}</span>
                    {t.due && <span className="due">{t.due}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {chat.length > 0 && (
            <section className="card">
              <div className="card-head">
                <h2>Last tutor question</h2>
                <button className="link" onClick={() => onNavigate('tutor')}>
                  Continue chat →
                </button>
              </div>
              <p className="muted">{chat[chat.length - 2]?.content || chat[chat.length - 1]?.content}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
