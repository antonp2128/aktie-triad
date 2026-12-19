// Analysmotorn: alla regler för Graham, Buffett och Fisher.
// Kursberoende nyckeltal räknas här från live-kursen, så köplägena följer marknaden.

export const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = typeof v === 'number' ? v : parseFloat(String(v).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};
const N = (v) => num(v);

// Status: 'pass' | 'warn' | 'fail' | 'none' (none = saknas, räknas inte)
export const below = (v, limit, slack = 1.2) => { const n = N(v); if (n === null) return 'none'; return n < limit ? 'pass' : n < limit * slack ? 'warn' : 'fail'; };
export const above = (v, limit, slack = 0.8) => { const n = N(v); if (n === null) return 'none'; return n > limit ? 'pass' : n > limit * slack ? 'warn' : 'fail'; };
const yes = (b) => (b ? 'pass' : 'fail');
const clamp = (x) => Math.max(0, Math.min(100, x));
const lin = (v, good, bad) => { const n = N(v); return n === null ? null : clamp(((n - bad) / (good - bad)) * 100); };
const avg = (arr) => { const a = arr.filter((x) => x !== null && x !== undefined && Number.isFinite(x)); return a.length ? a.reduce((s, x) => s + x, 0) / a.length : null; };
const f1 = (x, d = 1) => fmt(N(x), d);
const msek = (x) => (N(x) === null ? '–' : `${fmt(N(x), 0)} MSEK`);
const pct = (x, d = 1) => (N(x) === null ? '–' : `${fmt(N(x), d)} %`);

function pctPass(rows) {
  const valid = rows.filter((r) => r.status !== 'none');
  if (!valid.length) return 0;
  return (valid.reduce((s, r) => s + (r.status === 'pass' ? 1 : r.status === 'warn' ? 0.5 : 0), 0) / valid.length) * 100;
}

// Kursberoende värden från live-kursen
export function live(d) {
  const m = d.m || {}, price = N(d.price), sh = N(d.shares);
  const mcapMsek = price && sh ? price * sh : null; // kurs × miljoner aktier = MSEK
  const pe3 = price && m.eps3 > 0 ? price / m.eps3 : null;
  const pe = price && m.eps > 0 ? price / m.eps : null;
  const pb = price && m.bvps > 0 ? price / m.bvps : null;
  const ev = mcapMsek !== null ? mcapMsek + (N(m.netDebtMsek) ?? 0) : null;
  const evEbit = ev !== null && m.ebitMsek > 0 ? ev / m.ebitMsek : null;
  const oeYield = mcapMsek && N(m.oeMsek) !== null ? (m.oeMsek / mcapMsek) * 100 : null;
  return { price, mcapMsek, pe3, pe, pb, evEbit, oeYield };
}

