/* Bütçem – yedek, Excel/CSV, takvim */
async function giveFile(name, data, type) {
  const file = new File([data], name, { type });
  if (/iPhone|iPad/.test(navigator.userAgent) && navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (e) { if (e.name === 'AbortError') return false; if (e.name === 'NotAllowedError') { sheet('Dosya hazır', `<p>${esc(name)}</p><button class="btn full" id="sh">Kaydet / Paylaş</button>`, p => $('#sh', p).onclick = () => navigator.share({ files: [file] }).then(() => { closeSheet(); if (name.endsWith('.json')) markBackup(); }).catch(() => {})); return false; } }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
function markBackup() { S.settings.lastBackup = today(); commit('Yedek hazır'); }
function backupTables() {
  const b = balances();
  const files = [];
  const add = (name, rows) => files.push({ name: 'tablolar/' + name, data: toCSV(rows) });
  add('islemler.csv', [HEAD, ...txData(S.tx).map(r => [trDate(r[0]), ...r.slice(1)])]);
  add('hesaplar.csv', [['Hesap','Tür','Para Birimi','Açılış','Güncel Bakiye','Limit','Hesap Kesim Günü','Son Ödeme Günü'], ...S.accounts.map(a => [a.name, ACC_TYPES[a.type] || a.type, a.currency, a.opening, b[a.id], a.limit || '', a.cutDay || '', a.dueDay || ''])]);
  add('kategoriler.csv', [['Kategori','Tür','Simge'], ...S.categories.map(c => [c.name, c.kind === 'income' ? 'Gelir' : 'Gider', c.icon || ''])]);
  add('borc-alacak.csv', [['Tür','Kişi','Miktar','Kalan','Para Birimi','Tarih','Vade','Not'], ...S.debts.map(d => [d.kind === 'borc' ? 'Borç' : 'Alacak', d.person, d.amount, debtRemaining(d), d.currency, d.date, d.due || '', d.note || ''])]);
  add('planlar.csv', [['Ad','Tür','Tutar','Hesap','Tekrar','Sıradaki','Başlangıç','Bitiş'], ...S.plans.map(p => [p.name, TYPE_NAME[p.type], p.amount, (accById(p.accountId) || {}).name || '', FREQ[p.freq] || p.freq, nextDate(p) || '', p.start || '', p.end || ''])]);
  add('butceler.csv', [['Kategori','Aylık Sınır'], ...S.budgets.map(x => [x.categoryId === '*' ? 'Toplam' : (catById(x.categoryId) || {}).name || '', x.amount])]);
  add('kart-odemeleri.csv', [['Kart','Tarih','Ödenen Tutar','Kaynak Hesap'], ...(S.cardPayments || []).map(p => [(accById(p.cardId) || {}).name || '', p.date, p.toAmount ?? p.amount, (accById(p.fromAccountId) || {}).name || ''])]);
  add('plan-odemeleri.csv', [['Plan','Tarih','Tür','Tutar','Hesap'], ...(S.planPayments || []).map(p => [p.name || '', p.date, TYPE_NAME[p.type] || p.type, p.amount, (accById(p.accountId) || {}).name || ''])]);
  return files;
}
function zipBytes(entries) {
  const enc = new TextEncoder(), locals = [], centrals = [];
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  const crc32 = bytes => { let c = 0xffffffff; for (const x of bytes) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const dos = new Date(), time = (dos.getHours() << 11) | (dos.getMinutes() << 5) | (dos.getSeconds() >> 1), date = ((Math.max(1980, dos.getFullYear()) - 1980) << 9) | ((dos.getMonth() + 1) << 5) | dos.getDate();
  let offset = 0;
  const header = (size, fill) => { const a = new Uint8Array(size); fill(new DataView(a.buffer)); return a; };
  for (const entry of entries) {
    const name = enc.encode(entry.name), data = typeof entry.data === 'string' ? enc.encode(entry.data) : entry.data, crc = crc32(data);
    const local = header(30, v => { v.setUint32(0,0x04034b50,true); v.setUint16(4,20,true); v.setUint16(6,0x0800,true); v.setUint16(8,0,true); v.setUint16(10,time,true); v.setUint16(12,date,true); v.setUint32(14,crc,true); v.setUint32(18,data.length,true); v.setUint32(22,data.length,true); v.setUint16(26,name.length,true); v.setUint16(28,0,true); });
    locals.push(local,name,data);
    const central = header(46, v => { v.setUint32(0,0x02014b50,true); v.setUint16(4,20,true); v.setUint16(6,20,true); v.setUint16(8,0x0800,true); v.setUint16(10,0,true); v.setUint16(12,time,true); v.setUint16(14,date,true); v.setUint32(16,crc,true); v.setUint32(20,data.length,true); v.setUint32(24,data.length,true); v.setUint16(28,name.length,true); v.setUint16(30,0,true); v.setUint16(32,0,true); v.setUint16(34,0,true); v.setUint16(36,0,true); v.setUint32(38,0,true); v.setUint32(42,offset,true); });
    centrals.push(central,name); offset += local.length + name.length + data.length;
  }
  const centralSize = centrals.reduce((n,a)=>n+a.length,0), end = header(22,v=>{v.setUint32(0,0x06054b50,true);v.setUint16(4,0,true);v.setUint16(6,0,true);v.setUint16(8,entries.length,true);v.setUint16(10,entries.length,true);v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);v.setUint16(20,0,true);});
  return new Blob([...locals,...centrals,end],{type:'application/zip'});
}
function dataBackupEntries() {
  return [
    { name: 'butcem-veri-yedegi.json', data: JSON.stringify(S,null,2) },
    ...backupTables(),
    { name: 'BILGI.txt', data: 'Bütçem veri yedeği\n\nJSON dosyası tüm verileri geri yüklemek içindir. CSV dosyaları tabloları Excel ve benzeri uygulamalarda açmak içindir.\nGeri yükleme için bu ZIP dosyasını Bütçem > Yedek ve aktarım bölümünden doğrudan seçin.' }
  ];
}
async function backup() {
  const blob = zipBytes(dataBackupEntries());
  if (await giveFile(`butcem-veri-yedegi-${today()}.zip`, blob, 'application/zip')) markBackup();
}
async function fullBackup() {
  const paths = ['index.html','style.css','core.js','app.js','forms.js','io.js','cloud.js','supabase.js','sw.js','manifest.webmanifest','exceljs.min.js','icon-180.png','icon-512.png','supabase/schema.sql','supabase/functions/send-due-reminders/index.ts'];
  const entries = dataBackupEntries();
  entries.push({ name: 'uygulama/README.txt', data: 'Bütçem uygulama dosyaları.\nBu dosyalar uygulamanın kaynak ve web dosyalarıdır. Çalışan uygulamanın barındırılması için HTTPS destekli bir web sunucusuna yüklenmeleri gerekir. Supabase bildirim bağlantısı ve harici kütüphaneler için internet bağlantısı gerekir.' });
  for (const path of paths) {
    const response = await fetch(new URL(path, location.href).href, { cache: 'no-store' });
    if (!response.ok) throw new Error(path + ' dosyası indirilemedi (' + response.status + ')');
    entries.push({ name: 'uygulama/' + path, data: new Uint8Array(await response.arrayBuffer()) });
  }
  const blob = zipBytes(entries);
  if (await giveFile(`butcem-tam-yedek-${today()}.zip`, blob, 'application/zip')) markBackup();
}
function validState(s) {
  return s && s.app === 'butcem' && ['accounts', 'categories', 'tx', 'plans', 'debts', 'budgets'].every(k => Array.isArray(s[k])) && s.settings && s.settings.rates && s.tx.every(t => t.id && t.date && typeof t.amount === 'number');
}
async function snapshot() { await idbSet('undo', JSON.parse(JSON.stringify(S))); }
function pickFile(accept, cb) { const f = $('#file'); f.accept = accept; f.value = ''; f.onchange = () => f.files[0] && cb(f.files[0]); f.click(); }
async function unzipBackup(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), v = new DataView(buf.buffer), dec = new TextDecoder();
  let end = buf.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('ZIP okunamadı');
  for (let i = 0, p = v.getUint32(end + 16, true); i < v.getUint16(end + 10, true); i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true), local = v.getUint32(p + 42, true);
    const name = dec.decode(buf.subarray(p + 46, p + 46 + nameLen));
    if (name.endsWith('butcem-veri-yedegi.json')) {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true), data = buf.subarray(start, start + size);
      if (method === 0) return dec.decode(data);
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    p += 46 + nameLen + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  throw new Error('ZIP içinde yedek dosyası yok');
}
function restore() {
  pickFile('.zip,.json,application/zip,application/json', async file => {
    let s; try { s = JSON.parse(/\.zip$/i.test(file.name) ? await unzipBackup(file) : await file.text()); } catch (e) { s = null; }
    if (!validState(s)) return alert('Bu dosya bir Bütçem yedeği değil veya bozuk.');
    if (!confirm(`Yedekte ${s.tx.length} işlem, ${s.accounts.length} hesap var. Mevcut veriler bununla DEĞİŞTİRİLECEK. Devam?`)) return;
    await snapshot(); S = s; if (!Array.isArray(S.cardPayments)) S.cardPayments = []; if (!Array.isArray(S.planPayments)) S.planPayments = []; for (const t of S.tx) if (t.planId && !t.planPaymentId) { t.planPaymentId = uid(); S.planPayments.push({ ...t, id: uid(), planPaymentId: t.planPaymentId }); } applyTheme(); commit('Yedek geri yüklendi');
  });
}
async function undo() {
  const s = await idbGet('undo');
  if (!s) return toast('Geri alınacak işlem yok');
  if (!confirm('Son içe aktarma/geri yüklemeden önceki hale dönülsün mü? O günden sonra girdiklerin kaybolur.')) return;
  S = s; await idbSet('undo', null); applyTheme(); commit('Geri alındı');
}

/* ---------- Dışa aktarma ---------- */
const HEAD = ['Tarih', 'Tür', 'Hesap', 'Hedef Hesap', 'Kategori', 'Tutar', 'Para Birimi', 'Hedef Tutar', 'Kur', 'Not'];
function txData(list) {
  return [...list].sort((a, b) => a.date.localeCompare(b.date)).map(t => {
    const a = accById(t.accountId) || {}, b = accById(t.toAccountId) || {};
    return [t.date, TYPE_NAME[t.type], a.name || '', b.name || '', (catById(t.categoryId) || {}).name || '', t.amount, a.currency || '', t.type === 'transfer' ? t.toAmount : '', t.rate ? rnd(t.rate, 6) : '', t.note || ''];
  });
}
function toCSV(rows) {
  const cell = v => { const s = typeof v === 'number' ? String(v).replace('.', ',') : String(v ?? ''); return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return '﻿' + rows.map(r => r.map(cell).join(';')).join('\r\n');
}
const trDate = s => s.split('-').reverse().join('.');
const exportCSV = (list, name) => giveFile(name, toCSV([HEAD, ...txData(list).map(r => [trDate(r[0]), ...r.slice(1)])]), 'text/csv');
let xl;
const loadExcel = () => xl || (xl = new Promise((ok, no) => { if (window.ExcelJS) return ok(); const s = document.createElement('script'); s.src = 'exceljs.min.js'; s.onload = ok; s.onerror = () => { xl = null; no(new Error('Excel modülü yüklenemedi')); }; document.head.appendChild(s); }));
async function exportXLSX(list, name, full) {
  await loadExcel();
  const wb = new ExcelJS.Workbook();
  const add = (title, head, rows) => {
    const ws = wb.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(head); rows.forEach(r => ws.addRow(r));
    ws.getRow(1).font = { bold: true };
    ws.columns.forEach((c, i) => { c.width = Math.max(12, String(head[i]).length + 4); });
    return ws;
  };
  const ws = add('İşlemler', HEAD, txData(list).map(r => { const d = r[0].split('-').map(Number); return [new Date(Date.UTC(d[0], d[1] - 1, d[2])), ...r.slice(1).map(v => v === '' ? null : v)]; }));
  ws.getColumn(1).numFmt = 'dd.mm.yyyy';
  [6, 8].forEach(i => ws.getColumn(i).numFmt = '#,##0.00##');
  if (full) {
    const b = balances();
    add('Hesaplar', ['Hesap', 'Tür', 'Para Birimi', 'Açılış', 'Güncel Bakiye', 'Limit'], S.accounts.map(a => [a.name, ACC_TYPES[a.type], a.currency, a.opening, b[a.id], a.limit || null]));
    add('Kategoriler', ['Kategori', 'Tür'], S.categories.map(c => [c.name, c.kind === 'income' ? 'Gelir' : 'Gider']));
    add('Borç-Alacak', ['Tür', 'Kişi', 'Miktar', 'Kalan', 'Para Birimi', 'Tarih', 'Vade', 'Not'], S.debts.map(d => [d.kind === 'borc' ? 'Borç' : 'Alacak', d.person, d.amount, debtRemaining(d), d.currency, d.date, d.due, d.note]));
    add('Planlar', ['Ad', 'Tür', 'Tutar', 'Hesap', 'Tekrar', 'Sıradaki'], S.plans.map(p => [p.name, TYPE_NAME[p.type], p.amount, (accById(p.accountId) || {}).name, FREQ[p.freq], nextDate(p) || '']));
    add('Bütçeler', ['Kategori', 'Aylık Sınır'], S.budgets.map(x => [x.categoryId === '*' ? 'Toplam' : (catById(x.categoryId) || {}).name, x.amount]));
  }
  const buf = await wb.xlsx.writeBuffer();
  await giveFile(name, buf, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}
function reportList() { const [f, t] = range(); return S.tx.filter(x => inRange(x, f, t) && (!ui.racc || x.accountId === ui.racc || x.toAccountId === ui.racc)); }
const template = () => giveFile('butcem-sablon.csv', toCSV([HEAD,
  ['01.12.2026', 'Gelir', 'Banka', '', 'Maaş', 1000, 'TRY', '', '', 'örnek'],
  ['02.12.2026', 'Gider', 'Nakit', '', 'Market', 125.5, 'TRY', '', '', 'örnek'],
  ['03.12.2026', 'Havale', 'Banka', 'Dolar', '', 400, 'TRY', 10, '', 'örnek döviz alışı']]), 'text/csv');

/* ---------- İçe aktarma ---------- */
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/, 1)[0];
  const delim = [';', '\t', ','].map(d => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && cell === '') q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
function parseDate(v) {
  if (v instanceof Date) return v.getUTCFullYear() + '-' + pad(v.getUTCMonth() + 1) + '-' + pad(v.getUTCDate());
  const s = String(v ?? '').trim();
  let m, y, mo, d;
  if ((m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/))) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2}|\d{4})(?!\d)/))) [, d, mo, y] = m;
  else if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 864e5).toISOString().slice(0, 10);
  else return null;
  y = Number(y); if (y < 100) y += 2000;
  const t = new Date(y, mo - 1, d);
  return t.getMonth() === mo - 1 && t.getDate() === Number(d) ? iso(t) : null;
}
const COLS = [['date', 'Tarih', ['tarih', 'date', 'işlem tarihi']], ['type', 'Tür', ['tür', 'tip', 'type', 'işlem türü', 'işlem tipi', 'gelir/gider']], ['acc', 'Hesap', ['hesap', 'account', 'kaynak hesap', 'hesap adı']], ['to', 'Hedef hesap', ['hedef hesap', 'alıcı hesap']], ['cat', 'Kategori', ['kategori', 'category']], ['amount', 'Tutar', ['tutar', 'miktar', 'amount']], ['inc', 'Gelir sütunu', ['gelir']], ['exp', 'Gider sütunu', ['gider']], ['cur', 'Para birimi', ['para birimi', 'currency', 'döviz', 'birim']], ['toamt', 'Hedef tutar', ['hedef tutar']], ['rate', 'Kur', ['kur', 'rate']], ['note', 'Not', ['not', 'açıklama', 'description', 'note']]];
const CUR_ALIAS = { '': '', try: 'TRY', tl: 'TRY', '₺': 'TRY', usd: 'USD', '$': 'USD', dolar: 'USD', eur: 'EUR', '€': 'EUR', euro: 'EUR', avro: 'EUR', xau: 'XAU', gr: 'XAU', gram: 'XAU', altın: 'XAU' };
const TYPE_ALIAS = { gelir: 'income', income: 'income', gider: 'expense', expense: 'expense', harcama: 'expense', masraf: 'expense', havale: 'transfer', transfer: 'transfer', virman: 'transfer', 'borç/alacak giriş': 'debtin', 'borç/alacak çıkış': 'debtout' };
function guessMap(rows) {
  const names = r => r.map(x => lower(x));
  let h = rows.slice(0, 10).findIndex(r => names(r).filter(x => COLS.some(c => c[2].includes(x))).length >= 2);
  if (h < 0) h = 0;
  const n = names(rows[h]), map = {};
  for (const [k, , al] of COLS) map[k] = n.findIndex(x => al.includes(x));
  return { h, map };
}
function convertRows(rows, h, map, fallback, defAcc, skipDup) {
  const out = [], errors = [], newAcc = [], newCat = [];
  const accounts = [...S.accounts], categories = [...S.categories];
  const sig = t => [t.date, t.type, t.amount, t.accountId, t.toAccountId || '', t.categoryId || '', t.note || ''].join('|');
  const have = {}; for (const t of S.tx) have[sig(t)] = (have[sig(t)] || 0) + 1;
  let dup = 0;
  const get = (r, k) => map[k] >= 0 ? r[map[k]] : '';
  const str = (r, k) => String(get(r, k) ?? '').trim();
  const findAcc = (name, cur) => {
    let a = accounts.find(x => lower(x.name) === lower(name));
    if (!a) { a = { id: uid(), name, type: cur && cur !== 'TRY' ? 'invest' : 'bank', currency: cur || 'TRY', icon: '🏦', opening: 0, openingRate: 0, limit: 0, cutDay: 1, dueDay: 10, archived: false }; accounts.push(a); newAcc.push(a); }
    return a;
  };
  rows.slice(h + 1).forEach((r, i) => {
    const fail = m => errors.push(`Satır ${h + i + 2}: ${m}`);
    const date = parseDate(get(r, 'date'));
    if (!date) return fail('tarih okunamadı');
    let type = TYPE_ALIAS[lower(get(r, 'type'))], amount = parseNum(get(r, 'amount'));
    if (str(r, 'type') && !type) return fail('tür tanınmadı: ' + str(r, 'type'));
    if (!amount) {
      const gi = parseNum(get(r, 'inc')), ge = parseNum(get(r, 'exp'));
      if (gi) { amount = Math.abs(gi); type = type || 'income'; } else if (ge) { amount = Math.abs(ge); type = type || 'expense'; }
    }
    if (!amount) return fail('tutar yok veya sıfır');
    if (!type) type = amount < 0 || fallback === 'expense' ? 'expense' : 'income';
    const curRaw = lower(get(r, 'cur')), cur = CUR_ALIAS[curRaw];
    if (cur === undefined) return fail('para birimi desteklenmiyor: ' + curRaw);
    const an = str(r, 'acc');
    const a = an ? findAcc(an, cur) : accounts.find(x => x.id === defAcc);
    if (!a) return fail('hesap yok');
    if (cur && a.currency !== cur) return fail(`"${a.name}" hesabı ${a.currency}, satır ${cur}`);
    const t = { id: uid(), created: Date.now() + i, type, date, amount: rq(Math.abs(amount), a.currency), accountId: a.id, categoryId: '', note: str(r, 'note') };
    const rate = parseNum(get(r, 'rate'));
    if (rate > 0 && a.currency !== 'TRY') t.rate = rate;
    if (type === 'transfer') {
      const tn = str(r, 'to');
      if (!tn) return fail('havalede hedef hesap yok');
      const b = findAcc(tn, '');
      if (b.id === a.id) return fail('kaynak ve hedef aynı');
      let ta = Math.abs(parseNum(get(r, 'toamt')));
      if (!ta) { if (a.currency !== b.currency) return fail('farklı birimde havale için hedef tutar gerekli'); ta = t.amount; }
      t.toAccountId = b.id; t.toAmount = rq(ta, b.currency);
      if (a.currency === 'TRY' && b.currency !== 'TRY') t.rate = t.amount / t.toAmount;
      else if (b.currency === 'TRY' && a.currency !== 'TRY') t.rate = t.toAmount / t.amount;
    } else if (type === 'income' || type === 'expense') {
      const cn = str(r, 'cat');
      if (cn) {
        let c = categories.find(x => x.kind === type && lower(x.name) === lower(cn));
        if (!c) { c = { id: uid(), kind: type, name: cn, icon: '🏷️', color: '#7b8794' }; categories.push(c); newCat.push(c); }
        t.categoryId = c.id;
      }
    }
    const k = sig(t);
    if (skipDup && have[k] > 0) { have[k]--; dup++; return; }
    out.push(t);
  });
  const used = new Set(out.flatMap(t => [t.accountId, t.toAccountId])), usedC = new Set(out.map(t => t.categoryId));
  return { tx: out, errors, dup, newAcc: newAcc.filter(a => used.has(a.id)), newCat: newCat.filter(c => usedC.has(c.id)) };
}
async function readSheets(file) {
  const buf = await file.arrayBuffer();
  if (/\.xlsx$/i.test(file.name)) {
    await loadExcel();
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(buf);
    return wb.worksheets.map(ws => {
      const rows = [];
      ws.eachRow({ includeEmpty: false }, row => {
        const r = [];
        for (let i = 1; i <= ws.columnCount; i++) {
          let v = row.getCell(i).value;
          if (v && typeof v === 'object' && !(v instanceof Date)) v = v.result ?? (v.richText ? v.richText.map(x => x.text).join('') : v.text ?? '');
          r.push(v ?? '');
        }
        rows.push(r);
      });
      return { name: ws.name, rows };
    }).filter(s => s.rows.length > 1);
  }
  if (/\.xls$/i.test(file.name)) throw new Error('Eski .xls biçimi desteklenmiyor. Excel’de .xlsx veya CSV olarak kaydet.');
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { text = new TextDecoder('windows-1254').decode(buf); }
  return [{ name: 'CSV', rows: parseCSV(text) }];
}
function importFile() {
  pickFile('.csv,.txt,.xlsx,.xls', async file => {
    let sheets;
    try { toast('Dosya okunuyor…'); sheets = await readSheets(file); } catch (e) { return alert('Dosya okunamadı: ' + e.message); }
    if (!sheets.length || sheets[0].rows.length < 2) return alert('Dosyada veri bulunamadı.');
    mapSheet(sheets, Math.max(0, sheets.findIndex(s => s.name === 'İşlemler')));
  });
}
function mapSheet(sheets, si) {
  const rows = sheets[si].rows, { h, map } = guessMap(rows), head = rows[h];
  const colOpts = sel => opts([['-1', '— yok —'], ...head.map((x, i) => [String(i), String(x) || 'Sütun ' + (i + 1)])], String(sel));
  sheet('İçe aktar', `${sheets.length > 1 ? field('Sayfa', `<select id="sh">${opts(sheets.map((s, i) => [String(i), s.name]), String(si))}</select>`) : ''}
    <p class="sub">Sütunları kontrol et:</p>${COLS.map(([k, t]) => `${field(t, `<select data-col="${k}">${colOpts(map[k])}</select>`)}`).join('')}
    ${field('Tür sütunu yoksa', `<select id="fb">${opts([['sign', 'Eksi tutar gider, artı tutar gelir'], ['expense', 'Hepsi gider']], 'sign')}</select>`)}
    ${field('Hesap sütunu boşsa', `<select id="da">${accOpts()}</select>`)}
    <label class="check"><input type="checkbox" id="dup" checked> Zaten kayıtlı olanları atla</label>
    <div id="prev" style="margin-top:12px"></div><button class="btn full" id="ok">İçe aktar</button>`, p => {
    let res;
    const calc = () => {
      $$('[data-col]', p).forEach(s => map[s.dataset.col] = Number(s.value));
      res = convertRows(rows, h, map, $('#fb', p).value, $('#da', p).value, $('#dup', p).checked);
      $('#prev', p).innerHTML = `<div class="card pad"><b>${res.tx.length} işlem eklenecek</b><p class="sub">${res.dup} tekrar atlanacak · ${res.errors.length} satır okunamadı · ${res.newAcc.length} yeni hesap · ${res.newCat.length} yeni kategori</p>${res.errors.length ? `<p class="sub out">${res.errors.slice(0, 8).map(esc).join('<br>')}${res.errors.length > 8 ? '<br>…' : ''}</p>` : ''}<div style="overflow-x:auto;margin-top:8px"><table class="prev">${res.tx.slice(0, 4).map(t => `<tr><td>${trDate(t.date)}</td><td>${TYPE_NAME[t.type]}</td><td>${NF2.format(t.amount)}</td><td>${esc(t.note)}</td></tr>`).join('')}</table></div></div>`;
      $('#ok', p).disabled = !res.tx.length;
    };
    $$('select,input', p).forEach(el => el.onchange = el.id === 'sh' ? () => mapSheet(sheets, Number(el.value)) : calc);
    calc();
    $('#ok', p).onclick = async () => {
      $('#ok', p).disabled = true;
      await snapshot();
      S.accounts.push(...res.newAcc); S.categories.push(...res.newCat); S.tx.push(...res.tx);
      closeSheet(); commit(res.tx.length + ' işlem içe aktarıldı');
    };
  });
}

