async function request(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  state: () => request('/api/state'),
  addNote: (payload) => request('/api/notes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteNote: (id) => request(`/api/notes/${id}`, { method: 'DELETE' }),
  review: (id, rating) => request(`/api/cards/${id}/review`, { method: 'POST', body: JSON.stringify({ rating }) }),
  quiz: (payload) => request('/api/quiz', { method: 'POST', body: JSON.stringify(payload) }),
  addTask: (payload) => request('/api/tasks', { method: 'POST', body: JSON.stringify(payload) }),
  toggleTask: (id, done) => request(`/api/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ done }) }),
  deleteTask: (id) => request(`/api/tasks/${id}`, { method: 'DELETE' }),
  chat: (message) => request('/api/chat', { method: 'POST', body: JSON.stringify({ message }) }),
  clearChat: () => request('/api/chat', { method: 'DELETE' }),
};
