import http from 'node:http';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, normalize, extname } from 'node:path';
import { db, q, kv, secret, now, log, update, settings, coerce, DEFAULTS, contactJson, KEY } from './db.js';
import * as ig from './instagram.js';
import * as ai from './ai.js';
import * as tg from './telegram.js';
import * as engine from './engine.js';
import * as agent from './agent.js';

// Parol panelda yaratiladi va bazada faqat xeshi turadi
const pwHash = (p, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(String(p), salt, 32).toString('hex');
const pwOk = (p, h) => !!h && same(pwHash(p, h.split(':')[0]), h);
function setPassword(p) {
  p = String(p || ''); if (p.length < 10) throw new Bad('Parol kamida 10 belgi bo\'lsin');
  if (p.length > 200) throw new Bad('Parol juda uzun');
  kv.set('password', pwHash(p));
}
// Eski o'rnatishlar va unutilgan parol uchun: ADMIN_PASSWORD berilsa, bir marta bazaga ko'chiriladi
function importEnvPassword() {
  const p = process.env.ADMIN_PASSWORD || '';
  if (p.length < 10 || pwOk(p, kv.get('env_password'))) return;
  setPassword(p); kv.set('env_password', pwHash(p));
}
const PUB = join(fileURLToPath(new URL('.', import.meta.url)), '../public');
const AUTO_URL = (process.env.PUBLIC_URL || (process.env.RAILWAY_PUBLIC_DOMAIN && 'https://' + process.env.RAILWAY_PUBLIC_DOMAIN) || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const publicUrl = () => kv.get('public_url') || AUTO_URL;
engine.setBase(publicUrl());
// Railway volume ulanmagan bo'lsa, har deployda ma'lumot o'chadi
const noVolume = () => !!process.env.RAILWAY_ENVIRONMENT_ID && !process.env.RAILWAY_VOLUME_MOUNT_PATH;
if (!kv.get('verify_token')) kv.set('verify_token', crypto.randomBytes(16).toString('hex'));

const STAGES = ['new', 'talking', 'warm', 'ready', 'telegram', 'won', 'lost', 'not_fit'];
const hash = (s) => crypto.createHash('sha256').update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(hash(a), hash(b));
const sign = (exp) => crypto.createHmac('sha256', KEY).update(exp + kv.get('password', '')).digest('hex');
const authed = (req) => {
  const t = /(?:^|; )s=(\d+)\.([0-9a-f]+)/.exec(req.headers.cookie || '');
  return !!t && !!kv.get('password') && +t[1] > now() && same(t[2], sign(t[1]));
};
class Bad extends Error { constructor(m, status = 400) { super(m); this.status = status; } }
importEnvPassword();

async function raw(req, max = 2e6) {
  const b = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Bad('Juda katta so\'rov', 413); b.push(c); }
  return Buffer.concat(b);
}
const json = (res, data, status = 200, h = {}) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h }); res.end(JSON.stringify(data)); };
const contact = (id) => { const c = q('SELECT * FROM contacts WHERE id=?').get(+id); if (!c) throw new Bad('Suhbat topilmadi', 404); return c; };

function connections(base) {
  const bot = kv.get('tg_bot'), s = settings();
  return {
    instagram: ig.account(), igExpired: !!ig.account() && kv.get('ig_expired', false), appSecret: !!secret.get(ig.viaFacebook() ? 'fb_app_secret' : 'ig_app_secret'), igSecret: !!secret.get('ig_app_secret'), fbSecret: !!secret.get('fb_app_secret'), igMode: kv.get('ig_mode', 'ig'), lastEvent: kv.get('ig_last_event'),
    webhook: base + '/webhook/instagram', verify: kv.get('verify_token'), verified: kv.get('ig_verified', false), badSignature: kv.get('ig_bad_sig'),
    openrouter: !!secret.get('or_key'), model: ai.model(), agentModel: kv.get('agent_model', ''), cost: kv.get('cost:' + new Date().toISOString().slice(0, 7), 0),
    telegram: bot, chats: kv.get('tg_chats', []), code: kv.get('tg_code'), privacy: base + '/privacy', address: base,
    course: !!(s.courseName.trim() && s.ownerName.trim()), link: s.telegramMode === 'bot' ? !!bot : !!s.telegramTarget,
  };
}
agent.setStatus(() => { const c = connections(publicUrl()); return { bot_on: engine.botOn(), missing: missing(c), instagram: c.instagram?.username || null, token_expired: c.igExpired, telegram_bot: c.telegram?.username || null, lead_chats: c.chats.map((x) => x.name), model: c.model, ai_cost_this_month_usd: +c.cost.toFixed(3) }; });
const missing = (c) => [!c.instagram && 'Instagram', !c.appSecret && 'App secret', !c.openrouter && 'OpenRouter', !c.course && 'ismingiz va kurs ma\'lumoti', !c.link && 'Telegram havolasi'].filter(Boolean);

