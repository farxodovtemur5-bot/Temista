import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mock, calls, state } from './mock.js';

let engine, db, ai, server, B, cookie;
const sent = () => calls.filter((c) => c.path === '/me/messages' && c.body.message);
const replies = () => calls.filter((c) => c.path.endsWith('/replies'));
const tgs = () => calls.filter((c) => c.path.endsWith('/sendMessage'));
const hook = (entry, secret = 'appsecret') => { const b = JSON.stringify({ object: 'instagram', entry: [{ id: '100', ...entry }] }); return fetch(B + '/webhook/instagram', { method: 'POST', body: b, headers: { 'x-hub-signature-256': 'sha256=' + crypto.createHmac('sha256', secret).update(b).digest('hex') } }); };
const dm = (text, from = '555', mid = crypto.randomUUID()) => hook({ messaging: [{ sender: { id: from }, recipient: { id: '100' }, message: { mid, text } }] });
const comment = (text, id = crypto.randomUUID(), from = '555') => hook({ changes: [{ field: 'comments', value: { id, text, from: { id: from, username: 'u' + from }, media: { id: 'v1' } } }] });
const R = (o = {}) => ({ messages: ['Salom, necha kilo tashlamoqchisiz?'], action: 'none', handoff_reason: '', stage: 'talking', score: 30, summary: 'Ozmoqchi', profile: { name: '', goal: '', obstacle: '', timing: '', phone: '' }, ...o });
const C = (o = {}) => ({ ignore: false, reason: '', public_reply: 'Direktga yozdim', send_dm: true, dm: 'Salom! Maqsadingiz qanday?', ...o });
const api = (p, m = 'GET', b) => fetch(B + '/api' + p, { method: m, headers: { cookie }, body: b && JSON.stringify(b) });
const contact = (id = '555') => db.q('SELECT * FROM contacts WHERE igsid=?').get(id);

before(async () => {
  await new Promise((r) => mock.listen(0, r)); const M = 'http://localhost:' + mock.address().port;
  Object.assign(process.env, { IG_BASE: M, OR_BASE: M, TG_BASE: M, FAST: '1', PORT: '0', DATA_DIR: mkdtempSync(join(tmpdir(), 'bot-')) });
  ({ server } = await import('../server/index.js')); engine = await import('../server/engine.js'); db = await import('../server/db.js'); ai = await import('../server/ai.js');
  if (!server.listening) await new Promise((r) => server.once('listening', r));
  B = 'http://localhost:' + server.address().port;
  assert.equal((await (await fetch(B + '/api/state')).json()).setup, true);
  assert.equal((await fetch(B + '/api/setup', { method: 'POST', body: '{"password":"qisqa"}' })).status, 400);
  assert.equal((await fetch(B + '/api/settings')).status, 401);
  assert.equal((await fetch(B + '/api/setup', { method: 'POST', headers: { 'x-forwarded-proto': 'https' }, body: '{"password":"eski-parol-1"}' })).status, 200);
  assert.equal((await fetch(B + '/api/setup', { method: 'POST', body: '{"password":"begona-parol"}' })).status, 403);
  const c0 = (await fetch(B + '/api/login', { method: 'POST', body: '{"password":"eski-parol-1"}' })).headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(B + '/api/password', { method: 'POST', headers: { cookie: c0 }, body: '{"old":"xato","password":"juda-maxfiy-1"}' })).status, 400);
  assert.equal((await fetch(B + '/api/password', { method: 'POST', headers: { cookie: c0 }, body: '{"old":"eski-parol-1","password":"juda-maxfiy-1"}' })).status, 200);
  assert.equal((await fetch(B + '/api/me', { headers: { cookie: c0 } })).status, 401, 'eski sessiya yopiladi');
  assert.ok(!db.kv.get('password').includes('juda-maxfiy'));
  cookie = (await fetch(B + '/api/login', { method: 'POST', body: '{"password":"juda-maxfiy-1"}' })).headers.get('set-cookie').split(';')[0];
  assert.equal((await api('/connections/address', 'POST', { url: 'http://x' })).status, 400);
  assert.equal((await api('/connections/address', 'POST', { url: 'https://bot.test/' })).status, 200);
  assert.equal((await api('/bot', 'POST', { on: true })).status, 400, 'sozlanmagan bot yoqilmaydi');
  assert.equal((await api('/connections/instagram', 'POST', { token: 't', secret: 'appsecret' })).status, 200);
  state.ai.push({ ok: true }); assert.equal((await api('/connections/openrouter', 'POST', { key: 'k' })).status, 200);
  assert.equal((await api('/connections/telegram', 'POST', { token: 'tg' })).status, 200);
  await api('/settings', 'PUT', { ownerName: 'Dilnoza', courseName: 'Yengil', coursePrice: '490 000' });
  assert.equal((await api('/bot', 'POST', { on: true })).status, 200);
  db.kv.set('tg_chats', [{ id: 7, name: 'Men' }]);
});
after(() => { server.close(); mock.close(); setTimeout(() => process.exit(), 50); });
beforeEach(() => { calls.length = 0; state.ai = []; state.fail = {}; state.delay = 0; db.db.exec('DELETE FROM contacts; DELETE FROM comments; DELETE FROM jobs; UPDATE media SET rule=NULL'); });

