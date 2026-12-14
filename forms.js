/* Bütçem – formlar ve eylemler */
function amountOf(el, name, c) { const n = parseNum(el.value); if (!(n > 0)) { toast(name + ' için geçerli bir tutar gir'); el.focus(); return null; } return rq(n, c || 'TRY'); }

function txForm(init = {}, ctx = {}) {
  const eligible = a => !a.archived && (ctx.allowInvestment || a.currency === 'TRY' || a.id === init.accountId || a.id === init.toAccountId);
  if (!S.accounts.some(eligible)) return toast('Önce bir hesap ekle');
  const first = (S.accounts.find(a => eligible(a)) || {}).id;
  const selected = S.accounts.find(a => a.id === ui.acc && eligible(a));
  const t = Object.assign({ type: 'expense', date: today(), accountId: selected ? selected.id : first, categoryId: '', note: '' }, init);
  if (t.type.startsWith('debt')) return linkedTx(t);
  const isNew = !t.id;
  const noteSuggestions = [...new Set([...S.tx].sort((a, b) => (b.created || 0) - (a.created || 0)).map(x => String(x.note || '').trim()).filter(Boolean))].slice(0, 40);
  sheet(isNew ? 'Yeni işlem' : 'İşlemi düzenle', `
    <div class="tx-entry">
      <div class="seg tx-type" id="ftype">${['expense', 'income', 'transfer'].map(k => `<button type="button" data-k="${k}">${k === 'transfer' ? 'Transfer' : TYPE_NAME[k]}</button>`).join('')}</div>
      <div class="tx-amount-area"><label>Tutar <span id="c1"></span></label><input class="money tx-amount" id="amt" inputmode="none" readonly aria-label="İşlem tutarı" placeholder="0,00" value="${t.amount ? String(t.amount).replace('.', ',') : ''}"></div>
      <div class="tx-keypad" id="txkeypad" aria-label="Sayısal tuş takımı">
        ${['1','2','3','4','5','6','7','8','9',',','0','⌫'].map(k => `<button type="button" data-key="${k}" aria-label="${k === ',' ? 'Ondalık ayırıcı' : k === '⌫' ? 'Son rakamı sil' : k}">${k}</button>`).join('')}
      </div>
      <div class="tx-details-grid">
        <div id="wcat">${field('Kategori', '<select id="cat"></select>')}</div>
        <div id="wdate">${field('Tarih', `<input type="date" id="date" value="${t.date}">`)}</div>
        <div id="wstatement">${field('Ekstreye yansıma tarihi', `<input type="date" id="statementDate" value="${t.statementDate || t.date}">`)}</div>
        <div>${field('Hesap', `<select id="acc">${accOpts(t.accountId, a => ctx.allowInvestment || a.currency === 'TRY' || a.id === t.accountId)}</select>`)}</div>
        <div id="wto">${field('Hedef hesap', `<select id="to">${accOpts(t.toAccountId || (S.accounts.find(a => !a.archived && a.id !== t.accountId && (ctx.allowInvestment || a.currency === 'TRY')) || {}).id, a => ctx.allowInvestment || a.currency === 'TRY' || a.id === t.toAccountId)}</select>`)}</div>
      </div>
    </div>
    <div id="wtoamt"><label>Hedefe geçen miktar <span id="c2"></span></label><input id="toamt" inputmode="decimal" value="${edit(t.toAmount)}"></div>
    <div id="wrate">${field('Kur (1 birim kaç ₺)', `<input id="rate" inputmode="decimal" value="${edit(t.rate)}">`)}</div>
    ${field('Not', `<input id="note" list="note-suggestions" value="${esc(t.note)}" placeholder="İsteğe bağlı">`)}
    <datalist id="note-suggestions">${noteSuggestions.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <div id="winst">${field('Taksit sayısı', `<select id="inst">${opts([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24, 36].map(n => [String(n), n === 1 ? 'Tek çekim' : n + ' taksit']), String(t.inst?.n || 1))}</select>`)}<p class="sub">Kredi kartı harcamalarında toplam tutar girilir.</p></div>
    <button class="btn full" id="ok">Kaydet</button>${isNew ? '' : '<button class="btn sec full" id="copy">Kopyasını oluştur</button><button class="btn danger full" id="del">Sil</button>'}`, p => {
    let type = t.type;
    const sync = (typeChanged) => {
      $$('#ftype button', p).forEach(b => b.classList.toggle('on', b.dataset.k === type));
      const a = accById($('#acc', p).value), b = accById($('#to', p).value), tr = type === 'transfer';
      $('#c1', p).textContent = '(' + SYM[a.currency] + ')';
      $('#wto', p).hidden = !tr; $('#wdate', p).hidden = tr; $('#wcat', p).hidden = tr;
      $('#wstatement', p).hidden = !(type === 'expense' && a.type === 'card');
      $('#wtoamt', p).hidden = !(tr && a.currency !== b.currency);
      if (b) $('#c2', p).textContent = '(' + SYM[b.currency] + ')';
      $('#wrate', p).hidden = tr || a.currency === 'TRY';
      if (!tr && a.currency !== 'TRY' && !$('#rate', p).value) $('#rate', p).value = edit(rateOf(a.currency) || '');
      $('#winst', p).hidden = !(isNew && !ctx.planId && type === 'expense' && a.type === 'card');
      if (typeChanged && !tr) $('#cat', p).innerHTML = catOpts(type, $('#cat', p).value || t.categoryId);
    };
    let amountValue = $('#amt', p).value || '';
    const paintAmount = () => { $('#amt', p).value = amountValue; };
    $$('#txkeypad button', p).forEach(button => button.onclick = () => {
      const key = button.dataset.key;
      if (key === 'C') amountValue = '';
      else if (key === '⌫') amountValue = amountValue.slice(0, -1);
      else if (key === ',') { if (!amountValue.includes(',')) amountValue = (amountValue || '0') + ','; }
      else {
        const decimals = accById($('#acc', p).value)?.currency === 'XAU' ? 4 : 2;
        const fraction = amountValue.split(',')[1] || '';
        if (amountValue.includes(',') && fraction.length >= decimals) return;
        amountValue = (amountValue === '0' ? '' : amountValue) + key;
      }
      paintAmount();
    });
    $$('#ftype button', p).forEach(b => b.onclick = () => { type = b.dataset.k; sync(true); });
    let lastTxDate = $('#date', p).value;
    $('#date', p).onchange = () => {
      const statementDate = $('#statementDate', p).value;
      if (!statementDate || statementDate === lastTxDate) $('#statementDate', p).value = $('#date', p).value;
      lastTxDate = $('#date', p).value;
    };
    $('#acc', p).onchange = () => { $('#rate', p).value = ''; sync(); };
    $('#to', p).onchange = () => sync();
    sync(true);
    $('#ok', p).onclick = () => {
      const a = accById($('#acc', p).value), amount = amountOf($('#amt', p), 'Tutar', a.currency), date = $('#date', p).value;
      if (amount === null) return;
      if (!date) return toast('Tarih seç');
      const n = { id: t.id || uid(), created: t.created || Date.now(), type, date, amount, accountId: a.id, note: $('#note', p).value.trim(), categoryId: type === 'transfer' ? '' : $('#cat', p).value };
      if (t.planId) n.planId = t.planId;
      if (type === 'expense' && a.type === 'card') {
        const statementDate = $('#statementDate', p).value || date;
        if (statementDate !== date) n.statementDate = statementDate;
      }
      if (t.inst) n.inst = t.inst;
      if (t.cardPaymentId) n.cardPaymentId = t.cardPaymentId;
      if (t.planPaymentId) n.planPaymentId = t.planPaymentId;
      if (type === 'transfer') {
        const b = accById($('#to', p).value);
        if (b.id === a.id) return toast('Kaynak ve hedef hesap aynı olamaz');
        n.toAccountId = b.id;
        n.toAmount = a.currency === b.currency ? amount : amountOf($('#toamt', p), 'Hedef miktar', b.currency);
        if (n.toAmount === null) return;
        deriveRate(n);
      } else if (t.cardPaymentId) {
        return toast('Kredi kartı ödeme hareketinin türü transfer olarak kalmalı.');
      } else if (a.currency !== 'TRY') {
        const r = parseNum($('#rate', p).value);
        if (!(r > 0)) return toast('Kur gir');
        n.rate = r;
      }
      if (t.cardPaymentId && date > today()) return toast('Kredi kartı ödemesi ileri tarihli kaydedilemez.');
      if (t.cardPaymentId && (!accById(n.toAccountId) || accById(n.toAccountId).type !== 'card')) return toast('Kredi kartı ödeme kaydının hedefi kredi kartı olmalı.');
      if (t.cardPaymentId) {
        const payment = { id: t.cardPaymentId, cardId: n.toAccountId, fromAccountId: n.accountId, date: n.date, amount: n.amount, toAmount: n.toAmount ?? n.amount, rate: n.rate, created: n.created };
        const pi = (S.cardPayments || (S.cardPayments = [])).findIndex(x => x.id === payment.id);
        if (pi >= 0) S.cardPayments[pi] = payment; else S.cardPayments.push(payment);
      }
      const inst = $('#winst', p).hidden ? 1 : Number($('#inst', p).value);
      if (ctx.planId) {
        const pl = S.plans.find(x => x.id === ctx.planId);
        if (date > today()) return toast('Ödeme tarihi ileri olamaz');
        n.planId = pl.id; n.planPaymentId = uid();
        const payment = { ...n, id: uid(), created: n.created };
        (S.planPayments || (S.planPayments = [])).push(payment);
        S.tx.push(n); pl.done = (pl.done || 0) + 1;
      } else if (t.planPaymentId) {
        const pi = (S.planPayments || []).findIndex(x => x.planPaymentId === t.planPaymentId);
        if (pi >= 0) S.planPayments[pi] = { ...n, id: S.planPayments[pi].id, planPaymentId: t.planPaymentId };
        S.tx[S.tx.findIndex(x => x.id === t.id)] = n;
      } else if (isNew && inst > 1) {
        const group = uid(), each = rq(amount / inst, a.currency);
        for (let i = 0; i < inst; i++) S.tx.push({ ...n, id: uid(), date: addMonths(date, i), amount: i === inst - 1 ? rq(amount - each * (inst - 1), a.currency) : each, inst: { group, i: i + 1, n: inst }, ...(n.statementDate ? { statementDate: addMonths(n.statementDate, i) } : {}) });
      } else if (isNew && date > today()) {
        S.plans.push({ id: uid(), name: n.note || (catById(n.categoryId) || {}).name || TYPE_NAME[type], type, amount, accountId: a.id, toAccountId: n.toAccountId, toAmount: n.toAmount, categoryId: n.categoryId, note: n.note, freq: 'once', every: 1, start: date, end: '', count: 0, done: 0, auto: false });
        closeSheet(); return commit('İleri tarihli olduğu için Planlar’a eklendi');
      } else if (isNew) S.tx.push(n);
      else S.tx[S.tx.findIndex(x => x.id === t.id)] = n;
      closeSheet(); commit('Kaydedildi');
    };
    if (!isNew) {
      $('#copy', p).onclick = () => { const c = { ...t, date: today() }; delete c.id; delete c.created; delete c.inst; delete c.planId; delete c.cardPaymentId; delete c.planPaymentId; delete c.debtId; delete c.statementDate; txForm(c); };
      $('#del', p).onclick = () => {
        if (!confirm(t.planPaymentId ? 'Bu ödeme silinsin mi? Para hesaba geri döner; plan bu dönemi ödenmiş saymaya devam eder.' : 'Bu işlem silinsin mi?')) return;
        // Silinen ödemenin bakiye kaydı da kaldırılır; para hesaba geri döner.
        if (t.cardPaymentId) S.cardPayments = (S.cardPayments || []).filter(x => x.id !== t.cardPaymentId);
        if (t.planPaymentId) S.planPayments = (S.planPayments || []).filter(x => x.planPaymentId !== t.planPaymentId);
        if (t.inst && confirm('Bu taksitli alışverişin TÜM taksitleri silinsin mi?\n(İptal: yalnızca bu taksit)')) S.tx = S.tx.filter(x => !(x.inst && x.inst.group === t.inst.group));
        else S.tx = S.tx.filter(x => x.id !== t.id);
        closeSheet(); commit('Silindi');
      };
    }
  });
}
function linkedTx(t) {
  const a = accById(t.accountId);
  sheet(TYPE_NAME[t.type], `<div class="card pad"><b>${money(t.amount, a && a.currency)}</b><p class="sub">${fdate(t.date)} · ${esc(a && a.name)} · ${esc(t.note)}</p></div><button class="btn danger full" id="del">Sil</button>`, p => {
    $('#del', p).onclick = () => {
      const d = S.debts.find(x => x.id === t.debtId), main = d && d.txId === t.id;
      if (!confirm(main ? 'Bu, borç/alacağın ilk para hareketi. Yalnızca hesap hareketi silinsin mi? (Borç kaydı kalır)' : 'Silinsin mi? Borç/alacaktaki ödeme de geri alınır.')) return;
      if (d) { d.payments = d.payments.filter(x => x.txId !== t.id); if (main) d.txId = ''; }
      S.tx = S.tx.filter(x => x.id !== t.id); closeSheet(); commit('Silindi');
    };
  });
}

