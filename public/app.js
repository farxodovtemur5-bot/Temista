const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
function h(tag, props = {}, ...kids) {
  const e = tag === 'svg' ? null : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat(9).filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const ICONS = {
  spark: 'M12 3.500c.6 4.700 3.300 7.400 8 8-4.700.6-7.400 3.300-8 8-.6-4.700-3.300-7.400-8-8 4.700-.6 7.400-3.300 8-8z', plus: 'M12 5v14M5 12h14', clock: 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', stop: 'M8 8h8v8H8z',
  home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  leads: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 20c0-3.500 2.500-6 6-6s6 2.500 6 6M16 11l2 2 4-4', video: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM10 9l5 3-5 3z',
  bot: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', back: 'M15 5l-7 7 7 7', close: 'M6 6l12 12M18 6L6 18', send: 'M12 19V5M6 11l6-6 6 6', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', refresh: 'M20 11a8 8 0 1 0-2 6M20 5v6h-6',
};
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[n]); s.append(p); return s; };
let tt; const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), Math.max(3500, m.length * 70)); };
async function api(path, method = 'GET', body) {
  let r; try { r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw new Error('Internet aloqasi yo\'q'); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') { login(); throw new Error('Qayta kiring'); }
  if (!r.ok) throw new Error(j.error || 'Xatolik'); return j;
}
const act = (fn) => async (e) => { const b = e?.currentTarget; if (b?.tagName === 'BUTTON') b.disabled = true; try { await fn(e); } catch (x) { toast(x.message); } finally { if (b?.tagName === 'BUTTON') b.disabled = false; } };

const STAGE = { new: 'Yangi', talking: 'Suhbatda', warm: 'Qiziqyapti', ready: 'Tayyor lead', telegram: 'Telegramda', won: 'Sotib oldi', lost: 'Olmadi', not_fit: 'Mos emas' };
const tag = (s) => h('span', { class: 'tag ' + s }, STAGE[s] || s);
const nameOf = (c) => c.name || c.profile?.name || (c.username ? '@' + c.username : 'Mijoz');
const ava = (c) => { const n = h('span', { class: 'ava' }, nameOf(c).replace('@', '')[0]?.toUpperCase()); if (c.pic) n.append(h('img', { src: c.pic, alt: '', onload() { n.firstChild.remove(); }, onerror() { this.remove(); } })); return n; };
const ago = (t) => { if (!t) return ''; const m = Math.floor((Date.now() - t) / 6e4); return m < 1 ? 'hozir' : m < 60 ? m + ' daq' : m < 1440 ? Math.floor(m / 60) + ' soat' : Math.floor(m / 1440) + ' kun'; };
const time = (t) => new Date(t).toLocaleTimeString('uz', { hour: '2-digit', minute: '2-digit', hour12: false });
const sw = (checked, onchange, label) => h('label', { class: 'sw' }, h('input', { type: 'checkbox', role: 'switch', checked, 'aria-label': label, onchange }), h('i'));
const seg = (opts, val, on) => { const b = h('div', { class: 'seg', role: 'group' }, Object.entries(opts).map(([k, v]) => h('button', { type: 'button', class: k === val ? 'on' : '', 'aria-pressed': String(k === val), onclick(e) { [...b.children].forEach((x) => { const on = x === e.currentTarget; x.className = on ? 'on' : ''; x.setAttribute('aria-pressed', String(on)); }); on(k); } }, v))); return b; };
const field = (label, el, hint) => h('label', { class: 'f' }, h('span', {}, label), el, hint && h('small', {}, hint));

let me = {}, timer, dirty = false;
const NAV = [['', 'spark', 'Yordamchi'], ['today', 'home', 'Bugun'], ['inbox', 'chat', 'Suhbatlar'], ['leads', 'leads', 'Leadlar'], ['videos', 'video', 'Videolar'], ['bot', 'bot', 'Bot'], ['connect', 'plug', 'Ulanishlar']];
const toggleBot = async (e) => { const on = e.target.checked; try { await api('/bot', 'POST', { on }); toast(on ? 'Bot yoqildi' : 'Bot to\'xtatildi'); } catch (x) { toast(x.message); } await refreshMe(); };
const power = () => sw(me.on, toggleBot, 'Botni yoqish');
function shell() {
  const page = location.hash.slice(2).split('/')[0].replace(/^chat$/, '');
  const nav = h('nav', { 'aria-label': 'Asosiy menyu' }, h('div', { class: 'brand' }, h('img', { src: me.account?.pic || '/icon.svg', alt: '', onerror() { if (!this.src.endsWith('icon.svg')) this.src = '/icon.svg'; } }), h('span', { class: 'clip' }, me.account ? '@' + me.account.username : 'Insta bot')),
    NAV.map(([p, i, t]) => h('a', { href: '#/' + p, class: (p === page ? 'on ' : '') + (['connect', 'leads'].includes(p) ? 'desk' : ''), 'aria-current': p === page ? 'page' : null }, icon(i), t, p === 'inbox' && me.attention > 0 && h('span', { class: 'badge', title: 'Javobingizni kutyapti' }, me.attention))),
    h('div', { class: 'power' }, h('div', { class: 'grow' }, h('b', {}, me.on ? 'Bot ishlayapti' : 'Bot o\'chiq')), power()));
  const old = $('nav'); if (old) old.replaceWith(nav); else app.replaceChildren(h('div', { class: 'shell' }, nav, h('main')));
}
async function refreshMe() { me = await api('/me'); shell(); }
const head = (t, ...x) => h('div', { class: 'head' }, h('h1', {}, t), h('div', { class: 'row' }, x));
const show = (...k) => $('main').replaceChildren(...k.filter(Boolean));
// Model matni: faqat qalin yozuv va ro'yxat, hammasi textContent orqali
function md(text) {
  const inline = (s) => s.split(/(\*\*[^*]+\*\*)/).map((p) => p.startsWith('**') && p.length > 4 ? h('b', {}, p.slice(2, -2)) : p), out = []; let list = null;
  for (const raw of text.split('\n')) {
    const l = raw.trim(), m = /^(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(l);
    if (m) { const t = m[1] ? 'OL' : 'UL'; if (list?.tagName !== t) out.push(list = h(t, m[1] ? { start: +m[1] } : {})); list.append(h('li', {}, inline(m[2]))); } else { if (l) { list = null; out.push(h('p', {}, inline(l.replace(/^#+\s*/, '')))); } }
  }
  return out;
}

async function login() {
  clearInterval(timer);
  let setup = false; try { setup = (await api('/state')).setup; } catch { /* oddiy kirish */ }
  const p = h('input', { type: 'password', autocomplete: setup ? 'new-password' : 'current-password', required: true, minLength: setup ? 10 : 0, autofocus: true });
  app.replaceChildren(h('div', { class: 'login' }, h('form', { onsubmit: async (e) => { e.preventDefault(); try { await api(setup ? '/setup' : '/login', 'POST', { password: p.value }); app.replaceChildren(); route(); } catch (x) { toast(x.message); } } },
    h('img', { src: '/icon.svg', alt: '' }), h('h1', {}, setup ? 'Parol yarating' : 'Panelga kirish'), field('Parol', p, setup && 'Kamida 10 belgi. Panelga keyin shu parol bilan kirasiz.'), h('button', { class: 'btn main' }, setup ? 'Boshlash' : 'Kirish'))));
}

async function assistant(id) {
  $('main').classList.add('full');
  let sig = '', busy = false, poll;
  const alive = () => root.isConnected;
  const box = h('textarea', { rows: 1, placeholder: 'Buyruq bering', 'aria-label': 'Yordamchiga xabar', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && innerWidth > 800) { e.preventDefault(); if (!busy) submit(); } } });
  const go = h('button', { class: 'round', 'aria-label': 'Yuborish', onclick: () => busy ? api(`/threads/${id}/stop`, 'POST', {}).catch((x) => toast(x.message)) : submit() }, icon('send'));
  const setBusy = (b) => { if (b !== busy) { busy = b; go.replaceChildren(icon(b ? 'stop' : 'send')); go.setAttribute('aria-label', b ? 'To\'xtatish' : 'Yuborish'); } };
  const ask = h('div', { class: 'ask' }, h('div', { class: 'col' }, h('div', { class: 'box' }, box, go)));
  const col = h('div', { class: 'col' }), talk = h('div', { class: 'talk' }, col);
  const root = h('section', { class: 'ai' }), title = h('span', { class: 'grow clip' });
  const bar = h('div', { class: 'bar' }, h('button', { class: 'ico', 'aria-label': 'Oldingi suhbatlar', onclick: act(history_) }, icon('clock')), title, h('span', { class: 'mobile sw' }, power()), h('a', { class: 'ico', href: '#/', 'aria-label': 'Yangi suhbat', onclick: (e) => { if (location.hash.length < 3) { e.preventDefault(); box.focus(); } } }, icon('plus')));
  async function submit(text) {
    text = (text || box.value).trim(); if (!text || busy) return; setBusy(true);
    try {
      const r = await api('/threads', 'POST', { id, text }); box.value = '';
      if (!id) { id = String(r.id); history.replaceState(null, '', '#/chat/' + id); lastHash = location.hash; root.replaceChildren(bar, talk, ask); }
      sig = ''; await load(true); box.focus({ preventScroll: true });
    } catch (e) { setBusy(false); toast(e.message); }
  }
  async function history_() {
    const L = await api('/threads'), d = sheet('Suhbatlar', h('div', { class: 'body', style: 'padding:8px;gap:2px' }, L.length ? L.map((t) => h('div', { class: 'row', style: 'gap:0' }, h('a', { class: 'item grow' + (String(t.id) === id ? ' on' : ''), href: '#/chat/' + t.id, onclick: () => d.close() }, h('span', { class: 'grow clip' }, t.title), h('span', { class: 'mute small' }, ago(t.updated))), h('button', { class: 'ico', 'aria-label': 'O\'chirish', onclick: act(async (e) => { const row = e.currentTarget.parentNode; await api('/threads/' + t.id, 'DELETE'); row.remove(); if (String(t.id) === id) { d.close(); location.hash = '#/'; } }) }, icon('trash')))) : h('div', { class: 'empty' }, h('p', {}, 'Hali suhbat yo\'q.'))));
  }
  const cardEl = (it) => {
    const c = it.card, press = (body) => act(async () => { await api('/cards/' + it.id, 'POST', body()); sig = ''; await load(); refreshMe(); });
    if (c.kind === 'change') return h('div', { class: 'ac' + (c.undone ? ' done' : '') }, h('div', { class: 'opt' }, h('b', { class: 'grow clip' }, c.title), c.undone ? h('span', { class: 'mute small' }, 'Qaytarildi') : h('button', { class: 'mute', onclick: press(() => ({ action: 'undo' })) }, 'Qaytarish')), h('dl', {}, c.lines.map((l) => h('div', {}, h('dt', {}, l.label), h('dd', {}, l.value)))));
    const wait = c.status === 'pending', inputs = c.items.map((x) => h('textarea', { value: x.text, rows: 1, 'aria-label': 'Xabar matni' }));
    return h('div', { class: 'ac' + (c.status === 'cancelled' ? ' done' : '') }, c.items.map((x, i) => h('div', { class: 'one' }, h('div', { class: 'opt' }, h('b', {}, x.to), h('span', { class: 'small ' + (x.error ? '' : 'mute'), style: x.error ? 'color:var(--bad)' : '' }, x.done ? 'Yuborildi' : x.error || (c.status === 'cancelled' ? 'Bekor qilindi' : { dm: 'Direkt', comment: 'Kommentga javob', comment_dm: 'Kommentdan direktga' }[x.type]))), x.about && h('p', { class: 'mute small' }, x.about), wait ? inputs[i] : h('p', { style: 'white-space:pre-wrap;overflow-wrap:anywhere' }, x.text))),
      wait && h('div', { class: 'row' }, h('button', { class: 'btn main', onclick: press(() => ({ action: 'send', texts: inputs.map((t) => t.value) })) }, c.items.length > 1 ? `${c.items.length} ta xabarni yuborish` : 'Yuborish'), h('button', { class: 'btn', onclick: press(() => ({ action: 'cancel' })) }, 'Bekor qilish')), c.status === 'sending' && h('div', { class: 'live' }, 'Yuborilmoqda'));
  };
  async function load(jump) {
    if (!id) return; clearTimeout(poll);
    const v = await api('/threads/' + id); if (!alive()) return;
    setBusy(!!v.running); title.textContent = v.title;
    const s = JSON.stringify(v);
    // Yuborilmagan matn tahrirlanayotgan bo'lsa, ustiga yozmaymiz
    if (s !== sig && !(sig && col.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA')) {
      const first = !sig, end = jump || first || talk.scrollHeight - talk.scrollTop - talk.clientHeight < 120; sig = s; const out = []; let steps = null;
      for (const it of v.items) {
        if (it.role === 'tool') { if (!steps) out.push(steps = h('div', { class: 'steps' })); steps.append(h('span', { class: it.error ? 'bad' : '' }, it.error ? `${it.name}: ${it.error}` : it.name)); if (it.card) { out.push(cardEl(it)); steps = null; } } else { steps = null; out.push(it.role === 'user' ? h('div', { class: 'me' }, it.text) : it.role === 'error' ? h('div', { class: 'note' }, h('span', { class: 'grow' }, it.text)) : h('div', { class: 're' }, md(it.text))); }
      }
      if (v.running) out.push(h('div', { class: 'live', role: 'status' }, v.running));
      col.replaceChildren(...out); if (end) talk.scrollTop = 1e9;
    }
    if (v.running) poll = setTimeout(() => load().catch(() => { poll = setTimeout(() => load().catch(() => {}), 3000); }), 700);
  }
  const hour = new Date().getHours(), hi = hour < 5 ? 'Xayrli tun' : hour < 11 ? 'Xayrli tong' : hour < 18 ? 'Xayrli kun' : 'Xayrli kech';
  const ideas = ['Bu hafta qaysi video ko\'proq lead olib keldi?', 'Menga kim javob kutyapti?', 'Bundan keyin qisqaroq yozsin', 'Qiziqib, jim qolganlarga xabar tayyorla'];
  if (id) root.append(bar, talk, ask); else root.append(bar, h('div', { class: 'hello' }, h('h1', {}, hi + (me.owner ? ', ' + me.owner : '')), h('div', {}, ask, h('div', { class: 'ideas' }, ideas.map((t) => h('button', { onclick: () => submit(t) }, t))))));
  show(root); await load(true); if (innerWidth > 800) box.focus();
  return () => busy ? null : load();
}

const PAGES = {
  '': assistant, chat: assistant,
  async today() {
    const o = await api('/overview'), w = o.week;
    const line = (c, text) => h('a', { class: 'item', href: '#/inbox/' + c.id }, ava(c), h('div', { class: 'grow' }, h('div', { class: 'row' }, h('b', { class: 'clip' }, nameOf(c)), h('span', { class: 'mute small' }, ago(c.updated))), h('div', { class: 'mute small two-line' }, text)), !c.handoff && tag(c.stage));
    show(h('div', { class: 'head' }, h('h1', {}, 'Bugun'), h('div', { class: 'row mobile-row' }, h('a', { class: 'ico mobile', href: '#/connect', 'aria-label': 'Ulanishlar' }, icon('plug')), h('span', { class: 'mobile sw' }, power()))),
      h('div', { class: 'stack' },
        me.noVolume && h('div', { class: 'note' }, 'Railway\'da Volume ulanmagan. Keyingi yangilanishda barcha sozlama va suhbatlar o\'chadi. Servisga Volume qo\'shing, mount path: /data'),
        me.expired && h('div', { class: 'note' }, h('span', { class: 'grow' }, 'Instagram ulanishi uzilgan. Bot javob bera olmayapti.'), h('a', { class: 'btn', href: '#/connect' }, 'Qayta ulash')),
        !me.expired && !me.on && h('div', { class: 'note' }, h('span', { class: 'grow' }, me.missing.length ? 'Ishga tushirish uchun qoldi: ' + me.missing.join(', ') + '.' : 'Hammasi tayyor. Botni yoqsangiz, javob berishni boshlaydi.'), me.missing.length ? h('a', { class: 'btn', href: me.missing[0].includes('kurs') || me.missing[0].includes('havola') ? '#/bot' : '#/connect' }, 'Davom etish') : h('button', { class: 'btn', onclick: act(async () => { await api('/bot', 'POST', { on: true }); await refreshMe(); route(); }) }, 'Yoqish')),
        h('section', { class: 'card stack' }, h('h2', {}, 'Oxirgi 7 kun'), h('div', { class: 'flow num' }, [[w.comments, 'kommentga javob'], [w.chats, 'direkt suhbat'], [w.ready, 'tayyor lead'], [w.telegram, 'Telegramga o\'tdi']].map(([n, t]) => h('div', {}, h('b', {}, n), h('span', { class: 'mute' }, t))))),
        h('div', { class: 'home' },
          h('section', { class: 'card list' }, h('div', { class: 'h' }, h('h2', {}, 'Javobingizni kutyapti')), o.attention.length ? o.attention.map((c) => line(c, c.handoff_reason)) : h('div', { class: 'empty' }, h('p', {}, 'Hammasi joyida. Bot o\'zi hal qila olmagan suhbatlar shu yerda chiqadi.'))),
          h('section', { class: 'card list' }, h('div', { class: 'h' }, h('h2', {}, 'Yangi leadlar'), h('a', { href: '#/leads' }, 'Hammasi')), o.leads.length ? o.leads.map((c) => line(c, c.summary)) : h('div', { class: 'empty' }, h('p', {}, 'Bot Telegram havolasini yuborgan mijozlar shu yerda ko\'rinadi.'))))));
  },

  async inbox(id) {
    $('main').classList.add('full');
    let stage = '', query = '';
    const listEl = h('div', { class: 'scroll' }), chat = h('section', { class: 'chat' }), box = h('div', { class: 'inbox' + (id ? ' open' : '') });
    const load = async () => {
      const L = await api(`/contacts?stage=${stage}&q=${encodeURIComponent(query)}`);
      listEl.replaceChildren(...(L.length ? L.map((c) => h('a', { class: 'item' + (String(c.id) === id ? ' on' : ''), href: '#/inbox/' + c.id }, ava(c), h('div', { class: 'grow' }, h('div', { class: 'row' }, h('b', { class: 'clip grow' }, nameOf(c)), h('span', { class: 'mute small' }, ago(Math.max(c.last_in, c.last_out)))), h('div', { class: 'mute small clip' }, (c.last_dir === 'out' ? 'Siz: ' : '') + (c.last_text || ''))), (c.handoff || c.unread) ? h('span', { class: 'dot' + (c.handoff ? ' hot' : ''), title: c.handoff ? 'Javobingiz kerak' : 'O\'qilmagan' }) : null)) : [h('div', { class: 'empty' }, h('p', {}, query || stage ? 'Hech narsa topilmadi.' : 'Hali suhbat yo\'q. Birinchi komment yoki direktdan keyin shu yerda ko\'rinadi.'))]));
    };
    box.append(h('section', { class: 'threads' }, h('div', { class: 'top' }, h('h1', {}, 'Suhbatlar'), h('input', { type: 'search', placeholder: 'Ism yoki mavzu', 'aria-label': 'Qidirish', oninput: (e) => { query = e.target.value; load(); } }), seg({ '': 'Hammasi', leads: 'Leadlar', talking: 'Suhbatda' }, '', (k) => { stage = k; load(); })), listEl), chat);
    show(box);
    let sig = '';
    const draft = h('textarea', { rows: 1, placeholder: 'Xabar yozing', 'aria-label': 'Xabar', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && innerWidth > 800) { e.preventDefault(); sendBtn.click(); } } });
    const sendBtn = h('button', { class: 'round', 'aria-label': 'Yuborish', onclick: act(async () => { if (!draft.value.trim()) return; await api(`/contacts/${id}/send`, 'POST', { text: draft.value }); draft.value = ''; await open(true); load(); }) }, icon('send'));
    const open = async (force) => {
      if (!id) return chat.replaceChildren(h('div', { class: 'empty', style: 'margin:auto' }, h('p', {}, 'Suhbatni tanlang')));
      const d = await api('/contacts/' + id), c = d.contact, s = JSON.stringify([d.messages.length, d.messages.at(-1)?.text, c.stage, c.handoff, c.paused_until, c.summary, c.note]);
      if (!force && s === sig) return; sig = s;
      const off = c.handoff || c.paused_until > Date.now(), p = c.profile, focused = document.activeElement === draft;
      const facts = [['Maqsad', p.goal], ['To\'siq', p.obstacle], ['Boshlash', p.timing], ['Telefon', p.phone], ['Telegram', c.tg_username && '@' + c.tg_username], ['Botga izoh', c.note], ['Video', d.video?.caption?.slice(0, 50)]].filter((x) => x[1]);
      const msgs = h('div', { class: 'msgs' });
      d.messages.forEach((m, i) => {
        const n = d.messages[i + 1], out = m.dir === 'out';
        msgs.append(h('div', { class: `m ${m.dir} ${m.by}` }, m.kind === 'rasm' && m.url?.startsWith('https:') ? h('img', { src: m.url, alt: 'Mijoz rasmi', onerror() { this.replaceWith('[rasm]'); } }) : m.text));
        if (!n || n.dir !== m.dir || n.by !== m.by || n.created - m.created > 6e5) msgs.append(h('div', { class: 't ' + m.dir }, `${m.by === 'comment' ? 'Komment, ' : m.by === 'human' ? 'O\'zingiz, ' : m.by === 'agent' ? 'Yordamchi, ' : out ? 'Bot, ' : ''}${time(m.created)}`));
      });
      chat.replaceChildren(
        h('div', { class: 'top' }, h('a', { class: 'ico back', href: '#/inbox', 'aria-label': 'Orqaga' }, icon('back')), ava(c),
          h('div', { class: 'grow' }, h('div', { class: 'clip' }, h('b', {}, nameOf(c))), c.username && h('a', { class: 'small', href: 'https://instagram.com/' + c.username, target: '_blank', rel: 'noopener' }, '@' + c.username)),
          h('select', { 'aria-label': 'Bosqich', style: 'width:auto', onchange: act(async (e) => { await api('/contacts/' + id, 'POST', { stage: e.target.value }); toast('Saqlandi'); load(); }) }, Object.entries(STAGE).map(([k, v]) => h('option', { value: k, selected: k === c.stage }, v))),
          h('button', { class: 'ico', 'aria-label': 'Suhbatni o\'chirish', onclick: act(async () => { if (!confirm('Suhbat va mijoz ma\'lumoti butunlay o\'chirilsinmi?')) return; await api('/contacts/' + id, 'DELETE'); location.hash = '#/inbox'; }) }, icon('trash'))),
        h('div', { class: 'about' }, c.summary && h('p', {}, c.summary), facts.length > 0 && h('div', { class: 'facts' }, facts.map(([k, v]) => h('span', {}, h('span', { class: 'mute' }, k + ': '), v))),
          h('div', { class: 'opt' }, h('span', { class: c.handoff ? '' : 'mute' }, c.handoff ? 'Sizni kutyapti: ' + c.handoff_reason : off ? 'Bot bu suhbatda jim turibdi' : 'Bot javob beryapti'), sw(!off, act(async (e) => { await api('/contacts/' + id, 'POST', { bot: e.target.checked }); await refreshMe(); await open(true); }), 'Bu suhbatda bot'))),
        msgs, h('div', { class: 'send' }, draft, sendBtn));
      msgs.scrollTop = 1e9; if (focused) draft.focus();
    };
    await Promise.all([load(), open()]);
    return () => Promise.all([load(), open()]);
  },

  async leads() {
    let stage = 'leads';
    const body = h('div');
    const load = async () => {
      const L = await api('/contacts?stage=' + stage);
      body.replaceChildren(L.length ? h('div', { class: 'card tablecard' }, h('table', {}, h('thead', {}, h('tr', {}, ['Mijoz', 'Xulosa', 'Tayyorlik', 'Bosqich', 'Faollik'].map((t) => h('th', {}, t)))), h('tbody', {}, L.map((c) => h('tr', { tabIndex: 0, onclick: () => { location.hash = '#/inbox/' + c.id; }, onkeydown: (e) => { if (e.key === 'Enter') location.hash = '#/inbox/' + c.id; } },
        h('td', {}, h('div', { class: 'row' }, ava(c), h('div', {}, h('b', {}, nameOf(c)), h('div', { class: 'mute small' }, c.profile.phone || (c.username ? '@' + c.username : ''))))), h('td', { class: 'wide' }, h('div', { class: 'sum mute' }, c.summary)), h('td', { class: 'num hide' }, c.score + '%'), h('td', {}, tag(c.stage)), h('td', { class: 'mute small hide' }, ago(Math.max(c.last_in, c.last_out)))))))) : h('div', { class: 'card empty' }, h('p', {}, 'Bu bo\'limda hali hech kim yo\'q.')));
    };
    show(head('Leadlar', h('a', { class: 'btn', href: '/api/leads.csv', download: '' }, 'Excel uchun yuklash')), h('div', { class: 'stack' }, h('div', {}, seg({ leads: 'Hammasi', warm: 'Qiziqyapti', ready: 'Tayyor', telegram: 'Telegramda', won: 'Sotib oldi' }, stage, (k) => { stage = k; load(); })), body));
    await load(); return load;
  },

  async videos() {
    show(head('Videolar'), h('p', { class: 'mute' }, 'Yuklanmoqda…'));
    const draw = async (sync) => {
      const [d, s] = await Promise.all([api('/media' + (sync ? '?sync=1' : '')), api('/settings')]);
      if (d.error) toast(d.error);
      show(head('Videolar', h('button', { class: 'btn', onclick: act(() => draw(true)) }, icon('refresh'), 'Yangilash')),
        h('div', { class: 'stack' }, h('div', { class: 'card opt' }, h('div', {}, h('h2', {}, 'Umumiy qoida'), h('p', { class: 'mute' }, 'Alohida sozlanmagan va yangi videolarda ishlaydi: ' + describe(s.rule))), h('button', { class: 'btn', onclick: () => ruleDialog('Umumiy qoida', s.rule, null, async (r) => { await api('/settings', 'PUT', { ...s, rule: r }); draw(); }) }, 'Sozlash')),
          d.items.length ? h('div', { class: 'grid' }, d.items.map((m) => h('button', { class: 'vid' + (m.rule.enabled ? '' : ' off'), onclick: () => ruleDialog(m.caption?.split('\n')[0] || 'Video', m.rule, m, async (r) => { await api('/media/' + m.id, 'PUT', { rule: r }); draw(); }) },
            h('div', { class: 'pic' }, icon('video'), m.thumb && h('img', { src: m.thumb, alt: '', loading: 'lazy', onerror() { this.remove(); } }), !m.rule.enabled ? h('span', { class: 'tag' }, 'O\'chiq') : m.custom && h('span', { class: 'tag' }, 'Sozlangan')),
            h('div', {}, h('div', { class: 'two-line' }, m.caption || 'Matnsiz video'), h('div', { class: 'mute small num' }, `${m.comments} komment, ${m.leads} lead`))))) : h('div', { class: 'card empty' }, h('p', {}, me.account ? 'Akkauntda hali video yo\'q.' : 'Videolar Instagram ulangandan keyin shu yerda chiqadi.'), !me.account && h('a', { class: 'btn main', href: '#/connect' }, 'Instagramni ulash'))));
    };
    await draw();
  },

  async bot() {
    const s = await api('/settings'), saved = JSON.stringify(s), main = h('div', { class: 'stack' });
    const bar = h('div', { class: 'savebar', hidden: true, style: 'display:none' }, h('span', {}, 'Saqlanmagan o\'zgarish bor'), h('button', { class: 'btn main', onclick: act(async () => { await api('/settings', 'PUT', s); dirty = false; toast('Saqlandi'); await refreshMe(); route(); }) }, 'Saqlash'));
    const touch = () => { dirty = JSON.stringify(s) !== saved; bar.hidden = !dirty; bar.style.display = dirty ? '' : 'none'; };
    const inp = (k, ph) => h('input', { value: s[k], placeholder: ph || '', oninput: (e) => { s[k] = e.target.value; touch(); } });
    const area = (k, ph, rows = 3) => h('textarea', { value: s[k], rows, placeholder: ph || '', oninput: (e) => { s[k] = e.target.value; touch(); } });
    const num = (k) => h('input', { type: 'number', min: 1, max: 72, value: s[k], oninput: (e) => { s[k] = +e.target.value; touch(); } });
    const sel = (k, o) => h('select', { onchange: (e) => { s[k] = e.target.value; touch(); } }, Object.entries(o).map(([v, t]) => h('option', { value: v, selected: v === s[k] }, t)));
    const sec = (t, ...k) => h('section', { class: 'card stack' }, h('h2', {}, t), k);
    const opt = (k, t, d) => h('div', { class: 'opt' }, h('div', {}, h('b', { style: 'font-weight:560' }, t), h('p', { class: 'hint' }, d)), sw(s[k], (e) => { s[k] = e.target.checked; touch(); }, t));
    main.append(
      sec('Siz', h('div', { class: 'two' }, field('Ismingiz', inp('ownerName', 'Dilnoza')), field('Kimsiz', inp('role', 'nutritsiolog'))), field('Yozish uslubi', area('tone', '', 2)), field('Qoidalar', area('rules', 'Har qatorga bittadan. Masalan: narxni maqsadini bilgandan keyin ayt', 2), 'Yordamchiga aytgan doimiy buyruqlaringiz ham shu yerga yoziladi.'),
        field('O\'z xabarlaringizdan namuna', area('examples', 'Mijozlarga yozgan 5-10 ta haqiqiy javobingizni shu yerga qo\'ying', 5), 'Bot sizga o\'xshab yozishi eng ko\'p shunga bog\'liq.'),
        h('div', { class: 'two' }, field('Til', sel('language', { auto: 'Mijoz tilida', uz: 'Faqat o\'zbekcha', ru: 'Faqat ruscha' })), field('Emoji', sel('emoji', { yoq: 'Ishlatmasin', kam: 'Kam', kop: 'Ko\'proq' })))),
      sec('Kurs', field('Nomi', inp('courseName')), h('div', { class: 'two' }, field('Narxi', inp('coursePrice', '490 000 so\'m')), field('Davomiyligi va formati', inp('courseFormat', '6 hafta, Telegram guruhda'))), field('Kimlar uchun', area('courseFor', '', 2)), field('Ichida nima bor', area('courseIncludes')),
        field('Ko\'p beriladigan savollar', area('faq', 'Savol: Bo\'lib to\'lash bormi?\nJavob: Ha, 2 qismga.', 5), 'Bot faqat shu yerda yozilgan narx va shartlarni aytadi. Bilmagan savolni sizga uzatadi.')),
      sec('Suhbat', field('Nimalarni bilib olsin', area('qualify')), field('Nimalarni aytmasin', area('forbidden', 'Masalan: chegirma va\'da qilmasin', 2)),
        opt('followup', 'Jim qolgan mijozga eslatish', 'Bir marta, tunda emas, Instagram ruxsat bergan 24 soat ichida'),
        opt('agentConfirm', 'Yordamchi yuborishdan oldin so\'rasin', 'O\'chirilsa, buyruq bergan zahotingiz yuboradi. 24 soatdan o\'tgan suhbatlarda baribir so\'raydi'),
        opt('disclose', 'Birinchi xabarda AI yordamchi ekanini aytish', 'O\'chiq bo\'lsa ham, mijoz bevosita so\'rasa, bot buni inkor qilmaydi'),
        h('div', { class: 'two' }, field('Eslatishdan oldin, soat', num('followupHours')), field('Siz yozganda bot jim turadi, soat', num('takeoverHours'))), field('Mijoz yozib bo\'lishini kutish, soniya', num('waitSec'))),
      sec('Telegramga o\'tkazish', h('div', {}, seg({ bot: 'Bot orqali', direct: 'To\'g\'ridan-to\'g\'ri' }, s.telegramMode, (k) => { s.telegramMode = k; touch(); })), h('p', { class: 'hint' }, 'Bot orqali: kim o\'tganini va uning Telegramini ko\'rasiz. To\'g\'ridan-to\'g\'ri: mijoz birdan havolangizga o\'tadi, lekin kuzatib bo\'lmaydi.'),
        field('Kanal, guruh yoki shaxsiy havolangiz', inp('telegramTarget', 'https://t.me/...')), field('Telegram bot salomi', area('telegramWelcome', '', 2))), bar);

    let hist = [], linkSent = false;
    const msgs = h('div', { class: 'msgs' }), t = h('textarea', { rows: 1, placeholder: 'Mijoz bo\'lib yozing', 'aria-label': 'Sinov xabari', onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go.click(); } } });
    const paint = (extra) => { msgs.replaceChildren(...(hist.length ? hist.map((m) => h('div', { class: 'm ' + m.dir }, m.text)) : [h('div', { class: 'empty', style: 'margin:auto' }, h('p', {}, 'Mijoz o\'rnida yozib ko\'ring. Saqlanmagan o\'zgarishlar ham shu yerda sinaladi.'))]), ...(extra ? [extra] : [])); msgs.scrollTop = 1e9; };
    const go = h('button', { class: 'round', 'aria-label': 'Yuborish', onclick: act(async () => {
      if (t.value.trim()) hist.push({ dir: 'in', text: t.value.trim() }); if (hist.at(-1)?.dir !== 'in') return; t.value = ''; paint(h('div', { class: 't' }, 'yozmoqda…'));
      try { const r = await api('/test', 'POST', { settings: s, history: hist, linkSent }); hist.push(...r.messages.map((x) => ({ dir: 'out', text: x }))); if (r.action === 'send_link') { hist.push({ dir: 'out', text: '[Telegram havolasi]' }); linkSent = true; }
        paint(h('div', { class: 't', style: 'margin-top:8px' }, `Tayyorlik ${r.score}%. ${r.action === 'handoff' ? 'Sizga uzatiladi: ' + r.handoff_reason : r.summary}`)); } catch (e) { paint(h('div', { class: 't' }, e.message)); }
    }) }, icon('send'));
    paint();
    show(head('Bot'), h('div', { class: 'botpage' }, main, h('aside', { class: 'card try' }, h('div', { class: 'top' }, h('h2', {}, 'Sinab ko\'rish'), h('button', { class: 'mute', onclick: () => { hist = []; linkSent = false; paint(); } }, 'Tozalash')), msgs, h('div', { class: 'send' }, t, go))));
  },

  async connect() {
    const c = await api('/connections');
    const st = (ok, y = 'Ulangan', n = 'Ulanmagan') => h('span', { class: 'tag ' + (ok ? 'ok' : '') }, ok ? y : n);
    const copy = (l, v) => field(l, h('div', { class: 'copy' }, h('input', { readOnly: true, value: v || '' }), h('button', { type: 'button', class: 'btn', onclick: async () => { try { await navigator.clipboard.writeText(v); toast('Nusxa olindi'); } catch { toast('Matnni qo\'lda belgilab nusxa oling'); } } }, 'Nusxa')));
    const sec = (t, s, ...k) => h('section', { class: 'card stack' }, h('div', { class: 'opt' }, h('h2', {}, t), s), k);
    const pw = (ph) => h('input', { type: 'password', autocomplete: 'off', placeholder: ph });
    const save = (path, get, msg = 'Ulandi') => act(async () => { await api('/connections/' + path, 'POST', get()); toast(msg); await refreshMe(); route(); });
    const tok = pw(c.instagram ? 'Almashtirish uchun yangi token' : 'IGAA...'), sc = pw(c.igSecret ? 'Saqlangan' : 'App secret'), key = pw(c.openrouter ? 'Saqlangan' : 'sk-or-...'), mdl = h('input', { value: c.model }), amdl = h('input', { value: c.agentModel, placeholder: 'Bo\'sh bo\'lsa, tepadagi model' }), addr = h('input', { type: 'url', value: c.address }), p1 = pw('Joriy parol'), p2 = pw('Kamida 10 belgi'), tk = pw(c.telegram ? 'Almashtirish uchun yangi token' : '123456:ABC...');
    let mode = c.igMode; const igBox = h('div', { class: 'stack' }), fsc = pw(c.fbSecret ? 'Saqlangan' : '32 ta belgi'), ftok = pw('EAA...');
    const seen = () => h('span', { class: 'mute small' }, c.lastEvent ? 'Oxirgi hodisa: ' + ago(c.lastEvent) + (Date.now() - c.lastEvent > 6e4 ? ' oldin' : '') : c.verified ? 'Webhook tasdiqlangan, hodisa hali kelmadi' : 'Webhook hali tasdiqlanmagan');
    const saveFb = (page) => act(async () => {
      const r = await api('/connections/facebook', 'POST', { token: ftok.value, secret: fsc.value, page });
      if (r.choose) { const d = sheet('Qaysi akkaunt?', h('div', { class: 'body', style: 'padding:8px;gap:2px' }, r.choose.map((p) => h('button', { class: 'item', onclick: (e) => { d.close(); saveFb(p.id)(e); } }, h('div', { class: 'grow' }, h('b', {}, '@' + p.username), h('div', { class: 'mute small' }, p.name)))))); return; }
      toast('Instagram ulandi'); await refreshMe(); route();
    });
    const drawIg = () => igBox.replaceChildren(...(mode === 'ig' ? [
      h('div', { class: 'two' }, field('Instagram app secret', sc), field('Access token', tok, 'IGAA bilan boshlanadi')),
      h('div', { class: 'row wrap' }, h('button', { class: 'btn main', onclick: save('instagram', () => ({ secret: sc.value, token: tok.value }), 'Saqlandi') }, 'Saqlash'), seen()),
      h('details', {}, h('summary', {}, 'Qanday ulanadi'), h('ol', {}, ['developers.facebook.com saytida yangi app oching va Instagram bilan xabar va kontentni boshqarish yo\'nalishini tanlang.', '"API setup with Instagram login" bo\'limida Instagram akkauntingizni qo\'shing va Generate token bosing. Token va Instagram app secret\'ni shu yerga kiriting.', 'O\'sha sahifadagi webhook qismiga Callback URL va Verify token\'ni qo\'ying, "comments" va "messages"ni yoqing.', 'App sozlamalariga Privacy policy URL\'ni kiriting va appni Live holatiga o\'tkazing.', 'Telefonda Instagram sozlamalaridan xabarlarga ulangan ilovalar kirishiga ruxsat bering.', 'Boshqa akkauntdan komment yozib tekshiring.'].map((x) => h('li', {}, x)))),
    ] : [
      h('div', { class: 'two' }, field('Facebook app secret', fsc, 'App settings → Basic'), field('User token', ftok, 'EAA bilan boshlanadi')),
      h('div', { class: 'row wrap' }, h('button', { class: 'btn main', onclick: saveFb() }, 'Ulash'), seen()),
      h('details', { open: !c.instagram }, h('summary', {}, 'Qanday ulanadi'), h('ol', {}, [
        'Instagram akkauntingizni Facebook sahifaga ulang: Instagram → Profilni tahrirlash → Page.',
        'Meta app → App settings → Basic sahifasidan App ID yonidagi App secret\'ni oling.',
        'developers.facebook.com/tools/explorer ni oching. "Meta App"da o\'z appingizni, "User or Page"da User Token\'ni tanlang.',
        'Ruxsatlarni qo\'shing: pages_show_list, pages_read_engagement, pages_manage_metadata, pages_messaging, instagram_basic, instagram_manage_comments, instagram_manage_messages.',
        'Generate Access Token\'ni bosing, o\'z sahifangiz va Instagram akkauntingizni belgilang.',
        'Token va app secret\'ni shu yerga darhol kiriting: u 1-2 soat ishlaydi, panel uni muddatsiziga almashtiradi.',
        'Meta app → Webhooks bo\'limida Instagram\'ni tanlang, yuqoridagi Callback URL va Verify token\'ni qo\'ying, comments va messages\'ni yoqing.',
      ].map((x) => h('li', {}, x)))),
    ])); drawIg();
    show(head('Ulanishlar'), h('div', { class: 'stack', style: 'max-width:680px' },
      sec('1. Instagram', st(c.instagram && c.appSecret && !c.igExpired, c.instagram && '@' + c.instagram.username, c.igExpired ? 'Token eskirgan' : 'Ulanmagan'),
        c.badSignature && h('div', { class: 'note' }, 'Meta\'dan xabar keldi, lekin app secret mos kelmadi. App secret\'ni qayta kiriting: Instagram usulida "Instagram app secret", Facebook usulida App settings → Basic dagi secret.'),
        copy('Callback URL', c.webhook), copy('Verify token', c.verify), copy('Privacy policy URL', c.privacy),
        h('div', {}, seg({ ig: 'Instagram token', fb: 'Facebook token' }, mode, (k) => { mode = k; drawIg(); })), igBox),
      sec('2. OpenRouter', st(c.openrouter), field('API kalit', key), h('div', { class: 'two' }, field('Bot modeli', mdl), field('Yordamchi modeli', amdl)), h('div', { class: 'row wrap' }, h('button', { class: 'btn main', onclick: save('openrouter', () => ({ key: key.value, model: mdl.value, agentModel: amdl.value })) }, 'Tekshirish va saqlash'), c.cost > 0 && h('span', { class: 'mute small num' }, `Bu oy: $${c.cost.toFixed(2)}`))),
      sec('3. Telegram', st(c.telegram && c.chats.length, c.telegram && '@' + c.telegram.username, c.telegram ? 'Chat ulanmagan' : 'Ulanmagan'), h('p', { class: 'mute' }, 'Telegramda @BotFather orqali yangi bot oching va tokenini kiriting.'), field('Bot token', tk), h('div', {}, h('button', { class: 'btn main', onclick: save('telegram', () => ({ token: tk.value })) }, 'Ulash')),
        c.telegram && h('div', { class: 'sub' }, h('div', { class: 'opt wrap' }, h('div', { class: 'grow' }, h('b', {}, 'Leadlar qayerga kelsin'), h('p', { class: 'hint' }, 'O\'zingizga: tugmani bosib Start bering. Guruhga: botni guruhga qo\'shib, quyidagi buyruqni yozing.')), h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: `https://t.me/${c.telegram.username}?start=admin_${c.code}` }, 'O\'zimni ulash')), copy('Guruh uchun buyruq', '/ulash ' + c.code),
          c.chats.map((x) => h('div', { class: 'opt' }, h('span', {}, x.name), h('button', { class: 'btn danger', onclick: act(async () => { await api('/connections/chat/' + x.id, 'DELETE'); route(); }) }, 'Uzish'))), c.chats.length > 0 && h('div', {}, h('button', { class: 'btn', onclick: save('telegram-test', () => ({}), 'Yuborildi') }, 'Sinov xabari')))),
      sec('Panel', null, field('Panel manzili', addr, 'O\'z domeningizni ulasangiz, shu yerda almashtiring. Meta\'dagi Callback URL\'ni ham yangilang.'), h('div', {}, h('button', { class: 'btn', onclick: save('address', () => ({ url: addr.value }), 'Saqlandi') }, 'Manzilni saqlash')),
        h('div', { class: 'two' }, field('Joriy parol', p1), field('Yangi parol', p2)), h('div', {}, h('button', { class: 'btn', onclick: act(async () => { await api('/password', 'POST', { old: p1.value, password: p2.value }); toast('Parol almashtirildi'); p1.value = p2.value = ''; }) }, 'Parolni almashtirish'))),
      c.events.length > 0 && h('section', { class: 'card' }, h('details', {}, h('summary', {}, 'Texnik jurnal'), h('ol', { class: 'small mute', style: 'list-style:none;padding:0' }, c.events.map((e) => h('li', {}, `${time(e.created)}  ${e.text}`))))),
      h('div', {}, h('button', { class: 'btn danger', onclick: act(async () => { await api('/logout', 'POST', {}); login(); }) }, 'Paneldan chiqish'))));
  },
};

function sheet(title, body, foot) {
  const d = h('dialog', { 'aria-label': title, onclose() { d.remove(); }, onclick(e) { if (e.target === d) d.close(); } }, h('div', { class: 'dlg' }, h('div', { class: 'top' }, h('h2', { class: 'grow clip' }, title), h('button', { class: 'ico', 'aria-label': 'Yopish', onclick: () => d.close() }, icon('close'))), body, foot && h('div', { class: 'foot' }, foot)));
  document.body.append(d); d.showModal(); return d;
}
const describe = (r) => !r.enabled ? 'bot o\'chiq.' : `${r.trigger === 'all' ? 'har bir kommentga' : 'kalit so\'zli kommentga'} ${[r.publicReply && 'komment', r.dm && 'direkt'].filter(Boolean).join(' va ') || 'hech qanday'} javob.`;
async function ruleDialog(title, rule, media, onsave) {
  const r = structuredClone(rule), body = h('div', { class: 'body' });
  const line = (k, t, d, sub) => h('div', { class: 'card' }, h('div', { class: 'opt' }, h('div', {}, h('h2', {}, t), d && h('p', { class: 'hint' }, d)), sw(r[k], (e) => { r[k] = e.target.checked; draw(); }, t)), r[k] && sub && h('div', { class: 'sub' }, sub));
  const lines = (k, ph) => h('textarea', { value: r[k].join('\n'), placeholder: ph, oninput: (e) => { r[k] = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); } });
  const mode = (k) => h('div', {}, seg({ ai: 'AI yozadi', fixed: 'Tayyor matn' }, r[k], (v) => { r[k] = v; draw(); }));
  const activity = h('div');
  const draw = () => body.replaceChildren(...[line('enabled', media ? 'Bu videoda bot ishlasin' : 'Yangi videolarda bot ishlasin'), ...(r.enabled ? [
    media && h('div', { class: 'card stack' }, field('Video haqida botga izoh', h('textarea', { value: r.about, placeholder: 'Masalan: shirinlikdan voz kechish haqida. Menyu so\'raganlarga avval maqsadini so\'rasin.', oninput: (e) => { r.about = e.target.value; } }), 'Bot video ichini ko\'rmaydi, faqat tavsif matni va shu izohni o\'qiydi.')),
    h('div', { class: 'card stack' }, h('h2', {}, 'Qaysi kommentlarga'), h('div', {}, seg({ all: 'Hammasiga', keywords: 'Kalit so\'zga' }, r.trigger, (v) => { r.trigger = v; draw(); })), r.trigger === 'keywords' ? field('Kalit so\'zlar', lines('keywords', 'kurs\nmenyu\n+'), 'Har qatorga bittadan') : h('p', { class: 'hint' }, 'Spam va do\'stini belgilagan kommentlar o\'tkazib yuboriladi.')),
    line('publicReply', 'Kommentga javob', '', [mode('publicMode'), r.publicMode === 'fixed' && field('Javoblar', lines('publicTexts', 'Direktga yozdim 🌿\nDirektni tekshirib ko\'ring'), 'Har qatorga bittadan, tasodifiy tanlanadi')]),
    line('dm', 'Direktga yozish', '', [mode('dmMode'), r.dmMode === 'fixed' && field('Birinchi xabar', h('textarea', { value: r.dmText, oninput: (e) => { r.dmText = e.target.value; } }), 'Savol bilan tugating: mijoz javob yozmaguncha Instagram ikkinchi xabarga ruxsat bermaydi.')])] : []), activity].filter(Boolean));
  draw();
  const d = sheet(title, body, [h('button', { class: 'btn main', onclick: act(async () => { if (r.enabled && r.trigger === 'keywords' && !r.keywords.length) throw new Error('Kamida bitta kalit so\'z yozing'); await onsave(r); d.close(); toast('Saqlandi'); }) }, 'Saqlash'), media?.custom && h('button', { class: 'btn', onclick: act(async () => { await onsave(null); d.close(); toast('Umumiy qoidaga qaytdi'); }) }, 'Umumiy qoidaga qaytarish')]);
  if (media) { const L = await api(`/media/${media.id}/comments`).catch(() => []); if (L.length) activity.replaceChildren(h('div', { class: 'card stack' }, h('h2', {}, 'Oxirgi kommentlar'), L.slice(0, 15).map((c) => h('div', {}, h('b', {}, '@' + c.username + ' '), c.text, h('div', { class: 'mute small' }, c.status === 'done' ? [c.public_done && c.public_reply, c.dm_done && 'Direkt yuborildi'].filter(Boolean).join(' · ') : c.reason || 'Navbatda'))))); }
}

