# StudyMate — AI study assistant for students

StudyMate turns your class notes into flashcards, quizzes you on them with spaced repetition, keeps a study
planner, and answers questions with a tutor grounded in the notes you saved.

## Features

- **Notes → flashcards**: paste a paragraph (or `Term: definition` lines) and StudyMate writes a short summary and
  generates definition, cloze (fill-in-the-blank) flashcards.
- **Spaced repetition review**: rate each card _Again / Hard / Good / Easy_ and a simplified SM-2 scheduler decides
  when it comes back.
- **Multiple-choice quiz**: questions generated from your decks, with a results screen that lists what you missed.
- **Study planner**: tasks with due dates, progress bar and overdue highlighting.
- **AI tutor**: chat answers grounded in your notes and citing their source. Works fully offline with built-in
  retrieval; upgrades to a real LLM automatically when an AI key is configured.

## Stack

- **Server**: Node.js + Express (`server/`), JSON-file storage (`data/study.json`), serves the built client.
- **Client**: React + Vite (`src/`), built to `dist/`.

## Run locally

```bash
npm install
npm run build     # builds the React client into dist/
npm start         # serves app + API on http://localhost:3000
npm test          # unit + API tests (node --test)
```

For client development with hot reload, run `npm start` and `npm run dev` together (Vite proxies `/api`).

## Optional AI configuration

Out of the box everything runs on the built-in offline study engine. To use an OpenAI-compatible chat completions
endpoint for better flashcards and tutor answers, set:

| Variable | Purpose |
| --- | --- |
| `AI_API_KEY` (or `OPENAI_API_KEY`) | API key for the model provider |
| `AI_BASE_URL` (or `OPENAI_BASE_URL`) | Base URL, default `https://api.openai.com/v1` |
| `AI_MODEL` | Model name, default `gpt-4o-mini` |

If a model call fails or no key is set, the app falls back to the offline engine (the footer shows which one is in
use).

## API overview

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Status + whether an AI model is configured |
| `GET` | `/api/state` | Notes, cards, tasks, chat history, due count |
| `POST` | `/api/notes` | Create note, returns note + generated flashcards |
| `DELETE` | `/api/notes/:id` | Delete a note and its cards |
| `POST` | `/api/cards/:id/review` | Rate a card (`again`/`hard`/`good`/`easy`) |
| `POST` | `/api/quiz` | Build a multiple-choice quiz |
| `POST` / `PATCH` / `DELETE` | `/api/tasks` | Planner tasks |
| `POST` / `DELETE` | `/api/chat` | Ask the tutor / clear history |

## Data storage

State is stored in `data/study.json` (override with `DATA_FILE`). On hosting plans without a persistent disk the file
resets when a new instance starts.