export function grahamCalc(d) {
  const m = d.m || {}, L = live(d);
  const mult = L.pe3 !== null && L.pb !== null ? L.pe3 * L.pb : null;
  const gNumber = m.eps > 0 && m.bvps > 0 ? Math.sqrt(22.5 * m.eps * m.bvps) : null;
  const safety = gNumber && L.price ? (gNumber - L.price) / gNumber : null;
  let debt = 'none';
  if (N(m.ltDebtMsek) !== null && N(m.netCurrentAssetsMsek) !== null) {
    debt = m.ltDebtMsek <= m.netCurrentAssetsMsek ? 'pass' : m.netCurrentAssetsMsek > 0 && m.ltDebtMsek <= m.netCurrentAssetsMsek * 1.25 ? 'warn' : 'fail';
  }
  const div = N(m.divYears) === null ? 'none' : m.divYears >= 20 ? 'pass' : m.divYears >= 10 ? 'warn' : 'fail';
  const growth = m.epsYears >= 3 ? (N(m.epsGrowth) === null ? 'fail' : m.epsGrowth >= 33 ? 'pass' : m.epsGrowth >= 15 ? 'warn' : 'fail') : 'none';
  const rows = [
    { key: 'size', label: '1. Storlek – omsättning (12 mån)', value: msek(m.revenueMsek), rule: 'minst 2 000 MSEK', status: above(m.revenueMsek, 2000) },
    { key: 'cr', label: '2. Balanslikviditet', value: f1(m.currentRatio, 2), rule: 'minst 2,0', status: above(m.currentRatio, 2), note: 'Omsättningstillgångar / kortfristiga skulder. Saknas ofta för banker.' },
    { key: 'debt', label: '3. Långfristiga skulder mot nettoomsättningstillgångar', value: `${msek(m.ltDebtMsek)} / ${msek(m.netCurrentAssetsMsek)}`, rule: 'skulder ≤ nettoomsättningstillgångar', status: debt },
    { key: 'profit', label: '4. Vinst varje år', value: m.profitYears ? `${m.profitAll ? 'Ja' : 'Nej'}, ${m.profitYears} år` : '–', rule: 'vinst alla år (Graham: 10 år)', status: m.profitYears ? yes(m.profitAll) : 'none', note: m.profitYears && m.profitYears < 10 ? `Gratisdatan räcker till ${m.profitYears} år.` : '' },
    { key: 'div', label: '5. Obruten utdelning', value: N(m.divYears) === null ? '–' : `${m.divYears} år i rad`, rule: 'minst 20 år (10+ = nära)', status: div },
    { key: 'growth', label: '6. Vinsttillväxt per aktie', value: pct(m.epsGrowth, 0), rule: 'minst +33 % (Graham: på 10 år)', status: growth, note: m.epsYears ? `Mätt på ${m.epsYears} års data.` : '' },
    { key: 'pe', label: '7a. P/E på snittvinst (ca 3 år)', value: f1(L.pe3), rule: 'högst 15', status: below(L.pe3, 15) },
    { key: 'pb', label: '7b. P/B', value: f1(L.pb, 2), rule: 'högst 1,5', status: below(L.pb, 1.5) },
    { key: 'mult', label: '7c. P/E × P/B', value: f1(mult), rule: 'högst 22,5', status: below(mult, 22.5) },
  ];
  return { rows, pct: pctPass(rows), gNumber, safety, mult, L };
}

export function buffettCalc(d, fc) {
  const m = d.m || {}, L = live(d);
  const roe = N(m.roeAvg) === null ? 'none' : m.roeAvg > 15 && m.roeStable ? 'pass' : m.roeAvg > 12 ? 'warn' : 'fail';
  const fin = /financial/i.test(d.sector || '');
  const nd = N(m.ndEbitda), de = N(m.debtEquity);
  let debt = 'none';
  if (!fin && (nd !== null || de !== null)) {
    const ok = [nd === null ? null : nd < 2, de === null ? null : de < 0.5].filter((x) => x !== null);
    const good = ok.filter(Boolean).length;
    debt = de !== null && de > 1 ? 'fail' : good === ok.length ? 'pass' : good > 0 ? 'warn' : 'fail'; // skuld > eget kapital = underkänt
  }
  let margin = above(m.opMargin, 15);
  if (m.marginTrend === 'fallande' && margin !== 'none') margin = 'fail'; // fallande marginal = underkänt
  const dil = N(m.dilution) === null ? 'none' : m.dilution <= 2 ? 'pass' : m.dilution <= 5 ? 'warn' : 'fail';
  let price = 'none';
  if (L.evEbit !== null || L.oeYield !== null) {
    price = (L.evEbit !== null && L.evEbit > 0 && L.evEbit < 15) || (L.oeYield !== null && L.oeYield > 6) ? 'pass'
      : (L.evEbit !== null && L.evEbit > 0 && L.evEbit < 18) || (L.oeYield !== null && L.oeYield > 5) ? 'warn' : 'fail';
  }
  const rows = [
    { key: 'roe', label: '1. Avkastning på eget kapital (snitt)', value: pct(m.roeAvg), rule: 'över 15 % och stabil', status: roe, note: m.roeYears ? `${m.roeYears} mätpunkter, ${m.roeStable ? 'aldrig under 10 %' : 'ojämn'}.` : '' },
    { key: 'rotc', label: '2. Avkastning på materiellt kapital', value: pct(m.rotc), rule: 'över 20 %', status: above(m.rotc, 20), note: 'Rörelseresultat / (eget kapital + skulder − goodwill och immateriella tillgångar).' },
    { key: 'debt', label: '3. Låg skuld', value: fin ? '–' : `${f1(nd, 2)}x / ${f1(de, 2)}`, rule: 'nettoskuld/EBITDA < 2,0 och skuldsättningsgrad < 0,5 (över 1,0 = underkänt)', status: debt, note: fin ? 'Banker och finansbolag lånar som affärsmodell – kravet räknas inte.' : '' },
    { key: 'oe', label: '4. Ägarresultat positivt och växande', value: m.oeYears >= 2 ? `${m.oeGrowing ? 'Ja' : 'Nej'} (${msek(m.oeMsek)} senaste 12 mån)` : '–', rule: 'Ja', status: m.oeYears >= 2 ? yes(m.oeGrowing) : 'none', note: 'Nettovinst + avskrivningar − investeringar.' },
    { key: 'fcf', label: '5. Fritt kassaflöde positivt alla år', value: m.fcfYears >= 2 ? `${m.fcfPositive ? 'Ja' : 'Nej'}, ${m.fcfYears} år` : '–', rule: 'Ja', status: m.fcfYears >= 2 ? yes(m.fcfPositive) : 'none' },
    { key: 'margin', label: '6. Rörelsemarginal', value: `${pct(m.opMargin)}${m.marginTrend ? `, ${m.marginTrend}` : ''}`, rule: 'över 15 %, stabil eller stigande (fallande = underkänt)', status: margin },
    { key: 'dil', label: '7. Egenfinansierad tillväxt – ändring i antal aktier', value: pct(m.dilution), rule: 'högst +2 %', status: dil },
    { key: 'price', label: '8. Vettigt pris', value: `EV/EBIT ${f1(L.evEbit)} · ägarresultat ${pct(L.oeYield)}`, rule: 'EV/EBIT < 15 eller ägarresultatsavkastning > 6 %', status: price },
  ];
  return { rows, pct: pctPass(rows), L };
}