function accountForm(id) {
  const a = id ? accById(id) : { type: 'bank', currency: 'TRY', icon: '🏦', opening: 0, openingRate: 0, limit: 0, cutDay: 1, dueDay: 10 };
  const used = id && (S.tx.some(t => t.accountId === id || t.toAccountId === id) || S.plans.some(p => p.accountId === id || p.toAccountId === id) || (S.cardPayments || []).some(p => p.cardId === id || p.fromAccountId === id) || (S.planPayments || []).some(p => p.accountId === id || p.toAccountId === id));
  const days = sel => opts(Array.from({ length: 31 }, (_, i) => [String(i + 1), String(i + 1)]), String(sel));
  const card = a.type === 'card' && id ? cardInfo(a) : null;
  sheet(id ? 'Hesabı düzenle' : 'Yeni hesap', `
    ${card ? `<div class="card pad"><p class="sub">Güncel borç</p><b>${money(card.debt, a.currency)}</b><p class="sub" style="margin-top:6px">${fdate(card.cut)} ekstresi: ${money(card.stmt, a.currency)} · Kalan ${money(card.remaining, a.currency)} · Son ödeme ${fdate(card.due)}${card.future ? ' · Gelecek taksitler ' + money(card.future, a.currency) : ''}</p><button class="btn sm" id="paycard" style="margin-top:8px">Kart borcu öde</button></div>` : ''}
    ${field('Hesap adı', `<input id="name" value="${esc(a.name)}">`)}
    <div class="two"><div>${field('Tür', `<select id="type">${opts(Object.entries(ACC_TYPES), a.type)}</select>`)}</div><div>${field('Para birimi', `<select id="cur"${used ? ' disabled' : ''}>${opts(Object.entries(CUR_NAME), a.currency)}</select>`)}</div></div>
    ${field('Simge (emoji)', `<input id="icon" value="${esc(a.icon)}" maxlength="4">`)}
    <label id="oplabel">Açılış bakiyesi</label><input id="opening" inputmode="decimal" value="${edit(Math.abs(a.opening))}">
    <label class="check" id="wneg"><input type="checkbox" id="neg"${a.opening < 0 ? ' checked' : ''}> Eksi bakiye (borç)</label>
    <div id="wor">${field('Açılıştaki alış kuru (kâr-zarar için)', `<input id="orate" inputmode="decimal" value="${edit(a.openingRate || '')}">`)}</div>
    <div id="wcard">${field('Kart limiti', `<input id="limit" inputmode="decimal" value="${edit(a.limit || '')}">`)}<div class="two"><div>${field('Hesap kesim günü', `<select id="cut">${days(a.cutDay)}</select>`)}</div><div>${field('Son ödeme günü', `<select id="due">${days(a.dueDay)}</select>`)}</div></div></div>
    <label class="check"><input type="checkbox" id="arch"${a.archived ? ' checked' : ''}> Arşivle (listelerde gizle)</label>
    <button class="btn full" id="ok">Kaydet</button>${id ? '<button class="btn danger full" id="del">Hesabı sil</button>' : ''}`, p => {
    const sync = ev => {
      const card = $('#type', p).value === 'card';
      $('#wcard', p).hidden = !card; $('#wneg', p).hidden = card;
      $('#oplabel', p).textContent = card ? 'Açılıştaki kart borcu' : 'Açılış bakiyesi';
      $('#wor', p).hidden = $('#cur', p).value === 'TRY';
    };
    $('#type', p).onchange = sync; $('#cur', p).onchange = sync; sync();
    if (card) $('#paycard', p).onclick = () => payCard(id);
    $('#ok', p).onclick = () => {
      const name = $('#name', p).value.trim(), type = $('#type', p).value, cur = $('#cur', p).value;
      if (!name) return toast('Hesap adı gir');
      const op = Math.abs(parseNum($('#opening', p).value) || 0), neg = type === 'card' || $('#neg', p).checked;
      const n = { ...a, id: a.id || uid(), name, type, currency: cur, icon: $('#icon', p).value.trim() || '🏦', opening: rq(neg && op ? -op : op, cur), openingRate: cur === 'TRY' ? 0 : parseNum($('#orate', p).value) || rateOf(cur), limit: parseNum($('#limit', p).value) || 0, cutDay: Number($('#cut', p).value), dueDay: Number($('#due', p).value), archived: $('#arch', p).checked };
      if (id) S.accounts[S.accounts.findIndex(x => x.id === id)] = n; else S.accounts.push(n);
      closeSheet(); commit('Hesap kaydedildi');
    };
    if (id) $('#del', p).onclick = () => {
      if (!used) { if (!confirm('Hesap silinsin mi?')) return; return removeAccount(id, null); }
      const others = S.accounts.filter(x => x.id !== id && x.currency === a.currency);
      sheet('Hesabı sil', `<p>Bu hesapta kayıt var. Kayıtlar ne olsun?</p>${others.length ? field('Başka hesaba taşı', `<select id="target">${opts(others.map(x => [x.id, x.name]))}</select>`) + '<button class="btn full" id="mv">Taşı ve sil</button>' : ''}<button class="btn danger full" id="rm">Hesabı kayıtlarıyla birlikte sil</button><p class="sub">Silmek istemiyorsan geri dönüp “Arşivle” seçeneğini kullanabilirsin.</p>`, q => {
        if (others.length) $('#mv', q).onclick = () => removeAccount(id, $('#target', q).value);
        $('#rm', q).onclick = () => { if (confirm('Bu hesabın tüm kayıtları (diğer hesaplarla olan havaleler dahil) silinecek. Diğer bakiyeler değişebilir. Emin misin?')) removeAccount(id, null); };
      });
    };
  });
}
function removeAccount(id, target) {
  if (target) {
    const moved = accById(id);
    const into = accById(target), qty = into.opening + moved.opening;
    if (into.currency !== 'TRY' && qty > 0) into.openingRate = (into.opening * (into.openingRate || rateOf(into.currency)) + moved.opening * (moved.openingRate || rateOf(into.currency))) / qty;
    into.opening = qty;
    for (const q of (S.settings.quickEntries || [])) if (q.accountId === id) q.accountId = target;
    for (const x of [...S.tx, ...S.plans]) { if (x.accountId === id) x.accountId = target; if (x.toAccountId === id) x.toAccountId = target; }
    for (const p of (S.cardPayments || [])) { if (p.fromAccountId === id) p.fromAccountId = target; if (p.cardId === id) p.cardId = target; }
    for (const p of (S.planPayments || [])) { if (p.accountId === id) p.accountId = target; if (p.toAccountId === id) p.toAccountId = target; }
    S.cardPayments = (S.cardPayments || []).filter(p => p.fromAccountId !== p.cardId);
    S.tx = S.tx.filter(t => !(t.type === 'transfer' && t.accountId === t.toAccountId));
    S.plans = S.plans.filter(t => !(t.type === 'transfer' && t.accountId === t.toAccountId));
  } else {
    const gone = new Set(S.tx.filter(t => t.accountId === id || t.toAccountId === id).map(t => t.id));
    S.tx = S.tx.filter(t => !gone.has(t.id));
    S.cardPayments = (S.cardPayments || []).filter(p => p.cardId !== id && p.fromAccountId !== id);
    S.planPayments = (S.planPayments || []).filter(p => p.accountId !== id && p.toAccountId !== id);
    S.plans = S.plans.filter(t => t.accountId !== id && t.toAccountId !== id);
    for (const d of S.debts) d.payments.forEach(p => { if (gone.has(p.txId)) p.txId = ''; });
  }
  S.accounts = S.accounts.filter(a => a.id !== id);
  if (ui.acc === id) ui.acc = ''; if (ui.racc === id) ui.racc = '';
  closeSheet(); commit('Hesap silindi');
}

