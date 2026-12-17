/* global Calc */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const eur = (v, d = 0) => v == null || isNaN(v) ? '–' : v.toLocaleString('sl-SI', { style: 'currency', currency: 'EUR', maximumFractionDigits: d, minimumFractionDigits: d });
  const pct = (v, d = 1) => v == null || isNaN(v) ? '–' : (v * 100).toLocaleString('sl-SI', { maximumFractionDigits: d, minimumFractionDigits: d }) + ' %';
  const signCls = v => v > 0 ? 'pos' : v < 0 ? 'neg' : '';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const COLORS = ['--c1', '--c2', '--c3', '--c4', '--c5', '--c6', '--c7'].map(v => getComputedStyle(document.documentElement).getPropertyValue(v).trim());

  const KEY = 'vlaganje.v1';
  const DEFAULT_PROXIES = [
    'https://corsproxy.io/?url={url}',
    'https://api.allorigins.win/raw?url={url}',
    'https://api.codetabs.com/v1/proxy?quest={url}',
  ];
  const DEFAULT_PROFILE = {
    age: 27, gross: 2400, extraIncome: 150, rent: 0, household: 'single', cash: 3000, invested: 0,
    horizon: 25, risk: 4, jobStability: 'stable', useInr: true, crypto: false,
  };

  let state = load();
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && s.profile) return Object.assign(freshState(), s);
    } catch (e) { /* ignore */ }
    return freshState();
  }
  function freshState() {
    return {
      profile: Object.assign({}, DEFAULT_PROFILE),
      tax: Object.assign({}, Calc.DEFAULT_TAX),
      expenses: Calc.defaultExpenses('single'),
      holdings: [],
      prices: {},
      proxies: DEFAULT_PROXIES.slice(),
      refreshEvery: 60,
    };
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(state)); }

  /* ---------- zavihki ---------- */
  function showTab(name) {
    $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === name));
    $$('.panel').forEach(p => p.classList.toggle('active', p.id === 'tab-' + name));
    history.replaceState(null, '', '#' + name);
    if (name === 'sledenje' && !lastRefresh) refreshPrices();
    window.scrollTo(0, 0);
  }
  $$('.tab').forEach(t => t.addEventListener('click', () => showTab(t.dataset.tab)));
  $$('[data-goto]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.goto)));

  /* ---------- profil ---------- */
  const numFields = ['age', 'gross', 'extraIncome', 'rent', 'cash', 'invested', 'horizon'];
  const selFields = ['household', 'risk', 'jobStability'];
  const chkFields = ['useInr', 'crypto'];
  function fillProfile() {
    const p = state.profile;
    numFields.forEach(f => { $('#' + f).value = p[f]; });
    selFields.forEach(f => { $('#' + f).value = p[f]; });
    chkFields.forEach(f => { $('#' + f).checked = !!p[f]; });
    $('#pContrib').value = state.tax.contribPct; $('#pOzp').value = state.tax.ozp; $('#pRelief').value = state.tax.reliefMonthly;
  }
  function readProfile(e) {
    const p = state.profile;
    const prevHouse = p.household;
    numFields.forEach(f => { p[f] = Math.max(0, parseFloat($('#' + f).value) || 0); });
    p.household = $('#household').value; p.risk = +$('#risk').value; p.jobStability = $('#jobStability').value;
    chkFields.forEach(f => { p[f] = $('#' + f).checked; });
    state.tax = { contribPct: +$('#pContrib').value || 0, ozp: +$('#pOzp').value || 0, reliefMonthly: +$('#pRelief').value || 0 };
    if (e && e.target.id === 'household' && prevHouse !== p.household) state.expenses = Calc.defaultExpenses(p.household);
    save(); renderAll();
  }
  $('#tab-profil').addEventListener('change', readProfile);
  $('#tab-profil').addEventListener('input', e => { if (e.target.type === 'number') readProfile(e); });
  $('#resetProfile').addEventListener('click', () => {
    state.profile = Object.assign({}, DEFAULT_PROFILE); state.tax = Object.assign({}, Calc.DEFAULT_TAX);
    state.expenses = Calc.defaultExpenses('single'); save(); fillProfile(); renderAll();
  });

  function card(k, v, s, cls) { return `<div class="card ${cls || ''}"><div class="k">${k}</div><div class="v">${v}</div>${s ? `<div class="s">${s}</div>` : ''}</div>`; }

  function renderNet() {
    const n = Calc.netSalary(state.profile.gross, state.tax);
    $('#netBox').innerHTML =
      card('Bruto', eur(n.gross)) +
      card('Prispevki', eur(n.contrib), state.tax.contribPct + ' %') +
      card('Akontacija dohodnine', eur(n.tax)) +
      card('OZP', eur(n.ozp)) +
      card('Neto plača', eur(n.net), 'obremenitev ' + pct(n.effective), 'hl');
    return n;
  }

  /* ---------- proračun ---------- */
  function renderExpenses() {
    const tb = $('#expTable tbody');
    tb.innerHTML = state.expenses.map((e, i) => `<tr>
      <td><input data-i="${i}" data-f="name" value="${esc(e.name)}"></td>
      <td class="r"><input data-i="${i}" data-f="amount" type="number" min="0" step="5" value="${e.amount}"></td>
      <td><button class="btn x" data-del="${i}" title="Odstrani">×</button></td></tr>`).join('');
  }
  $('#expTable').addEventListener('input', e => {
    const i = e.target.dataset.i; if (i == null) return;
    const f = e.target.dataset.f;
    state.expenses[i][f] = f === 'amount' ? Math.max(0, +e.target.value || 0) : e.target.value;
    save(); renderBudget();
  });
  $('#expTable').addEventListener('click', e => {
    const d = e.target.dataset.del; if (d == null) return;
    state.expenses.splice(+d, 1); save(); renderExpenses(); renderBudget();
  });
  $('#addExp').addEventListener('click', () => { state.expenses.push({ name: 'Nova postavka', amount: 0 }); save(); renderExpenses(); renderBudget(); });

  let plan;
  function renderBudget() {
    const n = Calc.netSalary(state.profile.gross, state.tax);
    plan = Calc.budgetPlan(state.profile, n.net, state.expenses);
    $('#expTotal').textContent = eur(plan.expenses - state.profile.rent);
    $('#budgetCards').innerHTML =
      card('Mesečni prihodki', eur(plan.income), 'neto + dodatki') +
      card('Stroški', eur(plan.expenses), state.profile.rent ? 'vključno z najemnino' : '') +
      card('Presežek', eur(plan.surplus), 'stopnja varčevanja ' + pct(plan.savingsRate, 0), 'hl') +
      card('Rezervni sklad (cilj)', eur(plan.efTarget), plan.months + ' mesecev stroškov');
    const segs = [
      ['Stroški', plan.expenses, COLORS[5]],
      ['Rezervni sklad', plan.toEmergency, COLORS[2]],
      ['Kratkoročni cilji', plan.toGoals, COLORS[1]],
      ['Investiranje', plan.toInvest, COLORS[0]],
    ];
    const tot = Math.max(plan.income, plan.expenses);
    $('#budgetBar').innerHTML = segs.map(([l, v, c]) => v > 0 ? `<div title="${l}: ${eur(v)}" style="width:${v / tot * 100}%;background:${c}"></div>` : '').join('');
    const p = state.profile;
    const steps = [];
    if (plan.surplus <= 0) {
      steps.push('Stroški so višji ali enaki prihodkom. Najprej zmanjšaj stroške, šele nato investiraj.');
    } else {
      if (plan.efGap > 0) {
        steps.push(`<strong>Rezervni sklad:</strong> manjka še ${eur(plan.efGap)}. Na varčevalni račun ali v denarni sklad (npr. XEON) daj <strong>${eur(plan.toEmergency)}/mesec</strong>, polno bo v približno ${plan.monthsToFill} mesecih.`);
      } else {
        steps.push(`<strong>Rezervni sklad je poln</strong> (${eur(plan.efTarget)}).` + (plan.freeCash > 500 ? ` Imaš ${eur(plan.freeCash)} odvečne gotovine, ki jo lahko postopoma (v 3–6 mesecih) investiraš.` : ''));
      }
      steps.push(`<strong>Investiraj ${eur(plan.toInvest)}/mesec</strong> s trajnim nalogom (DCA), vedno na isti dan po plači.` +
        (plan.efGap > 0 ? ` Ko bo rezervni sklad poln, povečaj na približno ${eur(plan.toInvestAfterEf)}/mesec.` : ''));
      steps.push(`<strong>${eur(plan.toGoals)}/mesec</strong> na ločen račun za kratkoročne cilje (dopust, avto, oprema).`);
      if (p.useInr) {
        const yearly = (plan.efGap > 0 ? plan.toInvestAfterEf : plan.toInvest) * 12;
        steps.push(`<strong>INR:</strong> letni limit je 5.000 € (v prvem letu do 20.000 €). Pri tvojem tempu (${eur(yearly)}/leto) ` +
          (yearly > 5000 ? 'limit presežeš, presežek vlagaj na običajen borzni račun.' : 'vse vplačila gredo lahko v INR.'));
      }
      steps.push('Enkrat letno preveri razmerja in jih uravnotežiš z novimi vplačili, ne s prodajo.');
    }
    $('#budgetPlan').innerHTML = `<div class="plan"><strong>Mesečni načrt</strong><ol>${steps.map(s => `<li>${s}</li>`).join('')}</ol></div>`;
  }

  /* ---------- portfelj ---------- */
  let alloc;
  function donut(svg, items) {
    const R = 90, r = 56, cx = 110, cy = 110;
    let a0 = -Math.PI / 2, out = '';
    items.forEach((it, i) => {
      const a1 = a0 + it.pct / 100 * Math.PI * 2;
      const large = a1 - a0 > Math.PI ? 1 : 0;
      const p = (rad, a) => [cx + rad * Math.cos(a), cy + rad * Math.sin(a)];
      const [x0, y0] = p(R, a0), [x1, y1] = p(R, a1 - 0.0001), [x2, y2] = p(r, a1 - 0.0001), [x3, y3] = p(r, a0);
      out += `<path d="M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${large} 0 ${x3},${y3} Z" fill="${COLORS[i % COLORS.length]}" stroke="var(--card)" stroke-width="2"><title>${esc(it.name)} ${it.pct} %</title></path>`;
      a0 = a1;
    });
    out += `<text x="110" y="106" text-anchor="middle" font-size="24" font-weight="700">${alloc.equity} %</text><text x="110" y="126" text-anchor="middle" font-size="12" class="tick">delnic</text>`;
    svg.innerHTML = out;
  }

  function renderPortfolio() {
    const p = state.profile;
    alloc = Calc.allocation(p);
    const monthly = plan ? plan.toInvest : 0;
    const riskName = ['', 'konservativen', 'zmeren', 'uravnotežen', 'rastoč', 'agresiven'][p.risk];
    $('#portfolioIntro').innerHTML = `<p>Za ${p.age}-letnika z ${riskName} profilom in horizontom ${p.horizon} let predlagam
      <strong>${alloc.equity} % delnic</strong> in ${100 - alloc.equity} % stabilnejših naložb. Večino lahko pokrije že en sam
      globalni ETF, kar je preprosto in poceni. Mesečno vlaganje: <strong>${eur(monthly)}</strong>.</p>`;
    donut($('#donut'), alloc.items);
    $('#allocTable tbody').innerHTML = alloc.items.map((it, i) => `<tr>
      <td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${COLORS[i % COLORS.length]};margin-right:6px"></i>${esc(it.name)}<div class="muted small">${esc(it.alt)}${it.isin ? ' · ' + it.isin : ''}</div></td>
      <td>${esc(it.ticker)}</td><td class="r">${it.pct} %</td><td class="r">${eur(monthly * it.pct / 100)}</td></tr>`).join('');
    renderProjection(monthly);
    renderTaxNotes();
  }

  function renderProjection(monthly) {
    const p = state.profile;
    const years = Math.max(1, Math.min(50, p.horizon));
    const start = p.invested + (plan ? plan.freeCash : 0);
    const later = plan && plan.efGap > 0 ? plan.toInvestAfterEf : monthly;
    const rates = Calc.expectedReturns(alloc);
    const names = ['Pesimističen', 'Pričakovan', 'Optimističen'];
    const cols = [COLORS[4], COLORS[0], COLORS[1]];
    const series = rates.map(r => Calc.project(start, later, r, years));
    const contrib = series[1].map(pt => pt.c);
    const maxV = Math.max(...series[2].map(s => s.v), 1);
    const W = 700, H = 280, L = 60, B = 30, T = 10, Rr = 10;
    const x = y => L + (W - L - Rr) * y / years, yv = v => H - B - (H - B - T) * v / maxV;
    let out = '';
    for (let i = 0; i <= 4; i++) {
      const v = maxV * i / 4;
      out += `<line class="axis" x1="${L}" x2="${W - Rr}" y1="${yv(v)}" y2="${yv(v)}"/><text class="tick" x="${L - 6}" y="${yv(v) + 4}" text-anchor="end">${v >= 1e6 ? (v / 1e6).toFixed(1) + ' M' : Math.round(v / 1000) + ' k'}</text>`;
    }
    const step = years > 20 ? 5 : years > 8 ? 2 : 1;
    for (let y = 0; y <= years; y += step) out += `<text class="tick" x="${x(y)}" y="${H - 10}" text-anchor="middle">${y}</text>`;
    out += `<polyline fill="none" stroke="var(--muted)" stroke-dasharray="4 4" stroke-width="1.5" points="${contrib.map((c, i) => x(i) + ',' + yv(c)).join(' ')}"/>`;
    series.forEach((s, i) => { out += `<polyline fill="none" stroke="${cols[i]}" stroke-width="${i === 1 ? 3 : 2}" points="${s.map(pt => x(pt.y) + ',' + yv(pt.v)).join(' ')}"><title>${names[i]}</title></polyline>`; });
    $('#proj').innerHTML = out;
    $('#projLegend').innerHTML = names.map((n, i) => `<span><i style="background:${cols[i]}"></i>${n} (${pct(rates[i])}/leto)</span>`).join('') + '<span><i style="background:var(--muted)"></i>Vplačano</span>';
    const end = series.map(s => s[s.length - 1].v);
    $('#projCards').innerHTML = card('Vplačano v ' + years + ' letih', eur(contrib[contrib.length - 1])) +
      names.map((n, i) => card(n, eur(end[i]), 'čez ' + years + ' let', i === 1 ? 'hl' : '')).join('');
  }

  function renderTaxNotes() {
    const p = state.profile;
    const notes = [
      '<strong>Individualni naložbeni račun (INR)</strong> (od 5. 3. 2026): do 5.000 € vplačil na leto (prvo leto do 20.000 €, +5.000 € za slovenske instrumente, skupaj največ 150.000 €). Davek 15 % šele ob izplačilu, prvo izplačilo po 15 letih je neobdavčeno. Za dolgoročno vlaganje v ETF-je je to praviloma najugodnejša pot. Ponudnike najdeš v registru ATVP.',
      '<strong>Navaden borzni račun:</strong> dobiček iz kapitala je obdavčen po 25 %, stopnja se z leti imetništva znižuje. Prodaje prijaviš na obrazcu Doh-KDVP do 28. februarja za preteklo leto.',
      '<strong>Tuji posrednik</strong> (npr. IBKR, Trading 212): račun moraš prijaviti FURS-u (obrazec DAV-TUJ) v 30 dneh od odprtja, dividende pa sam prijavljaš (Doh-Div).',
      '<strong>Akumulacijski (Acc) skladi</strong> ne izplačujejo dividend, zato ni letne obdavčitve dividend; to poenostavi davke.',
      '<strong>Stroški:</strong> izbiraj ETF-je z nizkim TER (pod 0,25 %) in posrednika z nizkimi provizijami za mesečne nakupe ali brezplačnimi varčevalnimi načrti.',
      '<strong>Valuta:</strong> kupuj ETF-je, ki kotirajo v EUR (npr. na Xetri), da se izogneš stroškom menjave.',
    ];
    if (!p.useInr) notes.shift();
    if (p.crypto) notes.push('<strong>Kripto:</strong> obdavčitev kriptosredstev (predlog 25 %) se v Sloveniji ureja in je bila že večkrat prestavljena, zato pred prodajo preveri trenutna pravila pri FURS. Drži majhen delež in hrani na zanesljivi borzi ali lastni denarnici.');
    $('#taxNotes').innerHTML = notes.map(n => `<li>${n}</li>`).join('');
  }

  $('#applyTargets').addEventListener('click', () => {
    alloc.items.forEach(it => {
      const src = it.source || 'yahoo';
      let h = state.holdings.find(x => x.ticker.toUpperCase() === it.ticker.toUpperCase());
      if (!h) { h = { ticker: it.ticker, source: src, qty: 0, avg: 0, target: it.pct }; state.holdings.push(h); }
      else h.target = it.pct;
    });
    state.holdings.forEach(h => { if (!alloc.items.some(it => it.ticker.toUpperCase() === h.ticker.toUpperCase())) h.target = 0; });
    save(); showTab('sledenje'); refreshPrices();
  });

  /* ---------- sledenje v živo ---------- */
  let lastRefresh = 0, timer = null, refreshing = false;

  async function fetchJson(url, viaProxy) {
    if (!viaProxy) {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }
    let lastErr;
    for (const tpl of state.proxies) {
      try {
        const r = await fetch(tpl.replace('{url}', encodeURIComponent(url)), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return await r.json();
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('ni posrednika');
  }

  async function yahooQuote(t) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?interval=1d&range=5d`;
    const j = await fetchJson(url, true);
    const res = j && j.chart && j.chart.result && j.chart.result[0];
    if (!res) throw new Error((j && j.chart && j.chart.error && j.chart.error.description) || 'ni podatkov');
    const m = res.meta;
    const closes = (res.indicators.quote[0].close || []).filter(v => v != null);
    const price = m.regularMarketPrice ?? closes[closes.length - 1];
    const prev = closes.length >= 2 ? closes[closes.length - 2] : (m.chartPreviousClose ?? m.previousClose);
    return { price, prev, currency: m.currency, time: (m.regularMarketTime || 0) * 1000, name: m.longName || m.shortName || t };
  }

  async function refreshPrices() {
    if (refreshing) return;
    refreshing = true;
    const status = $('#liveStatus');
    status.className = 'pill'; status.textContent = 'osvežujem …';
    let errors = 0;
    let rates = state.prices.__fx || null;
    try {
      const fx = await fetchJson('https://api.frankfurter.dev/v1/latest?base=EUR', false);
      rates = fx.rates; state.prices.__fx = rates;
    } catch (e) {
      try { const fx = await fetchJson('https://api.frankfurter.app/latest?from=EUR', false); rates = fx.rates; state.prices.__fx = rates; } catch (e2) { errors++; }
    }
    const crypto = state.holdings.filter(h => h.source === 'coingecko');
    if (crypto.length) {
      try {
        const ids = [...new Set(crypto.map(h => h.ticker.toLowerCase()))].join(',');
        const j = await fetchJson(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=eur&include_24hr_change=true&include_last_updated_at=true`, false);
        crypto.forEach(h => {
          const d = j[h.ticker.toLowerCase()];
          if (d) state.prices[h.ticker] = { eur: d.eur, change: d.eur_24h_change / 100, time: d.last_updated_at * 1000, err: null };
          else { state.prices[h.ticker] = Object.assign({}, state.prices[h.ticker], { err: 'neznan id' }); errors++; }
        });
      } catch (e) { errors++; crypto.forEach(h => { state.prices[h.ticker] = Object.assign({}, state.prices[h.ticker], { err: e.message }); }); }
    }
    await Promise.all(state.holdings.filter(h => h.source === 'yahoo').map(async h => {
      try {
        const q = await yahooQuote(h.ticker);
        const e = Calc.toEur(q.price, q.currency, rates);
        if (e == null) throw new Error('ni tečaja ' + q.currency);
        state.prices[h.ticker] = { eur: e, native: q.price, currency: q.currency, change: q.prev ? q.price / q.prev - 1 : null, time: q.time, name: q.name, err: null };
      } catch (e) { errors++; state.prices[h.ticker] = Object.assign({}, state.prices[h.ticker], { err: e.message }); }
    }));
    lastRefresh = Date.now();
    refreshing = false;
    save();
    status.className = 'pill ' + (errors ? 'err' : 'ok');
    status.textContent = (errors ? `osveženo z ${errors} napakami` : 'v živo') + ' · ' + new Date(lastRefresh).toLocaleTimeString('sl-SI');
    renderHoldings();
  }

  function holdingValues() {
    return state.holdings.map(h => {
      const pr = h.source === 'manual' ? { eur: +h.manualPrice || null } : (state.prices[h.ticker] || {});
      const price = pr.eur;
      const value = price != null ? price * h.qty : null;
      const cost = (+h.avg || 0) * h.qty;
      return Object.assign({}, h, { price, pr, value, cost, pl: value != null && cost ? value - cost : null });
    });
  }

  function renderHoldings() {
    const hv = holdingValues();
    const total = hv.reduce((s, h) => s + (h.value || 0), 0);
    const cost = hv.reduce((s, h) => s + (h.value != null ? h.cost : 0), 0);
    const dayChange = hv.reduce((s, h) => s + (h.value && h.pr.change != null ? h.value - h.value / (1 + h.pr.change) : 0), 0);
    const targetSum = hv.reduce((s, h) => s + (+h.target || 0), 0);
    $('#summaryCards').innerHTML =
      card('Vrednost portfelja', eur(total, 2), '', 'hl') +
      card('Vloženo', eur(cost, 2)) +
      card('Dobiček / izguba', `<span class="${signCls(total - cost)}">${eur(total - cost, 2)}</span>`, cost ? pct((total - cost) / cost) : '') +
      card('Danes', `<span class="${signCls(dayChange)}">${eur(dayChange, 2)}</span>`, total ? pct(dayChange / (total - dayChange), 2) : '');
    const tb = $('#holdTable tbody');
    if (!hv.length) {
      tb.innerHTML = '<tr><td colspan="10" class="muted">Ni naložb. Dodaj jih spodaj ali v zavihku "Predlog portfelja" klikni "Uporabi kot ciljno razdelitev".</td></tr>';
    } else {
      tb.innerHTML = hv.map((h, i) => {
        const w = total && h.value ? h.value / total : 0;
        const tw = targetSum ? (+h.target || 0) / targetSum : 0;
        const priceCell = h.source === 'manual'
          ? `<input data-i="${i}" data-f="manualPrice" type="number" step="any" value="${h.manualPrice || ''}">`
          : (h.pr.err ? `<span class="neg" title="${esc(h.pr.err)}">napaka</span>${h.price ? ' ' + eur(h.price, 2) : ''}` : eur(h.price, 2)) +
            (h.pr.currency && h.pr.currency !== 'EUR' ? `<div class="muted small">${h.pr.native.toFixed(2)} ${esc(h.pr.currency)}</div>` : '');
        return `<tr>
          <td><strong>${esc(h.ticker)}</strong>${h.pr.name ? `<div class="muted small">${esc(h.pr.name).slice(0, 34)}</div>` : ''}</td>
          <td class="small">${{ yahoo: 'borza', coingecko: 'kripto', manual: 'ročno' }[h.source]}</td>
          <td class="r"><input data-i="${i}" data-f="qty" type="number" step="any" value="${h.qty}"></td>
          <td class="r"><input data-i="${i}" data-f="avg" type="number" step="any" value="${h.avg || ''}"></td>
          <td class="r">${priceCell}</td>
          <td class="r ${signCls(h.pr.change)}">${h.pr.change != null ? pct(h.pr.change, 2) : '–'}</td>
          <td class="r">${eur(h.value, 2)}</td>
          <td class="r ${signCls(h.pl)}">${h.pl != null ? eur(h.pl, 2) + `<div class="small">${pct(h.pl / h.cost)}</div>` : '–'}</td>
          <td class="r">${pct(w, 0)} / <input data-i="${i}" data-f="target" type="number" step="1" style="width:56px" value="${h.target || 0}"> %<div class="small ${Math.abs(w - tw) > 0.05 && total ? 'neg' : 'muted'}">cilj ${pct(tw, 0)}</div></td>
          <td><button class="btn x" data-del="${i}" title="Odstrani">×</button></td></tr>`;
      }).join('');
    }
    renderRebalance(hv);
  }

  function renderRebalance(hv) {
    const monthly = plan ? plan.toInvest : 0;
    const rb = Calc.rebalance(hv.filter(h => h.price), monthly);
    if (!rb || !hv.some(h => h.price)) { $('#rebalance').innerHTML = ''; return; }
    const buys = rb.filter(r => r.diff > 0);
    const sumPos = buys.reduce((s, r) => s + r.diff, 0);
    const rows = buys.map(r => {
      const amt = sumPos ? monthly * r.diff / sumPos : 0;
      const h = hv.find(x => x.ticker === r.ticker);
      return `<li><strong>${esc(r.ticker)}</strong>: kupi za ${eur(amt)}${h && h.price ? ` (≈ ${(amt / h.price).toFixed(h.source === 'coingecko' ? 5 : 2)} kos)` : ''}</li>`;
    }).join('');
    $('#rebalance').innerHTML = `<div class="plan"><strong>Kam z naslednjim mesečnim vplačilom (${eur(monthly)})</strong>
      <p class="muted small">Novo vplačilo razdelim tako, da se portfelj približa ciljnim deležem, brez prodaje.</p><ol>${rows || '<li>Portfelj je v ravnovesju, razdeli po ciljnih deležih.</li>'}</ol></div>`;
  }

  $('#holdTable').addEventListener('change', e => {
    const i = e.target.dataset.i; if (i == null) return;
    state.holdings[i][e.target.dataset.f] = parseFloat(e.target.value) || 0;
    save(); renderHoldings();
  });
  $('#holdTable').addEventListener('click', e => {
    const d = e.target.dataset.del; if (d == null) return;
    state.holdings.splice(+d, 1); save(); renderHoldings();
  });
  $('#addHolding').addEventListener('submit', e => {
    e.preventDefault();
    const src = $('#hSource').value;
    let t = $('#hTicker').value.trim(); if (!t) return;
    if (src === 'yahoo') t = t.toUpperCase(); else if (src === 'coingecko') t = t.toLowerCase();
    state.holdings.push({ ticker: t, source: src, qty: +$('#hQty').value || 0, avg: +$('#hAvg').value || 0, target: +$('#hTarget').value || 0 });
    e.target.reset(); save(); renderHoldings(); if (src !== 'manual') refreshPrices();
  });
  $('#refreshNow').addEventListener('click', refreshPrices);
  $('#refreshEvery').addEventListener('change', e => { state.refreshEvery = +e.target.value; save(); setTimer(); });
  function setTimer() {
    clearInterval(timer);
    if (state.refreshEvery > 0) timer = setInterval(() => { if (!document.hidden && $('#tab-sledenje').classList.contains('active')) refreshPrices(); }, state.refreshEvery * 1000);
  }
  $('#proxies').addEventListener('change', e => { state.proxies = e.target.value.split('\n').map(s => s.trim()).filter(Boolean); save(); });
  $('#resetProxies').addEventListener('click', () => { state.proxies = DEFAULT_PROXIES.slice(); $('#proxies').value = state.proxies.join('\n'); save(); });
  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'vlaganje-portfelj.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const s = JSON.parse(await f.text());
      if (!s.profile) throw new Error('napačna datoteka');
      state = Object.assign(freshState(), s); save(); init();
    } catch (err) { $('#liveStatus').className = 'pill err'; $('#liveStatus').textContent = 'uvoz ni uspel: ' + err.message; }
    e.target.value = '';
  });

  function renderAll() { renderNet(); renderBudget(); renderPortfolio(); renderHoldings(); }
  function init() {
    fillProfile(); renderExpenses(); renderAll();
    $('#refreshEvery').value = String(state.refreshEvery); $('#proxies').value = state.proxies.join('\n');
    setTimer();
    const h = location.hash.slice(1);
    if (['profil', 'proracun', 'portfelj', 'sledenje'].includes(h)) showTab(h);
  }
  init();
})();
