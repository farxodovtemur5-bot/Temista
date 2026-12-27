// Instagram, OpenRouter va Telegram o'rniga ishlaydigan soxta server
import http from 'node:http';
export const calls = [];
export const state = { ai: [], fail: {} };
let n = 0;
export const mock = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  const body = b ? JSON.parse(b) : null, u = new URL(req.url, 'http://x'), path = u.pathname.replace('/v24.0', '').replace(/^\/fb/, '');
  calls.push({ path, method: req.method, body, params: Object.fromEntries(u.searchParams) });
  const send = (d, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(d)); };
  for (const [k, f] of Object.entries(state.fail)) if (path.includes(k)) return send(f.body, f.status);
  if (path === '/chat/completions') { await new Promise((r) => setTimeout(r, state.delay || 0)); const r = state.ai.shift(); if (r?.message) return send({ choices: [r] }); return send({ choices: [{ message: { content: typeof r === 'string' ? r : JSON.stringify(r) } }], usage: { cost: 0.001 } }); }
  if (path.startsWith('/bot')) return send({ ok: true, result: path.endsWith('getMe') ? { username: 'dietabot', first_name: 'Dieta' } : {} });
  if (path === '/app') return send({ id: '77' });
  if (path === '/oauth/access_token') return u.searchParams.get('client_secret') === 'f'.repeat(32) ? send({ access_token: 'EAAlong' }) : send({ error: { code: 1, message: 'secret' } }, 400);
  if (path === '/me/permissions') return send({ data: (state.perms || []).map((permission) => ({ permission, status: 'granted' })) });
  if (path === '/me/accounts') return send({ data: state.pages || [] });
  if (path === '/me') return send({ id: '1', user_id: '100', username: 'dilnoza', name: 'Dilnoza' });
  if (path === '/me/messages') return send({ recipient_id: body.recipient.id || '555', message_id: 'mid' + ++n });
  if (path === '/me/media') return send({ data: [] });
  if (path.endsWith('/replies')) return send({ id: 'r' + ++n });
  if (path.endsWith('/subscribed_apps')) return send({ success: true });
  return send({ id: path.slice(1), username: 'malika', name: 'Malika', caption: 'Shirinliksiz 7 kun', media_type: 'VIDEO', timestamp: '2026-12-01T00:00:00+0000' });
});