const routes = {
  'GET /api/overview': () => {
    const w = now() - 7 * 864e5, n = (sql, ...a) => q(sql).get(...a).n;
    return {
      week: {
        comments: n('SELECT COUNT(*) n FROM comments WHERE created>? AND (public_done=1 OR dm_done=1)', w),
        chats: n("SELECT COUNT(DISTINCT contact_id) n FROM messages WHERE created>? AND by='user'", w),
        ready: n('SELECT COUNT(*) n FROM contacts WHERE link_at>?', w), telegram: n('SELECT COUNT(*) n FROM contacts WHERE tg_at>?', w),
      },
      attention: q('SELECT * FROM contacts WHERE handoff=1 ORDER BY updated DESC LIMIT 10').all().map(contactJson),
      leads: q("SELECT * FROM contacts WHERE stage IN ('ready','telegram') ORDER BY updated DESC LIMIT 6").all().map(contactJson),
    };
  },
  'GET /api/contacts': ({ url }) => {
    const s = url.searchParams.get('stage') || '', t = '%' + (url.searchParams.get('q') || '') + '%', leads = s === 'leads' ? 1 : 0;
    return q(`SELECT c.*, (SELECT text FROM messages WHERE contact_id=c.id ORDER BY id DESC LIMIT 1) last_text, (SELECT dir FROM messages WHERE contact_id=c.id ORDER BY id DESC LIMIT 1) last_dir
      FROM contacts c WHERE (?='' OR stage=? OR (?=1 AND stage IN ('warm','ready','telegram','won'))) AND (IFNULL(username,'') LIKE ? OR IFNULL(name,'') LIKE ? OR summary LIKE ?)
      ORDER BY MAX(last_in,last_out) DESC LIMIT 300`).all(s, s, leads, t, t, t).map(contactJson);
  },
  'GET /api/contacts/:id': ({ id }) => {
    const c = contact(id); if (c.unread && !c.handoff) update('contacts', c.id, { unread: 0 });
    return { contact: contactJson(c), messages: q('SELECT * FROM (SELECT * FROM messages WHERE contact_id=? ORDER BY id DESC LIMIT 300) ORDER BY id').all(c.id), video: c.source_media ? q('SELECT id,caption,thumb,permalink FROM media WHERE id=?').get(c.source_media) : null };
  },
  'POST /api/contacts/:id': ({ id, body }) => {
    const c = contact(id);
    if (body.stage) { if (!STAGES.includes(body.stage)) throw new Bad('Noto\'g\'ri bosqich'); update('contacts', c.id, { stage: body.stage }); }
    if (body.bot === true) engine.resume(c);
    if (body.bot === false) update('contacts', c.id, { paused_until: now() + 3650 * 864e5 });
    return contactJson(contact(id));
  },
  'POST /api/contacts/:id/send': async ({ id, body }) => {
    const t = String(body.text || '').trim(); if (!t) throw new Bad('Xabar bo\'sh');
    if (Buffer.byteLength(t) > 1000) throw new Bad('Xabar juda uzun, ikkiga bo\'ling');
    await engine.sendManual(contact(id), t); return { ok: true };
  },
  'DELETE /api/contacts/:id': ({ id }) => {
    const c = contact(id); q('DELETE FROM comments WHERE user_id=?').run(c.igsid); q('DELETE FROM contacts WHERE id=?').run(c.id); return { ok: true };
  },
  'GET /api/media': async ({ url }) => {
    let error = '';
    if (ig.account() && (url.searchParams.get('sync') || now() - kv.get('media_synced', 0) > 6 * 36e5)) await ig.syncMedia().catch((e) => { error = e.message; });
    const s = settings();
    return {
      error, items: q(`SELECT m.*, (SELECT COUNT(*) FROM comments WHERE media_id=m.id) comments, (SELECT COUNT(*) FROM contacts WHERE source_media=m.id AND link_at IS NOT NULL) leads FROM media m ORDER BY ts DESC`)
        .all().map((m) => ({ ...m, custom: !!m.rule, rule: m.rule ? coerce(s.rule, JSON.parse(m.rule)) : s.rule })),
    };
  },
  'PUT /api/media/:id': ({ id, body }) => {
    if (!q('SELECT 1 FROM media WHERE id=?').get(id)) throw new Bad('Video topilmadi', 404);
    q('UPDATE media SET rule=? WHERE id=?').run(body.rule ? JSON.stringify(coerce(settings().rule, body.rule)) : null, id); return { ok: true };
  },
  'GET /api/media/:id/comments': ({ id }) => q('SELECT * FROM comments WHERE media_id=? ORDER BY created DESC LIMIT 50').all(id),
  'GET /api/settings': () => settings(),
  'PUT /api/settings': ({ body }) => {
    const s = coerce(settings(), body);
    if (s.telegramTarget && !/^https:\/\/(t\.me|telegram\.me)\/\S+$/.test(s.telegramTarget)) throw new Bad('Telegram havolasi https://t.me/... ko\'rinishida bo\'lsin');
    kv.set('settings', s); return s;
  },
  'POST /api/test': async ({ body }) => {
    const s = coerce(DEFAULTS, body.settings), h = (Array.isArray(body.history) ? body.history : []).slice(-40).map((m) => ({ dir: m.dir === 'in' ? 'in' : 'out', text: String(m.text).slice(0, 2000) }));
    if (!h.length) throw new Bad('Xabar yozing');
    return ai.dmReply({ s, history: h, linkSent: !!body.linkSent, linkReady: true });
  },
  'GET /api/connections': ({ base }) => ({ ...connections(base), events: q('SELECT * FROM events ORDER BY id DESC LIMIT 12').all() }),
  'POST /api/connections/instagram': async ({ body }) => {
    if (body.secret) { secret.set('ig_app_secret', ig.cleanToken(body.secret)); kv.set('ig_bad_sig', null); }
    if (body.token) { await ig.connect(String(body.token).trim()); ig.syncMedia().catch((e) => log('warn', e.message)); }
    return { ok: true };
  },
  'POST /api/connections/facebook': async ({ body }) => {
    const r = await ig.connectFacebook(body.token, body.secret, body.page);
    if (r.ok) ig.syncMedia().catch((e) => log('warn', e.message));
    return r;
  },
  'POST /api/connections/address': async ({ body }) => {
    let u; try { u = new URL(String(body.url || '').trim()); } catch { throw new Bad('Manzil https://... ko\'rinishida bo\'lsin'); }
    if (u.protocol !== 'https:') throw new Bad('Manzil https:// bilan boshlansin');
    const old = publicUrl(); kv.set('public_url', u.origin); engine.setBase(u.origin);
    if (u.origin !== old && secret.get('tg_token')) await tg.connect(secret.get('tg_token'), u.origin);
    return { ok: true };
  },
  'POST /api/connections/openrouter': async ({ body }) => {
    const key = String(body.key || '').trim() || secret.get('or_key'), mdl = String(body.model || '').trim() || ai.DEFAULT_MODEL;
    await ai.chat([{ role: 'user', content: 'Return JSON {"ok":true}' }], { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } }, { key, mdl });
    secret.set('or_key', key); kv.set('model', mdl); kv.set('agent_model', String(body.agentModel || '').trim()); return { ok: true };
  },
  'POST /api/connections/telegram': async ({ body, base }) => {
    if (!base.startsWith('https://')) throw new Bad('Telegram faqat https manzil bilan ishlaydi. Avval serverga joylang.');
    await tg.connect(String(body.token || '').trim(), base); return { ok: true };
  },
  'POST /api/connections/telegram-test': async () => { if (!kv.get('tg_chats', []).length) throw new Bad('Avval chatni ulang'); await tg.notify('Sinov xabari ✅ Leadlar shu yerga keladi.'); return { ok: true }; },
  'DELETE /api/connections/chat/:id': ({ id }) => { kv.set('tg_chats', kv.get('tg_chats', []).filter((c) => String(c.id) !== id)); return { ok: true }; },
  'GET /api/threads': () => q('SELECT * FROM threads ORDER BY updated DESC LIMIT 100').all(),
  'POST /api/threads': ({ body }) => agent.ask(body.id, body.text),
  'GET /api/threads/:id': ({ id }) => agent.view(+id),
  'DELETE /api/threads/:id': ({ id }) => { agent.stop(+id); q('DELETE FROM threads WHERE id=?').run(+id); return { ok: true }; },
  'POST /api/threads/:id/stop': ({ id }) => { agent.stop(+id); return { ok: true }; },
  'POST /api/cards/:id': ({ id, body }) => agent.cardAction(+id, body),
  'POST /api/bot': ({ body, base }) => {
    if (body.on) { const m = missing(connections(base)); if (m.length) throw new Bad('Avval to\'ldiring: ' + m.join(', ')); }
    kv.set('bot_on', !!body.on); return { on: !!body.on };
  },
};
const table = Object.entries(routes).map(([k, fn]) => {
  const [method, path] = k.split(' ');
  return { method, re: new RegExp('^' + path.replace(':id', '(?<id>[^/]+)') + '$'), fn };
});

