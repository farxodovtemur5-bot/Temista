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
  Object.assign(process.env, { IG_BASE: M, OR_BASE: M, TG_BASE: M, FB_BASE: M + '/fb', FAST: '1', PORT: '0', DATA_DIR: mkdtempSync(join(tmpdir(), 'bot-')) });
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

/* ---------- yordamchi ---------- */
const call = (name, args, id = crypto.randomUUID()) => ({ message: { content: '', tool_calls: [{ id, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } });
const say = (content) => ({ message: { content } });
async function order(text, ...ai) {
  state.ai.push(...ai); const { id } = await (await api('/threads', 'POST', { text })).json();
  for (let i = 0; i < 200; i++) { const v = await (await api('/threads/' + id)).json(); if (!v.running) return v; await new Promise((r) => setTimeout(r, 5)); }
  throw new Error('tugamadi');
}
const person = async () => { state.ai.push(R()); await dm('Salom'); await engine.drain(); calls.length = 0; return contact(); };
const card = (v) => v.items.find((x) => x.card);

test('yordamchi: qoida qo\'shadi, bot unga amal qiladi, qaytarish ishlaydi', async () => {
  const v = await order('Narxni darrov aytma', call('update_settings', { changes: [{ field: 'rules', mode: 'append', value: 'Narxni darrov aytma' }] }), say('Tayyor'));
  assert.equal(v.items.at(-1).text, 'Tayyor'); assert.equal(db.settings().rules, 'Narxni darrov aytma');
  const second = calls.filter((c) => c.path === '/chat/completions').at(-1).body.messages; assert.equal(second.at(-1).role, 'tool');
  calls.length = 0; state.ai.push(R()); await dm('narxi?'); await engine.drain();
  assert.match(calls.find((c) => c.path === '/chat/completions').body.messages[0].content, /Narxni darrov aytma/);
  assert.equal((await api('/cards/' + card(v).id, 'POST', { action: 'undo' })).status, 200); assert.equal(db.settings().rules, '');
  assert.equal((await api('/cards/' + card(v).id, 'POST', { action: 'undo' })).status, 400);
});
test('yordamchi: video qoidasi faqat o\'sha videoga', async () => {
  db.q("INSERT OR IGNORE INTO media(id,caption,ts) VALUES('v1','A',1),('v2','B',2)").run();
  await order('v1', call('update_video_rules', { target: 'ids', ids: ['v1'], changes: { about: 'Menyu haqida', dm: false } }), say('ok'));
  assert.equal(db.ruleFor('v1').about, 'Menyu haqida'); assert.equal(db.ruleFor('v1').dm, false); assert.equal(db.ruleFor('v2').dm, true);
  const v = await order('hammasi', call('update_video_rules', { target: 'all', changes: { publicReply: false } }), say('ok'));
  assert.ok(!db.ruleFor('v1').publicReply && !db.ruleFor('v2').publicReply); assert.equal(db.ruleFor('v1').about, 'Menyu haqida');
  await api('/cards/' + card(v).id, 'POST', { action: 'undo' }); assert.ok(db.ruleFor('v1').publicReply && db.ruleFor('v2').publicReply);
});
test('yordamchi: xabar tasdiqdan keyin, tahrirlangan matn bilan bir marta ketadi', async () => {
  const c = await person(), v = await order('yoz', call('send_messages', { messages: [{ contact_id: c.id, text: 'Qalaysiz' }] }), say('Tayyor turibdi'));
  assert.equal(sent().length, 0); const k = card(v); assert.equal(k.card.status, 'pending');
  const rs = await Promise.all([1, 2].map(() => api('/cards/' + k.id, 'POST', { action: 'send', texts: ['Ishlar qalay?'] })));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 400]); assert.deepEqual(sent().map((s) => s.body.message.text), ['Ishlar qalay?']);
  assert.equal(contact().paused_until, 0);
});
test('yordamchi: tasdiqsiz rejim faqat 24 soat ichida, 7 kundan keyin umuman yubormaydi', async () => {
  await api('/settings', 'PUT', { agentConfirm: false }); const c = await person(), go = () => order('yoz', call('send_messages', { messages: [{ contact_id: c.id, text: 'Salom' }] }), say('ok'));
  assert.equal(card(await go()).card.status, 'sent'); assert.equal(sent().length, 1);
  db.update('contacts', c.id, { last_in: Date.now() - 3 * 864e5 }); const v = await go(); assert.equal(card(v).card.status, 'pending'); assert.equal(sent().length, 1);
  await api('/cards/' + card(v).id, 'POST', { action: 'send' }); assert.equal(sent().at(-1).body.tag, 'HUMAN_AGENT');
  db.update('contacts', c.id, { last_in: Date.now() - 9 * 864e5 }); assert.equal(card(await go()), undefined); assert.equal(sent().length, 2);
  await api('/settings', 'PUT', { agentConfirm: true });
});
test('yordamchi: kommentga javob, statistika, noto\'g\'ri asbob va shaxsiy izoh', async () => {
  await api('/bot', 'POST', { on: false }); await comment('Menyu bormi', 'q1'); await api('/bot', 'POST', { on: true });
  const v = await order('javob ber', call('answer_comments', { answers: [{ comment_id: 'q1', kind: 'public', text: 'Bor' }, { comment_id: 'q1', kind: 'direct', text: 'Nechta odamga kerak?' }] }), say('ok'));
  assert.equal(card(v).card.items.length, 2); await api('/cards/' + card(v).id, 'POST', { action: 'send' });
  assert.equal(replies().length, 1); assert.deepEqual(sent()[0].body.recipient, { comment_id: 'q1' });
  const w = await order('stat', call('get_stats', { days: 7 }), call('constructor', {}), call('get_settings', {}), say('1 ta')); assert.equal(w.items.at(-1).text, '1 ta'); assert.ok(w.items.some((x) => x.error));
  const ctx = JSON.stringify(calls.filter((c) => c.path === '/chat/completions').map((c) => c.body)); assert.ok(!ctx.includes('appsecret'));
  await order('izoh', call('update_people', { contact_ids: [contact().id], note: 'Rasmiyroq yoz' }), say('ok')); calls.length = 0;
  state.ai.push(R()); await dm('Salom'); await engine.drain(); assert.match(JSON.stringify(calls.find((c) => c.path === '/chat/completions').body.messages), /Rasmiyroq yoz/);
});
test('shablon ibora qayta yoziladi', async () => {
  state.ai.push(R({ messages: ['Ajoyib savol! 490 ming'] }), R({ messages: ['490 ming'] })); await dm('narxi'); await engine.drain();
  assert.deepEqual(sent().map((s) => s.body.message.text), ['490 ming']);
});

