// Nihongo Dojo server: one process, one port, SQLite on disk. No npm install needed (Node >= 22).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { validateVocab, validateGrammar } from './content-validate.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.DB_PATH || path.join(root, 'data', 'nihongo.db');
const PORT = +process.env.PORT || 4173;
const HOST = process.env.HOST || '127.0.0.1'; // set HOST=0.0.0.0 to open to your LAN (no login: see README)
const BACKUPS = path.join(path.dirname(DB_PATH), 'backups');
fs.mkdirSync(BACKUPS, { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;');

// Numbered migrations: append only, never edit an applied one.
const MIGRATIONS = [`
  CREATE TABLE srs_state(ref_key TEXT PRIMARY KEY, due_at INTEGER NOT NULL, box INTEGER NOT NULL,
    reps INTEGER NOT NULL, lapses INTEGER NOT NULL, last_review_at INTEGER);
  CREATE TABLE review_log(id INTEGER PRIMARY KEY, ref_key TEXT NOT NULL, reviewed_at INTEGER NOT NULL,
    rating INTEGER NOT NULL, duration_ms INTEGER, mode TEXT, client_uuid TEXT UNIQUE);
  CREATE TABLE streaks(date TEXT PRIMARY KEY, reviews INTEGER NOT NULL, xp INTEGER NOT NULL);
  CREATE TABLE xp_ledger(id INTEGER PRIMARY KEY, created_at INTEGER NOT NULL, amount INTEGER NOT NULL, reason TEXT);
  CREATE TABLE settings(key TEXT PRIMARY KEY, value_json TEXT NOT NULL);
`, `
  CREATE TABLE lesson_progress(lesson_id TEXT PRIMARY KEY, status TEXT NOT NULL, score INTEGER, completed_at INTEGER);
`];
db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(version INTEGER PRIMARY KEY, applied_at TEXT)');
const applied = new Set(db.prepare('SELECT version FROM schema_migrations').all().map(r => r.version));
MIGRATIONS.forEach((sql, i) => {
  if (applied.has(i + 1)) return;
  db.exec('BEGIN');
  try { db.exec(sql); db.prepare('INSERT INTO schema_migrations VALUES(?,?)').run(i + 1, new Date().toISOString()); db.exec('COMMIT'); }
  catch (e) { db.exec('ROLLBACK'); throw e; }
});

const VOCAB_DIR = path.join(root, 'content', 'vocab');
const vocab = !fs.existsSync(VOCAB_DIR) ? [] : fs.readdirSync(VOCAB_DIR).filter(f => f.endsWith('.json')).sort().map(f => {
  const j = JSON.parse(fs.readFileSync(path.join(VOCAB_DIR, f), 'utf8')), errs = validateVocab(j);
  if (errs.length) throw new Error(`Invalid content file ${f}: ${errs.join('; ')}`); // fail loudly at startup
  return j;
});

const GRAMMAR_DIR = path.join(root, 'content', 'grammar');
const grammar = !fs.existsSync(GRAMMAR_DIR) ? [] : fs.readdirSync(GRAMMAR_DIR).filter(f => f.endsWith('.json')).sort().map(f => {
  const j = JSON.parse(fs.readFileSync(path.join(GRAMMAR_DIR, f), 'utf8')), errs = validateGrammar(j);
  if (errs.length) throw new Error(`Invalid content file ${f}: ${errs.join('; ')}`);
  return j;
});
const lessonIds = new Set(grammar.flatMap(g => g.lessons.map(l => l.id)));

const TABLES = ['srs_state', 'review_log', 'streaks', 'xp_ledger', 'settings', 'lesson_progress'];
const stamp = () => new Date().toISOString().slice(0, 10);
const tx = fn => { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } };

// ---- Backups: on start and every 24h, keep newest 14 plus the first-of-month ones ----
function backup(prefix = 'nihongo') {
  const file = path.join(BACKUPS, `${prefix}-${prefix === 'nihongo' ? stamp() : Date.now()}.db`);
  if (!fs.existsSync(file)) db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const all = fs.readdirSync(BACKUPS).filter(f => /^nihongo-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().reverse();
  all.slice(14).filter(f => !f.endsWith('-01.db')).forEach(f => fs.unlinkSync(path.join(BACKUPS, f)));
  return file;
}
backup();
setInterval(backup, 864e5).unref();

// ---- Spaced repetition (Leitner boxes; swap for ts-fsrs once npm is available) ----
const DAYS = [1, 1, 2, 4, 8, 16, 32];
const stateOut = () => ({
  srs: Object.fromEntries(db.prepare('SELECT * FROM srs_state').all()
    .map(r => [r.ref_key, { due: r.due_at, box: r.box, reps: r.reps, lapses: r.lapses }])),
  settings: Object.fromEntries(db.prepare('SELECT * FROM settings').all().map(r => [r.key, JSON.parse(r.value_json)])),
  days: db.prepare('SELECT date,reviews,xp FROM streaks ORDER BY date DESC LIMIT 400').all().map(r => ({ ...r })),
  xp: db.prepare('SELECT COALESCE(SUM(amount),0) t FROM xp_ledger').get().t,
  lessons: Object.fromEntries(db.prepare('SELECT * FROM lesson_progress').all().map(r => [r.lesson_id, { status: r.status, score: r.score }])),
});

function review(b) {
  if (typeof b.uuid !== 'string' || typeof b.key !== 'string' || b.key.length > 40 || ![1, 2, 3, 4].includes(b.rating))
    throw new Error('bad review');
  return tx(() => {
    if (!db.prepare('SELECT 1 FROM review_log WHERE client_uuid=?').get(b.uuid)) { // idempotent
      const now = Date.now();
      const s = db.prepare('SELECT * FROM srs_state WHERE ref_key=?').get(b.key) || { box: 0, reps: 0, lapses: 0 };
      const box = b.rating === 1 ? 0 : Math.min(6, b.rating === 2 ? s.box : s.box + (b.rating === 4 ? 2 : 1));
      const due = b.rating === 1 ? now + 10 * 60e3 : now + DAYS[box] * 864e5;
      const xp = b.rating > 1 ? 10 : 2;
      db.prepare(`INSERT INTO srs_state VALUES(?,?,?,?,?,?) ON CONFLICT(ref_key) DO UPDATE SET
        due_at=excluded.due_at, box=excluded.box, reps=excluded.reps, lapses=excluded.lapses, last_review_at=excluded.last_review_at`)
        .run(b.key, due, box, s.reps + 1, s.lapses + (b.rating === 1 ? 1 : 0), now);
      db.prepare('INSERT INTO review_log(ref_key,reviewed_at,rating,duration_ms,mode,client_uuid) VALUES(?,?,?,?,?,?)')
        .run(b.key, now, b.rating, b.ms | 0, String(b.mode || ''), b.uuid);
      db.prepare('INSERT INTO xp_ledger(created_at,amount,reason) VALUES(?,?,?)').run(now, xp, 'review');
      db.prepare(`INSERT INTO streaks VALUES(?,1,?) ON CONFLICT(date) DO UPDATE SET reviews=reviews+1, xp=xp+excluded.xp`)
        .run(new Date().toLocaleDateString('sv'), xp);
    }
    const st = stateOut();
    return { srs: st.srs[b.key], xp: st.xp, days: st.days };
  });
}

function exportAll() {
  return { app: 'nihongo-dojo', version: 1, exported_at: new Date().toISOString(),
    tables: Object.fromEntries(TABLES.map(t => [t, db.prepare(`SELECT * FROM ${t}`).all().map(r => ({ ...r }))])) };
}
function importAll(b) {
  if (b?.app !== 'nihongo-dojo' || b.version !== 1 || typeof b.tables !== 'object') throw new Error('not a Nihongo Dojo export');
  for (const t of TABLES) if (!Array.isArray(b.tables[t]) && t !== 'lesson_progress') throw new Error(`missing table ${t}`);
  backup('pre-import');
  tx(() => TABLES.forEach(t => {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name);
    db.exec(`DELETE FROM ${t}`);
    const ins = db.prepare(`INSERT INTO ${t}(${cols.join(',')}) VALUES(${cols.map(() => '?').join(',')})`);
    (b.tables[t] || []).forEach(r => ins.run(...cols.map(c => r[c] ?? null)));
  }));
  return { ok: true };
}

const routes = {
  'GET /api/health': () => ({ ok: true }),
  'GET /api/state': stateOut,
  'POST /api/review': review,
  'PUT /api/settings': b => {
    if (typeof b.key !== 'string' || !/^\w{1,40}$/.test(b.key)) throw new Error('bad key');
    db.prepare('INSERT INTO settings VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json')
      .run(b.key, JSON.stringify(b.value));
    return { ok: true };
  },
  'GET /api/content/vocab': () => vocab,
  'GET /api/content/grammar': () => grammar,
  'POST /api/lesson': b => {
    if (!lessonIds.has(b.id) || !Number.isInteger(b.score) || b.score < 0 || b.score > 100) throw new Error('bad lesson');
    return tx(() => {
      const old = db.prepare('SELECT status FROM lesson_progress WHERE lesson_id=?').get(b.id);
      if (b.score >= 80) { // only passes are stored; failed attempts change nothing
        db.prepare(`INSERT INTO lesson_progress VALUES(?, 'completed', ?, ?) ON CONFLICT(lesson_id) DO UPDATE SET
          score=MAX(score, excluded.score)`).run(b.id, b.score, Date.now());
        if (!old) db.prepare('INSERT INTO xp_ledger(created_at,amount,reason) VALUES(?,?,?)').run(Date.now(), 50, 'lesson');
      }
      const st = stateOut();
      return { lessons: st.lessons, xp: st.xp };
    });
  },
  'GET /api/stats': () => ({ daily: db.prepare(`SELECT date(reviewed_at/1000,'unixepoch','localtime') d, SUM(rating>1) ok, COUNT(*) n
    FROM review_log GROUP BY d ORDER BY d DESC LIMIT 14`).all().map(r => ({ ...r })) }),
  'GET /api/export': exportAll,
  'POST /api/import': importAll,
  'POST /api/backup': () => ({ file: path.basename(backup()) }),
};

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };
const readBody = req => new Promise((res, rej) => {
  let n = 0; const chunks = [];
  req.on('data', c => { n += c.length; if (n > 20e6) { rej(new Error('too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { res(chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}); } catch (e) { rej(e); } });
});

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json', extra = {}) => { res.writeHead(code, { 'content-type': type, ...extra }); res.end(body); };
  const handler = routes[`${req.method} ${url.pathname}`];
  if (handler) {
    try {
      const out = handler(req.method === 'GET' ? undefined : await readBody(req));
      return send(200, JSON.stringify(out), 'application/json',
        url.pathname === '/api/export' ? { 'content-disposition': `attachment; filename="nihongo-progress-${stamp()}.json"` } : {});
    } catch (e) { return send(400, JSON.stringify({ error: e.message })); }
  }
  if (req.method !== 'GET') return send(404, '{"error":"not found"}');
  const pub = path.join(root, 'public');
  const file = path.join(pub, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
  if (url.pathname === '/' && !fs.existsSync(file) && fs.existsSync(path.join(root, 'index.html')))
    return send(200, fs.readFileSync(path.join(root, 'index.html')), MIME['.html']); // index.html placed next to server.mjs
  if (!file.startsWith(pub) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'Not found', 'text/plain');
  send(200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
}).listen(PORT, HOST, () => console.log(`Nihongo Dojo listening on http://${HOST}:${PORT}`));

if (!fs.existsSync(path.join(root, 'public', 'index.html')) && !fs.existsSync(path.join(root, 'index.html')))
  console.warn(`WARNING: index.html not found. Put it in ${path.join(root, 'public')} (folder "public" next to server.mjs).`);

process.on('SIGINT', () => { db.close(); process.exit(0); });
process.on('SIGTERM', () => { db.close(); process.exit(0); });