function categoryForm(id) {
  const c = id ? catById(id) : { kind: 'expense', icon: '🏷️', name: '', color: '#2f9e77' };
  sheet(id ? 'Kategoriyi düzenle' : 'Yeni kategori', `${field('Ad', `<input id="name" value="${esc(c.name)}">`)}
    ${field('Tür', `<select id="kind"${id ? ' disabled' : ''}>${opts([['expense', 'Gider'], ['income', 'Gelir']], c.kind)}</select>`)}
    <div class="two"><div>${field('Simge (emoji)', `<input id="icon" maxlength="4" value="${esc(c.icon)}">`)}</div><div>${field('Renk', `<input type="color" id="color" value="${esc(c.color)}">`)}</div></div>
    <button class="btn full" id="ok">Kaydet</button>${id ? '<button class="btn danger full" id="del">Sil</button>' : ''}`, p => {
    $('#ok', p).onclick = () => {
      const name = $('#name', p).value.trim(), kind = $('#kind', p).value;
      if (!name) return toast('Kategori adı gir');
      if (S.categories.some(x => x.id !== id && x.kind === kind && lower(x.name) === lower(name))) return toast('Bu ad zaten var');
      const n = { id: id || uid(), kind, name, icon: $('#icon', p).value.trim() || '🏷️', color: $('#color', p).value };
      if (id) S.categories[S.categories.findIndex(x => x.id === id)] = n; else S.categories.push(n);
      closeSheet(); commit('Kategori kaydedildi');
    };
    if (id) $('#del', p).onclick = () => {
      const others = S.categories.filter(x => x.id !== id && x.kind === c.kind);
      sheet('Kategoriyi sil', `${field('Eski kayıtlar hangi kategoriye geçsin?', `<select id="target">${opts([['', 'Kategorisiz'], ...others.map(x => [x.id, x.name])])}</select>`)}<button class="btn full" id="go">Sil</button>`, q => {
        $('#go', q).onclick = () => {
          const to = $('#target', q).value;
          for (const x of [...S.tx, ...S.plans]) if (x.categoryId === id) x.categoryId = to;
          S.budgets = S.budgets.filter(b => b.categoryId !== id);
          S.categories = S.categories.filter(x => x.id !== id);
          closeSheet(); commit('Kategori silindi');
        };
      });
    };
  });
}

