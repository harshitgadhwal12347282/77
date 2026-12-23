import { useState } from 'react';
import { api } from '../api.js';

export default function Planner({ state, refresh }) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState('');

  const tasks = [...state.tasks].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return (a.due || '9999').localeCompare(b.due || '9999');
  });
  const done = tasks.filter((t) => t.done).length;
  const today = new Date().toISOString().slice(0, 10);

  async function add(e) {
    e.preventDefault();
    setError('');
    try {
      await api.addTask({ title, due: due || undefined });
      setTitle('');
      setDue('');
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggle(task) {
    try {
      await api.toggleTask(task.id, !task.done);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function remove(id) {
    try {
      await api.deleteTask(id);
      await refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page">
      <section className="card">
        <h2>Study planner</h2>
        <p className="muted">Track homework, reading and revision. Tick items off to see your progress.</p>
        <form className="row wrap" onSubmit={add}>
          <label className="field grow">
            <span>Task</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Revise chapter 4 for Friday" required />
          </label>
          <label className="field">
            <span>Due date</span>
            <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </label>
          <button className="primary" type="submit">
            Add task
          </button>
        </form>
        {error && <p className="error">{error}</p>}
      </section>

      <section className="card">
        <div className="card-head">
          <h2>Tasks</h2>
          <span className="muted">
            {done} of {tasks.length} done
          </span>
        </div>
        {tasks.length > 0 && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${Math.round((done / tasks.length) * 100)}%` }} />
          </div>
        )}
        {tasks.length === 0 ? (
          <p className="muted">No tasks yet.</p>
        ) : (
          <ul className="tasks">
            {tasks.map((t) => (
              <li key={t.id} className={t.done ? 'task done' : 'task'}>
                <label className="check">
                  <input type="checkbox" checked={t.done} onChange={() => toggle(t)} />
                  <span>{t.title}</span>
                </label>
                <div className="row">
                  {t.due && (
                    <span className={`due ${!t.done && t.due < today ? 'overdue' : ''}`}>
                      {t.due < today && !t.done ? 'Overdue · ' : ''}
                      {t.due}
                    </span>
                  )}
                  <button className="link danger" onClick={() => remove(t.id)}>
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
