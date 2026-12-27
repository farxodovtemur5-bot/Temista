import crypto from 'node:crypto';
import { q, kv, now, log, update, settings, ruleFor } from './db.js';
import * as ig from './instagram.js';
import * as ai from './ai.js';
import * as tg from './telegram.js';

const FAST = process.env.FAST === '1';
const DAY = 864e5, HOUR = 36e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, FAST ? 0 : ms));
const rand = (a, b) => a + Math.random() * (b - a);
let baseUrl = '';
export const setBase = (u) => { baseUrl = u; };
export const botOn = () => kv.get('bot_on', false);

/* ---------- navbat ---------- */
export function enqueue(type, payload, delay = 0, key = null) {
  const at = now() + (FAST ? 0 : delay);
  const old = key && q('SELECT * FROM jobs WHERE key=?').get(key);
  if (old?.status === 'running') return q('UPDATE jobs SET rerun_at=? WHERE id=?').run(at, old.id);
  if (old) return q('UPDATE jobs SET run_at=?, attempts=0, payload=? WHERE id=?').run(at, JSON.stringify(payload), old.id);
  q('INSERT INTO jobs(key,type,payload,run_at) VALUES(?,?,?,?)').run(key, type, JSON.stringify(payload), at);
}
let active = 0;
const HANDLERS = { comment: runComment, dm: runDm, followup: runFollowup };
async function run(job) {
  active++;
  q("UPDATE jobs SET status='running', attempts=attempts+1 WHERE id=?").run(job.id);
  try {
    await HANDLERS[job.type](JSON.parse(job.payload));
    const j = q('SELECT rerun_at FROM jobs WHERE id=?').get(job.id);
    if (j?.rerun_at) q("UPDATE jobs SET status='pending', run_at=rerun_at, rerun_at=NULL, attempts=0 WHERE id=?").run(job.id);
    else q('DELETE FROM jobs WHERE id=?').run(job.id);
  } catch (e) {
    const n = job.attempts + 1;
    log('error', e.message);
    if (e.retry !== false && n < 4) q("UPDATE jobs SET status='pending', run_at=? WHERE id=?").run(now() + (FAST ? 0 : [20e3, 120e3, 900e3][n - 1]), job.id);
    else { q('DELETE FROM jobs WHERE id=?').run(job.id); await failed(job, e); }
  } finally { active--; }
}
async function failed(job, e) {
  const p = JSON.parse(job.payload);
  if (job.type === 'comment') q("UPDATE comments SET status='error', reason=? WHERE id=?").run(e.message, p.id);
  if (job.type === 'dm') update('contacts', p.id, { handoff: 1, handoff_reason: 'Bot javob bera olmadi: ' + e.message });
  if (now() - kv.get('alerted', 0) > 6 * HOUR) {
    kv.set('alerted', now());
    await tg.notify(`<b>⚠️ Bot javob bera olmadi</b>\n${tg.esc(e.message)}\nPaneldagi suhbatlarni tekshiring.`);
  }
}
export function tick() {
  while (active < 5) {
    const j = q("SELECT * FROM jobs WHERE status='pending' AND run_at<=? ORDER BY run_at LIMIT 1").get(now());
    if (!j) break;
    run(j);
  }
}
export async function drain() { for (let i = 0; i < 400; i++) { tick(); await new Promise((r) => setTimeout(r, 5)); if (!active && !q("SELECT 1 FROM jobs WHERE run_at<=?").get(now())) return; } }

/* ---------- webhook ---------- */
export function onWebhook(body) {
  const acc = ig.account(); if (!acc) return;
  for (const e of body.entry || []) {
    if (![acc.id, acc.user_id].includes(String(e.id))) { log('info', 'Sinov yoki boshqa akkaunt hodisasi keldi'); continue; }
    kv.set('ig_last_event', now());
    const changes = [...(e.changes || []), ...(e.field ? [{ field: e.field, value: e.value }] : [])];
    for (const c of changes) {
      if (c.field === 'comments') onComment(c.value);
      if (c.field === 'messages') onMessage(c.value);
    }
    for (const m of e.messaging || []) onMessage(m);
  }
}

