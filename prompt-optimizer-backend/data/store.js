const fs = require('fs');
const path = require('path');

const dataDir = path.join(__dirname);
const files = {
  history: path.join(dataDir, 'history.json'),
  settings: path.join(dataDir, 'settings.json')
};

function ensure() {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(files.history)) fs.writeFileSync(files.history, JSON.stringify({ items: [], seq: 1 }), 'utf8');
  if (!fs.existsSync(files.settings)) fs.writeFileSync(files.settings, JSON.stringify({
    defaultMode: 'Quality',
    defaultGoal: 'Professional',
    tones: [],
    appearance: { theme: 'light', density: 'comfortable' },
    autosaveEnabled: true,
    showWordCount: true,
    notifications: { successToast: true, errorAlerts: true },
    shortcuts: { optimize: 'Ctrl+Enter', copy: 'Ctrl+C', clear: 'Esc' }
  }), 'utf8');
}

function readJSON(file) {
  ensure();
  const raw = fs.readFileSync(file, 'utf8');
  return JSON.parse(raw || 'null');
}

function writeJSON(file, data) {
  ensure();
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function addHistory(item) {
  const db = readJSON(files.history);
  const id = String(db.seq++);
  const now = new Date().toISOString();
  const entry = { id, createdAt: now, favorite: false, ...item };
  db.items.unshift(entry);
  writeJSON(files.history, db);
  return entry;
}

function listHistory({ query = '', mode = '', goal = '', from = '', to = '', page = 1, limit = 10 }) {
  const db = readJSON(files.history);
  let items = db.items;
  if (query) {
    const q = query.toLowerCase();
    items = items.filter(x => (x.original?.text || '').toLowerCase().includes(q) || (x.chosen?.text || '').toLowerCase().includes(q));
  }
  if (mode) items = items.filter(x => (x.mode || '').toLowerCase() === mode.toLowerCase());
  if (goal) items = items.filter(x => (x.goal || '').toLowerCase() === goal.toLowerCase());
  if (from) items = items.filter(x => x.createdAt >= from);
  if (to) items = items.filter(x => x.createdAt <= to);
  const total = items.length;
  const p = Math.max(1, parseInt(page));
  const l = Math.max(1, Math.min(100, parseInt(limit)));
  const start = (p - 1) * l;
  const paged = items.slice(start, start + l);
  return { total, page: p, limit: l, items: paged };
}

function deleteHistory(id) {
  const db = readJSON(files.history);
  const before = db.items.length;
  db.items = db.items.filter(x => x.id !== id);
  writeJSON(files.history, db);
  return before !== db.items.length;
}

function clearHistory() {
  const db = readJSON(files.history);
  db.items = [];
  writeJSON(files.history, db);
}

function toggleFavorite(id, fav) {
  const db = readJSON(files.history);
  const item = db.items.find(x => x.id === id);
  if (!item) return null;
  item.favorite = typeof fav === 'boolean' ? fav : !item.favorite;
  writeJSON(files.history, db);
  return item;
}

function listFavorites() {
  const db = readJSON(files.history);
  return db.items.filter(x => !!x.favorite);
}

function getSettings() {
  return readJSON(files.settings);
}

function setSettings(payload) {
  writeJSON(files.settings, { ...getSettings(), ...payload });
  return getSettings();
}

function exportHistory(scope = 'all') {
  const db = readJSON(files.history);
  if (scope === 'favorites') return db.items.filter(x => x.favorite);
  return db.items;
}

module.exports = {
  addHistory,
  listHistory,
  deleteHistory,
  clearHistory,
  toggleFavorite,
  listFavorites,
  getSettings,
  setSettings,
  exportHistory
};