function planForm(id) {
  if (!S.accounts.some(a => !a.archived)) return toast('Önce bir hesap ekle');
  const old = id && S.plans.find(x => x.id === id);
  const p0 = old || { name: '', type: 'expense', accountId: S.accounts.find(a => !a.archived).id, freq: 'monthly', every: 1, start: today(), end: '', count: 0, done: 0, auto: false };
  const next = old ? nextDate(old) || old.start : p0.start;
  const left = p0.count ? Math.max(0, p0.count - (p0.done || 0)) : '';
  sheet(old ? 'Planı düzenle' : 'Yeni plan', `
    ${field('Ad', `<input id="name" value="${esc(p0.name)}" placeholder="Örn. Kira">`)}
    ${field('Tür', `<select id="type">${opts([['expense', 'Gider'], ['income', 'Gelir'], ['transfer', 'Havale']], p0.type)}</select>`)}
    <label>Tutar <span id="c1"></span></label><input class="money" id="amt" inputmode="decimal" value="${edit(p0.amount)}">
    ${field('Hesap', `<select id="acc">${accOpts(p0.accountId)}</select>`)}
    <div id="wto">${field('Hedef hesap', `<select id="to">${accOpts(p0.toAccountId || (S.accounts.find(a => !a.archived && a.id !== p0.accountId) || {}).id)}</select>`)}</div>
    <div id="wtoamt">${field('Hedefe geçen miktar', `<input id="toamt" inputmode="decimal" value="${edit(p0.toAmount)}">`)}</div>
    <div id="wcat">${field('Kategori', '<select id="cat"></select>')}</div>
    <div class="two"><div>${field('Tekrar', `<select id="freq">${opts(Object.entries(FREQ), p0.freq)}</select>`)}</div><div id="wevery">${field('Kaç dönemde bir', `<input id="every" inputmode="numeric" value="${p0.every || 1}">`)}</div></div>
    <label class="check" id="monthendwrap"><input type="checkbox" id="monthend"${p0.monthEnd ? ' checked' : ''}> Ayın son günü</label>
    ${field(old ? 'Sıradaki tarih' : 'İlk tarih', `<input type="date" id="date" value="${next}">`)}
    <div class="two" id="wend"><div>${field('Bitiş (isteğe bağlı)', `<input type="date" id="end" value="${p0.end || ''}">`)}</div><div>${field('Kalan tekrar sayısı', `<input id="count" inputmode="numeric" placeholder="Sınırsız" value="${left}">`)}</div></div>
    <label class="check"><input type="checkbox" id="auto"${p0.auto ? ' checked' : ''}> Vakti gelince otomatik kaydet</label>
    <button class="btn full" id="ok">Kaydet</button>${old ? `${nextDate(old) ? '<button class="btn sec full" id="skip">Sıradakini atla</button>' : ''}<button class="btn danger full" id="del">Planı sil</button>` : ''}`, p => {
    const sync = () => {
      const type = $('#type', p).value, a = accById($('#acc', p).value), b = accById($('#to', p).value), tr = type === 'transfer', once = $('#freq', p).value === 'once';
      $('#c1', p).textContent = '(' + SYM[a.currency] + ')';
      $('#wto', p).hidden = !tr; $('#wcat', p).hidden = tr; $('#wtoamt', p).hidden = !(tr && a.currency !== b.currency);
      $('#wevery', p).hidden = once; $('#wend', p).hidden = once;
      $('#monthendwrap', p).hidden = $('#freq', p).value !== 'monthly';
      if (!tr) $('#cat', p).innerHTML = catOpts(type, $('#cat', p).value || p0.categoryId);
    };
    ['#type', '#acc', '#to', '#freq'].forEach(s => $(s, p).onchange = sync); sync();
    $('#ok', p).onclick = () => {
      const a = accById($('#acc', p).value), type = $('#type', p).value, amount = amountOf($('#amt', p), 'Tutar', a.currency);
      if (amount === null) return;
      const date = $('#date', p).value, name = $('#name', p).value.trim(), freq = $('#freq', p).value;
      if (!name) return toast('Plan adı gir');
      if (!date) return toast('Tarih seç');
      const n = { id: id || uid(), name, type, amount, accountId: a.id, categoryId: type === 'transfer' ? '' : $('#cat', p).value, note: p0.note || '', freq, every: Math.max(1, parseInt($('#every', p).value) || 1), monthEnd: freq === 'monthly' && $('#monthend', p).checked, end: freq === 'once' ? '' : $('#end', p).value, auto: $('#auto', p).checked };
      if (type === 'transfer') {
        const b = accById($('#to', p).value);
        if (a.id === b.id) return toast('Hesaplar aynı olamaz');
        n.toAccountId = b.id; n.toAmount = a.currency === b.currency ? amount : amountOf($('#toamt', p), 'Hedef miktar', b.currency);
        if (n.toAmount === null) return;
      }
      const cnt = freq === 'once' ? 0 : parseInt($('#count', p).value) || 0;
      /* Tarih ve sıklık değişmediyse ayın günü korunur */
      if (old && date === next && freq === old.freq && n.every === old.every) { n.start = old.start; n.done = old.done || 0; n.count = cnt ? n.done + cnt : 0; }
      else { n.start = date; n.done = 0; n.count = cnt; }
      if (old) S.plans[S.plans.findIndex(x => x.id === id)] = n; else S.plans.push(n);
      const made = runAuto(); closeSheet(); commit(made ? made + ' işlem otomatik kaydedildi' : 'Plan kaydedildi');
    };
    if (old) {
      if (nextDate(old)) $('#skip', p).onclick = () => { old.done = (old.done || 0) + 1; closeSheet(); commit('Atlandı'); };
      $('#del', p).onclick = () => { if (confirm('Plan silinsin mi? (Daha önce kaydedilen işlemler kalır)')) { S.plans = S.plans.filter(x => x.id !== id); closeSheet(); commit('Plan silindi'); } };
    }
  });
}