/* ---------- Takvim hatırlatıcıları ---------- */
function buildICS(now = today()) {
  const e = s => String(s).replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const ymd = s => s.replace(/-/g, '');
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Butcem//TR', 'CALSCALE:GREGORIAN'];
  const days = S.settings.remindDays;
  let n = 0;
  const monthRule = day => day > 28 ? `;BYMONTHDAY=${Array.from({ length: day - 27 }, (_, i) => 28 + i).join(',')};BYSETPOS=-1` : '';
  const ev = (id, date, title, rule) => {
    n++;
    L.push('BEGIN:VEVENT', `UID:${id}@butcem`, 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + ymd(date), 'DTEND;VALUE=DATE:' + ymd(addDays(date, 1)), 'SUMMARY:' + e(title));
    if (rule) L.push('RRULE:' + rule);
    /* tüm gün etkinlik: alarm saat 09:00 */
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + e(title), 'TRIGGER:' + (days ? `-PT${days * 24 - 9}H` : 'PT9H'), 'END:VALARM', 'END:VEVENT');
  };
  for (const p of S.plans) {
    const d = nextDate(p); if (!d) continue;
    let rule = '';
    if (p.freq !== 'once') {
      rule = `FREQ=${p.freq.toUpperCase()};INTERVAL=${p.every || 1}`;
      const anchor = parseD(p.start).getDate();
      if (p.freq === 'monthly') rule += p.monthEnd ? ';BYMONTHDAY=-1' : monthRule(anchor);
      if (p.freq === 'yearly' && p.start.slice(5) === '02-29') rule += ';BYMONTH=2;BYMONTHDAY=-1';
      if (p.count) rule += ';COUNT=' + (p.count - (p.done || 0));
      else if (p.end) rule += ';UNTIL=' + ymd(p.end);
    }
    ev(p.id, d, 'Ödeme: ' + p.name + (p.type === 'income' ? ' (gelir)' : ''), rule);
  }
  for (const a of S.accounts) if (a.type === 'card' && !a.archived) {
    const x = parseD(now);
    let d = dayIn(x.getFullYear(), x.getMonth(), a.dueDay);
    if (d < now) d = dayIn(x.getFullYear(), x.getMonth() + 1, a.dueDay);
    ev(a.id, d, a.name + ' son ödeme günü', 'FREQ=MONTHLY' + monthRule(a.dueDay));
  }
  for (const d of S.debts) if (d.due && d.due >= now && debtRemaining(d) > 0) ev(d.id, d.due, (d.kind === 'borc' ? 'Borç vadesi: ' : 'Alacak vadesi: ') + d.person, '');
  L.push('END:VCALENDAR');
  return { text: L.join('\r\n'), count: n };
}
function exportICS() {
  const { text, count } = buildICS();
  if (!count) return toast('Takvime aktarılacak plan yok');
  sheet('Takvime aktar', `<p><b>${count}</b> hatırlatıcı hazır.</p><ol><li>Aşağıdaki düğmeye bas.</li><li>Takvim seçeneği çıkarsa “Tümünü Ekle”.</li><li>Çıkmazsa dosyayı Mail ile kendine gönder, Mail'de eke dokunup “Tümünü Ekle”.</li></ol><button class="btn full" id="go">Takvim dosyasını al</button>`, p => $('#go', p).onclick = () => giveFile('butcem-hatirlatma.ics', text, 'text/calendar'));
}