function onComment(v) {
  if (!v?.id || ig.isSelf(v.from?.id, v.from?.username) || v.from?.self_ig_scoped_id) return;
  const text = (v.text || '').trim(); if (!text) return;
  const r = q('INSERT OR IGNORE INTO comments(id,media_id,user_id,username,text,created) VALUES(?,?,?,?,?,?)')
    .run(v.id, v.media?.id || '', String(v.from?.id || ''), v.from?.username || '', text, now());
  if (!r.changes) return;
  if (!botOn()) return void q("UPDATE comments SET status='skipped', reason='Bot o''chiq edi' WHERE id=?").run(v.id);
  enqueue('comment', { id: v.id }, rand(8e3, 35e3), 'c:' + v.id);
}

const KIND = { image: 'rasm', video: 'video', audio: 'ovozli xabar', share: 'post', ig_reel: 'reel', reel: 'reel', story_mention: 'story', file: 'fayl' };
const outgoing = []; // yaqinda bot yuborgan matnlar: echo'ni qo'lda yozilgandan ajratish uchun
export function getContact(igsid, extra = {}) {
  let c = q('SELECT * FROM contacts WHERE igsid=?').get(String(igsid));
  if (!c) {
    q('INSERT INTO contacts(igsid,username,code,source_media,created,updated) VALUES(?,?,?,?,?,?)')
      .run(String(igsid), extra.username || null, crypto.randomBytes(8).toString('hex'), extra.media || null, now(), now());
    c = q('SELECT * FROM contacts WHERE igsid=?').get(String(igsid));
  }
  return c;
}
const addMsg = (cid, dir, by, text, mid, kind = null, url = null) =>
  q('INSERT OR IGNORE INTO messages(contact_id,dir,by,text,mid,kind,url,created) VALUES(?,?,?,?,?,?,?,?)').run(cid, dir, by, text, mid || null, kind, url, now());
const maxIn = (id) => q("SELECT COALESCE(MAX(id),0) m FROM messages WHERE contact_id=? AND dir='in'").get(id).m;

function onMessage(ev) {
  const m = ev?.message || (ev?.postback && { mid: ev.postback.mid, text: ev.postback.title }); if (!m) return;
  if (m.is_deleted) return void q("UPDATE messages SET text='[o''chirilgan]', kind=NULL, url=NULL WHERE mid=?").run(m.mid || '');
  const at = m.attachments?.[0], kind = at ? KIND[at.type] || 'fayl' : null, url = at?.payload?.url || null;
  if (m.is_echo) {
    if (q('SELECT 1 FROM messages WHERE mid=?').get(m.mid || '')) return;
    const id = String(ev.recipient?.id || '');
    while (outgoing.length && now() - outgoing[0].at > 120e3) outgoing.shift();
    if (outgoing.some((o) => o.text === m.text && (!o.id || o.id === id))) return;
    if (!id || ig.isSelf(id)) return;
    // Egasi Instagram ilovasidan o'zi yozdi: bot chetga chiqadi
    const c = getContact(id);
    if (!addMsg(c.id, 'out', 'human', m.text || (kind ? `[${kind}]` : ''), m.mid, kind, url).changes) return;
    update('contacts', c.id, { paused_until: now() + settings().takeoverHours * HOUR, handled_in: maxIn(c.id), handoff: 0, last_out: now(), unread: 0, updated: now() });
    return;
  }
  const id = ev.sender?.id; if (!id || ig.isSelf(id)) return;
  const c = getContact(id);
  let text = m.text || (kind ? `[${kind}]` : ''); if (!text) return;
  if (m.reply_to?.story) text = `[Story'ga javob] ${text}`;
  if (!addMsg(c.id, 'in', 'user', text, m.mid, kind, url).changes) return;
  update('contacts', c.id, { last_in: now(), unread: c.unread + 1, followups: 0, updated: now() });
  enqueue('dm', { id: c.id }, settings().waitSec * 1000, 'dm:' + c.id);
}

