/* Bütçem – hesaplama çekirdeği (arayüzden bağımsız) */
const SYM = { TRY: '₺', USD: '$', EUR: '€', XAU: 'gr' };
const CUR_NAME = { TRY: 'Türk Lirası', USD: 'Dolar', EUR: 'Euro', XAU: 'Altın (gram)' };
const ACC_TYPES = { cash: 'Nakit', bank: 'Banka', card: 'Kredi kartı', saving: 'Birikim', invest: 'Döviz / Altın' };
const FREQ = { once: 'Tek sefer', daily: 'Günlük', weekly: 'Haftalık', monthly: 'Aylık', yearly: 'Yıllık' };
const TYPE_NAME = { income: 'Gelir', expense: 'Gider', transfer: 'Havale', debtin: 'Borç/Alacak Giriş', debtout: 'Borç/Alacak Çıkış' };
let S = null;

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const rnd = (x, d = 2) => Math.round((x + Number.EPSILON) * 10 ** d) / 10 ** d;
const rq = (x, c) => rnd(x, c === 'XAU' ? 4 : 2);
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => iso(new Date());
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
const dim = (y, m) => new Date(y, m + 1, 0).getDate();
const dayIn = (y, m, day) => { const f = new Date(y, m, 1); return iso(new Date(f.getFullYear(), f.getMonth(), Math.min(day, dim(f.getFullYear(), f.getMonth())))); };
const addMonths = (s, n) => { const d = parseD(s); return dayIn(d.getFullYear(), d.getMonth() + n, d.getDate()); };
const lower = s => String(s ?? '').trim().toLocaleLowerCase('tr');