function debtForm(id) {
  const d = id ? S.debts.find(x => x.id === id) : { kind: 'alacak', person: '', currency: 'TRY', date: today(), due: '', note: '' };
  const accList = (cur, sel) => '<option value="">Hesabı etkileme</option>' + accOpts(sel, a => a.currency === cur);
  sheet(id ? 'Kaydı düzenle' : 'Yeni borç / alacak', `
    ${field('Tür', `<select id="kind"${id ? ' disabled' : ''}>${opts([['alacak', 'Alacak (ben verdim)'], ['borc', 'Borç (ben aldım)']], d.kind)}</select>`)}
    ${field('Kişi / kurum', `<input id="person" value="${esc(d.person)}">`)}
    <div class="two"><div>${field('Miktar', `<input id="amt" inputmode="decimal" value="${edit(d.amount)}">`)}</div><div>${field('Birim', `<select id="cur"${id ? ' disabled' : ''}>${opts(Object.entries(CUR_NAME), d.currency)}</select>`)}</div></div>
    <div class="two"><div>${field('Tarih', `<input type="date" id="date" value="${d.date}">`)}</div><div>${field('Vade (isteğe bağlı)', `<input type="date" id="due" value="${d.due || ''}">`)}</div></div>
    ${id ? '' : field('Para hangi hesaptan çıktı / hesaba girdi?', '<select id="acc"></select>')}
    ${field('Not', `<input id="note" value="${esc(d.note)}">`)}<button class="btn full" id="ok">Kaydet</button>`, p => {
    if (!id) { const sync = () => $('#acc', p).innerHTML = accList($('#cur', p).value); $('#cur', p).onchange = sync; sync(); }
    $('#ok', p).onclick = () => {
      const person = $('#person', p).value.trim(), cur = $('#cur', p).value, amount = amountOf($('#amt', p), 'Miktar', cur), date = $('#date', p).value;
      if (!person) return toast('Kişi adı gir');
      if (amount === null) return;
      if (!date) return toast('Tarih seç');
      if ((d.payments || []).reduce((s, x) => s + x.amount, 0) > amount + 0.0001) return toast('Tutar, yapılan ödemelerden küçük olamaz');
      const n = { ...d, id: id || uid(), kind: $('#kind', p).value, person, currency: cur, amount, date, due: $('#due', p).value, note: $('#note', p).value.trim(), payments: d.payments || [] };
      const acc = id ? '' : $('#acc', p).value;
      if (acc) {
        const t = deriveRate({ id: uid(), created: Date.now(), type: n.kind === 'borc' ? 'debtin' : 'debtout', date, amount, accountId: acc, note: person, debtId: n.id });
        S.tx.push(t); n.txId = t.id;
      }
      if (id) {
        const t = S.tx.find(x => x.id === n.txId); if (t) { t.amount = amount; t.date = date; t.note = person; }
        S.debts[S.debts.findIndex(x => x.id === id)] = n;
      } else S.debts.push(n);
      closeSheet(); commit('Kaydedildi');
    };
  });
}
function debtView(id) {
  const d = S.debts.find(x => x.id === id), r = debtRemaining(d), verb = d.kind === 'borc' ? 'Ödeme yap' : 'Tahsilat gir';
  sheet(d.person, `<div class="card pad"><p class="sub">${d.kind === 'borc' ? 'Kalan borcum' : 'Kalan alacağım'}</p><b style="font-size:24px">${money(Math.max(0, r), d.currency)}</b><p class="sub">Toplam ${money(d.amount, d.currency)} · ${fdate(d.date)}${d.due ? ' · Vade ' + fdate(d.due) : ''}${d.note ? ' · ' + esc(d.note) : ''}</p></div>
    ${d.payments.length ? `<h2>Ödeme geçmişi</h2><div class="card">${d.payments.map(x => `<button class="row" data-pay="${esc(x.id)}"><span class="grow"><b>${fdate(x.date)}</b><span class="sub">Silmek için dokun</span></span><span class="amt">${money(x.amount, d.currency)}</span></button>`).join('')}</div>` : ''}
    ${r > 0 ? `<button class="btn full" id="pay">${verb}</button>` : ''}<button class="btn sec full" id="ed">Düzenle</button><button class="btn danger full" id="del">Sil</button>`, p => {
    if (r > 0) $('#pay', p).onclick = () => debtPay(id);
    $('#ed', p).onclick = () => debtForm(id);
    $$('[data-pay]', p).forEach(b => b.onclick = () => {
      if (!confirm('Bu ödeme silinsin mi?')) return;
      const x = d.payments.find(y => y.id === b.dataset.pay);
      S.tx = S.tx.filter(t => !x.txId || t.id !== x.txId); d.payments = d.payments.filter(y => y !== x); commit('Silindi'); debtView(id);
    });
    $('#del', p).onclick = () => {
      if (!confirm('Kayıt ve ona bağlı hesap hareketleri silinsin mi?')) return;
      S.tx = S.tx.filter(t => t.debtId !== id); S.debts = S.debts.filter(x => x.id !== id); closeSheet(); commit('Silindi');
    };
  });
}
function debtPay(id) {
  const d = S.debts.find(x => x.id === id);
  sheet(d.kind === 'borc' ? 'Borç öde' : 'Tahsilat', `<label>Miktar (${SYM[d.currency]})</label><input class="money" id="amt" inputmode="decimal" value="${edit(debtRemaining(d))}">
    ${field('Hesap', `<select id="acc"><option value="">Hesabı etkileme</option>${accOpts('', a => a.currency === d.currency)}</select>`)}
    ${field('Tarih', `<input type="date" id="date" value="${today()}" max="${today()}">`)}<button class="btn full" id="ok">Kaydet</button>`, p => {
    const def = S.accounts.find(a => !a.archived && a.currency === d.currency && a.type !== 'card'); if (def) $('#acc', p).value = def.id;
    $('#ok', p).onclick = () => {
      const amount = amountOf($('#amt', p), 'Miktar', d.currency), date = $('#date', p).value, acc = $('#acc', p).value;
      if (amount === null) return;
      if (!date || date > today()) return toast('Bugün veya geçmiş bir tarih seç');
      if (amount > debtRemaining(d) + 0.0001) return toast('Kalandan fazla olamaz');
      const pay = { id: uid(), date, amount, txId: '' };
      if (acc) { const t = deriveRate({ id: uid(), created: Date.now(), type: d.kind === 'borc' ? 'debtout' : 'debtin', date, amount, accountId: acc, note: d.person, debtId: id }); S.tx.push(t); pay.txId = t.id; }
      d.payments.push(pay); closeSheet(); commit('Kaydedildi');
    };
  });
}