let seq = 0, lastHash = location.hash;
async function route() {
  clearInterval(timer); const n = ++seq, [, page = '', id] = location.hash.split('/');
  try {
    me = await api('/me'); if (n !== seq) return; shell(); $('main').className = '';
    const tick = await (PAGES[page] || PAGES[''])(id);
    if (n !== seq) return;
    if (page !== 'bot') timer = setInterval(async () => { if (document.hidden) return; try { const m = await api('/me'); if (n !== seq) return; if (JSON.stringify(m) !== JSON.stringify(me)) { me = m; shell(); } await tick?.(); } catch { /* keyingi safar */ } }, 5000);
  } catch (e) { if ($('main') && n === seq) show(h('div', { class: 'card empty' }, h('p', {}, e.message), h('button', { class: 'btn', onclick: route }, 'Qayta urinish'))); }
}
addEventListener('hashchange', () => {
  if (dirty && !confirm('Saqlanmagan o\'zgarish bor. Chiqasizmi?')) { history.replaceState(null, '', lastHash || '#/'); return; }
  dirty = false; lastHash = location.hash; route(); if (!location.hash.startsWith('#/inbox')) scrollTo(0, 0);
});
// iPhone klaviaturasi ochilganda pastki menyu yashirinadi
if (window.visualViewport) { const f = () => { const v = visualViewport, kb = innerWidth <= 800 && v.height < screen.height * .7 && /TEXTAREA|INPUT/.test(document.activeElement?.tagName); document.documentElement.classList.toggle('kb', kb); document.documentElement.style.setProperty('--vh', kb ? v.height + 'px' : '100dvh'); if (kb && $('main.full')) scrollTo(0, 0); }; visualViewport.addEventListener('resize', f); }
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
route();