export const FISHER_POINTS = [
  { key: 'P1', q: 'Marknad för flera års stark försäljningstillväxt' },
  { key: 'P2', q: 'Nya produkter när nuvarande tillväxt mattas' },
  { key: 'P3', q: 'Effektiv forskning och utveckling' },
  { key: 'P4', q: 'Säljorganisation bättre än konkurrenternas' },
  { key: 'P5', q: 'Sunda vinstmarginaler' },
  { key: 'P6', q: 'Ledningen förbättrar marginalerna' },
  { key: 'P7', q: 'Goda relationer med de anställda' },
  { key: 'P8', q: 'Goda relationer inom ledningen' },
  { key: 'P9', q: 'Kompetent ledning på djupet' },
  { key: 'P10', q: 'God kostnadskontroll och redovisning' },
  { key: 'P11', q: 'Fördelar mot konkurrenterna i branschen' },
  { key: 'P12', q: 'Långsiktigt fokus på vinst' },
  { key: 'P13', q: 'Tillväxt utan stor utspädning' },
  { key: 'P14', q: 'Öppen ledning även vid motgångar' },
  { key: 'P15', q: 'Hederlig och etisk ledning' },
];
const band = (v, steps) => { const n = N(v); if (n === null) return null; for (const [lim, p] of steps) if (n >= lim) return p; return 1; };
const bandLow = (v, steps) => { const n = N(v); if (n === null) return null; for (const [lim, p] of steps) if (n <= lim) return p; return 1; };

