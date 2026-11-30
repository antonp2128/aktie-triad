// Logik, exempelbolag och poängsättning för The Value & Growth Triad

export const FISHER_BLOCKS = [
  {
    key: 'growth',
    title: 'Tillväxt & FoU',
    questions: [
      'Har bolaget produkter eller tjänster med potential för mångårig omsättningstillväxt?',
      'Omvandlas forskning och utveckling effektivt till lönsamma produkter?',
    ],
  },
  {
    key: 'margins',
    title: 'Marginaler & Kapital',
    questions: [
      'Försvarar eller ökar bolaget sina vinstmarginaler över tid?',
      'Sker tillväxten utan utspädande nyemissioner?',
    ],
  },
  {
    key: 'mgmt',
    title: 'Ledning & Scuttlebutt',
    questions: [
      'Har ledningen hög integritet och är öppen även vid motgångar?',
      'Är säljorganisation och personalrelationer bättre än konkurrenternas?',
    ],
  },
];

const fisher = (g1, g2, m1, m2, l1, l2) => ({
  growth: { scores: [g1, g2], note: '' },
  margins: { scores: [m1, m2], note: '' },
  mgmt: { scores: [l1, l2], note: '' },
});

export const EMPTY = {
  name: '',
  ticker: '',
  price: '',
  shares: '',
  graham: { pe3: '', pb: '', eps: '', bvps: '', currentRatio: '', profit10y: false, dividends: false },
  buffett: { roe5: '', opMargin: '', marginTrend: 'stabil', netDebtEbitda: '', fcfGrowing: false, evEbit: '' },
  fisher: fisher(3, 3, 3, 3, 3, 3),
  forecast: { revenue: '', growth: 5, margin: '', targetPE: '', discount: 10 },
};

// Ungefärliga exempelvärden – ej aktuella siffror
export const EXAMPLES = [
  {
    label: 'Volvo B – moget värdebolag',
    data: {
      name: 'Volvo', ticker: 'VOLV-B', price: 260, shares: 2033,
      graham: { pe3: 10.5, pb: 2.6, eps: 24, bvps: 100, currentRatio: 1.2, profit10y: true, dividends: true },
      buffett: { roe5: 24, opMargin: 12, marginTrend: 'stabil', netDebtEbitda: 0.4, fcfGrowing: false, evEbit: 10 },
      fisher: fisher(3, 3, 3, 4, 4, 4),
      forecast: { revenue: 500000, growth: 3, margin: 9.5, targetPE: 12, discount: 10 },
    },
  },
  {
    label: 'Atlas Copco A – kvalitetsbolag',
    data: {
      name: 'Atlas Copco', ticker: 'ATCO-A', price: 165, shares: 4870,
      graham: { pe3: 28, pb: 7.8, eps: 5.6, bvps: 21, currentRatio: 1.5, profit10y: true, dividends: true },
      buffett: { roe5: 28, opMargin: 21, marginTrend: 'stabil', netDebtEbitda: 0.4, fcfGrowing: true, evEbit: 23 },
      fisher: fisher(4, 4, 5, 5, 5, 4),
      forecast: { revenue: 170000, growth: 6, margin: 16.5, targetPE: 25, discount: 10 },
    },
  },
  {
    label: 'Evolution – tillväxtbolag',
    data: {
      name: 'Evolution', ticker: 'EVO', price: 750, shares: 205,
      graham: { pe3: 17, pb: 5, eps: 55, bvps: 150, currentRatio: 2.3, profit10y: true, dividends: false },
      buffett: { roe5: 30, opMargin: 60, marginTrend: 'fallande', netDebtEbitda: -0.5, fcfGrowing: true, evEbit: 12 },
      fisher: fisher(4, 4, 3, 5, 2, 3),
      forecast: { revenue: 24000, growth: 8, margin: 48, targetPE: 15, discount: 10 },
    },
  },
];

export const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

// Status: 'pass' | 'warn' | 'fail' | 'none'. Gul zon = inom 20 % av gränsen.
export const below = (v, limit) => {
  const n = num(v);
  if (n === null) return 'none';
  if (n < limit) return 'pass';
  return n < limit * 1.2 ? 'warn' : 'fail';
};
export const above = (v, limit) => {
  const n = num(v);
  if (n === null) return 'none';
  if (n > limit) return 'pass';
  return n > limit * 0.8 ? 'warn' : 'fail';
};
export const bool = (b) => (b ? 'pass' : 'fail');

