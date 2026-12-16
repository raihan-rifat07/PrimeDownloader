const fs = require('node:fs');
const path = require('node:path');
const config = require('../../config');

function libraryPath() {
  if (config.libraryFile) return config.libraryFile;
  return path.join(process.cwd(), 'data', 'library.json');
}

function load() {
  try {
    const raw = fs.readFileSync(libraryPath(), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function save(items) {
  const file = libraryPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items, null, 2));
  fs.renameSync(tmp, file);
}

function record(entry) {
  const items = load();
  const rec = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    addedAt: new Date().toISOString(),
    ...entry
  };
  items.unshift(rec);
  if (items.length > 1000) items.length = 1000;
  save(items);
  return rec;
}

function list({ q = '', platform = '', limit = 100 } = {}) {
  let items = load();
  if (platform) items = items.filter(i => i.platform === platform);
  if (q) {
    const needle = q.toLowerCase();
    items = items.filter(i => String(i.title || '').toLowerCase().includes(needle) || String(i.url || '').includes(needle));
  }
  return items.slice(0, Math.min(Math.max(limit || 100, 1), 1000));
}

function remove(id) {
  const items = load();
  const next = items.filter(i => i.id !== id);
  if (next.length === items.length) return false;
  save(next);
  return true;
}

function clear() {
  save([]);
}

module.exports = { record, list, remove, clear, libraryPath };
