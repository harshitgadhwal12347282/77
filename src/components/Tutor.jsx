import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

function renderText(text) {
  const parts = String(text).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>
  );
}

const SUGGESTIONS = [
  'Explain my latest note in simple terms',
  'What should I review today?',
  'Quiz me with one question from my notes',
];

export default function Tutor({ state, refresh }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [state.chat.length, busy]);

  async function send(text) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    setError('');
    setInput('');
    setBusy(true);
    try {
      await api.chat(message);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function clear() {
    if (!confirm('Clear the whole tutor conversation?')) return;
    try {
      await api.clearChat();
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page tutor-page">
      <section className="card tutor">
        <div className="card-head">
          <div>
            <h2>AI tutor</h2>
            <span className="muted">
              Grounded in your notes{state.ai?.configured ? ` · powered by ${state.ai.model}` : ' · built-in offline tutor'}
            </span>
          </div>
          {state.chat.length > 0 && (
            <button className="link danger" onClick={clear}>
              Clear chat
            </button>
          )}
        </div>

        <div className="chat">
          {state.chat.length === 0 && (
            <div className="chat-empty">
              <p className="muted">Ask anything about your study material.</p>
              <div className="chips">
                {SUGGESTIONS.map((s) => (
                  <button key={s} className="chip" onClick={() => send(s)} disabled={busy}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {state.chat.map((m) => (
            <div key={m.id} className={`bubble ${m.role}`}>
              <div className="bubble-text">{renderText(m.content)}</div>
              {m.role === 'assistant' && m.sources?.length > 0 && (
                <div className="sources">
                  Sources: {m.sources.map((s) => s.title).join(', ')}
                </div>
              )}
            </div>
          ))}
          {busy && (
            <div className="bubble assistant">
              <div className="bubble-text typing">Thinking…</div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && <p className="error">{error}</p>}

        <form
          className="chat-input"
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="e.g. What is photosynthesis?"
            maxLength={2000}
            aria-label="Message the tutor"
          />
          <button className="primary" type="submit" disabled={busy || !input.trim()}>
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