/* ---------- yuborish ---------- */
async function send(c, text, by = 'bot', human = false) {
  outgoing.push({ id: c.igsid, text, at: now() });
  const r = await ig.sendText(c.igsid, text, human);
  addMsg(c.id, 'out', by, text, r.message_id);
  update('contacts', c.id, { last_out: now(), updated: now() });
}
export async function sendManual(c, text) {
  const age = now() - c.last_in;
  if (age > 7 * DAY) throw new Error('Mijoz oxirgi marta 7 kundan oldin yozgan. Instagram endi xabar yuborishga ruxsat bermaydi.');
  await send(c, text, 'human', age > DAY);
  update('contacts', c.id, { paused_until: now() + settings().takeoverHours * HOUR, handled_in: maxIn(c.id), handoff: 0, unread: 0 });
}
// Yordamchi orqali yuborish. approved: egasi matnni ko'rib tasdiqlagan
export const windowOf = (c) => { const a = now() - c.last_in; return a < DAY - 6e4 ? 'open' : a < 7 * DAY - 6e4 ? 'approval' : 'closed'; };
export async function sendFromAgent(c, text, approved) {
  const w = windowOf(c);
  if (w === 'closed') throw new Error(c.last_in ? 'oxirgi marta 7 kundan oldin yozgan, Instagram ruxsat bermaydi' : 'direktda hali javob yozmagan, Instagram ikkinchi xabarga ruxsat bermaydi');
  if (w === 'approval' && !approved) throw new Error('24 soatdan o\'tgan, tasdiqlash kerak');
  for (const t of ai.split(text)) await send(c, t, 'agent', w === 'approval');
  update('contacts', c.id, { handled_in: maxIn(c.id), handoff: 0, handoff_reason: '', unread: 0 });
}
async function openDm(c, text) {
  outgoing.push({ id: '', text, at: now() });
  const r = await ig.privateReply(c.id, text);
  q('UPDATE comments SET dm_done=1, dm_text=? WHERE id=?').run(text, c.id);
  const ct = getContact(r.recipient_id || c.user_id, { username: c.username, media: c.media_id });
  addMsg(ct.id, 'in', 'comment', c.text, 'comment:' + c.id);
  addMsg(ct.id, 'out', 'bot', text, r.message_id);
  update('contacts', ct.id, { username: ct.username || c.username, source_media: c.media_id, handled_in: maxIn(ct.id), last_out: now(), updated: now() });
}
export async function commentFromAgent(c, text, kind) {
  if (kind === 'comment_dm') {
    if (c.dm_done) throw new Error('bu kommentga direkt allaqachon yuborilgan');
    if (now() - c.created > 7 * DAY) throw new Error('komment 7 kundan eski');
    q("UPDATE comments SET status='done' WHERE id=?").run(c.id);
    await openDm(c, ai.split(text)[0]);
  } else {
    q("UPDATE comments SET status='done' WHERE id=?").run(c.id);
    await ig.replyComment(c.id, text);
    q('UPDATE comments SET public_done=1, public_reply=? WHERE id=?').run(text, c.id);
  }
}
export function resume(c) {
  update('contacts', c.id, { paused_until: 0, handoff: 0, handoff_reason: '' });
  if (maxIn(c.id) > c.handled_in) enqueue('dm', { id: c.id }, 0, 'dm:' + c.id);
}