const clamp = (x) => Math.max(0, Math.min(100, x));
// Linjär poäng 0–100: bra = 100, dålig = 0 (fungerar åt båda hållen)
const lin = (v, good, bad) => {
  const n = num(v);
  if (n === null) return null;
  return clamp(((n - bad) / (good - bad)) * 100);
};
const avg = (arr) => {
  const a = arr.filter((x) => x !== null && x !== undefined);
  return a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
};

export function grahamCalc(d) {
  const g = d.graham;
  const pe = num(g.pe3), pb = num(g.pb), eps = num(g.eps), bvps = num(g.bvps), price = num(d.price);
  const multiple = pe !== null && pb !== null ? pe * pb : null;
  const gNumber = eps > 0 && bvps > 0 ? Math.sqrt(22.5 * eps * bvps) : null;
  const safety = gNumber && price ? (gNumber - price) / gNumber : null;
  const rows = [
    { key: 'pe', label: 'P/E på snittvinst (ca 3 år)', rule: '< 15', status: below(g.pe3, 15) },
    { key: 'pb', label: 'P/B-tal', rule: '< 1,5', status: below(g.pb, 1.5) },
    { key: 'mult', label: 'Graham-multipel (P/E × P/B)', rule: '< 22,5', status: below(multiple, 22.5) },
    { key: 'safety', label: 'Säkerhetsmarginal mot Graham-talet', rule: '> 0 %', status: safety === null ? 'none' : safety > 0.25 ? 'pass' : safety > 0 ? 'warn' : 'fail' },
    { key: 'cr', label: 'Balanslikviditet', rule: '> 2,0', status: above(g.currentRatio, 2) },
    { key: 'p10', label: 'Positiv vinst alla redovisade år', rule: 'Ja', status: bool(g.profit10y) },
    { key: 'div', label: 'Utdelning minst 10 år i rad', rule: 'Ja', status: bool(g.dividends) },
  ];
  return { multiple, gNumber, safety, rows, pct: pctPass(rows) };
}

export function buffettCalc(d) {
  const b = d.buffett;
  let marginStatus = above(b.opMargin, 15);
  if (marginStatus === 'pass' && b.marginTrend === 'fallande') marginStatus = 'warn';
  const rows = [
    { key: 'roe', label: 'ROE (5 års snitt)', rule: '> 15 %', status: above(b.roe5, 15) },
    { key: 'om', label: 'Rörelsemarginal, stabil eller stigande', rule: '> 15 %', status: marginStatus },
    { key: 'nd', label: 'Nettoskuld / EBITDA', rule: '< 2,0x', status: below(b.netDebtEbitda, 2) },
    { key: 'fcf', label: 'Positivt och växande fritt kassaflöde (5 år)', rule: 'Ja', status: bool(b.fcfGrowing) },
    { key: 'ev', label: 'EV/EBIT', rule: '< 15', status: below(b.evEbit, 15) },
  ];
  return { rows, pct: pctPass(rows) };
}

export function fisherCalc(d) {
  const blocks = FISHER_BLOCKS.map((b) => {
    const s = d.fisher[b.key].scores;
    return { key: b.key, title: b.title, avg: avg(s) };
  });
  const all = FISHER_BLOCKS.flatMap((b) => d.fisher[b.key].scores);
  const pct = ((avg(all) - 1) / 4) * 100;
  return { blocks, pct };
}

function pctPass(rows) {
  const valid = rows.filter((r) => r.status !== 'none');
  if (!valid.length) return 0;
  const pts = valid.reduce((s, r) => s + (r.status === 'pass' ? 1 : r.status === 'warn' ? 0.5 : 0), 0);
  return (pts / rows.length) * 100;
}