Object.assign(actions, {
  backup, fullBackup, restore, undo, import: importFile, template, ics: exportICS,
  csv: () => exportCSV(S.tx, `butcem-${today()}.csv`),
  xlsx: () => { toast('Excel hazırlanıyor…'); exportXLSX(S.tx, `butcem-${today()}.xlsx`, true).catch(e => alert(e.message)); },
  repc: () => exportCSV(reportList(), `butcem-rapor-${today()}.csv`),
  repx: () => { toast('Excel hazırlanıyor…'); exportXLSX(reportList(), `butcem-rapor-${today()}.xlsx`).catch(e => alert(e.message)); },
  wipe: async () => { if (confirm('TÜM veriler silinsin mi? Önce yedek aldığından emin ol.') && confirm('Son kez soruyorum: her şey silinecek.')) { await snapshot(); S = defaultState(); applyTheme(); ui.acc = ui.racc = ''; commit('Sıfırlandı'); } }
});

/* ---------- Başlangıç ---------- */
async function start() {
  try { db = await openDB(); S = await idbGet('state'); }
  catch (e) { $('main').innerHTML = '<div class="card empty">Telefon hafızasına erişilemiyor. Gizli sekmede açma; Safari’de normal olarak açıp Ana Ekrana ekle.</div>'; return; }
  if (!S) { S = defaultState(); await save(); }
  if (!Array.isArray(S.cardPayments)) S.cardPayments = [];
  if (!Array.isArray(S.planPayments)) S.planPayments = [];
  let migratedCardPayments = false, migratedPlanPayments = false;
  for (const t of S.tx) {
    const card = accById(t.toAccountId);
    if (t.type === 'transfer' && !t.cardPaymentId && card && card.type === 'card' && String(t.note || '').endsWith(' ödemesi')) {
      const id = uid();
      t.cardPaymentId = id;
      S.cardPayments.push({ id, cardId: card.id, fromAccountId: t.accountId, date: t.date, amount: t.amount, toAmount: t.toAmount ?? t.amount, rate: t.rate, created: t.created });
      migratedCardPayments = true;
    }
  }
  for (const t of S.tx) if (t.planId && !t.planPaymentId) {
    t.planPaymentId = uid();
    S.planPayments.push({ ...t, id: uid(), planPaymentId: t.planPaymentId });
    migratedPlanPayments = true;
  }
  if (migratedCardPayments || migratedPlanPayments) await save();
  applyTheme();
  const n = runAuto(); if (n) save();
  render();
  if (window.butcemCloud) {
    window.butcemCloud.connect()
      .then(() => window.butcemCloud.syncPlans())
      .catch(e => console.error('Bütçem başlangıç eşitlemesi:', e));
  }
  if (n) toast(n + ' planlı işlem otomatik kaydedildi');
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  let day = today();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== day) { day = today(); if (runAuto()) save(); render(); } });
}
start();
