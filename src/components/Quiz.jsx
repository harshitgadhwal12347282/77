import { useState } from 'react';
import { api } from '../api.js';

export default function Quiz({ state, subjects }) {
  const [count, setCount] = useState(5);
  const [subject, setSubject] = useState('');
  const [questions, setQuestions] = useState(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const [wrong, setWrong] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const totalCards = subject ? state.cards.filter((c) => c.subject === subject).length : state.cards.length;

  async function start() {
    setError('');
    setBusy(true);
    try {
      const result = await api.quiz({ count, subject: subject || undefined });
      setQuestions(result.questions);
      setIndex(0);
      setPicked(null);
      setScore(0);
      setWrong([]);
    } catch (err) {
      setError(err.message);
      setQuestions(null);
    } finally {
      setBusy(false);
    }
  }

  if (!questions) {
    return (
      <div className="page">
        <section className="card">
          <h2>Quiz me</h2>
          <p className="muted">
            Multiple-choice questions generated from your flashcards. {totalCards} card{totalCards === 1 ? '' : 's'} available.
          </p>
          <div className="row wrap">
            <label className="field">
              <span>Subject</span>
              <select value={subject} onChange={(e) => setSubject(e.target.value)}>
                <option value="">All subjects</option>
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Questions</span>
              <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                <option value={5}>5</option>
                <option value={10}>10</option>
                <option value={15}>15</option>
              </select>
            </label>
          </div>
          {error && <p className="error">{error}</p>}
          <button className="primary" onClick={start} disabled={busy || totalCards < 2}>
            {busy ? 'Building quiz…' : 'Start quiz'}
          </button>
          {totalCards < 2 && <p className="muted">You need at least 2 cards in this selection. Add a note first.</p>}
        </section>
      </div>
    );
  }

  if (index >= questions.length) {
    const percent = Math.round((score / questions.length) * 100);
    return (
      <div className="page">
        <section className="card center">
          <span className="big-icon">{percent >= 80 ? '★' : percent >= 50 ? '✓' : '↻'}</span>
          <h2>
            {score} / {questions.length} correct ({percent}%)
          </h2>
          <p className="muted">
            {percent >= 80
              ? 'Strong recall. Keep reviewing so it sticks.'
              : 'Focus your next review on the missed cards below.'}
          </p>
          {wrong.length > 0 && (
            <div className="wrong-list">
              <h3>Review these</h3>
              <ul>
                {wrong.map((w) => (
                  <li key={w.cardId}>
                    <strong>{w.question}</strong>
                    <span>Correct: {w.answer}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="row center">
            <button className="primary" onClick={start}>
              New quiz
            </button>
            <button
              className="ghost"
              onClick={() => {
                setQuestions(null);
                setIndex(0);
              }}
            >
              Change settings
            </button>
          </div>
        </section>
      </div>
    );
  }

  const q = questions[index];

  function choose(i) {
    if (picked !== null) return;
    setPicked(i);
    const correct = i === q.answerIndex;
    if (correct) setScore((s) => s + 1);
    else setWrong((w) => [...w, { cardId: q.cardId, question: q.question, answer: q.answer }]);
  }

  function next() {
    setPicked(null);
    setIndex((i) => i + 1);
  }

  return (
    <div className="page">
      <div className="review-top">
        <span className="muted">
          Question {index + 1} of {questions.length}
        </span>
        <div className="progress">
          <div className="progress-bar" style={{ width: `${(index / questions.length) * 100}%` }} />
        </div>
      </div>
      <section className="card">
        <h2 className="quiz-question">{q.question}</h2>
        <div className="options">
          {q.options.map((opt, i) => {
            let cls = 'option';
            if (picked !== null) {
              if (i === q.answerIndex) cls += ' correct';
              else if (i === picked) cls += ' wrong';
            }
            return (
              <button key={`${i}-${opt}`} className={cls} onClick={() => choose(i)} disabled={picked !== null}>
                {opt}
              </button>
            );
          })}
        </div>
        {picked !== null && (
          <div className="row end">
            <button className="primary" onClick={next}>
              {index + 1 === questions.length ? 'See results' : 'Next question'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
