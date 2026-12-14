/* Bütçem – arayüz */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = d => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const NF2 = nf(2), NFG = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 });
const money = (v, c = 'TRY') => {
  if (S.settings.hide) return '••••';
  if (Math.abs(v) < 0.00005) v = 0;
  return c === 'XAU' ? NFG.format(v) + ' gr' : (v < 0 ? '-' : '') + NF2.format(Math.abs(v));
};
const edit = v => v || v === 0 ? String(rnd(v, 6)).replace('.', ',') : '';
const fdate = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => parseD(s).toLocaleDateString('tr-TR', o);
const opts = (list, sel) => list.map(([v, t]) => `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(t)}</option>`).join('');
const accOpts = (sel, filter = () => true) => opts(S.accounts.filter(a => (!a.archived || a.id === sel) && filter(a)).map(a => [a.id, `${a.name} (${SYM[a.currency]})`]), sel);
const catOpts = (kind, sel) => opts([['', ''], ...S.categories.filter(c => c.kind === kind).map(c => [c.id, `${c.icon} ${c.name}`])], sel);
const field = (label, html) => `<label>${label}</label>${html}`;

const ui = { tab: 'home', sub: null, homeEdit: false, month: today().slice(0, 7), planMonth: today().slice(0, 7), planDay: today(), q: '', ttype: '', min: '', max: '', acc: '', limit: 200, txmode: 'month', txfrom: '', txto: '', rtype: 'expense', rmode: 'month', rfrom: '', rto: '', racc: '' };