export function fisherCalc(d) {
  const m = d.m || {}, ai = d.ai || null;
  const q = {};
  q.P1 = { score: band(m.revCagr, [[10, 5], [7, 4], [4, 3], [0, 2]]), why: `Omsättningen växer ${pct(m.revCagr)} per år (${m.revYears || 0} år).` };
  let p2 = null;
  if (N(m.revRecent) !== null) p2 = m.revRecent >= 10 ? 5 : m.revRecent > 0 && (N(m.revCagr) === null || m.revRecent >= m.revCagr - 2) ? 4 : m.revRecent > 0 ? 3 : m.revRecent > -5 ? 2 : 1;
  q.P2 = { score: p2, why: `Senaste årets tillväxt ${pct(m.revRecent)} mot snittet ${pct(m.revCagr)}.` };
  q.P3 = { score: N(m.rdShare) === null ? null : m.rdShare >= 5 && m.opMargin >= 15 ? 5 : m.rdShare >= 3 && m.opMargin >= 10 ? 4 : m.rdShare >= 1 ? 3 : 2, why: N(m.rdShare) === null ? 'Bolaget redovisar inte FoU separat.' : `FoU är ${pct(m.rdShare)} av omsättningen, rörelsemarginal ${pct(m.opMargin)}.` };
  const diff = N(m.opMargin) !== null && N(m.sectorMargin) !== null ? m.opMargin - m.sectorMargin : null;
  q.P5 = { score: diff !== null ? band(diff, [[5, 5], [1, 4], [-2, 3], [-6, 2]]) : band(m.opMargin, [[20, 5], [15, 4], [10, 3], [5, 2]]), why: diff !== null ? `Rörelsemarginal ${pct(m.opMargin)} mot branschens ${pct(m.sectorMargin)}.` : `Rörelsemarginal ${pct(m.opMargin)}.` };
  q.P6 = { score: m.marginTrend ? { stigande: 5, stabil: 4, fallande: 2 }[m.marginTrend] : null, why: `Rörelsemarginalen är ${m.marginTrend || 'okänd'} (${pct(m.opMarginFirst)} → ${pct(m.opMargin)}).` };
  let p10 = bandLow(m.grossStd, [[1, 5], [2, 4], [4, 3], [7, 2]]);
  if (m.bigImpairment) p10 = Math.max(1, (p10 ?? 3) - 2);
  q.P10 = { score: p10, why: `${N(m.grossStd) === null ? 'Bruttomarginal redovisas inte.' : `Bruttomarginalen varierar ±${f1(m.grossStd)} procentenheter mellan åren.`}${m.bigImpairment ? ' Stora nedskrivningar något år drar ner.' : ''}` };
  q.P12 = { score: band(m.investKept, [[0.9, 5], [0.8, 4], [0.65, 3], [0.5, 2]]), why: N(m.investKept) === null ? 'För lite data om investeringar.' : `Sämsta årets investeringar (inkl. FoU) var ${fmt(m.investKept * 100, 0)} % av snittet.` };
  q.P13 = { score: bandLow(m.dilution, [[0.5, 5], [2, 4], [5, 3], [10, 2]]), why: `Antalet aktier har ändrats ${pct(m.dilution)}.` };
  for (const k of ['P4', 'P7', 'P8', 'P9', 'P11', 'P14', 'P15']) {
    q[k] = ai && ai[k] ? { score: ai[k].score, why: ai[k].why, ai: true } : { score: null, why: 'AI-bedömning saknas än.', ai: true };
  }
  const rows = FISHER_POINTS.map((p) => ({ ...p, ...q[p.key] }));
  const scored = rows.filter((r) => r.score !== null && r.score !== undefined);
  const pctV = scored.length ? (scored.reduce((s, r) => s + (r.score - 1), 0) / (scored.length * 4)) * 100 : 0;
  return { rows, pct: pctV, scored: scored.length, aiCount: rows.filter((r) => r.ai && r.score !== null).length, summary: ai?.summary || '' };
}

export function forecastCalc(d) {
  const f = d.forecast || {}, m = d.m || {};
  const rev = N(f.revenue), g = N(f.growth) ?? 0, mg = N(f.margin), tpe = N(f.targetPE);
  const r = (N(f.discount) ?? 10) / 100, shares = N(d.shares), price = N(d.price), eps0 = N(m.eps);
  if (rev === null || mg === null || !shares) return { ready: false, years: [], upside: null, fair: null };
  // Tillväxten avtar år för år mot högst 3 % i år 5 (försiktigt, som i en DCF-modell)
  const gLong = f.growthOverridden ? g : Math.min(g, 3); // eget antagande gäller hela perioden
  let revenue = rev;
  const years = [1, 2, 3, 4, 5].map((t) => {
    const gt = g + ((gLong - g) * (t - 1)) / 4;
    revenue *= 1 + gt / 100;
    const profit = revenue * (mg / 100);
    return { year: `År ${t}`, growth: gt, revenue: Math.round(revenue), profit: Math.round(profit), eps: profit / shares };
  });
  const pe0 = price && eps0 > 0 ? price / eps0 : null;
  const fpe1 = price && years[0].eps > 0 ? price / years[0].eps : null;
  const fpe3 = price && years[2].eps > 0 ? price / years[2].eps : null;
  const value5 = tpe ? years[4].eps * tpe : null;
  const fair = value5 !== null ? value5 / Math.pow(1 + r, 5) : null;
  const upside = fair !== null && price ? fair / price - 1 : null;
  return { ready: true, years, pe0, fpe1, fpe3, value5, fair, upside };
}

