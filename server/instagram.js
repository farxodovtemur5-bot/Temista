import crypto from 'node:crypto';
import { kv, secret, now, log, q } from './db.js';

const BASE = process.env.IG_BASE || 'https://graph.instagram.com';
const VER = process.env.IG_VERSION || 'v24.0';

export class ApiError extends Error {
  constructor(msg, { status, code, retry } = {}) { super(msg); this.status = status; this.code = code; this.retry = retry; }
}

async function call(path, { method = 'GET', body, params = {}, token = secret.get('ig_token'), bare } = {}) {
  if (!token) throw new ApiError('Instagram ulanmagan', { retry: false });
  const u = new URL(`${BASE}${bare ? '' : '/' + VER}${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (bare) u.searchParams.set('access_token', token);
  let r;
  try {
    r = await fetch(u, {
      method, signal: AbortSignal.timeout(20000),
      headers: { ...(bare ? {} : { Authorization: `Bearer ${token}` }), ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError('Instagram javob bermadi', { retry: method === 'GET' }); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = j.error || {};
    if (e.code === 190 && token === secret.get('ig_token')) kv.set('ig_expired', true);
    throw new ApiError(e.message || `Instagram xatosi ${r.status}`, {
      status: r.status, code: e.code, retry: r.status === 429 || [4, 17, 32, 613].includes(e.code) || (e.is_transient === true),
    });
  }
  return j;
}

export const account = () => kv.get('ig_account');
export const isSelf = (id, username) => {
  const a = account(); if (!a) return false;
  return (id && [a.id, a.user_id].includes(String(id))) || (!!username && username === a.username);
};

// Telefonda nusxa olganda bo'shliq, qator va ko'rinmas belgilar qo'shilib qoladi
export const cleanToken = (t) => String(t || '').replace(/[^\x21-\x7e]|["'`]/g, '').replace(/^Bearer/i, '');
export async function connect(raw) {
  const token = cleanToken(raw);
  if (/^EAA/.test(token)) throw new ApiError('Bu Facebook tokeni (EAA...). Instagram tokeni kerak, u IGAA bilan boshlanadi: Meta app → API setup with Instagram login → Generate token.');
  if (/^[0-9a-f]{32}$/i.test(token)) throw new ApiError('Bu token emas, app secret yoki verify tokenga o\'xshaydi. Access token IGAA bilan boshlanadi va ancha uzun.');
  if (/^\d+\|/.test(token)) throw new ApiError('Bu app tokeni. Generate token tugmasi bergan, IGAA bilan boshlanadigan token kerak.');
  let me;
  try { me = await call('/me', { token, params: { fields: 'id,user_id,username,name,profile_picture_url,account_type' } }); } catch (e) {
    if (e.code !== 190) throw e;
    if (/^IG/.test(token)) throw new ApiError(`Instagram tokenni qabul qilmadi (${token.length} belgi keldi). To'liq nusxalanmagan yoki eskirgan bo'lishi mumkin. Meta'da yangisini yarating va Copy tugmasi bilan oling.`);
    throw new ApiError('Bu Instagram access token emas. To\'g\'risi IGAA bilan boshlanadi: Meta app → API setup with Instagram login → Generate token.');
  }
  const acc = { id: String(me.id), user_id: String(me.user_id || me.id), username: me.username, name: me.name, pic: me.profile_picture_url };
  await call(`/${acc.user_id}/subscribed_apps`, { method: 'POST', token, params: { subscribed_fields: 'comments,messages' } });
  secret.set('ig_token', token);
  kv.set('ig_account', acc); kv.set('ig_token_at', now()); kv.set('ig_expired', false);
  return acc;
}

export async function refreshToken() {
  if (!secret.get('ig_token') || now() - kv.get('ig_token_at', 0) < 7 * 864e5) return;
  try {
    const r = await call('/refresh_access_token', { bare: true, params: { grant_type: 'ig_refresh_token' } });
    if (r.access_token) { secret.set('ig_token', r.access_token); kv.set('ig_token_at', now()); }
  } catch (e) { log('error', 'Instagram token yangilanmadi: ' + e.message); }
}

export async function syncMedia() {
  let after; const up = q(`INSERT INTO media(id,caption,type,thumb,permalink,ts) VALUES(?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET caption=excluded.caption,type=excluded.type,thumb=excluded.thumb,permalink=excluded.permalink,ts=excluded.ts`);
  for (let i = 0; i < 4; i++) {
    const r = await call('/me/media', { params: { fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp', limit: 50, ...(after ? { after } : {}) } });
    for (const m of r.data || []) up.run(m.id, m.caption || '', m.media_type || '', m.thumbnail_url || (m.media_type === 'VIDEO' ? '' : m.media_url) || '', m.permalink || '', Date.parse(m.timestamp) || 0);
    after = r.paging?.next && r.paging?.cursors?.after; if (!after) break;
  }
  kv.set('media_synced', now());
}
export async function ensureMedia(id) {
  if (!id || q('SELECT 1 FROM media WHERE id=?').get(id)) return;
  try {
    const m = await call('/' + id, { params: { fields: 'id,caption,media_type,media_url,thumbnail_url,permalink,timestamp' } });
    q('INSERT OR IGNORE INTO media(id,caption,type,thumb,permalink,ts) VALUES(?,?,?,?,?,?)')
      .run(id, m.caption || '', m.media_type || '', m.thumbnail_url || (m.media_type === 'VIDEO' ? '' : m.media_url) || '', m.permalink || '', Date.parse(m.timestamp) || 0);
  } catch (e) { log('warn', 'Video ma\'lumoti olinmadi: ' + e.message); }
}

export const profile = (id) => call('/' + id, { params: { fields: 'name,username,profile_pic' } });
export const replyComment = (id, message) => call(`/${id}/replies`, { method: 'POST', body: { message } });
export const privateReply = (comment_id, text) => call('/me/messages', { method: 'POST', body: { recipient: { comment_id }, message: { text } } });
export const sendText = (id, text, human) => call('/me/messages', {
  method: 'POST', body: { recipient: { id }, message: { text }, ...(human ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : {}) },
});
export const action = (id, sender_action) => call('/me/messages', { method: 'POST', body: { recipient: { id }, sender_action } }).catch(() => {});

export function validSignature(raw, header) {
  const s = secret.get('ig_app_secret'); if (!s || !header) return false;
  const a = Buffer.from('sha256=' + crypto.createHmac('sha256', s).update(raw).digest('hex')), b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