test('panel va webhook himoyalangan', async () => {
  assert.equal((await fetch(B + '/api/settings')).status, 401);
  assert.equal((await fetch(B + '/api/login', { method: 'POST', body: '{"password":"x"}' })).status, 401);
  assert.equal((await hook({ messaging: [] }, 'boshqa')).status, 403);
  assert.equal((await fetch(B + '/webhook/telegram', { method: 'POST', body: '{}' })).status, 403);
  assert.equal((await fetch(B + '/../server/db.js')).status, 404);
  assert.equal((await fetch(B + '/%2e%2e/package.json')).status, 404);
});
test('webhook tasdiqlanadi', async () => {
  const t = db.kv.get('verify_token');
  assert.equal(await (await fetch(`${B}/webhook/instagram?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=42`)).text(), '42');
});
test('komment: direkt va ommaviy javob, takror kelsa bir marta', async () => {
  state.ai.push(C()); await comment('Qanday qatnashaman?', 'c1'); await comment('Qanday qatnashaman?', 'c1'); await engine.drain();
  assert.equal(sent().length, 1); assert.deepEqual(sent()[0].body.recipient, { comment_id: 'c1' });
  assert.equal(replies().length, 1); assert.equal(contact().source_media, 'v1');
});
test('o\'z kommentiga javob bermaydi', async () => { await comment('Rahmat', 'c2', '100'); await engine.drain(); assert.equal(calls.length, 0); });
test('spam o\'tkazib yuboriladi', async () => { state.ai.push(C({ ignore: true })); await comment('obuna sotaman'); await engine.drain(); assert.equal(sent().length + replies().length, 0); });
test('kalit so\'z va tayyor matn AI siz ishlaydi', async () => {
  state.ai.push(C({ ignore: true })); await comment('x'); await engine.drain(); calls.length = 0;
  assert.equal((await api('/media/v1', 'PUT', { rule: { trigger: 'keywords', keywords: ['menyu'], publicMode: 'fixed', publicTexts: ['Yozdim'], dmMode: 'fixed', dmText: 'Maqsadingiz?' } })).status, 200);
  await comment('zo\'r'); await comment('Menyuni bering', 'k1', '556'); await engine.drain();
  assert.equal(sent().length, 1); assert.equal(sent()[0].body.message.text, 'Maqsadingiz?'); assert.equal(replies()[0].body.message, 'Yozdim');
  assert.ok(!calls.some((c) => c.path === '/chat/completions'));
});
test('direkt ketmasa, "direktga yozdim" deb aldamaydi', async () => {
  state.ai.push(C()); state.fail['/me/messages'] = { status: 400, body: { error: { code: 10, message: 'no' } } };
  await comment('kurs'); await engine.drain(); assert.equal(replies().length, 0);
});
test('ketma-ket xabarlarga bitta javob', async () => {
  state.ai.push(R()); await dm('Salom'); await dm('ozmoqchiman'); await engine.drain();
  assert.equal(calls.filter((c) => c.path === '/chat/completions').length, 1); assert.equal(sent().length, 1);
});
test('javob tayyorlanayotganda yangi xabar kelsa, qayta o\'qiydi', async () => {
  state.delay = 80; state.ai.push(R({ messages: ['ESKI'] }), R({ messages: ['YANGI'] }));
  await dm('Salom'); const d = engine.drain(); await new Promise((r) => setTimeout(r, 40)); await dm('narxi?'); await d; await engine.drain();
  assert.deepEqual(sent().map((s) => s.body.message.text), ['YANGI']);
});
test('tayyor lead: havola, xabarnoma va Telegramga o\'tish', async () => {
  state.ai.push(R({ messages: ['Yozing: https://soxta.uz/x'], action: 'send_link', stage: 'warm', score: 85, profile: { name: '', goal: '8 kilo', obstacle: '', timing: '', phone: '' } }));
  await dm('Qatnashmoqchiman'); await engine.drain(); const c = contact();
  const t = sent().map((s) => s.body.message.text); assert.ok(!t.join().includes('soxta')); assert.equal(t.at(-1), 'https://t.me/dietabot?start=c_' + c.code);
  assert.equal(c.stage, 'ready'); assert.match(tgs()[0].body.text, /Tayyor lead[\s\S]*8 kilo/);
  await fetch(B + '/webhook/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': db.kv.get('tg_hook') }, body: JSON.stringify({ message: { text: '/start c_' + c.code, chat: { id: 9, type: 'private' }, from: { id: 9, username: 'malika_tg' } } }) });
  await new Promise((r) => setTimeout(r, 60)); assert.equal(contact().stage, 'telegram'); assert.equal(contact().tg_username, 'malika_tg');
});
test('egasiga uzatilgach bot jim, qayta yoqilsa davom etadi', async () => {
  state.ai.push(R({ action: 'handoff', handoff_reason: 'Pul qaytarish' })); await dm('Pulimni qaytaring'); await engine.drain();
  assert.equal(contact().handoff, 1); await dm('allo'); await engine.drain(); assert.equal(sent().length, 1);
  state.ai.push(R()); await api('/contacts/' + contact().id, 'POST', { bot: true }); await engine.drain(); assert.equal(sent().length, 2);
});
test('egasi ilovadan yozsa bot to\'xtaydi, o\'z echo\'sida to\'xtamaydi', async () => {
  state.ai.push(R()); await dm('Salom'); await engine.drain();
  const echo = (text, mid) => hook({ messaging: [{ sender: { id: '100' }, recipient: { id: '555' }, message: { mid, text, is_echo: true } }] });
  await echo(sent()[0].body.message.text, 'boshqa-mid'); assert.equal(contact().paused_until, 0);
  await echo('Men o\'zim yozyapman', 'qo-lda'); assert.ok(contact().paused_until > Date.now());
  await dm('ok'); await engine.drain(); assert.equal(sent().length, 1);
});
test('AI ishlamasa egasi xabardor bo\'ladi', async () => {
  state.fail['/chat/completions'] = { status: 402, body: { error: { message: 'x' } } }; await dm('Salom'); await engine.drain();
  assert.equal(sent().length, 0); assert.equal(contact().handoff, 1); assert.match(tgs()[0].body.text, /mablag/);
});
test('qo\'lda yozish, o\'chirish va CSV', async () => {
  state.ai.push(R({ stage: 'warm', profile: { name: '=1+1', goal: '', obstacle: '', timing: '', phone: '' } })); state.fail['/555'] = { status: 400, body: { error: { message: 'x' } } };
  await dm('Salom'); await engine.drain(); const id = contact().id;
  assert.equal((await api(`/contacts/${id}/send`, 'POST', { text: 'Men Dilnoza' })).status, 200); assert.ok(contact().paused_until > Date.now());
  assert.match(await (await api('/leads.csv')).text(), /"'=1\+1"/);
  assert.equal((await api('/contacts/' + id, 'DELETE')).status, 200); assert.equal(contact(), undefined);
});
test('uzun matn 1000 baytdan oshmaydi va yo\'qolmaydi', () => {
  for (const t of ['Салом дўстлар '.repeat(200), 'ў'.repeat(2500)]) { const p = ai.split(t); assert.ok(p.every((x) => Buffer.byteLength(x) <= 1000)); assert.equal(p.join('').replace(/\s/g, ''), t.replace(/\s/g, '')); }
  assert.ok(engine.matches('Kurs haqida', ['kurs'])); assert.ok(engine.matches('+', ['+'])); assert.ok(!engine.matches('ekskurs', ['kurs']));
});