// Värdefälla: tecken på att ett "billigt" bolag är billigt av en anledning
export function trapCheck(d) {
  const m = d.m || {}, price = N(d.price), hi = N(m.high52);
  const signals = [];
  const dd = price && hi ? 1 - price / hi : null;
  if (dd !== null && dd >= 0.4) signals.push({ key: 'dd', text: `Kursen har fallit ${fmt(dd * 100, 0)} % från årshögsta (${kr(hi)}).` });
  if (m.marginTrend === 'fallande') signals.push({ key: 'margin', text: `Rörelsemarginalen faller (${pct(m.opMarginFirst)} → ${pct(m.opMargin)}).` });
  if (N(m.revRecent) !== null && (m.revRecent < 0 || (N(m.revCagr) !== null && m.revCagr > 0 && m.revRecent < m.revCagr * 0.6)))
    signals.push({ key: 'growth', text: `Tillväxten bromsar in: ${pct(m.revRecent)} senaste året mot ${pct(m.revCagr)} i snitt.` });
  const news = d.ai?.news;
  if (news && news.sentiment === 'negativ') signals.push({ key: 'news', text: `Negativa nyheter: ${news.summary}` });
  const level = signals.length >= 3 ? 'high' : signals.length === 2 ? 'medium' : signals.length === 1 ? 'low' : 'none';
  return { signals, level, drawdown: dd };
}

export function analyze(d) {
  const fc = forecastCalc(d);
  const gr = grahamCalc(d), bu = buffettCalc(d, fc), fi = fisherCalc(d);
  const m = d.m || {};
  const sc = (k) => { const r = fi.rows.find((x) => x.key === k); return r && r.score ? (r.score - 1) * 25 : null; };
  const radar = [
    { axis: 'Djupvärde', short: 'Värde', v: avg([lin(gr.L.pe3, 8, 30), lin(gr.L.pb, 1, 6), gr.safety === null ? null : lin(gr.safety * 100, 40, -60)]) },
    { axis: 'Finansiell trygghet', short: 'Trygghet', v: avg([lin(m.currentRatio, 2.5, 0.8), lin(m.ndEbitda, 0, 4), lin(m.debtEquity, 0, 1.5)]) },
    { axis: 'Lönsamhet', short: 'Lönsamhet', v: avg([lin(m.roeAvg, 25, 5), lin(m.rotc, 30, 5), lin(m.opMargin, 25, 3)]) },
    { axis: 'Kassaflöde', short: 'Kassaflöde', v: (m.fcfPositive ? 40 : 0) + (m.oeGrowing ? 40 : 0) + (m.profitAll ? 20 : 0) },
    { axis: 'Tillväxtpotential', short: 'Tillväxt', v: avg([sc('P1'), sc('P2'), sc('P3'), lin(d.forecast?.growth, 15, 0)]) },
    { axis: 'Ledningskvalitet', short: 'Ledning', v: avg([sc('P8'), sc('P9'), sc('P14'), sc('P15'), sc('P12'), sc('P13')]) },
  ].map((x) => ({ ...x, v: Math.round(x.v ?? 0) }));
  return { gr, bu, fi, fc, radar, trap: trapCheck(d), total: (gr.pct + bu.pct + fi.pct) / 3 };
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
  if (a.trap && (a.trap.level === 'high' || a.trap.level === 'medium')) {
    parts.push(`Varning för värdefälla: ${a.trap.signals.length} tecken på att aktien kan vara billig av en anledning – siffrorna bakåt ser bättre ut än läget framåt.`);
  }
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
    parts.push('Det finns för lite data för en framtidsprognos.');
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
  let n = items.filter((i) => i.buy).length;
  let level = n >= 2 ? 'strong' : n === 1 ? 'buy' : a.total >= 55 ? 'watch' : 'no';
  // Värdefälle-varning begränsar domen: 2 tecken = högst "Köpläge", 3+ = högst "Bevaka"
  const trap = a.trap?.level;
  if (trap === 'medium' && level === 'strong') level = 'buy';
  if (trap === 'high' && (level === 'strong' || level === 'buy')) { level = 'watch'; n = 0; }
  const label = { strong: 'Starkt köpläge', buy: 'Köpläge', watch: 'Bevaka', no: 'Ej köpläge' }[level];
  return { items, n, level, label, trap: a.trap, rank: n * 100 + a.total - (a.trap?.signals.length || 0) * 15 };
}
