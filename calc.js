/* Čista logika izračunov (brez DOM), da jo lahko testiramo v Node. */
(function (root) {
  'use strict';

  // Letna dohodninska lestvica 2026 (vir: Pravilnik o določitvi usklajenih zneskov olajšav ... za leto 2026).
  const ANNUAL_BRACKETS_2026 = [
    { upTo: 9721.43, rate: 0.16 },
    { upTo: 28592.44, rate: 0.26 },
    { upTo: 57184.88, rate: 0.33 },
    { upTo: 82346.23, rate: 0.39 },
    { upTo: Infinity, rate: 0.50 },
  ];

  const DEFAULT_TAX = {
    contribPct: 23.1,   // 22,1 % prispevki + 1 % dolgotrajna oskrba
    ozp: 39.36,         // obvezni zdravstveni prispevek, €/mesec
    reliefMonthly: 462.66, // splošna olajšava, €/mesec
  };

  function progressiveTax(base, brackets) {
    let tax = 0, prev = 0;
    for (const b of brackets) {
      if (base <= prev) break;
      const slice = Math.min(base, b.upTo) - prev;
      tax += slice * b.rate;
      prev = b.upTo;
    }
    return tax;
  }

  function netSalary(gross, p) {
    p = Object.assign({}, DEFAULT_TAX, p || {});
    const contrib = gross * p.contribPct / 100;
    const base = Math.max(0, gross - contrib - p.reliefMonthly);
    const monthly = ANNUAL_BRACKETS_2026.map(b => ({ upTo: b.upTo / 12, rate: b.rate }));
    const tax = progressiveTax(base, monthly);
    const net = gross - contrib - tax - p.ozp;
    return { gross, contrib, base, tax, ozp: p.ozp, net, effective: gross > 0 ? 1 - net / gross : 0 };
  }

  function defaultExpenses(household) {
    const mult = household === 'couple' ? 1.6 : household === 'family' ? 2.3 : 1;
    const base = [
      ['Elektrika, ogrevanje, voda, smeti', 140],
      ['Rezervni sklad, stroški bloka', 40],
      ['Internet in telefon', 35],
      ['Hrana in gospodinjstvo', 320],
      ['Prevoz (gorivo, vozovnica, servis)', 150],
      ['Zavarovanja (dopolnilno, avto, dom)', 70],
      ['Zdravje, higiena, osebno', 45],
      ['Oblačila', 50],
      ['Prosti čas, druženje, restavracije', 160],
      ['Naročnine (streaming, telovadnica)', 40],
      ['Potovanja / dopust (mesečni delež)', 100],
    ];
    return base.map(([name, v]) => ({ name, amount: Math.round(v * mult / 5) * 5 }));
  }

  /** Koliko mesecev rezerve glede na tveganje, zaposlitev in gospodinjstvo. */
  function emergencyMonths(profile) {
    let m = 4;
    if (profile.jobStability === 'medium') m += 1;
    if (profile.jobStability === 'unstable') m += 2;
    if (profile.household === 'family') m += 1;
    if (profile.risk <= 2) m += 1;
    return Math.min(m, 9);
  }

  function budgetPlan(profile, netMonthly, expenses) {
    const income = netMonthly + (profile.extraIncome || 0);
    const exp = expenses.reduce((s, e) => s + (+e.amount || 0), 0) + (profile.rent || 0);
    const surplus = Math.max(0, income - exp);
    const months = emergencyMonths(profile);
    const efTarget = Math.round(exp * months / 100) * 100;
    const efGap = Math.max(0, efTarget - (profile.cash || 0));
    const freeCash = Math.max(0, (profile.cash || 0) - efTarget);

    // Del presežka za kratkoročne cilje (dopust, menjava avta …), ostalo dolgoročno.
    const goalsShare = 0.15;
    let toEmergency = 0;
    if (efGap > 0) toEmergency = Math.min(efGap, surplus * 0.5);
    const toGoals = Math.round((surplus - toEmergency) * goalsShare);
    const toInvest = Math.max(0, Math.round(surplus - toEmergency - toGoals));
    const monthsToFill = toEmergency > 0 ? Math.ceil(efGap / toEmergency) : 0;
    return {
      income, expenses: exp, surplus, savingsRate: income > 0 ? surplus / income : 0,
      months, efTarget, efGap, freeCash, toEmergency: Math.round(toEmergency), toGoals, toInvest, monthsToFill,
      toInvestAfterEf: Math.round(surplus * (1 - goalsShare)),
    };
  }

  /** Delež delnic glede na starost, tveganje in horizont. */
  function equityShare(profile) {
    const riskAdj = { 1: -30, 2: -15, 3: 0, 4: 10, 5: 20 }[profile.risk] ?? 0;
    let eq = 110 - profile.age + riskAdj - 10; // 27 let, uravnotežen ≈ 73 %
    if (profile.horizon < 3) eq = Math.min(eq, 20);
    else if (profile.horizon < 7) eq = Math.min(eq, 50);
    else if (profile.horizon < 10) eq = Math.min(eq, 75);
    return Math.max(10, Math.min(100, Math.round(eq / 5) * 5));
  }

  const INSTRUMENTS = {
    world: { name: 'Delnice sveta (razviti + razvijajoči)', ticker: 'VWCE.DE', alt: 'ali IWDA + EMIM', kind: 'eq', isin: 'IE00BK5BQT80' },
    dev: { name: 'Delnice razvitih trgov', ticker: 'EUNL.DE', alt: 'iShares Core MSCI World', kind: 'eq', isin: 'IE00B4L5Y983' },
    em: { name: 'Delnice razvijajočih trgov', ticker: 'IS3N.DE', alt: 'iShares Core MSCI EM IMI', kind: 'eq', isin: 'IE00BKM4GZ66' },
    small: { name: 'Male družbe (value tilt)', ticker: 'ZPRV.DE', alt: 'SPDR MSCI USA Small Cap Value', kind: 'eq', isin: 'IE00BSPLC413' },
    bonds: { name: 'Globalne obveznice (EUR hedged)', ticker: 'EUNA.DE', alt: 'iShares Core Global Aggregate EUR Hedged', kind: 'bond', isin: 'IE00BDBRDM35' },
    cash: { name: 'Denarni trg EUR (€STR)', ticker: 'XEON.DE', alt: 'Xtrackers II EUR Overnight Rate Swap', kind: 'cash', isin: 'LU0290358497' },
    btc: { name: 'Bitcoin', ticker: 'bitcoin', alt: 'prek CoinGecko', kind: 'crypto', source: 'coingecko' },
  };

  function allocation(profile) {
    const eq = equityShare(profile);
    const cryptoPct = profile.crypto ? (profile.risk >= 4 ? 5 : profile.risk === 3 ? 3 : 0) : 0;
    let eqPart = Math.max(0, eq - cryptoPct);
    let rest = 100 - eq;
    const items = [];
    if (profile.risk >= 4 && eqPart >= 70) {
      // rastoč: jedro svet + rahel nagib k EM in malim družbam
      const small = 10, em = 10;
      items.push({ key: 'dev', pct: eqPart - small - em }, { key: 'em', pct: em }, { key: 'small', pct: small });
    } else {
      items.push({ key: 'world', pct: eqPart });
    }
    if (rest > 0) {
      const cash = profile.horizon < 5 ? Math.round(rest * 0.5) : Math.min(rest, Math.round(rest * 0.2 / 5) * 5);
      if (rest - cash > 0) items.push({ key: 'bonds', pct: rest - cash });
      if (cash > 0) items.push({ key: 'cash', pct: cash });
    }
    if (cryptoPct > 0) items.push({ key: 'btc', pct: cryptoPct });
    return { equity: eq, items: items.filter(i => i.pct > 0).map(i => Object.assign({}, INSTRUMENTS[i.key], i)) };
  }

  function expectedReturns(alloc) {
    const r = { eq: [0.03, 0.065, 0.09], bond: [0.01, 0.03, 0.045], cash: [0.015, 0.02, 0.025], crypto: [-0.05, 0.08, 0.2] };
    return [0, 1, 2].map(i => alloc.items.reduce((s, it) => s + it.pct / 100 * r[it.kind][i], 0));
  }

  /** Vrednost pri mesečnem vplačilu; vrne letne točke. */
  function project(start, monthly, annualRate, years) {
    const pts = [{ y: 0, v: start, c: start }];
    let v = start, c = start;
    const mr = Math.pow(1 + annualRate, 1 / 12) - 1;
    for (let m = 1; m <= years * 12; m++) {
      v = v * (1 + mr) + monthly; c += monthly;
      if (m % 12 === 0) pts.push({ y: m / 12, v, c });
    }
    return pts;
  }

  /** Iz cene v tuji valuti v EUR. rates = {USD: 1.05, ...} (koliko enot za 1 EUR). */
  function toEur(price, currency, rates) {
    if (price == null || isNaN(price)) return null;
    let cur = (currency || 'EUR').toUpperCase();
    let p = price;
    if (currency === 'GBp' || currency === 'GBX') { p = price / 100; cur = 'GBP'; }
    if (cur === 'EUR') return p;
    const r = rates && rates[cur];
    return r ? p / r : null;
  }

  function rebalance(holdings, extraCash) {
    const total = holdings.reduce((s, h) => s + (h.value || 0), 0);
    const targetSum = holdings.reduce((s, h) => s + (+h.target || 0), 0);
    if (!targetSum) return null;
    const newTotal = total + (extraCash || 0);
    return holdings.map(h => {
      const goal = newTotal * (+h.target || 0) / targetSum;
      return { ticker: h.ticker, current: h.value || 0, goal, diff: goal - (h.value || 0), weight: total ? (h.value || 0) / total : 0, targetW: (+h.target || 0) / targetSum };
    });
  }

  const api = { ANNUAL_BRACKETS_2026, DEFAULT_TAX, netSalary, defaultExpenses, emergencyMonths, budgetPlan, equityShare, allocation, expectedReturns, project, toEur, rebalance, INSTRUMENTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Calc = api;
})(this);