function budgetForm(id) {
  const b = id ? S.budgets.find(x => x.id === id) : { categoryId: '*' };
  const list = [['*', '🎯 Toplam gider'], ...S.categories.filter(c => c.kind === 'expense').map(c => [c.id, c.icon + ' ' + c.name])].filter(([v]) => v === b.categoryId || !S.budgets.some(x => x.categoryId === v));
  sheet(id ? 'Bütçeyi düzenle' : 'Yeni bütçe', `${field('Kategori', `<select id="cat">${opts(list, b.categoryId)}</select>`)}${field('Aylık sınır (₺)', `<input class="money" id="amt" inputmode="decimal" value="${edit(b.amount)}">`)}<button class="btn full" id="ok">Kaydet</button>${id ? '<button class="btn danger full" id="del">Sil</button>' : ''}`, p => {
    $('#ok', p).onclick = () => {
      const amount = amountOf($('#amt', p), 'Sınır'); if (amount === null) return;
      const n = { id: id || uid(), categoryId: $('#cat', p).value, amount };
      if (id) S.budgets[S.budgets.findIndex(x => x.id === id)] = n; else S.budgets.push(n);
      closeSheet(); commit('Bütçe kaydedildi');
    };
    if (id) $('#del', p).onclick = () => { S.budgets = S.budgets.filter(x => x.id !== id); closeSheet(); commit('Silindi'); };
  });
}
function quickEntryManage() {
  const list = S.settings.quickEntries || [];
  sheet('Hızlı girişler', `${list.length ? `<div class="card">${list.map(q => `<div class="row"><span class="grow"><b>${esc(q.name)}</b><span class="sub">${TYPE_NAME[q.type]} · ${money(q.amount, (accById(q.accountId) || {}).currency || 'TRY')}</span></span><button class="link" data-act="quickedit" data-id="${esc(q.id)}">Düzenle</button></div>`).join('')}</div>` : '<p class="sub">Henüz hızlı giriş oluşturmadın.</p>'}<button class="btn full" data-act="quicknew">Yeni hızlı giriş</button>`, p => {});
}
function quickEntryForm(id) {
  if (!S.settings.quickEntries) S.settings.quickEntries = [];
  const old = id ? S.settings.quickEntries.find(x => x.id === id) : null;
  const q = old || { name: '', type: 'expense', amount: '', accountId: (S.accounts.find(a => !a.archived && a.currency === 'TRY') || S.accounts.find(a => !a.archived) || {}).id, categoryId: '', note: '' };
  sheet(old ? 'Hızlı girişi düzenle' : 'Yeni hızlı giriş', `
    ${field('Kısayol adı', `<input id="qname" value="${esc(q.name)}" placeholder="Örn. Öğle yemeği">`)}
    ${field('İşlem türü', `<select id="qtype">${opts([['expense','Gider'],['income','Gelir']], q.type)}</select>`)}
    <div class="two"><div>${field('Tutar', `<input id="qamount" inputmode="decimal" value="${edit(q.amount)}">`)}</div><div>${field('Hesap', `<select id="qacc">${accOpts(q.accountId, a => a.currency === 'TRY' || a.id === q.accountId)}</select>`)}</div></div>
    ${field('Kategori', '<select id="qcat"></select>')}
    ${field('Not (isteğe bağlı)', `<input id="qnote" value="${esc(q.note || '')}">`)}
    <button class="btn full" id="qsave">Kaydet</button>${old ? '<button class="btn danger full" id="qdelete">Sil</button>' : ''}`, p => {
      const sync = () => { const type = $('#qtype', p).value; $('#qcat', p).innerHTML = catOpts(type, q.categoryId); };
      $('#qtype', p).onchange = sync; sync();
      $('#qsave', p).onclick = () => {
        const name = $('#qname', p).value.trim(), accountId = $('#qacc', p).value, account = accById(accountId), amount = amountOf($('#qamount', p), 'Tutar', account.currency);
        if (!name) return toast('Kısayol adı gir');
        if (amount === null) return;
        const item = { id: old ? old.id : uid(), name, type: $('#qtype', p).value, amount, accountId, categoryId: $('#qcat', p).value, note: $('#qnote', p).value.trim() };
        if (old) S.settings.quickEntries[S.settings.quickEntries.findIndex(x => x.id === id)] = item; else S.settings.quickEntries.push(item);
        closeSheet(); commit('Hızlı giriş kaydedildi'); quickEntryManage();
      };
      if (old) $('#qdelete', p).onclick = () => { S.settings.quickEntries = S.settings.quickEntries.filter(x => x.id !== id); closeSheet(); commit('Hızlı giriş silindi'); quickEntryManage(); };
    });
}
function quickEntryAdd(id) {
  const q = (S.settings.quickEntries || []).find(x => x.id === id);
  if (!q) return;
  const a = accById(q.accountId);
  if (!a || a.archived) return toast('Bu hızlı girişin hesabı kullanılamıyor; düzenle.');
  const rate = rateOf(a.currency);
  if (a.currency !== 'TRY' && !rate) return ratesForm();
  const t = { id: uid(), created: Date.now(), type: q.type, date: today(), amount: rq(q.amount, a.currency), accountId: a.id, categoryId: q.categoryId || '', note: q.note || q.name };
  if (a.currency !== 'TRY') t.rate = rate;
  S.tx.push(t); commit(q.name + ' kaydedildi');
}
function ratesForm() {
  const r = S.settings.rates;
  sheet('Kurlar ve altın', `<p class="sub">1 birimin ₺ karşılığını yaz.${S.settings.ratesDate ? ' Son güncelleme: ' + fdate(S.settings.ratesDate) : ''}</p>${['USD', 'EUR', 'XAU'].map(c => field(c === 'XAU' ? 'Gram altın (24 ayar)' : CUR_NAME[c], `<input id="r${c}" inputmode="decimal" value="${edit(r[c] || '')}">`)).join('')}<button class="btn full" id="ok">Kaydet</button>`, p => {
    $('#ok', p).onclick = () => {
      for (const c of ['USD', 'EUR', 'XAU']) { const v = parseNum($('#r' + c, p).value); r[c] = v > 0 ? v : 0; }
      S.settings.ratesDate = today(); closeSheet(); commit('Kurlar güncellendi');
    };
  });
}
function payCard(id) {
  const a = accById(id), c = cardInfo(a);
  const from = S.accounts.find(x => !x.archived && x.type === 'bank' && x.currency === a.currency) || S.accounts.find(x => !x.archived && x.id !== id);
  if (!from) return toast('Ödeme yapılacak bir hesap ekle');
  txForm({ type: 'transfer', accountId: from.id, toAccountId: id, amount: c.remaining || c.debt || undefined, toAmount: c.remaining || c.debt || undefined, note: a.name + ' ödemesi', cardPaymentId: uid() });
}