/* ---------- Depolama ---------- */
let db;
const openDB = () => new Promise((ok, no) => { const r = indexedDB.open('butcem', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idbGet = k => new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const idbSet = (k, v) => new Promise((ok, no) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
function save() { return idbSet('state', S).catch(e => alert('KAYDEDİLEMEDİ! Telefonda yer açıp tekrar dene. ' + (e && e.message || ''))); }
function commit(msg) { save(); if (window.butcemCloudConnected && window.butcemCloud && window.butcemCloud.syncPlans) window.butcemCloud.syncPlans().catch(e => console.error('Bütçem plan eşitleme:', e)); render(); if (msg) toast(msg); }
let toastT;
function toast(m) { const el = $('#toast'); el.textContent = m; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 2600); }
function applyTheme() { const t = S.settings.theme; if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t; }

/* ---------- Sheet ---------- */
function sheet(title, html, mount) {
  const el = $('#sheet');
  el.innerHTML = `<div class="panel" role="dialog" aria-label="${esc(title)}"><div class="phead"><b>${esc(title)}</b><button class="link" data-act="close">Kapat</button></div>${html}</div>`;
  el.hidden = false;
  if (mount) mount($('.panel', el));
}
const closeSheet = () => { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; };

/* ---------- Ekranlar ---------- */
const empty = t => `<div class="card empty">${t}</div>`;
function txRow(t) {
  const a = accById(t.accountId) || { name: '?', currency: 'TRY' }, b = accById(t.toAccountId), c = catById(t.categoryId);
  const sign = t.type === 'income' || t.type === 'debtin' ? 1 : t.type === 'transfer' ? 0 : -1;
  const title = t.type === 'transfer' ? `${a.name} → ${b ? b.name : '?'}` : c ? c.name : t.type.startsWith('debt') ? TYPE_NAME[t.type] : 'Kategorisiz';
  const titleClass = t.type === 'income' ? 'tx-category income-category' : t.type === 'expense' ? 'tx-category expense-category' : '';
  const icon = t.type === 'transfer' ? '🔄' : c ? c.icon : t.type.startsWith('debt') ? '🤝' : '•';
  const account = t.type === 'transfer' ? '' : a.name;
  const meta = [t.inst ? `Taksit ${t.inst.i}/${t.inst.n}` : '', t.date > today() ? 'İleri tarihli' : ''].filter(Boolean).join(' · ');
  const extra = t.type === 'transfer' && b && b.currency !== a.currency ? `<div class="sub">${money(t.toAmount, b.currency)}</div>` : '';
  return `<button class="row tx-row" data-act="tx" data-id="${esc(t.id)}"><span class="ic">${esc(icon)}</span><span class="grow tx-copy"><b class="${titleClass}">${esc(title)}</b>${account ? `<span class="tx-account">${esc(account)}</span>` : ''}${t.note ? `<span class="tx-note">${esc(t.note)}</span>` : ''}${meta ? `<span class="sub">${esc(meta)}</span>` : ''}</span><span class="amt ${sign > 0 ? 'in' : sign < 0 ? 'out' : 'tr'}">${sign > 0 ? '+' : sign < 0 ? '−' : ''}${money(t.amount, a.currency)}${extra}</span></button>`;
}
const sortTx = l => l.sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
function dueRow(u) {
  const late = u.date < today(), now = u.date === today();
  const icon = u.kind === 'card' || u.kind === 'installment' ? '💳' : u.kind === 'debt' ? '🤝' : '🗓️';
  const detail = u.kind === 'installment' && u.installment ? ` · ${u.installment.i}/${u.installment.n} taksit` : '';
  const action = u.kind === 'installment' ? `<button class="btn sm sec" data-act="tx" data-id="${esc(u.id)}">Görüntüle</button>` : `<button class="btn sm${late || now ? '' : ' sec'}" data-act="pay" data-kind="${u.kind}" data-id="${esc(u.id)}">${u.type === 'income' ? 'Tahsil et' : u.type === 'transfer' ? 'Aktar' : 'Öde'}</button>`;
  return `<div class="row"><span class="ic">${icon}</span><span class="grow"><b>${esc(u.title)}</b><span class="sub ${late ? 'out' : ''}">${late ? 'Gecikti · ' : now ? 'Bugün · ' : ''}${fdate(u.date)} · ${money(u.amount, u.cur)}${detail}</span></span>${action}</div>`;
}
function accRow(a, s, action = 'account') {
  const v = s.balances[a.id];
  let sub = ACC_TYPES[a.type] || '';
  if (a.type === 'card') { const c = cardInfo(a); sub = c.available === null ? 'Kredi kartı' : `Kullanılabilir ${money(c.available, a.currency)}`; }
  else if (a.currency !== 'TRY') sub = rateOf(a.currency) ? `≈ ${money(v * rateOf(a.currency))}` : 'Kur girilmedi';
  return `<button class="row" data-act="${action}" data-id="${esc(a.id)}"><span class="ic">${esc(a.icon || '🏦')}</span><span class="grow"><b>${esc(a.name)}</b><span class="sub">${sub}${a.archived ? ' · Arşivde' : ''}</span></span><span class="amt ${v > 0 ? 'in' : v < 0 ? 'out' : ''}">${money(v, a.currency)}</span></button>`;
}
function budgetData(month) {
  const from = month + '-01', to = month + '-31', r = report('expense', from, to);
  const spent = id => id === '*' ? r.total : (r.rows.find(x => x.id === id) || { v: 0 }).v;
  return S.budgets.map(b => ({ b, c: b.categoryId === '*' ? { name: 'Toplam bütçe', icon: '🎯' } : catById(b.categoryId), spent: spent(b.categoryId) })).filter(x => x.c).sort((a, b) => (a.b.categoryId === '*' ? -1 : b.b.categoryId === '*' ? 1 : b.spent / b.b.amount - a.spent / a.b.amount));
}
function budgetRow({ b, c, spent }, action = 'budget') {
  const p = spent / b.amount, color = p > 1 ? 'var(--out)' : p > .8 ? 'var(--warn)' : 'var(--brand)';
  return `<button class="row" data-act="${action}" data-id="${esc(b.id)}"><span class="ic">${esc(c.icon)}</span><span class="grow"><b>${esc(c.name)}</b><span class="sub">${money(spent)} / ${money(b.amount)} · ${p > 1 ? money(spent - b.amount) + ' aşıldı' : money(b.amount - spent) + ' kaldı'}</span><div class="bar"><i style="width:${Math.min(100, p * 100)}%;background:${color}"></i></div></span></button>`;
}
function monthNav() {
  return `<div class="nav"><button data-act="month" data-d="-1" aria-label="Önceki ay">‹</button><b>${fdate(ui.month + '-01', { month: 'long', year: 'numeric' })}</b><button data-act="month" data-d="1" aria-label="Sonraki ay">›</button></div>`;
}
function planCalendar() {
  const first = ui.planMonth + '-01', start = parseD(first), y = start.getFullYear(), m = start.getMonth();
  const days = dim(y, m), offset = (start.getDay() + 6) % 7, counts = {};
  for (const p of S.plans) {
    let k = p.done || 0, d, guard = 0;
    while ((d = occurrence(p, k)) && d <= dayIn(y, m, days) && guard++ < 500) {
      if (d >= first) {
        counts[d] ||= { income: 0, expense: 0, transfer: 0 };
        counts[d][p.type === 'income' ? 'income' : p.type === 'expense' ? 'expense' : 'transfer']++;
      }
      k++;
    }
  }
  for (const t of S.tx) if (t.inst && t.date >= first && t.date <= dayIn(y, m, days)) {
    counts[t.date] ||= { income: 0, expense: 0, transfer: 0 };
    counts[t.date][t.type === 'income' ? 'income' : t.type === 'expense' ? 'expense' : 'transfer']++;
  }
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push('<span class="cal-empty"></span>');
  for (let n = 1; n <= days; n++) {
    const d = y + '-' + pad(m + 1) + '-' + pad(n), count = counts[d] || {};
    const marks = [['expense', count.expense], ['income', count.income], ['transfer', count.transfer]]
      .filter(([, value]) => value).map(([kind, value]) => `<i class="cal-count ${kind}">${value}</i>`).join('');
    cells.push(`<button class="cal-day${d === ui.planDay ? ' selected' : ''}${marks ? ' has-event' : ''}" data-act="plandate" data-v="${d}"><span>${n}</span>${marks ? `<span class="cal-counts">${marks}</span>` : ''}</button>`);
  }
  return `<div class="calendar"><div class="nav"><button data-act="planmonth" data-d="-1" aria-label="Önceki ay">‹</button><b>${fdate(first, { month: 'long', year: 'numeric' })}</b><button data-act="planmonth" data-d="1" aria-label="Sonraki ay">›</button></div><div class="plan-calendar-actions"><button data-act="plantoday">Bugün</button></div><div class="cal-grid">${['Pt','Sa','Ça','Pe','Cu','Ct','Pa'].map(x => `<span class="cal-week">${x}</span>`).join('')}${cells.join('')}</div></div>`;
}
function quickEntryButtons() {
  const list = S.settings.quickEntries || [];
  return list.length ? `<div class="quick-grid">${list.map(q => `<button class="quick-entry" data-act="quickadd" data-id="${esc(q.id)}"><b>${esc(q.name)}</b><span>${money(q.amount, (accById(q.accountId) || {}).currency || 'TRY')}</span></button>`).join('')}</div>` : empty('Sık yaptığın gelir ve giderleri tek dokunuşla kaydetmek için hızlı giriş ekle.');
}
function homeTile(key, title, body, index, total) {
  const controls = ui.homeEdit ? `<span class="tile-move"><button data-act="homemove" data-key="${key}" data-d="-1" ${index === 0 ? 'disabled' : ''}>↑</button><button data-act="homemove" data-key="${key}" data-d="1" ${index === total - 1 ? 'disabled' : ''}>↓</button></span>` : '';
  const extra = key === 'quick' ? `<button class="link" data-act="quickmanage">Düzenle</button>` : '';
  return `<section class="home-tile"><h2>${title} ${extra}${controls}</h2>${body}</section>`;
}
const header = (t, right = '') => `<div class="top"><h1>${t}</h1>${right}</div>`;
const back = t => header(t, '<button class="link" data-act="back">‹ Geri</button>');

const views = {
  home() {
    const s = summary(), up = upcoming(), m = today().slice(0, 7);
    const inc = report('income', m + '-01', m + '-31').total, exp = report('expense', m + '-01', m + '-31').total;
    let notes = '';
    const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
    if (!standalone && /iPhone|iPad/.test(navigator.userAgent)) notes += `<div class="note"><b>Önce Ana Ekrana ekle:</b> Safari'de Paylaş düğmesi → “Ana Ekrana Ekle”. Kayıtlarını yalnızca o simgeden açarak gir; Safari ile simge ayrı hafıza kullanır.</div>`;
    const due = up.filter(u => u.date <= addDays(today(), S.settings.remindDays));
    const notifSignature = due.map(u => [u.kind, u.id, u.date, u.amount].join(':')).join('|');
    const notifUnread = !!notifSignature && S.settings.homeNotifSeen !== notifSignature;
    if (due.length) notes += `<div class="note">🔔 <b>${due.length} ödeme/tahsilat</b> vakti geldi veya yaklaşıyor.</div>`;
    if (s.missing.length) notes += `<div class="note">${s.missing.map(c => CUR_NAME[c]).join(', ')} kuru girilmediği için toplama katılmadı.<br><button class="btn sm" data-act="rates">Kur gir</button></div>`;
    if (S.tx.length && (!S.settings.lastBackup || S.settings.lastBackup < addDays(today(), -7))) notes += `<div class="note">${S.settings.lastBackup ? 'Son yedek ' + fdate(S.settings.lastBackup) : 'Henüz yedek almadın'}.<br><button class="btn sm" data-act="backup">Şimdi yedekle</button></div>`;
    const hidden = orphans().length;
    if (hidden) notes += `<div class="note"><b>${hidden} gizli ödeme kaydı</b> bakiyeni etkiliyor.<br><button class="btn sm" data-act="orphans">İncele</button></div>`;
    const accs = S.accounts.filter(a => !a.archived && a.currency === 'TRY'), b = budgetData(m);
    const bodies = {
      accounts: `<div class="card">${accs.map(a => accRow(a, s, 'accountdetail')).join('') || '<div class="empty">Hesap yok.</div>'}<button class="btn sec full" data-act="go" data-v="accounts">Hesapları yönet</button></div>`,
      quick: quickEntryButtons(),
      upcoming: up.length ? `<div class="card home-scroll upcoming-scroll">${up.map(dueRow).join('')}</div>` : empty('30 gün içinde planlı ödeme yok.'),
      budget: b.length ? `<div class="card home-scroll budget-scroll">${b.map(x => budgetRow(x, 'budgetdetail')).join('')}</div>` : empty('Henüz bütçe sınırı eklenmedi.')
    };
    const titles = { accounts: 'Hesaplar', quick: 'Hızlı girişler', upcoming: 'Yaklaşan ödemeler', budget: 'Bütçe' };
    const order = ['accounts', 'upcoming', 'budget', 'quick'];
    const saved = Array.isArray(S.settings.homeOrder) ? S.settings.homeOrder.filter(k => order.includes(k)) : [];
    const sequence = [...saved, ...order.filter(k => !saved.includes(k))];
    const tiles = sequence.map((k, i) => homeTile(k, titles[k], bodies[k], i, sequence.length)).join('');
    return header('Bütçem', `<span class="home-actions">
      <button class="link home-sort" data-act="homeedit" aria-label="${ui.homeEdit ? 'Sıralamayı bitir' : 'Sırala'}" title="${ui.homeEdit ? 'Sıralamayı bitir' : 'Sırala'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4v16m0 0-3-3m3 3 3-3M16 20V4m0 0-3 3m3-3 3 3"/></svg></button>
      <button class="link home-hide" data-act="hide" aria-label="${S.settings.hide ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}" title="${S.settings.hide ? 'Bakiyeleri göster' : 'Bakiyeleri gizle'}"><svg viewBox="0 0 24 24" aria-hidden="true">${S.settings.hide ? '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>' : '<path d="m3 3 18 18M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a15.8 15.8 0 0 1-3.1 3.8M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.1 0 2.1-.2 3-.5"/>'}</svg></button>
      <button class="link home-search" data-act="homesearch" aria-label="Ara" title="Ara"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg></button>
      <button class="link home-notifications" data-act="homenotifications" aria-label="Bildirimler" title="Bildirimler"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>${notifUnread ? '<i class="home-notif-dot"></i>' : ''}</button>
    </span>`) + notes +
      (!S.tx.length ? `<h2>Başlarken</h2><div class="card">
        <button class="row" data-act="go" data-v="accounts"><span class="ic">1</span><span class="grow"><b>Hesap bakiyelerini gir</b><span class="sub">Hesaba dokunup açılış bakiyesini yaz</span></span>›</button>
        <button class="row" data-act="rates"><span class="ic">2</span><span class="grow"><b>Kurları gir</b><span class="sub">Dolar, euro, gram altın</span></span>›</button>
        <button class="row" data-act="newtx"><span class="ic">3</span><span class="grow"><b>İlk işlemini ekle</b><span class="sub">Alttaki + düğmesi</span></span>›</button></div>` : '') + tiles;
  },
  txs() {
    const period = ui.txmode === 'month' ? monthNav() : ui.txmode === 'year'
      ? `<div class="nav"><button data-act="txyear" data-d="-1">‹</button><b>${ui.month.slice(0, 4)}</b><button data-act="txyear" data-d="1">›</button></div>`
      : ui.txmode === 'custom' ? `<div class="two" style="margin:8px 0 12px"><div>${field('Başlangıç', `<input type="date" id="txfrom" value="${ui.txfrom}">`)}</div><div>${field('Bitiş', `<input type="date" id="txto" value="${ui.txto}">`)}</div></div>` : '';
    return header('İşlemler') +
      `<input id="q" type="search" placeholder="İşlem veya tutar ara (örn. market, 1.250,50)" value="${esc(ui.q)}">
      <div class="two" style="margin-top:8px"><input id="min" inputmode="decimal" placeholder="En az tutar" value="${esc(ui.min)}"><input id="max" inputmode="decimal" placeholder="En çok tutar" value="${esc(ui.max)}"></div>
      <div class="chips" style="margin-top:10px">${[['month', 'Aylık'], ['year', 'Yıllık'], ['custom', 'Tarih aralığı'], ['all', 'Tümü']].map(([k, t]) => `<button class="chip${ui.txmode === k ? ' on' : ''}" data-act="txmode" data-v="${k}">${t}</button>`).join('')}</div>${period}
      <div class="seg" style="margin:10px 0">${[['', 'Tümü'], ['income', 'Gelir'], ['expense', 'Gider'], ['transfer', 'Havale']].map(([k, t]) => `<button class="${ui.ttype === k ? 'on' : ''}" data-act="ttype" data-v="${k}">${t}</button>`).join('')}</div>
      <select id="facc" style="margin-bottom:10px">${opts([['', 'Tüm hesaplar'], ...S.accounts.map(a => [a.id, a.name])], ui.acc)}</select><div id="txlist">${txList()}</div>`;
  },
  reports() {
    const [from, to] = range(), r = report(ui.rtype, from, to, ui.racc);
    const inc = report('income', from, to, ui.racc).total, exp = report('expense', from, to, ui.racc).total;
    let off = 0;
    const C = 2 * Math.PI * 70;
    const arcs = r.rows.map(x => { const len = x.v / r.total * C, col = (catById(x.id) || {}).color || '#7b8794'; const a = `<circle cx="100" cy="100" r="70" fill="none" stroke="${esc(col)}" stroke-width="30" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 100 100)"/>`; off += len; return a; }).join('');
    const months = {};
    for (const t of S.tx) if ((t.type === 'income' || t.type === 'expense') && inRange(t, from, to) && (!ui.racc || t.accountId === ui.racc)) { const k = t.date.slice(0, 7); (months[k] = months[k] || [0, 0])[t.type === 'income' ? 0 : 1] += txValueTRY(t); }
    const mk = Object.keys(months).sort().slice(-12), max = Math.max(1, ...mk.flatMap(k => months[k]));
    return header('Raporlar') +
      `<div class="chips">${[['month', 'Aylık'], ['year', 'Yıllık'], ['custom', 'Tarih aralığı'], ['all', 'Tümü']].map(([k, t]) => `<button class="chip${ui.rmode === k ? ' on' : ''}" data-act="rmode" data-v="${k}">${t}</button>`).join('')}</div>` +
      (ui.rmode === 'month' ? monthNav() : ui.rmode === 'year' ? `<div class="nav"><button data-act="year" data-d="-1">‹</button><b>${ui.month.slice(0, 4)}</b><button data-act="year" data-d="1">›</button></div>` : ui.rmode === 'custom' ? `<div class="two" style="margin-bottom:10px"><input type="date" id="rfrom" value="${ui.rfrom}"><input type="date" id="rto" value="${ui.rto}"></div>` : '') +
      `<select id="racc" style="margin-bottom:12px">${opts([['', 'Tüm hesaplar'], ...S.accounts.map(a => [a.id, a.name])], ui.racc)}</select>
      <div class="stats"><div class="card"><span class="sub">Gelir</span><b class="in">${money(inc)}</b></div><div class="card"><span class="sub">Gider</span><b class="out">${money(exp)}</b></div><div class="card"><span class="sub">Fark</span><b>${money(inc - exp)}</b></div></div>
      <div class="seg"><button class="${ui.rtype === 'expense' ? 'on' : ''}" data-act="rtype" data-v="expense">Gider kategorileri</button><button class="${ui.rtype === 'income' ? 'on' : ''}" data-act="rtype" data-v="income">Gelir kategorileri</button></div>` +
      (r.total ? `<div class="card" style="margin-top:12px"><div class="pad"><svg class="donut" viewBox="0 0 200 200">${arcs}<text x="100" y="98" font-size="12" opacity=".6">Toplam</text><text x="100" y="116" font-size="15" font-weight="700">${money(r.total)}</text></svg></div>${r.rows.map(x => { const c = catById(x.id) || { name: 'Kategorisiz', icon: '•', color: '#7b8794' }; return `<button class="row" data-act="catdetail" data-id="${esc(x.id)}"><span class="ic">${esc(c.icon)}</span><span class="grow"><b><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</b><span class="sub">%${nf(1).format(x.v / r.total * 100)}</span></span><span class="amt">${money(x.v)}</span></button>`; }).join('')}</div>` : `<div style="margin-top:12px">${empty('Bu dönemde kayıt yok.')}</div>`) +
      (mk.length > 1 ? `<h2>Aylara göre gelir (yeşil) / gider (kırmızı)</h2><div class="card pad"><div class="months">${mk.map(k => `<div title="${money(months[k][0])} / ${money(months[k][1])}"><span><i style="height:${months[k][0] / max * 96}px"></i><i style="height:${months[k][1] / max * 96}px"></i></span>${fdate(k + '-01', { month: 'short' })}</div>`).join('')}</div></div>` : '') +
      `<div class="two"><button class="btn sec full" data-act="repx">Excel'e aktar</button><button class="btn sec full" data-act="repc">CSV'ye aktar</button></div>`;
  },
  menu() {
    const item = (act, v, icon, t, s) => `<button class="row" data-act="${act}" data-v="${v}"><span class="ic">${icon}</span><span class="grow"><b>${t}</b><span class="sub">${s}</span></span>›</button>`;
    return header('Menü') + '<div class="card">' + item('go', 'accounts', '💼', 'Hesaplar', 'Nakit, banka ve kredi kartları') + item('go', 'assets', '🪙', 'Varlıklarım', 'Dolar, Euro ve altın hesapları') + item('go', 'upcoming', '⏰', 'Yaklaşan ödemeler', 'Vadesi gelen ve yaklaşan kayıtlar') + item('go', 'categories', '🏷️', 'Kategoriler', 'Ekle, düzenle, sil') + item('go', 'plans', '🗓️', 'Planlı ve tekrarlı ödemeler', 'Periyodik, ileri tarihli') + item('go', 'debts', '🤝', 'Borç ve alacak', 'Kim, ne zaman, ne kadar') + item('go', 'budgets', '🎯', 'Bütçe', 'Aylık sınırlar') + '</div><div class="card" style="margin-top:14px">' + item('go', 'settings', '⚙️', 'Ayarlar', 'Görünüm, bildirimler, yedek ve yardım') + '</div>';
  },
  accounts() {
    const s = summary(), list = S.accounts.filter(a => a.currency === 'TRY');
    return back('Hesaplar') + `<div class="card">${list.map(a => accRow(a, s)).join('') || '<div class="empty">Henüz TL hesabı yok.</div>'}</div><button class="btn full" data-act="account">Hesap ekle</button>`;
  },
  assets() {
    const s = summary(), h = costBasis(), list = S.accounts.filter(a => a.currency !== 'TRY');
    const fx = list.filter(a => !a.archived && s.balances[a.id] > 0 && rateOf(a.currency));
    return back('Varlıklarım') + `<div class="card">${list.map(a => accRow(a, s, 'accountdetail')).join('') || '<div class="empty">Henüz döviz veya altın hesabı yok.</div>'}</div><div class="two"><button class="btn full" data-act="account">Varlık hesabı ekle</button><button class="btn sec full" data-act="assetmove">Varlık al / sat</button></div><button class="btn sec full" data-act="rates">Kurları ve altın fiyatını düzenle</button>` +
      (fx.length ? `<h2>Döviz / altın kâr-zarar</h2><div class="card">${fx.map(a => { const x = h[a.id], val = s.balances[a.id] * rateOf(a.currency), pl = val - x.cost; return `<div class="row"><span class="ic">${esc(a.icon)}</span><span class="grow"><b>${esc(a.name)}</b><span class="sub">Maliyet ${money(x.cost)} · Güncel ${money(val)}</span></span><span class="amt ${pl >= 0 ? 'in' : 'out'}">${pl >= 0 ? '+' : ''}${money(pl)}</span></div>`; }).join('')}</div>` : '');
  },
  accountdetail() {
    const a = accById(ui.accountId);
    if (!a) return back('Hesap hareketleri') + empty('Hesap bulunamadı.');
    const s = summary(), l = sortTx(S.tx.filter(t => t.accountId === a.id || t.toAccountId === a.id));
    return back(a.name) + `<div class="card pad"><span class="sub">Güncel bakiye</span><div class="big-balance">${money(s.balances[a.id], a.currency)}</div><span class="sub">${l.length} hareket</span></div><h2>Hesap hareketleri</h2>${l.length ? `<div class="card">${l.map(t => txRow(t).replace('<span class="sub">', `<span class="sub">${fdate(t.date)} · `)).join('')}</div>` : empty('Bu hesapta henüz hareket yok.')}<button class="btn sec full" data-act="account" data-id="${esc(a.id)}">Hesabı düzenle</button>`;
  },
  budgetdetail() {
    const b = S.budgets.find(x => x.id === ui.budgetId);
    if (!b) return back('Bütçe hareketleri') + empty('Bütçe bulunamadı.');
    const c = b.categoryId === '*' ? null : catById(b.categoryId), from = ui.month + '-01', to = ui.month + '-31';
    const l = sortTx(S.tx.filter(t => t.type === 'expense' && inRange(t, from, to) && (b.categoryId === '*' || t.categoryId === b.categoryId)));
    const spent = l.reduce((n,t) => n + txValueTRY(t), 0);
    return back(c ? c.name : 'Toplam bütçe') + `<div class="card pad"><span class="sub">${fdate(from,{month:'long',year:'numeric'})} · Harcama / sınır</span><div class="big-balance">${money(spent)} / ${money(b.amount)}</div></div><h2>Bu ayın hareketleri</h2>${l.length ? `<div class="card">${l.map(t => txRow(t).replace('<span class="sub">', `<span class="sub">${fdate(t.date)} · `)).join('')}</div>` : empty('Bu ay bu bütçede hareket yok.')}`;
  },
  categories() {
    const list = k => `<div class="card">${S.categories.filter(c => c.kind === k).map(c => `<button class="row" data-act="category" data-id="${esc(c.id)}"><span class="ic">${esc(c.icon)}</span><span class="grow"><b><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</b></span>›</button>`).join('') || '<div class="empty">Yok.</div>'}</div>`;
    return back('Kategoriler') + `<button class="btn full" data-act="category">Kategori ekle</button><h2>Gider</h2>${list('expense')}<h2>Gelir</h2>${list('income')}`;
  },
  upcoming() {
    const l = upcoming(today(), 365);
    return back('Yaklaşan ödemeler') + (l.length ? `<div class="card">${l.map(dueRow).join('')}</div>` : empty('Yaklaşan ödeme veya tahsilat yok.'));
  },
  plans() {
    const l = [...S.plans].sort((a, b) => (nextDate(a) || '9999').localeCompare(nextDate(b) || '9999'));
    const dayPlans = S.plans.filter(p => {
      let k = p.done || 0, d, guard = 0;
      while ((d = occurrence(p, k)) && d <= ui.planDay && guard++ < 500) { if (d === ui.planDay) return true; k++; }
      return false;
    });
    const dayInstallments = S.tx.filter(t => t.inst && t.date === ui.planDay);
    const dayItems = dayPlans.length + dayInstallments.length;
    return back('Planlar') + planCalendar() + `<h2>${fdate(ui.planDay)} · ${dayItems} kayıt</h2>${dayItems ? `<div class="card">${dayPlans.map(p => { const a = accById(p.accountId) || { currency: 'TRY' }; return `<button class="row" data-act="plan" data-id="${esc(p.id)}"><span class="ic">🗓️</span><span class="grow"><b>${esc(p.name)}</b><span class="sub">${FREQ[p.freq]}</span></span><span class="amt">${money(p.amount, a.currency)}</span></button>`; }).join('')}${dayInstallments.map(t => { const a = accById(t.accountId) || { currency: 'TRY' }; return `<button class="row" data-act="tx" data-id="${esc(t.id)}"><span class="ic">💳</span><span class="grow"><b>${esc(t.note || 'Taksitli alışveriş')}</b><span class="sub">Taksit ${t.inst.i}/${t.inst.n}</span></span><span class="amt out">${money(t.amount, a.currency)}</span></button>`; }).join('')}</div>` : empty('Bu tarihte planlı ödeme veya taksit yok.')}<button class="btn full" data-act="plan">Plan ekle</button><button class="btn sec full" data-act="ics">🔔 iPhone Takvimi'ne hatırlatıcı aktar</button><h2>Tüm planlar</h2>` +
      (l.length ? `<div class="card">${l.map(p => { const d = nextDate(p), a = accById(p.accountId) || { currency: 'TRY' }; return `<button class="row" data-act="plan" data-id="${esc(p.id)}"><span class="ic">${p.freq === 'once' ? '📌' : '🔁'}</span><span class="grow"><b>${esc(p.name)}</b><span class="sub">${FREQ[p.freq]}${p.every > 1 ? ' (her ' + p.every + ')' : ''} · ${d ? 'Sıradaki ' + fdate(d) : 'Tamamlandı'}${p.auto ? ' · Otomatik' : ''}</span></span><span class="amt ${p.type === 'income' ? 'in' : p.type === 'transfer' ? 'tr' : 'out'}">${money(p.amount, a.currency)}</span></button>`; }).join('')}</div>` : empty('Kira, fatura, abonelik veya ileri tarihli ödeme ekle.'));
  },
  debts() {
    const list = k => { const l = S.debts.filter(d => d.kind === k).sort((a, b) => (debtRemaining(b) > 0) - (debtRemaining(a) > 0) || (a.due || '9999').localeCompare(b.due || '9999')); return l.length ? `<div class="card">${l.map(d => { const r = debtRemaining(d); return `<button class="row" data-act="debtview" data-id="${esc(d.id)}"><span class="ic">${r > 0 ? '🤝' : '✅'}</span><span class="grow"><b>${esc(d.person)}</b><span class="sub">${fdate(d.date)}${d.due ? ' · Vade ' + fdate(d.due) : ''}${d.note ? ' · ' + esc(d.note) : ''}</span></span><span class="amt ${k === 'borc' ? 'out' : 'in'}">${money(Math.max(0, r), d.currency)}<div class="sub">/ ${money(d.amount, d.currency)}</div></span></button>`; }).join('')}</div>` : empty('Kayıt yok.'); };
    return back('Borç ve alacak') + `<button class="btn full" data-act="debt">Borç / alacak ekle</button><h2>Alacaklarım</h2>${list('alacak')}<h2>Borçlarım</h2>${list('borc')}`;
  },
  budgets() {
    const l = budgetData(ui.month);
    return back('Bütçe') + monthNav() + (l.length ? `<div class="card">${l.map(budgetRow).join('')}</div>` : empty('Kategori veya toplam için aylık sınır belirle.')) + `<button class="btn full" data-act="budget">Bütçe ekle</button><p class="sub" style="margin-top:10px">Sınırlar her ay aynen geçerlidir. Döviz harcamaları işlem kuruyla ₺'ye çevrilir.</p>`;
  },
  data() {
    return back('Yedek ve aktarım') +
      `<h2>Yedekleme</h2><div class="card pad"><p class="sub">${S.settings.lastBackup ? 'Son yedek: ' + fdate(S.settings.lastBackup) : 'Henüz yedek alınmadı.'} ZIP dosyalarını Dosyalara Kaydet ile iCloud Drive’a veya Google Drive’a kaydedebilirsin.</p><button class="btn full" data-act="fullBackup">Tam yedek: uygulama + veriler (ZIP)</button><button class="btn sec full" data-act="backup">Sadece veriler (JSON + CSV, ZIP)</button><button class="btn sec full" data-act="restore">Yedekten geri yükle (ZIP veya JSON)</button><button class="btn danger full" data-act="undo">Son içe aktarma/geri yüklemeyi geri al</button><p class="sub" style="margin-top:8px">Veri yedeği tüm kayıtları JSON, tabloları ayrı CSV dosyaları olarak içerir. Geri yüklemek için ZIP dosyasını doğrudan seçebilirsin.</p></div>`;
  },
  settings() {
    const cloudReady = !!window.butcemCloudConnected;
    return back('Ayarlar') + `<div class="card pad">${field('Görünüm', `<select id="theme">${opts([['auto', 'Telefonla aynı'], ['light', 'Açık (standart)'], ['dark', 'Koyu (standart)'], ['light-red', 'Açık kırmızı'], ['dark-red', 'Koyu gri / kırmızı'], ['light-blue', 'Açık gece mavisi'], ['midnight-blue', 'Koyu gece mavisi'], ['light-orange', 'Açık grafit / turuncu'], ['graphite-orange', 'Koyu grafit / turuncu'], ['light-forest', 'Açık zümrüt'], ['forest', 'Koyu zümrüt'], ['light-plum', 'Açık erik moru'], ['plum', 'Koyu erik moru'], ['light-pink', 'Açık pembe'], ['dark-pink', 'Koyu pembe']], S.settings.theme)}</select>`)}${field('Kaç gün önceden hatırlatılsın?', `<select id="remind">${opts([0, 1, 2, 3, 5, 7, 14].map(n => [String(n), n ? n + ' gün' : 'Aynı gün']), String(S.settings.remindDays))}</select>`)}</div>
      <h2>Bildirimler</h2><div class="card pad"><p class="sub">${cloudReady ? "Güvenli bağlantı hazır. iPhone bildirim iznini etkinleştir." : "Önce güvenli bağlantıyı kurup ardından iPhone bildirim iznini etkinleştir."}</p><button class="btn full" data-act="cloudNotifications">🔔 Bildirimleri etkinleştir</button><button class="btn sec full" style="margin-top:8px" data-act="cloudConnect">Bağlantıyı doğrula</button><p class="sub" style="margin-top:10px">Yalnızca planlı ödeme hatırlatmaları eşitlenir. Gelir, gider, hesap ve bakiye kayıtların bu telefonda kalır.</p></div>
      <h2>Diğer</h2><div class="card"><button class="row" data-act="go" data-v="data"><span class="ic">💾</span><span class="grow"><b>Yedek ve aktarım</b><span class="sub">Yedek, Excel ve CSV işlemleri</span></span>›</button><button class="row" data-act="go" data-v="help"><span class="ic">❔</span><span class="grow"><b>Yardım</b><span class="sub">Uygulamanın kullanımı</span></span>›</button></div>
      <p class="sub" style="margin:14px 4px">Bütçem 1.1 · Finansal kayıtların bu telefonda kalır. Bildirim altyapısına yalnızca gerekli plan bilgileri gönderilir.</p><p class="sub" style="margin:6px 4px 0;text-align:center;font-size:11px;letter-spacing:.03em">© 2026 Tahsin · Tüm hakları saklıdır.</p>`;
  },
  help() {
    const q = (t, b) => `<div class="card pad" style="margin-bottom:10px"><b>${t}</b><p class="sub" style="margin-top:6px">${b}</p></div>`;
    return back('Yardım') + q('Gelir, gider, havale', 'Alttaki + düğmesi. Kayda dokunarak düzeltir veya silersin.') +
      q('Kredi kartı', 'Kart hesabına limit, hesap kesim ve son ödeme günü gir. Harcamayı karttan, ödemeyi “Havale” ile bankadan karta yap. Taksitli alışverişte taksit sayısını seç. Ekstre tutarı yaklaşık hesaptır, bankanın ekstresiyle karşılaştır.') +
      q('Tekrarlı ve ileri tarihli', 'Menü → Planlar. İleri tarihli bir işlem girersen otomatik olarak plana dönüşür. “Otomatik kaydet” kapalıysa vakti gelince senin onayını bekler.') +
      q('Döviz ve altın', 'Almak veya satmak için “Havale” kullan: ödediğin ₺ ve aldığın miktarı yaz. Kâr-zarar Menü → Hesaplar ekranında. Altın 24 ayar gram olarak tutulur. Kurlar elle güncellenir.') +
      q('Hatırlatma', 'Uygulama kapalıyken bildirim gönderemez. Planlar ekranındaki takvim aktarımıyla iPhone Takvimi alarm kurar. Planları değiştirince yeniden aktar; eski kayıtların kalmaması için takvimde ayrı bir “Bütçem” takvimi kullan.') +
      q('Yedek', 'Haftada bir yedek al. Uygulama simgesini veya Safari site verilerini silmek kayıtları da siler.');
  }
};
function matches(t) {
  const q = lower(ui.q), a = accById(t.accountId) || {}, b = accById(t.toAccountId) || {};
  const min = parseNum(ui.min), max = parseNum(ui.max);
  if (!isNaN(min) && t.amount < min) return false;
  if (!isNaN(max) && t.amount > max) return false;
  if (!q) return true;
  const text = lower([t.note, (catById(t.categoryId) || {}).name || 'kategorisiz', a.name, b.name, TYPE_NAME[t.type]].join(' '));
  if (text.includes(q)) return true;
  if (!/^[\d.,\s₺$€]+$/.test(q)) return false;
  const want = parseNum(q), typed = q.replace(/[^\d,]/g, '');
  return [t.amount, t.toAmount].some(v => v !== undefined && (Math.abs(v - want) < 0.005 || edit(v).startsWith(typed)));
}
function txPeriodMatches(t) {
  if (ui.txmode === 'all') return true;
  if (ui.txmode === 'month') return t.date.startsWith(ui.month);
  if (ui.txmode === 'year') return t.date.startsWith(ui.month.slice(0, 4) + '-');
  return (!ui.txfrom || t.date >= ui.txfrom) && (!ui.txto || t.date <= ui.txto);
}
function txList() {
  const l = sortTx(S.tx.filter(t => txPeriodMatches(t) && (!ui.ttype || t.type === ui.ttype) && (!ui.acc || t.accountId === ui.acc || t.toAccountId === ui.acc) && matches(t)));
  let inc = 0, exp = 0;
  for (const t of l) { if (t.type === 'income') inc += txValueTRY(t); else if (t.type === 'expense') exp += txValueTRY(t); }
  const head = `<p class="sub" style="margin:0 4px">${l.length} kayıt · Gelir <span class="in">${money(inc)}</span> · Gider <span class="out">${money(exp)}</span></p>`;
  if (!l.length) return head + '<div style="margin-top:10px">' + empty('Kayıt bulunamadı.') + '</div>';
  let out = head, day = '';
  const daily = {};
  for (const t of l) {
    if (!daily[t.date]) daily[t.date] = { income: 0, expense: 0 };
    if (t.type === 'income') daily[t.date].income += txValueTRY(t);
    else if (t.type === 'expense') daily[t.date].expense += txValueTRY(t);
  }
  for (const t of l.slice(0, ui.limit)) {
    if (t.date !== day) {
      if (day) out += '</div>';
      day = t.date;
      const net = daily[day].income - daily[day].expense;
      const netLabel = (net > 0 ? '+' : net < 0 ? '−' : '') + nf(2).format(Math.abs(net));
      out += `<h2 class="tx-day-heading"><span>${fdate(day, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })}</span><span class="tx-day-net">${netLabel}</span></h2><div class="card">`;
    }
    out += txRow(t);
  }
  return out + '</div>' + (l.length > ui.limit ? '<button class="btn sec full" data-act="more">Daha fazla göster</button>' : '');
}
function range() {
  const y = ui.month.slice(0, 4);
  if (ui.rmode === 'month') return [ui.month + '-01', ui.month + '-31'];
  if (ui.rmode === 'year') return [y + '-01-01', y + '-12-31'];
  if (ui.rmode === 'custom') return [ui.rfrom, ui.rto];
  return ['', ''];
}

const ICONS = { home: '<path d="M3 11l9-7 9 7M5 10v10h14V10"/>', txs: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', reports: '<path d="M12 3a9 9 0 109 9h-9zM16 3.5A9 9 0 0120.500 8H16z"/>', menu: '<path d="M4 6h16M4 12h16M4 18h16"/>' };

function openHomeNotifications() {
  const list = upcoming().filter(u => u.date <= addDays(today(), S.settings.remindDays));
  S.settings.homeNotifSeen = list.map(u => [u.kind, u.id, u.date, u.amount].join(':')).join('|');
  save();
  render();
  sheet('Bildirimler', list.length ? `<div class="card">${list.map(dueRow).join('')}</div>` : empty('Şu anda yaklaşan ödeme veya tahsilat bildirimi yok.'));
}

function render() {
  const v = ui.sub || ui.tab;
  $('main').innerHTML = views[v]();
  const tab = (k, t) => `<button data-act="tab" data-v="${k}" class="${ui.tab === k ? 'on' : ''}"><svg viewBox="0 0 24 24">${ICONS[k]}</svg>${t}</button>`;
  $('#tabs').innerHTML = tab('home', 'Özet') + tab('txs', 'İşlemler') + '<button class="plus" data-act="newtx" aria-label="İşlem ekle"><span>+</span></button>' + tab('reports', 'Raporlar') + tab('menu', 'Menü');
}