test('noto\'g\'ri Instagram tokeni aniq tushuntiriladi va ishlayotganini buzmaydi', async () => {
  const put = async (token) => { const r = await api('/connections/instagram', 'POST', { token }); return [r.status, (await r.json()).error || '']; };
  assert.match((await put('EAAxyz'))[1], /Facebook/); assert.match((await put('a'.repeat(32)))[1], /app secret/); assert.equal(calls.length, 0);
  state.fail['/me'] = { status: 400, body: { error: { code: 190, message: 'Cannot parse access token' } } };
  assert.match((await put('IGAAabc'))[1], /7 belgi/); assert.match((await put('boshqa'))[1], /IGAA/);
  assert.equal((await (await api('/me')).json()).expired, false); state.fail = {};
  assert.equal((await put(' IGAA\n12\u200b3 '))[0], 200); assert.equal(db.secret.get('ig_token'), 'IGAA123');
});

test('Facebook token: sahifa topiladi, shu yo\'l bilan javob ketadi', async () => {
  const S = 'f'.repeat(32), put = async (b) => { const r = await api('/connections/facebook', 'POST', { token: 'EAAx', secret: S, ...b }); return [r.status, await r.json()]; };
  assert.match((await put({ token: 'IGAAx' }))[1].error, /Instagram tokeni/); assert.match((await put({ secret: 'qisqa' }))[1].error, /32/);
  assert.match((await put({ secret: 'e'.repeat(32) }))[1].error, /mos kelmadi/);
  state.perms = ['pages_show_list']; assert.match((await put({}))[1].error, /instagram_manage_messages/);
  state.perms = ['pages_show_list', 'pages_read_engagement', 'pages_manage_metadata', 'instagram_basic', 'instagram_manage_comments', 'instagram_manage_messages'];
  state.pages = [{ id: 'p0', name: 'Bo\'sh', access_token: 'x' }]; assert.match((await put({}))[1].error, /sahifa topilmadi/);
  const P = (id, ig, username) => ({ id, name: id, access_token: 'EAApage' + id, instagram_business_account: { id: ig, username } });
  state.pages = [P('p1', '100', 'dilnoza'), P('p2', '200', 'boshqa')];
  assert.equal((await put({}))[1].choose.length, 2); assert.equal((await api('/me').then((r) => r.json())).account.page, undefined);
  assert.equal((await put({ page: 'p1' }))[1].ok, true); assert.equal(db.secret.get('ig_token'), 'EAApagep1');
  assert.ok(calls.some((c) => c.path === '/fb/p1/subscribed_apps' || c.path === '/p1/subscribed_apps')); calls.length = 0;
  state.ai.push(C()); const b = { changes: [{ field: 'comments', value: { id: 'fb1', text: 'Kurs?', from: { id: '555', username: 'u' }, media: { id: 'v1' } } }] };
  assert.equal((await hook(b, S)).status, 200); await engine.drain(); assert.equal(sent().length, 1); assert.equal(replies().length, 1);
  assert.equal((await hook(b, 'begona')).status, 403);
  await api('/connections/instagram', 'POST', { token: 'IGAA1' }); assert.equal((await (await api('/connections')).json()).igMode, 'ig');
});