function orphanSheet() {
  const l = orphans();
  sheet('Gizli ödeme kayıtları', l.length ? `<p class="sub">Bu ödemeler işlem listesinde yok ama bakiyeni düşürüyor. Gerçekten yaptığın ödemeyse listeye ekle (bakiye değişmez); yanlış olanı kaldır (tutar geri döner).</p><div class="card">${l.map(o => { const a = accById(o.accountId) || { name: '?', currency: 'TRY' }; return `<div class="row"><span class="grow"><b>${esc(o.title)}</b><span class="sub">${fdate(o.date)} · ${esc(a.name)} · ${money(o.amount, a.currency)}</span></span><span><button class="link" data-add="${esc(o.key)}">Listeye ekle</button> <button class="link" data-k="${esc(o.key)}">Kaldır</button></span></div>`; }).join('')}</div>` : empty('Gizli kayıt kalmadı.'), p => {
    $$('[data-add]', p).forEach(b => b.onclick = () => {
      const [kind, id] = b.dataset.add.split(':');
      if (kind === 'p') { const x = S.planPayments.find(y => y.planPaymentId === id); S.tx.push({ ...x, id: uid() }); }
      else {
        const x = S.cardPayments.find(y => y.id === id), card = accById(x.cardId) || { name: 'Kart' };
        S.tx.push({ id: uid(), created: x.created || Date.now(), type: 'transfer', date: x.date, amount: x.amount, toAmount: x.toAmount ?? x.amount, accountId: x.fromAccountId, toAccountId: x.cardId, categoryId: '', note: card.name + ' ödemesi', rate: x.rate, cardPaymentId: x.id });
      }
      commit('Listeye eklendi'); orphanSheet();
    });
    $$('[data-k]', p).forEach(b => b.onclick = () => {
      if (!confirm('Kayıt kaldırılsın mı? Tutar hesaba geri döner.')) return;
      const [kind, id] = b.dataset.k.split(':');
      if (kind === 'p') S.planPayments = S.planPayments.filter(x => x.planPaymentId !== id);
      else S.cardPayments = S.cardPayments.filter(x => x.id !== id);
      commit('Kaldırıldı'); orphanSheet();
    });
  });
}