export function forecastCalc(d) {
  const f = d.forecast;
  const rev = num(f.revenue), g = num(f.growth) ?? 0, m = num(f.margin), tpe = num(f.targetPE);
  const r = (num(f.discount) ?? 10) / 100, shares = num(d.shares), price = num(d.price), eps0 = num(d.graham.eps);
  if (rev === null || m === null || !shares) return { ready: false, years: [] };
  const years = [1, 2, 3, 4, 5].map((t) => {
    const revenue = rev * Math.pow(1 + g / 100, t);
    const profit = revenue * (m / 100);
    return { year: `År ${t}`, revenue: Math.round(revenue), profit: Math.round(profit), eps: profit / shares };
  });
  const pe0 = price && eps0 > 0 ? price / eps0 : null;
  const fpe1 = price && years[0].eps > 0 ? price / years[0].eps : null;
  const fpe3 = price && years[2].eps > 0 ? price / years[2].eps : null;
  const value5 = tpe ? years[4].eps * tpe : null;
  const fair = value5 !== null ? value5 / Math.pow(1 + r, 5) : null;
  const upside = fair !== null && price ? fair / price - 1 : null;
  return { ready: true, years, pe0, fpe1, fpe3, value5, fair, upside };
}

export function analyze(d) {
  const gr = grahamCalc(d), bu = buffettCalc(d), fi = fisherCalc(d), fc = forecastCalc(d);
  const g = d.graham, b = d.buffett;
  const fb = Object.fromEntries(fi.blocks.map((x) => [x.key, ((x.avg - 1) / 4) * 100]));
  const radar = [
    { axis: 'Djupvärde', short: 'Värde', v: avg([lin(g.pe3, 8, 30), lin(g.pb, 1, 6), gr.safety === null ? null : lin(gr.safety * 100, 40, -60)]) },
    { axis: 'Finansiell trygghet', short: 'Trygghet', v: avg([lin(g.currentRatio, 2.5, 0.8), lin(b.netDebtEbitda, 0, 4)]) },
    { axis: 'Lönsamhet', short: 'Lönsamhet', v: avg([lin(b.roe5, 25, 5), lin(b.opMargin, 25, 3)]) },
    { axis: 'Kassaflöde', short: 'Kassaflöde', v: (b.fcfGrowing ? 60 : 0) + (g.dividends ? 20 : 0) + (g.profit10y ? 20 : 0) },
    { axis: 'Tillväxtpotential', short: 'Tillväxt', v: avg([fb.growth, lin(d.forecast.growth, 15, 0)]) },
    { axis: 'Ledningskvalitet', short: 'Ledning', v: fb.mgmt },
  ].map((x) => ({ ...x, v: Math.round(x.v) }));
  const total = (gr.pct + bu.pct + fi.pct) / 3;
  return { gr, bu, fi, fc, radar, total };
}

export function conclusion(d, a) {
  const name = d.name || 'Bolaget';
  const scores = [
    { who: 'Benjamin Graham', style: 'en djupvärdeinvesterare som söker säkerhetsmarginal', p: a.gr.pct },
    { who: 'Warren Buffett', style: 'en kvalitetsinvesterare som vill äga starka bolag till rimligt pris', p: a.bu.pct },
    { who: 'Philip Fisher', style: 'en tillväxtinvesterare som prioriterar ledning och långsiktig expansion', p: a.fi.pct },
  ].sort((x, y) => y.p - x.p);
  const best = scores[0];
  const parts = [];
  if (best.p < 50) {
    parts.push(`${name} uppfyller inte majoriteten av kraven hos någon av de tre investerarna. Högst poäng får det hos ${best.who} (${Math.round(best.p)} %), men profilen är svag.`);
  } else {
    parts.push(`${name} passar bäst för ${best.style} – profilen ligger närmast ${best.who} med ${Math.round(best.p)} % av kraven uppfyllda.`);
  }
  if (a.gr.safety !== null) {
    parts.push(a.gr.safety > 0
      ? `Aktien handlas ${pctTxt(a.gr.safety)} under Graham-talet, vilket ger en säkerhetsmarginal.`
      : `Aktien handlas ${pctTxt(-a.gr.safety)} över Graham-talet – ingen säkerhetsmarginal enligt Graham.`);
  }
  const fc = a.fc;
  if (fc.ready && fc.upside !== null) {
    if (fc.upside > 0.15) parts.push(`Framtidsprognosen ger en motiverad kurs på ${kr(fc.fair)}, en uppsida på ${pctTxt(fc.upside)} mot dagens kurs – förutsatt att historisk tillväxt och marginal håller i sig.`);
    else if (fc.upside > -0.15) parts.push(`Framtidsprognosen ger en motiverad kurs på ${kr(fc.fair)}, nära dagens kurs. Förväntningarna verkar rimligt inprisade.`);
    else parts.push(`Framtidsprognosen ger bara ${kr(fc.fair)} per aktie, ${pctTxt(-fc.upside)} under dagens kurs. Marknaden prisar redan in högre tillväxt än bolagets historik pekar på – risk för besvikelse.`);
  } else {
    parts.push('Fyll i fliken Framtidsprognos för att se om tillväxtförväntningarna redan är inprisade.');
  }
  return parts.join(' ');
}