function parseNum(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').replace(/[^\d.,\-()]/g, '');
  if (!s) return NaN;
  const neg = s.includes('-') || /^\(.*\)$/.test(s);
  s = s.replace(/[-()]/g, '');
  const c = s.lastIndexOf(','), p = s.lastIndexOf('.');
  if (c > -1 && p > -1) s = c > p ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (c > -1) s = s.split(',').length > 2 ? s.replace(/,/g, '') : s.replace(',', '.');
  else if (p > -1 && /^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Number(s);
  return neg ? -n : n;
}

function defaultState() {
  const acc = (name, type, currency, icon) => ({ id: uid(), name, type, currency, icon, opening: 0, openingRate: 0, limit: 0, cutDay: 1, dueDay: 10, archived: false });
  const cat = (kind, icon, name, color) => ({ id: uid(), kind, icon, name, color });
  return {
    app: 'butcem', version: 1,
    settings: { theme: 'dark-red', rates: { USD: 0, EUR: 0, XAU: 0 }, ratesDate: '', lastBackup: '', remindDays: 3, hide: false },
    accounts: [acc('Nakit', 'cash', 'TRY', '💵'), acc('Banka', 'bank', 'TRY', '🏦'), acc('Kredi Kartı', 'card', 'TRY', '💳'),
      acc('Dolar', 'invest', 'USD', '💲'), acc('Euro', 'invest', 'EUR', '💶'), acc('Altın', 'invest', 'XAU', '🪙')],
    categories: [
      cat('expense', '🛒', 'Market', '#2f9e77'), cat('expense', '🧾', 'Faturalar', '#e0a526'), cat('expense', '🏠', 'Kira / Aidat', '#7a6ad8'),
      cat('expense', '🚗', 'Ulaşım', '#3b82c4'), cat('expense', '🍽️', 'Yeme İçme', '#e4693f'), cat('expense', '🩺', 'Sağlık', '#d9486e'),
      cat('expense', '👕', 'Giyim', '#a855a8'), cat('expense', '📚', 'Eğitim', '#4f6bd1'), cat('expense', '🎬', 'Eğlence', '#c2557a'),
      cat('expense', '🔁', 'Abonelikler', '#0e8f9e'), cat('expense', '🎁', 'Hediye', '#b7791f'), cat('expense', '📦', 'Diğer Gider', '#7b8794'),
      cat('income', '💼', 'Maaş', '#1f9d62'), cat('income', '➕', 'Ek Gelir', '#38a89d'), cat('income', '📈', 'Faiz / Yatırım', '#5a7fd6'), cat('income', '💰', 'Diğer Gelir', '#8a9a3b')],
    tx: [], plans: [], debts: [], budgets: [], cardPayments: [], planPayments: []
  };
}

const accById = id => S.accounts.find(a => a.id === id);
const catById = id => S.categories.find(c => c.id === id);
const rateOf = c => c === 'TRY' ? 1 : (Number(S.settings.rates[c]) || 0);
const toTRY = (amt, cur, rate) => amt * (cur === 'TRY' ? 1 : (rate || rateOf(cur)));

function effects(t) {
  if (t.cardPaymentId || t.planPaymentId) return [];
  if (t.type === 'income' || t.type === 'debtin') return [[t.accountId, t.amount]];
  if (t.type === 'expense' || t.type === 'debtout') return [[t.accountId, -t.amount]];
  return [[t.accountId, -t.amount], [t.toAccountId, t.toAmount ?? t.amount]];
}
function balances(asOf = today()) {
  const b = {};
  for (const a of S.accounts) b[a.id] = a.opening || 0;
  for (const t of S.tx) if (t.date <= asOf) for (const [id, v] of effects(t)) if (id in b) b[id] += v;
  for (const p of (S.cardPayments || [])) if (p.date <= asOf) {
    if (p.fromAccountId in b) b[p.fromAccountId] -= p.amount;
    if (p.cardId in b) b[p.cardId] += p.toAmount ?? p.amount;
  }
  for (const p of (S.planPayments || [])) if (p.date <= asOf) for (const [id, v] of effects({ ...p, planPaymentId: undefined })) if (id in b) b[id] += v;
  for (const a of S.accounts) b[a.id] = rq(b[a.id], a.currency);
  return b;
}

/* Döviz/altın: ağırlıklı ortalama maliyet */
function costBasis(asOf = today()) {
  const h = {};
  for (const a of S.accounts) if (a.currency !== 'TRY') h[a.id] = { qty: a.opening || 0, cost: (a.opening || 0) * (a.openingRate || rateOf(a.currency)) };
  const list = [
    ...S.tx.filter(t => t.date <= asOf),
    ...(S.cardPayments || []).filter(p => p.date <= asOf).map(p => ({
      type: 'transfer', date: p.date, created: p.created || 0, accountId: p.fromAccountId,
      toAccountId: p.cardId, amount: p.amount, toAmount: p.toAmount ?? p.amount, rate: p.rate
    })),
    ...(S.planPayments || []).filter(p => p.date <= asOf).map(p => ({ ...p, planPaymentId: undefined }))
  ].sort((x, y) => x.date.localeCompare(y.date) || (x.created || 0) - (y.created || 0));
  for (const t of list) {
    let moved = null;
    for (const [id, v] of effects(t)) {
      const x = h[id];
      if (v < 0) {
        if (!x) continue;
        const out = x.qty > 0 ? x.cost * Math.min(1, -v / x.qty) : 0;
        x.qty += v; x.cost -= out; moved = { cost: out, cur: accById(id).currency };
        if (x.qty <= 1e-9) x.cost = x.qty * rateOf(accById(id).currency);
      } else if (x) {
        const cur = accById(id).currency, src = t.type === 'transfer' ? accById(t.accountId) : null;
        let add;
        if (src && src.currency === 'TRY') add = t.amount;
        else if (src && src.currency === cur && moved) add = moved.cost;
        else add = v * (t.rate || rateOf(cur));
        x.qty += v; x.cost += add;
      }
    }
  }
  return h;
}

function cardInfo(a, now = today()) {
  const bal = balances(now)[a.id];
  const future = S.tx.filter(t => t.date > now && t.accountId === a.id && t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const d = parseD(now);
  let cut = dayIn(d.getFullYear(), d.getMonth(), a.cutDay || 1);
  if (cut > now) cut = dayIn(d.getFullYear(), d.getMonth() - 1, a.cutDay || 1);
  const cycleInfo = cycleCut => {
    const c = parseD(cycleCut);
    let due = dayIn(c.getFullYear(), c.getMonth(), a.dueDay || 10);
    if (due <= cycleCut) due = dayIn(c.getFullYear(), c.getMonth() + 1, a.dueDay || 10);
    const asOf = cycleCut > now ? now : cycleCut;
    let statementBalance = balances(asOf)[a.id];
    // Kart harcamasının işlem tarihi bakiyeyi, ekstre tarihi ise hesap kesim dönemini belirler.
    for (const t of S.tx) if (!t.cardPaymentId && t.type === 'expense' && t.accountId === a.id && t.date <= asOf) {
      const statementDate = t.statementDate || t.date;
      if (t.date <= cycleCut && statementDate > cycleCut) statementBalance += t.amount;
      else if (t.date > cycleCut && statementDate <= cycleCut) statementBalance -= t.amount;
    }
    const stmt = Math.max(0, -statementBalance);
    let paid = 0;
    for (const p of (S.cardPayments || [])) if (p.cardId === a.id && p.date > cycleCut && p.date <= now) paid += p.toAmount ?? p.amount;
    for (const t of S.tx) if (!t.cardPaymentId && t.date > cycleCut && t.date <= now) {
      for (const [id, v] of effects(t)) if (id === a.id && v > 0) paid += v;
    }
    for (const p of (S.planPayments || [])) if (p.toAccountId === a.id && p.date > cycleCut && p.date <= now) paid += p.toAmount ?? p.amount;
    return { cut: cycleCut, due, stmt: rq(stmt, a.currency), remaining: rq(Math.max(0, stmt - paid), a.currency) };
  };
  let cycle = cycleInfo(cut);
  // Ekstre tamamen ödendiyse, bir sonraki hesap kesim/son ödeme dönemine geç.
  if (cycle.remaining <= 0) {
    const c = parseD(cut);
    cycle = cycleInfo(dayIn(c.getFullYear(), c.getMonth() + 1, a.cutDay || 1));
  }
  return { debt: rq(Math.max(0, -bal), a.currency), available: a.limit ? rq(a.limit + bal - future, a.currency) : null, future: rq(future, a.currency), ...cycle };
}

/* Planlı / tekrarlı ödemeler */
function occurrence(p, k) {
  if (p.count && k >= p.count) return null;
  const n = k * (p.every || 1);
  let d;
  if (p.freq === 'once') d = k === 0 ? p.start : null;
  else if (p.freq === 'daily') d = addDays(p.start, n);
  else if (p.freq === 'weekly') d = addDays(p.start, 7 * n);
  else if (p.freq === 'monthly') d = p.monthEnd ? dayIn(parseD(p.start).getFullYear(), parseD(p.start).getMonth() + n, 31) : addMonths(p.start, n);
  else d = addMonths(p.start, 12 * n);
  return d && (!p.end || d <= p.end) ? d : null;
}
const nextDate = p => occurrence(p, p.done || 0);
function planTx(p, date, rates) {
  const t = { id: uid(), created: Date.now(), type: p.type, date, amount: p.amount, accountId: p.accountId, categoryId: p.categoryId || '', note: p.note || p.name, planId: p.id };
  if (p.type === 'transfer') { t.toAccountId = p.toAccountId; t.toAmount = p.toAmount ?? p.amount; }
  deriveRate(t, rates);
  return t;
}
function deriveRate(t) {
  const a = accById(t.accountId), b = t.type === 'transfer' ? accById(t.toAccountId) : null;
  if (!a) return t;
  if (b) {
    if (a.currency === 'TRY' && b.currency !== 'TRY' && t.toAmount) t.rate = t.amount / t.toAmount;
    else if (b.currency === 'TRY' && a.currency !== 'TRY' && t.amount) t.rate = t.toAmount / t.amount;
    else if (b.currency !== 'TRY') t.rate = t.rate || rateOf(b.currency);
  } else if (a.currency !== 'TRY') t.rate = t.rate || rateOf(a.currency);
  return t;
}
function runAuto(now = today()) {
  let n = 0;
  for (const p of S.plans) {
    if (!p.auto) continue;
    let d, guard = 0;
    while ((d = nextDate(p)) && d <= now && guard++ < 1000) {
      const t = planTx(p, d), payment = { ...t, id: uid(), planPaymentId: uid() };
      t.planPaymentId = payment.planPaymentId;
      S.tx.push(t); (S.planPayments || (S.planPayments = [])).push(payment);
      p.done = (p.done || 0) + 1; n++;
    }
  }
  return n;
}

/* Listede görünmediği halde bakiyeyi etkileyen ödeme kayıtları */
function orphans() {
  return [
    ...(S.planPayments || []).filter(p => !S.tx.some(t => t.planPaymentId === p.planPaymentId)).map(p => ({ key: 'p:' + p.planPaymentId, date: p.date, amount: p.amount, accountId: p.accountId, title: p.note || 'Planlı ödeme' })),
    ...(S.cardPayments || []).filter(p => !S.tx.some(t => t.cardPaymentId === p.id)).map(p => ({ key: 'c:' + p.id, date: p.date, amount: p.amount, accountId: p.fromAccountId, title: 'Kredi kartı ödemesi' }))
  ];
}
const debtRemaining = d => rq(d.amount - (d.payments || []).reduce((s, p) => s + p.amount, 0), d.currency);

function upcoming(now = today(), horizon = 30) {
  const limit = addDays(now, horizon), out = [];
  for (const p of S.plans) {
    const d = nextDate(p), a = accById(p.accountId);
    if (d && d <= limit) out.push({ kind: 'plan', id: p.id, date: d, title: p.name, amount: p.amount, cur: a ? a.currency : 'TRY', type: p.type });
  }
  for (const t of S.tx) if (t.inst && t.date > now && t.date <= limit && t.type === 'expense') {
    const a = accById(t.accountId) || { currency: 'TRY' }, c = catById(t.categoryId);
    out.push({ kind: 'installment', id: t.id, date: t.date, title: t.note || (c ? c.name : 'Taksitli alışveriş'), amount: t.amount, cur: a.currency, type: t.type, installment: t.inst });
  }
  for (const a of S.accounts) if (a.type === 'card' && !a.archived) {
    const c = cardInfo(a, now);
    if (c.remaining > 0 && c.due <= limit) out.push({ kind: 'card', id: a.id, date: c.due, title: a.name + ' ekstre ödemesi', amount: c.remaining, cur: a.currency, type: 'expense' });
  }
  for (const d of S.debts) if (d.due && debtRemaining(d) > 0 && d.due <= limit)
    out.push({ kind: 'debt', id: d.id, date: d.due, title: (d.kind === 'borc' ? 'Borç: ' : 'Alacak: ') + d.person, amount: debtRemaining(d), cur: d.currency, type: d.kind === 'borc' ? 'expense' : 'income' });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function summary(now = today()) {
  const b = balances(now), missing = new Set();
  let assets = 0, cards = 0, owe = 0, owed = 0;
  const conv = (v, c) => { if (v && !rateOf(c)) missing.add(c); return v * rateOf(c); };
  for (const a of S.accounts) { const v = conv(b[a.id], a.currency); if (a.type === 'card') cards += v; else assets += v; }
  for (const d of S.debts) { const v = conv(debtRemaining(d), d.currency); if (d.kind === 'borc') owe += v; else owed += v; }
  return { balances: b, assets, cards, owe, owed, net: assets + cards + owed - owe, missing: [...missing] };
}

const inRange = (t, from, to) => (!from || t.date >= from) && (!to || t.date <= to);
function txValueTRY(t) { const a = accById(t.accountId); return toTRY(t.amount, a ? a.currency : 'TRY', t.rate); }
function report(type, from, to, accountId) {
  const by = {}; let total = 0;
  for (const t of S.tx) {
    if (t.type !== type || !inRange(t, from, to) || (accountId && t.accountId !== accountId)) continue;
    const v = txValueTRY(t); by[t.categoryId || ''] = (by[t.categoryId || ''] || 0) + v; total += v;
  }
  return { total, rows: Object.entries(by).map(([id, v]) => ({ id, v })).sort((a, b) => b.v - a.v) };
}

if (typeof module !== 'undefined') module.exports = { orphans, parseNum, defaultState, balances, costBasis, cardInfo, occurrence, nextDate, runAuto, upcoming, summary, report, addMonths, debtRemaining, deriveRate, setState: s => { S = s; }, getState: () => S };
