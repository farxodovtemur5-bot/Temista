import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import crypto from 'node:crypto';

const DIR = process.env.DATA_DIR || './data';
mkdirSync(DIR, { recursive: true });
export const db = new DatabaseSync(join(DIR, 'bot.db'));

const keyFile = join(DIR, 'key');
if (!existsSync(keyFile)) writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
export const KEY = Buffer.from(readFileSync(keyFile, 'utf8').trim(), 'hex');

db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS kv(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS contacts(
  id INTEGER PRIMARY KEY, igsid TEXT UNIQUE, username TEXT, name TEXT, pic TEXT,
  stage TEXT DEFAULT 'new', score INTEGER DEFAULT 0, profile TEXT DEFAULT '{}', summary TEXT DEFAULT '',
  code TEXT UNIQUE, source_media TEXT, paused_until INTEGER DEFAULT 0,
  handoff INTEGER DEFAULT 0, handoff_reason TEXT DEFAULT '', last_in INTEGER DEFAULT 0, last_out INTEGER DEFAULT 0,
  handled_in INTEGER DEFAULT 0, followups INTEGER DEFAULT 0, link_at INTEGER, tg_username TEXT, tg_id TEXT, tg_at INTEGER,
  unread INTEGER DEFAULT 0, created INTEGER, updated INTEGER);
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY, contact_id INTEGER REFERENCES contacts(id) ON DELETE CASCADE,
  dir TEXT, by TEXT, text TEXT, kind TEXT, url TEXT, mid TEXT UNIQUE, created INTEGER);
CREATE INDEX IF NOT EXISTS m_contact ON messages(contact_id, id);
CREATE TABLE IF NOT EXISTS comments(
  id TEXT PRIMARY KEY, media_id TEXT, user_id TEXT, username TEXT, text TEXT,
  public_reply TEXT, public_done INTEGER DEFAULT 0, dm_text TEXT, dm_done INTEGER DEFAULT 0,
  status TEXT DEFAULT 'new', reason TEXT DEFAULT '', created INTEGER);
CREATE INDEX IF NOT EXISTS c_media ON comments(media_id, created);
CREATE TABLE IF NOT EXISTS media(
  id TEXT PRIMARY KEY, caption TEXT, type TEXT, thumb TEXT, permalink TEXT, ts INTEGER, rule TEXT);
CREATE TABLE IF NOT EXISTS jobs(
  id INTEGER PRIMARY KEY, key TEXT UNIQUE, type TEXT, payload TEXT, run_at INTEGER,
  attempts INTEGER DEFAULT 0, status TEXT DEFAULT 'pending', rerun_at INTEGER);
CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, kind TEXT, text TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS threads(id INTEGER PRIMARY KEY, title TEXT, created INTEGER, updated INTEGER);
CREATE TABLE IF NOT EXISTS agent_msgs(
  id INTEGER PRIMARY KEY, thread_id INTEGER REFERENCES threads(id) ON DELETE CASCADE,
  role TEXT, text TEXT DEFAULT '', data TEXT, card TEXT, created INTEGER);
CREATE INDEX IF NOT EXISTS am_thread ON agent_msgs(thread_id, id);
UPDATE jobs SET status='pending' WHERE status='running';
`);
if (!db.prepare('PRAGMA table_info(contacts)').all().some((c) => c.name === 'note')) db.exec("ALTER TABLE contacts ADD COLUMN note TEXT DEFAULT ''");

const cache = new Map();
export const q = (sql) => { if (!cache.has(sql)) cache.set(sql, db.prepare(sql)); return cache.get(sql); };
export const now = () => Date.now();

export const kv = {
  get(k, d = null) { const r = q('SELECT value FROM kv WHERE key=?').get(k); return r ? JSON.parse(r.value) : d; },
  set(k, v) { q('INSERT INTO kv VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, JSON.stringify(v)); },
};
// Tokenlar bazada shifrlangan holda turadi
export const secret = {
  set(k, v) {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
    const d = Buffer.concat([c.update(v, 'utf8'), c.final()]);
    kv.set('secret:' + k, Buffer.concat([iv, c.getAuthTag(), d]).toString('base64'));
  },
  get(k) {
    const v = kv.get('secret:' + k); if (!v) return '';
    try {
      const b = Buffer.from(v, 'base64'), d = crypto.createDecipheriv('aes-256-gcm', KEY, b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
    } catch { return ''; }
  },
};
export function log(kind, text) {
  q('INSERT INTO events(kind,text,created) VALUES(?,?,?)').run(kind, String(text).slice(0, 500), now());
  q('DELETE FROM events WHERE id < (SELECT MAX(id)-500 FROM events)').run();
}
export function update(table, id, obj) {
  const k = Object.keys(obj); if (!k.length) return;
  db.prepare(`UPDATE ${table} SET ${k.map((x) => x + '=?').join(',')} WHERE id=?`).run(...k.map((x) => obj[x] ?? null), id);
}

export const DEFAULT_RULE = {
  enabled: true, trigger: 'all', keywords: [], publicReply: true, publicMode: 'ai', publicTexts: [],
  dm: true, dmMode: 'ai', dmText: '', about: '',
};
export const DEFAULTS = {
  ownerName: '', role: '', tone: 'Samimiy va sodda. Mijozga "siz" deb murojaat qiladi, bosim o\'tkazmaydi.',
  examples: '', language: 'auto', emoji: 'kam',
  courseName: '', coursePrice: '', courseFormat: '', courseFor: '', courseIncludes: '', faq: '', forbidden: '', rules: '', agentConfirm: true,
  qualify: 'Maqsadi nima (necha kilo, qancha vaqtda)\nOldin nimalarni sinab ko\'rgan, nima xalaqit bergan\nQachon boshlamoqchi',
  telegramMode: 'bot', telegramTarget: '', telegramWelcome: 'Assalomu alaykum! Instagramdan kelganingiz uchun rahmat 🌿 Davom etish uchun quyidagi tugmani bosing.',
  waitSec: 8, takeoverHours: 12, followup: true, followupHours: 5, disclose: false,
  rule: DEFAULT_RULE,
};
export const coerce = (def, src) => {
  const out = { ...def };
  for (const k of Object.keys(def)) {
    const v = src?.[k]; if (v === undefined || v === null) continue;
    if (Array.isArray(def[k])) out[k] = Array.isArray(v) ? v.map((x) => String(x).trim().slice(0, 900)).filter(Boolean).slice(0, 50) : def[k];
    else if (typeof def[k] === 'object') out[k] = coerce(def[k], v);
    else if (typeof def[k] === 'number') out[k] = Number.isFinite(+v) ? Math.max(0, Math.min(72, +v)) : def[k];
    else if (typeof def[k] === 'boolean') out[k] = !!v;
    else out[k] = String(v).slice(0, 20000);
  }
  return out;
};
export const settings = () => coerce(DEFAULTS, kv.get('settings', {}));
export const ruleFor = (mediaId, s = settings()) => {
  const r = q('SELECT rule FROM media WHERE id=?').get(mediaId ?? '');
  return r?.rule ? coerce(s.rule, JSON.parse(r.rule)) : { ...s.rule };
};
export const contactJson = (c) => c && ({ ...c, profile: JSON.parse(c.profile || '{}') });