export const fmt = (n, dec = 1) =>
  n === null || n === undefined || !Number.isFinite(n) ? '–' : n.toLocaleString('sv-SE', { minimumFractionDigits: dec, maximumFractionDigits: dec });
export const kr = (n) => (n === null || !Number.isFinite(n) ? '–' : `${fmt(n, n >= 100 ? 0 : 2)} kr`);
export const pctTxt = (x) => (x === null || !Number.isFinite(x) ? '–' : `${fmt(x * 100, 0)} %`);

export const INVESTORS = [
  { key: 'graham', name: 'Benjamin Graham', short: 'Graham', style: 'Värde' },
  { key: 'buffett', name: 'Warren Buffett', short: 'Buffett', style: 'Kvalitet' },
  { key: 'fisher', name: 'Philip Fisher', short: 'Fisher', style: 'Tillväxt' },
];
export function scores(a) {
  return { graham: a.gr.pct, buffett: a.bu.pct, fisher: a.fi.pct, total: a.total };
}
export function bestFit(a) {
  const s = scores(a);
  return INVESTORS.reduce((b, i) => (s[i.key] > s[b.key] ? i : b), INVESTORS[0]);
}

// Köpläge enligt varje teori + samlad dom
export function verdict(a) {
  const up = a.fc.upside;
  const safety = a.gr.safety;
  const p = (x) => `${Math.round(x)} %`;
  const items = [
    {
      key: 'graham', name: 'Benjamin Graham',
      buy: a.gr.pct >= 70 && safety !== null && safety > 0,
      why: safety === null
        ? `Graham-talet går inte att räkna ut (negativ vinst eller eget kapital). ${p(a.gr.pct)} av kraven uppfyllda.`
        : safety > 0
          ? `Kursen ligger ${pctTxt(safety)} under Graham-talet ${kr(a.gr.gNumber)}. ${p(a.gr.pct)} av kraven uppfyllda.`
          : `Kursen ligger ${pctTxt(-safety)} över Graham-talet ${kr(a.gr.gNumber)} – ingen säkerhetsmarginal.`,
    },
    {
      key: 'buffett', name: 'Warren Buffett',
      buy: a.bu.pct >= 80 && (up === null || up > -0.1),
      why: a.bu.pct >= 80
        ? (up !== null && up <= -0.1 ? `Kvalitetsbolag (${p(a.bu.pct)}), men priset ligger över motiverat värde.` : `Kvalitetsbolag till rimligt pris – ${p(a.bu.pct)} av kraven uppfyllda.`)
        : `Når inte Buffetts kvalitetskrav fullt ut (${p(a.bu.pct)}).`,
    },
    {
      key: 'fisher', name: 'Philip Fisher',
      buy: a.fi.pct >= 65 && up !== null && up > 0,
      why: a.fi.pct >= 65
        ? (up !== null && up > 0 ? `Starka tillväxtsignaler (${p(a.fi.pct)}) och ${pctTxt(up)} uppsida i prognosen.` : `Starka tillväxtsignaler (${p(a.fi.pct)}), men tillväxten verkar redan inprisad.`)
        : `Tillväxtsignalerna är för svaga (${p(a.fi.pct)}).`,
    },
  ];
  const n = items.filter((i) => i.buy).length;
  const level = n >= 2 ? 'strong' : n === 1 ? 'buy' : a.total >= 55 ? 'watch' : 'no';
  const label = { strong: 'Starkt köpläge', buy: 'Köpläge', watch: 'Bevaka', no: 'Ej köpläge' }[level];
  return { items, n, level, label, rank: n * 100 + a.total };
}
