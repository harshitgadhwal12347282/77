import { useState } from 'react';
import { api } from '../api.js';

export default function Notes({ state, refresh }) {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('General');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [expanded, setExpanded] = useState({});

  const cardCounts = state.cards.reduce((acc, c) => {
    acc[c.noteId] = (acc[c.noteId] || 0) + 1;
    return acc;
  }, {});

  async function submit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const result = await api.addNote({ title, body, subject });
      await refresh();
      setTitle('');
      setBody('');
      setNotice(
        `Saved "${result.note.title}" — generated ${result.cards.length} flashcard${result.cards.length === 1 ? '' : 's'} (${
          result.engine === 'ai' ? 'AI model' : 'built-in study engine'
        }).`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!confirm('Delete this note and its flashcards?')) return;
    try {
      await api.deleteNote(id);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  const notes = [...state.notes].sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="page">
      <section className="card">
        <h2>Add a note</h2>
        <p className="muted">
          Paste class notes, a textbook paragraph or your own summary. Definition lines like{' '}
          <code>Mitochondria: the powerhouse of the cell</code> make the best flashcards.
        </p>
        <form className="note-form" onSubmit={submit}>
          <div className="row">
            <label className="field grow">
              <span>Title</span>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Cell biology — organelles"
                maxLength={120}
                required
              />
            </label>
            <label className="field">
              <span>Subject</span>
              <input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Biology" maxLength={60} />
            </label>
          </div>
          <label className="field">
            <span>Notes</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={8}
              placeholder="Mitochondria: the organelle that produces ATP through cellular respiration.&#10;Photosynthesis is the process plants use to convert light energy into glucose..."
              required
            />
          </label>
          {error && <p className="error">{error}</p>}
          {notice && <p className="success">{notice}</p>}
          <div className="row end">
            <button className="primary" type="submit" disabled={busy}>
              {busy ? 'Generating study cards…' : 'Generate flashcards'}
            </button>
          </div>
        </form>
      </section>

      <section className="notes-list">
        <h2>
          Your notes <span className="count">{notes.length}</span>
        </h2>
        {notes.length === 0 ? (
          <p className="muted">No notes yet. Add one above to start studying.</p>
        ) : (
          notes.map((note) => {
            const open = expanded[note.id];
            return (
              <article key={note.id} className="card note-card">
                <div className="card-head">
                  <div>
                    <h3>{note.title}</h3>
                    <span className="tag">{note.subject}</span>
                    <span className="tag subtle">
                      {cardCounts[note.id] || 0} card{cardCounts[note.id] === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="row">
                    <button className="link" onClick={() => setExpanded((s) => ({ ...s, [note.id]: !open }))}>
                      {open ? 'Hide' : 'Open'}
                    </button>
                    <button className="link danger" onClick={() => remove(note.id)}>
                      Delete
                    </button>
                  </div>
                </div>
                {note.summary && <p className="summary">{note.summary}</p>}
                {open && (
                  <>
                    <pre className="note-body">{note.body}</pre>
                    <h4>Flashcards from this note</h4>
                    <ul className="mini-cards">
                      {state.cards
                        .filter((c) => c.noteId === note.id)
                        .map((c) => (
                          <li key={c.id}>
                            <strong>{c.front}</strong>
                            <span>{c.back}</span>
                          </li>
                        ))}
                    </ul>
                  </>
                )}
              </article>
            );
          })
        )}
      </section>
    </div>
  );
}
