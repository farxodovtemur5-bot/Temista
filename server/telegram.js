import crypto from 'node:crypto';
import { kv, secret, q, update, now, settings, log } from './db.js';

const BASE = process.env.TG_BASE || 'https://api.telegram.org';
export const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

async function call(method, body, token = secret.get('tg_token')) {
  if (!token) throw new Error('Telegram ulanmagan');
  let j;
  try {
    const r = await fetch(`${BASE}/bot${token}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(15000) });
    j = await r.json();
  } catch { throw new Error('Telegram javob bermadi'); }
  if (!j.ok) throw new Error(j.description || 'Telegram xatosi');
  return j.result;
}

export async function connect(token, baseUrl) {
  const me = await call('getMe', {}, token);
  const hook = crypto.randomBytes(24).toString('hex');
  await call('setWebhook', { url: baseUrl + '/webhook/telegram', secret_token: hook, allowed_updates: ['message'] }, token);
  secret.set('tg_token', token); kv.set('tg_hook', hook); kv.set('tg_bot', { username: me.username, name: me.first_name });
  if (!kv.get('tg_code')) kv.set('tg_code', crypto.randomBytes(6).toString('hex'));
  return me;
}

export function linkFor(contact, s = settings()) {
  const bot = kv.get('tg_bot');
  if (s.telegramMode === 'bot' && bot) return `https://t.me/${bot.username}?start=c_${contact.code}`;
  return s.telegramTarget || '';
}

export async function notify(html, buttons = []) {
  const chats = kv.get('tg_chats', []);
  for (const c of chats) {
    try {
      await call('sendMessage', { chat_id: c.id, text: html.slice(0, 4000), parse_mode: 'HTML', link_preview_options: { is_disabled: true }, reply_markup: buttons.length ? { inline_keyboard: [buttons] } : undefined });
    } catch (e) { log('error', 'Telegram xabari ketmadi: ' + e.message); }
  }
}

export function leadCard(title, c, base) {
  const p = JSON.parse(c.profile || '{}');
  const row = (k, v) => (v ? `\n<b>${k}:</b> ${esc(v)}` : '');
  const text = `<b>${esc(title)}</b>\n${esc(c.name || p.name || '')} ${c.username ? '@' + esc(c.username) : ''}`
    + row('Maqsad', p.goal) + row('To\'siq', p.obstacle) + row('Boshlash', p.timing) + row('Telefon', p.phone)
    + row('Telegram', c.tg_username && '@' + c.tg_username) + (c.summary ? `\n\n${esc(c.summary)}` : '') + `\n\nTayyorlik: ${c.score}/100`;
  const b = [];
  if (c.username) b.push({ text: 'Instagram', url: 'https://instagram.com/' + encodeURIComponent(c.username) });
  if (base?.startsWith('https://')) b.push({ text: 'Suhbatni ochish', url: `${base}/#/inbox/${c.id}` });
  return [text, b];
}

export async function onUpdate(u, base) {
  const m = u.message; if (!m?.text) return;
  const chat = m.chat, [cmd, arg = ''] = m.text.trim().split(/\s+/);
  const command = cmd.split('@')[0], code = kv.get('tg_code');
  if ((command === '/start' && arg === 'admin_' + code) || (command === '/ulash' && arg === code)) {
    const list = kv.get('tg_chats', []).filter((x) => x.id !== chat.id);
    list.push({ id: chat.id, name: chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(' ') || chat.username });
    kv.set('tg_chats', list);
    return call('sendMessage', { chat_id: chat.id, text: 'Ulandi ✅ Tayyor leadlar shu yerga keladi.' });
  }
  if (chat.type !== 'private' || command !== '/start') return;
  const s = settings();
  await call('sendMessage', {
    chat_id: chat.id, text: s.telegramWelcome || 'Assalomu alaykum!',
    reply_markup: s.telegramTarget ? { inline_keyboard: [[{ text: 'Davom etish', url: s.telegramTarget }]] } : undefined,
  });
  if (!arg.startsWith('c_')) return;
  const c = q('SELECT * FROM contacts WHERE code=?').get(arg.slice(2)); if (!c || c.tg_at) return;
  update('contacts', c.id, { tg_id: String(m.from.id), tg_username: m.from.username || null, tg_at: now(), stage: ['won', 'lost'].includes(c.stage) ? c.stage : 'telegram', updated: now() });
  const fresh = q('SELECT * FROM contacts WHERE id=?').get(c.id), [t, b] = leadCard('✅ Lead Telegramga o\'tdi', fresh, base);
  await notify(t, m.from.username ? [{ text: 'Telegramda yozish', url: 'https://t.me/' + m.from.username }, ...b] : b);
}