/* ---------- komment ---------- */
const norm = (s) => s.toLowerCase().replace(/[ʻʼ‘’`´]/g, "'");
export function matches(text, keywords) {
  const t = norm(text), words = t.split(/[^\p{L}\p{N}']+/u);
  return keywords.some((k) => { k = norm(k); return /^[\p{L}\p{N}']+$/u.test(k) ? words.some((w) => w === k || (k.length > 3 && w.startsWith(k))) : t.includes(k); });
}
async function runComment({ id }) {
  const get = () => q('SELECT * FROM comments WHERE id=?').get(id);
  let c = get(); if (!c || c.status === 'done') return;
  const skip = (reason) => q("UPDATE comments SET status='skipped', reason=? WHERE id=?").run(reason, id);
  if (!botOn()) return skip('Bot o\'chiq edi');
  await ig.ensureMedia(c.media_id);
  const s = settings(), rule = ruleFor(c.media_id, s);
  if (!rule.enabled) return skip('Bu videoda bot o\'chiq');
  if (rule.trigger === 'keywords' && !matches(c.text, rule.keywords)) return skip('Kalit so\'z yo\'q');
  if (!rule.publicReply && !rule.dm) return skip('Javob turlari o\'chiq');

  const prior = q("SELECT COUNT(*) n FROM comments WHERE media_id=? AND user_id=? AND id<>? AND public_done=1").get(c.media_id, c.user_id, id).n;
  if (prior >= 3) return skip('Bu odamga shu videoda 3 marta javob berilgan');
  const known = q('SELECT * FROM contacts WHERE igsid=?').get(c.user_id);
  const dmBefore = q('SELECT 1 FROM comments WHERE media_id=? AND user_id=? AND id<>? AND dm_done=1').get(c.media_id, c.user_id, id);
  const canDm = rule.dm && !c.dm_done && !dmBefore && !(known && (now() - Math.max(known.last_out, known.last_in) < DAY || known.handoff || known.paused_until > now()));

  if (!c.public_reply && !c.dm_text) {
    let pub = '', dm = '';
    const needAi = (rule.publicReply && (rule.publicMode === 'ai' || !rule.publicTexts.length)) || (canDm && (rule.dmMode === 'ai' || !rule.dmText.trim()));
    let a = null;
    if (needAi) {
      const video = q('SELECT caption FROM media WHERE id=?').get(c.media_id);
      const recent = q('SELECT public_reply FROM comments WHERE public_done=1 ORDER BY created DESC LIMIT 6').all().map((x) => x.public_reply);
      a = await ai.commentReply({ s, comment: c, video, rule: { ...rule, dm: canDm }, recent });
      if (a.ignore) return skip(a.reason || 'Javob kerak emas');
    }
    if (rule.publicReply) pub = rule.publicMode === 'fixed' && rule.publicTexts.length ? rule.publicTexts[Math.floor(Math.random() * rule.publicTexts.length)] : a?.public_reply;
    if (canDm) {
      if (rule.dmMode === 'fixed' && rule.dmText.trim()) dm = (a && !a.send_dm && rule.trigger !== 'keywords') ? '' : rule.dmText.trim();
      else if (a?.send_dm || rule.trigger === 'keywords') dm = a?.dm;
      if (dm && s.disclose) dm = `Bu ${s.ownerName ? s.ownerName + 'ning' : 'sahifaning'} AI yordamchisi.\n${dm}`;
    }
    q('UPDATE comments SET public_reply=?, dm_text=? WHERE id=?').run(pub || null, dm ? ai.split(dm)[0] : null, id);
    c = get();
  }
  // Direkt birinchi: ommaviy javob "direktga yozdim" deydi, shu rost bo'lishi kerak
  let dmError = '';
  if (c.dm_text && !c.dm_done) {
    try { await openDm(c, c.dm_text); } catch (e) {
      if (e.retry) throw e;
      dmError = 'Direkt ketmadi: ' + e.message; log('warn', dmError);
    }
  }
  if (c.public_reply && !c.public_done && !(dmError && rule.publicMode === 'ai')) {
    await ig.replyComment(id, c.public_reply);
    q('UPDATE comments SET public_done=1 WHERE id=?').run(id);
  }
  q('UPDATE comments SET status=?, reason=? WHERE id=?').run(dmError ? 'error' : 'done', dmError, id);
}

/* ---------- direkt ---------- */
async function fetchImage(url) {
  try {
    if (!/^https:/.test(url)) return null;
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) }), type = r.headers.get('content-type') || '';
    if (!r.ok || !type.startsWith('image/') || +r.headers.get('content-length') > 5e6) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b.length < 5e6 ? `data:${type};base64,${b.toString('base64')}` : null;
  } catch { return null; }
}
const silent = (c) => !botOn() || c.handoff || c.paused_until > now();
const load = (id) => q('SELECT * FROM contacts WHERE id=?').get(id);

async function runDm({ id }, followup = false) {
  let c = load(id); if (!c || silent(c)) return;
  const seen = maxIn(id);
  if (!followup && seen <= c.handled_in) return;
  if (now() - c.last_in > DAY - 6e4) return;
  if (q("SELECT COUNT(*) n FROM messages WHERE contact_id=? AND by='bot' AND created>?").get(id, now() - DAY).n >= 60) {
    update('contacts', id, { handoff: 1, handoff_reason: 'Bir kunda juda ko\'p xabar' }); return;
  }
  if (!c.username) {
    try { const p = await ig.profile(c.igsid); update('contacts', id, { username: p.username, name: p.name, pic: p.profile_pic }); c = load(id); } catch { /* profil yopiq bo'lishi mumkin */ }
  }
  const s = settings(), link = tg.linkFor(c, s);
  const history = q('SELECT * FROM messages WHERE contact_id=? ORDER BY id DESC LIMIT 40').all(id).reverse();
  const last = history.filter((m) => m.dir === 'in').at(-1);
  const media = c.source_media && q('SELECT caption FROM media WHERE id=?').get(c.source_media);
  if (!followup) ig.action(c.igsid, 'mark_seen');
  const r = await ai.dmReply({
    s, history, contact: c, followup, linkSent: !!c.link_at, linkReady: !!link,
    video: media && { caption: media.caption, about: ruleFor(c.source_media, s).about },
    image: !followup && last?.kind === 'rasm' && last.url ? await fetchImage(last.url) : null,
  });
  // Javob tayyorlanguncha mijoz yana yozgan bo'lsa, hammasini birga qayta o'qiymiz
  if (maxIn(id) > seen) return enqueue('dm', { id }, s.waitSec * 1000, 'dm:' + id);
  if (silent(load(id))) return;
  const sendLink = r.action === 'send_link' && link && !followup;
  const bubbles = [...r.messages]; if (sendLink) bubbles.push(link);
  if (!bubbles.length) { if (r.action !== 'handoff') throw Object.assign(new Error('AI bo\'sh javob qaytardi'), { retry: true }); }
  if (s.disclose && bubbles.length && !history.some((m) => m.dir === 'out')) bubbles[0] = `Bu ${s.ownerName ? s.ownerName + 'ning' : 'sahifaning'} AI yordamchisi.\n${bubbles[0]}`;

  let sent = 0;
  for (const b of bubbles) {
    ig.action(c.igsid, 'typing_on');
    await sleep(Math.min(9000, 900 + b.length * rand(28, 45)));
    if (silent(load(id))) return;
    try { await send(c, b); } catch (e) {
      if (!sent) throw e;
      log('error', 'Xabarning bir qismi ketmadi: ' + e.message);
      update('contacts', id, { handoff: 1, handoff_reason: 'Xabarning bir qismi ketmadi' }); return;
    }
    if (!sent++) update('contacts', id, { handled_in: seen });
  }
  const old = JSON.parse(c.profile || '{}'), profile = { ...old };
  for (const [k, v] of Object.entries(r.profile)) if (v) profile[k] = v;
  const cur = load(id), fixed = ['telegram', 'won', 'lost'].includes(cur.stage);
  const stage = fixed ? cur.stage : sendLink || c.link_at ? 'ready' : r.stage;
  update('contacts', id, { score: r.score, summary: r.summary || c.summary, profile: JSON.stringify(profile), stage, unread: 0, updated: now(), ...(sendLink && !c.link_at ? { link_at: now() } : {}), ...(followup ? { followups: 1 } : {}) });
  const card = (t) => { const [h, b] = tg.leadCard(t, load(id), baseUrl); return tg.notify(h, b); };
  if (r.action === 'handoff') {
    update('contacts', id, { handoff: 1, handoff_reason: r.handoff_reason || 'Shaxsan javob kerak', handled_in: seen, unread: 1 });
    await card('🙋 Sizning javobingiz kerak');
  } else {
    if (sendLink && !c.link_at) await card('🔥 Tayyor lead');
    else if (profile.phone && !old.phone) await card('📞 Lead raqamini qoldirdi');
    if (s.followup && !followup && r.stage !== 'not_fit' && !fixed) enqueue('followup', { id }, s.followupHours * HOUR, 'f:' + id);
  }
}

async function runFollowup({ id }) {
  const c = load(id), s = settings();
  if (!c || !s.followup || c.followups || ['telegram', 'won', 'lost', 'not_fit'].includes(c.stage)) return;
  if (maxIn(id) > c.handled_in || now() - c.last_in < s.followupHours * HOUR - 6e4) return;
  const h = (new Date().getUTCHours() + 5) % 24; // Toshkent vaqti: tunda bezovta qilmaymiz
  if (h < 9 || h >= 22) return q('UPDATE jobs SET rerun_at=? WHERE key=?').run(now() + HOUR, 'f:' + id);
  await runDm({ id }, true);
}