const actions = {
  orphans: () => orphanSheet(),
  tab: d => { ui.tab = d.v; ui.sub = null; render(); scrollTo(0, 0); },
  go: d => { ui.sub = d.v; render(); scrollTo(0, 0); },
  back: () => { ui.sub = null; render(); },
  close: closeSheet,
  newtx: () => txForm(),
  tx: d => txForm({ ...S.tx.find(t => t.id === d.id) }),
  accountdetail: d => { ui.accountId = d.id; ui.sub = 'accountdetail'; render(); scrollTo(0, 0); },
  budgetdetail: d => { ui.budgetId = d.id; ui.sub = 'budgetdetail'; render(); scrollTo(0, 0); },
  assetmove: () => txForm({ type: 'transfer' }, { allowInvestment: true }),
  account: d => accountForm(d.id), category: d => categoryForm(d.id), plan: d => planForm(d.id), debt: d => debtForm(d.id), debtview: d => debtView(d.id), budget: d => budgetForm(d.id), rates: ratesForm,
  quickmanage: quickEntryManage, quicknew: () => quickEntryForm(), quickedit: d => quickEntryForm(d.id), quickadd: d => quickEntryAdd(d.id),
  homeedit: () => { ui.homeEdit = !ui.homeEdit; render(); },
  homesearch: () => { ui.tab = 'txs'; ui.sub = null; ui.q = ''; render(); const input = $('#q'); if (input) input.focus(); },
  homenotifications: () => openHomeNotifications(),
  homemove: d => {
    const keys = ['accounts', 'upcoming', 'budget', 'quick'], saved = Array.isArray(S.settings.homeOrder) ? S.settings.homeOrder.filter(k => keys.includes(k)) : [];
    const order = [...saved, ...keys.filter(k => !saved.includes(k))], i = order.indexOf(d.key), j = i + Number(d.d);
    if (i < 0 || j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]]; S.settings.homeOrder = order; commit('Özet sırası kaydedildi');
  },
  hide: () => { S.settings.hide = !S.settings.hide; commit(); },
  month: d => { ui.month = addMonths(ui.month + '-01', Number(d.d)).slice(0, 7); render(); },
  txmode: d => { ui.txmode = d.v; if (d.v === 'custom' && !ui.txfrom) { ui.txfrom = ui.month + '-01'; ui.txto = today(); } ui.limit = 200; render(); },
  planmonth: d => { ui.planMonth = addMonths(ui.planMonth + '-01', Number(d.d)).slice(0, 7); ui.planDay = ui.planMonth + '-01'; render(); },
  plantoday: () => { ui.planMonth = today().slice(0, 7); ui.planDay = today(); render(); },
  plandate: d => { ui.planDay = d.v; render(); },
  txyear: d => { ui.month = addMonths(ui.month + '-01', 12 * Number(d.d)).slice(0, 7); render(); },
  year: d => { ui.month = addMonths(ui.month + '-01', 12 * Number(d.d)).slice(0, 7); render(); },
  rmode: d => { ui.rmode = d.v; if (d.v === 'custom' && !ui.rfrom) { ui.rfrom = today().slice(0, 8) + '01'; ui.rto = today(); } render(); },
  rtype: d => { ui.rtype = d.v; render(); },
  ttype: d => { ui.ttype = d.v; ui.limit = 200; render(); },
  more: () => { ui.limit += 300; $('#txlist').innerHTML = txList(); },
  catdetail: d => { const [f, t] = range(); const l = sortTx(S.tx.filter(x => x.type === ui.rtype && (x.categoryId || '') === d.id && inRange(x, f, t) && (!ui.racc || x.accountId === ui.racc))); sheet((catById(d.id) || { name: 'Kategorisiz' }).name, `<div class="card">${l.slice(0, 500).map(x => txRow(x).replace('<span class="sub">', `<span class="sub">${fdate(x.date)} · `)).join('')}</div>`); },
  pay: d => {
    if (d.kind === 'card') return payCard(d.id);
    if (d.kind === 'debt') return debtPay(d.id);
    const p = S.plans.find(x => x.id === d.id), t = planTx(p, today());
    delete t.id; delete t.created;
    if (accById(p.accountId) && accById(p.accountId).currency !== 'TRY' && p.type !== 'transfer') t.rate = rateOf(accById(p.accountId).currency);
    txForm(t, { planId: p.id });
  }
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) { const f = actions[el.dataset.act]; if (f) f(el.dataset); }
  else if (e.target.id === 'sheet') closeSheet();
});
document.addEventListener('input', e => { const { id, value } = e.target; if (id === 'q' || id === 'min' || id === 'max') { ui[id] = value; ui.limit = 200; $('#txlist').innerHTML = txList(); } });
document.addEventListener('change', e => {
  const { id, value } = e.target;
  if (id === 'facc') { ui.acc = value; $('#txlist').innerHTML = txList(); }
  else if (id === 'racc') { ui.racc = value; render(); }
  else if (id === 'rfrom' || id === 'rto') { ui[id] = value; render(); }
  else if (id === 'txfrom' || id === 'txto') { ui[id] = value; ui.limit = 200; $('#txlist').innerHTML = txList(); }
  else if (id === 'theme') { S.settings.theme = value; applyTheme(); commit(); }
  else if (id === 'remind') { S.settings.remindDays = Number(value); commit(); }
});

/* Sayısal alanlarda Türkçe binlik ve ondalık ayırıcı */
document.addEventListener('focusout', e => {
  const el = e.target;
  if (!el.matches('input[inputmode="decimal"]') || !el.value.trim()) return;
  const n = parseNum(el.value);
  if (Number.isFinite(n)) el.value = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 4 }).format(n);
}, true);
