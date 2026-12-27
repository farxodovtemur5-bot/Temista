// Panelni namuna ma'lumot bilan ko'rish: npm run demo  (parol: demo-parol-123)
import { rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = mkdtempSync(join(tmpdir(), 'demo-'));
Object.assign(process.env, { DATA_DIR: dir, ADMIN_PASSWORD: 'demo-parol-123', PORT: process.env.PORT || '3000', IG_BASE: 'http://localhost:1', TG_BASE: 'http://localhost:1' });
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const { q, kv, secret, now } = await import('../server/db.js');
const H = 36e5;
kv.set('ig_account', { id: '1', user_id: '100', username: 'dilnoza.nutrition', name: 'Dilnoza' }); kv.set('ig_token_at', now()); kv.set('media_synced', now()); kv.set('ig_verified', true); kv.set('ig_last_event', now() - 12e4);
for (const k of ['ig_token', 'ig_app_secret', 'or_key', 'tg_token']) secret.set(k, 'demo');
kv.set('tg_bot', { username: 'dilnoza_kurs_bot' }); kv.set('tg_code', 'a1b2c3'); kv.set('tg_chats', [{ id: 7, name: 'Leadlar guruhi' }]); kv.set('bot_on', true);
kv.set('settings', { ownerName: 'Dilnoza', role: 'nutritsiolog', courseName: 'Yengil: 6 haftalik ovqatlanish kursi', coursePrice: '490 000 so\'m', courseFormat: '6 hafta, Telegram guruhda', courseFor: 'Och qolmasdan ozmoqchi bo\'lgan band ayollar', courseIncludes: 'Haftalik menyu, retseptlar, har kuni savol-javob', telegramTarget: 'https://t.me/dilnoza_kurs' });
const pic = (a, b) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 100"><rect width="80" height="100" fill="${a}"/><circle cx="40" cy="54" r="26" fill="#fff"/><circle cx="40" cy="54" r="17" fill="${b}"/></svg>`);
const V = [['Kechqurun shirinlik yegingiz kelsa, shuni qiling', '#d9e8d2', '#d9713c'], ['Nonushtaga 3 ta oson variant', '#f3dfc4', '#4d8f5b'], ['Nega ozayotib yana semirasiz?', '#cfe0e6', '#c74f4f'], ['Bolali onalar uchun haftalik menyu', '#ead5dc', '#e0a83a'], ['Suv ichish haqida eng katta xato', '#d3dcf0', '#3c7fae'], ['O\'quvchim 6 haftada nimani o\'zgartirdi', '#e4e3cf', '#7a9a3a']];
V.forEach(([c, a, b], i) => q('INSERT INTO media VALUES(?,?,?,?,?,?,?)').run('v' + i, c, 'VIDEO', pic(a, b), '', now() - i * 48 * H, i === 3 ? '{"trigger":"keywords","keywords":["menyu"]}' : i === 4 ? '{"enabled":false}' : null));
const P = [
  ['malika_01', 'Malika', 'ready', 86, '8 kilo tashlamoqchi, tug\'ruqdan keyin parhezlarda to\'xtab qolgan. Narx ma\'qul, dushanbadan boshlamoqchi.', { goal: '8 kilo tashlash', obstacle: 'Kechki shirinlik', timing: 'Dushanbadan' }, 0, '', .1],
  ['sevara.k', 'Sevara', 'telegram', 92, 'Kursga yozilmoqchi, to\'lovni Telegramda gaplashadi.', { goal: 'Energiya va 5 kilo', phone: '+998 90 000 00 00' }, 0, '', 1.2],
  ['nodira_uz', 'Nodira', 'talking', 40, 'Kursni so\'radi, sog\'liq bo\'yicha savoli bor.', { goal: 'To\'g\'ri ovqatlanish' }, 1, 'Sog\'liq bo\'yicha savol, shaxsiy javob kerak', .4],
  ['kamola.home', 'Kamola', 'warm', 64, 'Ikki farzandi bor, alohida ovqat pishirishga vaqti yo\'q. Oilaviy menyu qiziqtiryapti.', { goal: '6 kilo', obstacle: 'Vaqt yo\'q' }, 0, '', 3],
  ['zarina_s', 'Zarina', 'talking', 25, 'Nonushta variantlarini so\'radi.', {}, 0, '', 6]];
P.forEach(([u, n, st, sc, sum, pr, ho, why, ago], i) => {
  const t = now() - ago * H, id = i + 1;
  q('INSERT INTO contacts(id,igsid,username,name,stage,score,summary,profile,handoff,handoff_reason,code,source_media,last_in,last_out,created,updated,link_at,tg_at,tg_username,handled_in) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,99999)').run(id, 'p' + i, u, n, st, sc, sum, JSON.stringify(pr), ho, why, 'c' + i, 'v' + i % 4, t - 6e4, t, t - H, t, ['ready', 'telegram'].includes(st) ? t : null, st === 'telegram' ? t : null, st === 'telegram' ? 'sevara_k' : null);
});
const say = (c, L) => { const t = q('SELECT last_out t FROM contacts WHERE id=?').get(c).t; L.forEach(([d, x], i) => q('INSERT INTO messages(contact_id,dir,by,text,mid,created) VALUES(?,?,?,?,?,?)').run(c, d === 'o' ? 'out' : 'in', d === 'o' ? 'bot' : d === 'c' ? 'comment' : 'user', x, c + '-' + i, t - (L.length - i) * 9e4)); };
say(1, [['c', 'Menda aynan kechqurun boshlanadi bu 😅'], ['o', 'Malika, kechki shirinlik ko\'pincha kunduzi kam yeganimizdan bo\'ladi. Siz odatda tushlikda nima yeysiz?'], ['i', 'Ko\'pincha choy bilan non, bolalar bilan ulgurmayman'], ['o', 'Tushunarli, bolalar bilan shunday bo\'ladi. Unda kechqurun organizm o\'zinikini oladi-da. Necha kilo tashlamoqchisiz?'], ['i', '8 kilo. Tug\'ruqdan keyin ketmayapti, parhez qilsam bir haftada to\'xtab qolaman'], ['o', 'Kursda och qolish yo\'q, oilaga pishgan ovqatdan o\'zingizga moslaysiz. 6 hafta davomida har kuni savolingizga javob beraman.'], ['i', 'Narxi qancha? Dushanbadan boshlasam bo\'ladimi'], ['o', '490 000 so\'m, ichida haftalik menyu va retseptlar ham bor. Telegramga o\'ting, boshlashni o\'sha yerda kelishamiz 🌿'], ['o', 'https://t.me/dilnoza_kurs_bot?start=c_demo']]);
say(2, [['i', 'Kursga qanday yozilaman?'], ['o', 'Telegramga o\'ting, o\'sha yerda rasmiylashtiramiz']]); say(3, [['i', 'Doim dori ichaman, menga to\'g\'ri keladimi?'], ['o', 'Bunday holatda avval shifokoringiz bilan maslahatlashing. Men ham o\'zim yozaman sizga.']]);
say(4, [['i', 'Menga alohida pishirishga vaqt yo\'q'], ['o', 'Alohida pishirish shart emas, menyu oilaviy ovqatga moslangan. Uyda necha kishisiz?']]); say(5, [['c', 'Tvorog o\'rniga nima bo\'ladi?'], ['o', 'Tuxum yoki qatiq ham bo\'laveradi. Ertalab vaqtingiz ko\'pmi yoki shoshib chiqasizmi?']]);
for (let i = 0; i < 38; i++) q("INSERT INTO comments(id,media_id,user_id,username,text,public_reply,public_done,dm_done,status,created) VALUES(?,?,?,?,?,?,1,1,'done',?)").run('c' + i, 'v' + i % 4, 'u' + i, ['malika_01', 'zarina_s', 'oydin.b'][i % 3], ['Menyu bormi?', 'Qanday qatnashsa bo\'ladi', 'Menda ham shunday'][i % 3], 'Direktga batafsil yozdim 🌿', now() - i * 3 * H);
await import('../server/index.js');
const add = (r, t, d, c) => q('INSERT INTO agent_msgs(thread_id,role,text,data,card,created) VALUES(1,?,?,?,?,?)').run(r, t, d ? JSON.stringify(d) : null, c ? JSON.stringify(c) : null, now());
q('INSERT INTO threads VALUES(1,?,?,?)').run('Bu hafta qaysi video yaxshi ishladi?', now(), now());
add('user', 'Bu hafta qaysi video yaxshi ishladi? Qiziqib, jim qolganlarga ham yoz. Bundan keyin narxni maqsadini bilmasdan aytmasin');
[['get_stats'], ['find_people'], ['read_chat']].forEach(([n], i) => add('tool', '{}', { id: 't' + i, name: n }));
add('tool', '{}', { id: 't4', name: 'update_settings' }, { kind: 'change', title: 'Sozlama yangilandi', lines: [{ label: 'Qoidalar', value: 'Narxni mijozning maqsadini bilgandan keyin ayt' }], undo: { settings: { rules: '' } } });
add('tool', '{}', { id: 't5', name: 'send_messages' }, { kind: 'send', status: 'pending', items: [{ type: 'dm', id: 4, to: 'Kamola', text: 'Kamola, oilaviy menyudan bir kunlik namuna bor: ertalab tuxumli lavash, tushga mastava. Bolalarga ham shu ketadi. Yuboraymi?' }] });
add('assistant', '**Kechqurun shirinlik** videosi oldinda: 10 komment, 1 tayyor lead. **Nonushta** videosi ham shuncha olib keldi.\n\n- 9 ta komment olgan "Nega ozayotib yana semirasiz" hali lead bermadi\n- Son kichik, xulosa uchun yana bir hafta kerak\n\nKamolaga xabar tayyor turibdi.');