function csv() {
  const cell = (v) => { v = String(v ?? ''); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
  const rows = [['Ism', 'Instagram', 'Telegram', 'Telefon', 'Bosqich', 'Tayyorlik', 'Maqsad', "To'siq", 'Boshlash', 'Xulosa', 'Sana']];
  for (const c of q("SELECT * FROM contacts WHERE stage IN ('warm','ready','telegram','won') ORDER BY updated DESC").all().map(contactJson))
    rows.push([c.name || c.profile.name, c.username, c.tg_username, c.profile.phone, c.stage, c.score, c.profile.goal, c.profile.obstacle, c.profile.timing, c.summary, new Date(c.created).toISOString().slice(0, 10)]);
  return '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}
const PRIVACY = (name) => `<!doctype html><html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Maxfiylik siyosati</title><link rel="stylesheet" href="/style.css"><main class="legal"><h1>Maxfiylik siyosati</h1>
<p>Bu xizmat ${name} Instagram sahifasiga yozilgan komment va direkt xabarlarga javob berish uchun ishlatiladi. Javoblarni tayyorlashda sun'iy intellekt yordam beradi.</p>
<h2>Qanday ma'lumot saqlanadi</h2><p>Instagram nomingiz, siz yozgan komment va xabarlar, suhbatda o'zingiz aytgan ma'lumotlar (masalan, maqsad yoki telefon raqam), Telegramga o'tsangiz Telegram nomingiz.</p>
<h2>Kimga uzatiladi</h2><p>Xabar matni javob tayyorlash uchun AI xizmatiga (OpenRouter va model provayderi), tayyor murojaat esa sahifa egasiga Telegram orqali yuboriladi. Ma'lumotlar sotilmaydi.</p>
<h2>O'chirish</h2><p>Ma'lumotlaringizni o'chirish uchun Instagram sahifamizga direktdan "ma'lumotimni o'chiring" deb yozing.</p></main></html>`;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const tries = new Map();
setInterval(() => tries.clear(), 9e5).unref();

async function handle(req, res) {
  const url = new URL(req.url, 'http://x'), path = url.pathname;
  const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0], base = publicUrl() || `${proto}://${req.headers.host}`;
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");

  if (path === '/health') return json(res, { ok: true });
  if (path === '/webhook/instagram' && req.method === 'GET') {
    const p = url.searchParams;
    if (p.get('hub.mode') === 'subscribe' && same(p.get('hub.verify_token') || '', kv.get('verify_token'))) { kv.set('ig_verified', true); res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(p.get('hub.challenge') || ''); }
    return json(res, { error: 'verify' }, 403);
  }
  if (path === '/webhook/instagram' && req.method === 'POST') {
    const b = await raw(req);
    if (!ig.validSignature(b, req.headers['x-hub-signature-256'])) { kv.set('ig_bad_sig', now()); return json(res, { error: 'signature' }, 403); }
    kv.set('ig_bad_sig', null); engine.onWebhook(JSON.parse(b.toString('utf8'))); return json(res, { ok: true });
  }
  if (path === '/webhook/telegram' && req.method === 'POST') {
    const hook = kv.get('tg_hook'); if (!hook || !same(req.headers['x-telegram-bot-api-secret-token'] || '', hook)) return json(res, {}, 403);
    const u = JSON.parse((await raw(req)).toString('utf8')); json(res, { ok: true });
    return tg.onUpdate(u, base).catch((e) => log('error', 'Telegram: ' + e.message));
  }
  if (path === '/privacy') { const a = ig.account(); res.writeHead(200, { 'Content-Type': TYPES['.html'] }); return res.end(PRIVACY(a ? '@' + a.username.replace(/[^\w.]/g, '') : 'ushbu')); }

  if (path.startsWith('/api/')) {
    const body = req.method === 'GET' ? {} : JSON.parse((await raw(req)).toString('utf8') || '{}');
    if (path === '/api/state') return json(res, { setup: !kv.get('password') });
    const session = () => {
      const exp = String(now() + 30 * 864e5);
      if (!publicUrl() && base.startsWith('https://')) { kv.set('public_url', base); engine.setBase(base); }
      return json(res, { ok: true }, 200, { 'Set-Cookie': `s=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000${base.startsWith('https') ? '; Secure' : ''}` });
    };
    if (path === '/api/setup' && req.method === 'POST') {
      if (kv.get('password')) throw new Bad('Parol allaqachon yaratilgan', 403);
      setPassword(body.password); return session();
    }
    if (path === '/api/login' && req.method === 'POST') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').at(-1).trim(), n = tries.get(ip) || 0;
      if (n >= 8) throw new Bad('Ko\'p urinish bo\'ldi. 15 daqiqadan keyin kiring.', 429);
      if (!pwOk(body.password || '', kv.get('password'))) { tries.set(ip, n + 1); throw new Bad('Parol noto\'g\'ri', 401); }
      return session();
    }
    if (!authed(req)) throw new Bad('Kirish kerak', 401);
    if (path === '/api/password' && req.method === 'POST') {
      if (!pwOk(body.old || '', kv.get('password'))) throw new Bad('Joriy parol noto\'g\'ri');
      setPassword(body.password); return session();
    }
    if (path === '/api/logout') return json(res, {}, 200, { 'Set-Cookie': 's=; Path=/; Max-Age=0' });
    if (path === '/api/me') return json(res, { on: engine.botOn(), account: ig.account(), owner: settings().ownerName, attention: q('SELECT COUNT(*) n FROM contacts WHERE handoff=1').get().n, missing: missing(connections(base)), expired: !!ig.account() && kv.get('ig_expired', false), noVolume: noVolume() });
    if (path === '/api/leads.csv') { res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="leadlar.csv"' }); return res.end(csv()); }
    for (const r of table) { const m = r.method === req.method && r.re.exec(path); if (m) return json(res, await r.fn({ id: m.groups?.id && decodeURIComponent(m.groups.id), body, url, base })); }
    throw new Bad('Topilmadi', 404);
  }
  const file = join(PUB, normalize(path === '/' ? '/index.html' : decodeURIComponent(path)));
  if (!file.startsWith(PUB)) return json(res, {}, 404);
  try { const d = await readFile(file); res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': extname(file) === '.woff2' ? 'public,max-age=31536000' : 'no-cache' }); res.end(d); } catch { json(res, { error: 'Topilmadi' }, 404); }
}

export const server = http.createServer((req, res) => handle(req, res).catch((e) => {
  if (!e.status || e.status >= 500) console.error(e.message);
  if (res.headersSent) return res.end();
  json(res, { error: e instanceof SyntaxError ? 'Noto\'g\'ri so\'rov' : e.message }, e instanceof Bad ? e.status : 400);
}));
const port = process.env.PORT || 3000;
server.listen(port, () => console.log('Bot ishga tushdi, port ' + port));
if (process.env.FAST !== '1') setInterval(engine.tick, 500);
setInterval(ig.refreshToken, 6 * 36e5).unref(); ig.refreshToken();
const stop = () => { server.close(); setTimeout(() => { db.close(); process.exit(0); }, 300); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
