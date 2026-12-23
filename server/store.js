// Tiny JSON-file store. Keeps the app dependency-free and works the same
// in dev, tests (via DATA_FILE) and deployment.
import fs from 'node:fs/promises';
import path from 'node:path';

const DATA_FILE = process.env.DATA_FILE || path.resolve(process.cwd(), 'data', 'study.json');

const EMPTY = { notes: [], cards: [], tasks: [], chat: [] };

let cache = null;
let writeQueue = Promise.resolve();

async function load() {
  if (cache) return cache;
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    cache = { ...structuredClone(EMPTY), ...parsed };
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('store: could not read data file, starting fresh:', err.message);
    cache = structuredClone(EMPTY);
  }
  return cache;
}

async function persist() {
  const dir = path.dirname(DATA_FILE);
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(cache, null, 2), 'utf8');
  await fs.rename(tmp, DATA_FILE);
}

export async function readState() {
  return load();
}

export async function mutate(fn) {
  const state = await load();
  const result = await fn(state);
  writeQueue = writeQueue.then(persist).catch((err) => {
    console.error('store: failed to persist:', err.message);
  });
  await writeQueue;
  return result;
}

export function resetCacheForTests() {
  cache = null;
}
