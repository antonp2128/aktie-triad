import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import {
  Landmark, ShieldCheck, Sprout, TrendingUp, LayoutDashboard, CheckCircle2, AlertTriangle,
  XCircle, Circle, Star, ArrowLeft, ArrowUpDown, Info, Search, RotateCcw, Trophy, RefreshCw,
} from 'lucide-react';
import {
  FISHER_BLOCKS, INVESTORS, analyze, conclusion, bestFit, scores, num, fmt, kr, pctTxt,
} from './data.js';

const LS_EDITS = 'triad.edits.v1';
const LS_FAV = 'triad.favs.v1';

const load = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* privat läge */ } };
const clone = (o) => JSON.parse(JSON.stringify(o));

const TABS = [
  { id: 'graham', label: 'Benjamin Graham', sub: 'Värde', icon: Landmark },
  { id: 'buffett', label: 'Warren Buffett', sub: 'Kvalitet', icon: ShieldCheck },
  { id: 'fisher', label: 'Philip Fisher', sub: 'Tillväxt', icon: Sprout },
  { id: 'forecast', label: 'Framtidsprognos', sub: '5-årsestimat', icon: TrendingUp },
  { id: 'total', label: 'Totalanalys', sub: 'slutsats', icon: LayoutDashboard },
];

const sgn = (x) => (x === null || x === undefined ? '–' : `${x > 0 ? '+' : ''}${pctTxt(x)}`);
const dateTxt = (iso) => {
  try { return new Date(iso).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return iso; }
};

/* ---------- Små byggstenar ---------- */

const STATUS = {
  pass: { cls: 'text-pass bg-pass/10 border-pass/30', icon: CheckCircle2, txt: 'Godkänt' },
  warn: { cls: 'text-warn bg-warn/10 border-warn/30', icon: AlertTriangle, txt: 'Nära gränsen' },
  fail: { cls: 'text-fail bg-fail/10 border-fail/30', icon: XCircle, txt: 'Ej godkänt' },
  none: { cls: 'text-muted bg-line/40 border-line', icon: Circle, txt: 'Saknar data' },
};

function Pill({ status }) {
  const s = STATUS[status];
  const I = s.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium whitespace-nowrap ${s.cls}`}>
      <I size={14} aria-hidden="true" className="flex-none" />{s.txt}
    </span>
  );
}

function Card({ title, icon: I, children, className = '', aside }) {
  return (
    <section className={`rounded-2xl border border-line bg-card p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,27,45,0.06)] ${className}`}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          {title && <h3 className="flex items-center gap-2 text-base font-semibold">{I && <I size={18} className="text-primary" />}{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

function NumInput({ id, label, value, onChange, suffix, hint, status, step = 'any' }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{label}</label>
        {status && <Pill status={status} />}
      </div>
      <div className="flex items-stretch rounded-xl border border-line bg-bg focus-within:ring-2 focus-within:ring-primary/40">
        <input
          id={id} inputMode="decimal" type="text" step={step}
          value={value} onChange={(e) => onChange(e.target.value)}
          className="h-11 w-full rounded-xl bg-transparent px-3 text-base outline-none"
        />
        {suffix && <span className="flex items-center pr-3 text-sm text-muted whitespace-nowrap">{suffix}</span>}
      </div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Toggle({ id, label, checked, onChange }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-bg px-4 py-3">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="flex items-center gap-3">
        <span className={`text-sm font-semibold ${checked ? 'text-pass' : 'text-fail'}`}>{checked ? 'Ja' : 'Nej'}</span>
        <button
          id={id} role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
          className={`relative h-7 w-12 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${checked ? 'bg-pass' : 'bg-line'}`}
        >
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${checked ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value, tone = 'ink', note, small }) {
  const tones = { ink: 'text-ink', pass: 'text-pass', warn: 'text-warn', fail: 'text-fail', primary: 'text-primary' };
  return (
    <div className="rounded-xl border border-line bg-bg p-4">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className={`mt-1 font-semibold tabular-nums ${small ? 'text-lg' : 'text-2xl whitespace-nowrap'} ${tones[tone]}`}>{value}</div>
      {note && <div className="mt-1 text-xs text-muted">{note}</div>}
    </div>
  );
}

function Checklist({ rows }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-3 py-2.5">
          <span className="text-sm">{r.label} <span className="text-muted whitespace-nowrap">({r.rule})</span></span>
          <Pill status={r.status} />
        </li>
      ))}
    </ul>
  );
}

function ScoreBar({ label, pct }) {
  const tone = pct >= 70 ? 'bg-pass' : pct >= 40 ? 'bg-warn' : 'bg-fail';
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{label}</span><span className="tabular-nums">{fmt(pct, 0)} %</span></div>
      <div className="h-2.5 rounded-full bg-line/60"><div className={`h-2.5 rounded-full ${tone} transition-all`} style={{ width: `${Math.max(2, pct)}%` }} /></div>
    </div>
  );
}

const toneFor = (pct) => (pct >= 70 ? 'pass' : pct >= 40 ? 'warn' : 'fail');

/* ---------- Flikar ---------- */

function GrahamTab({ d, set, a }) {
  const g = d.graham;
  const up = (k) => (v) => set((x) => { x.graham[k] = v; });
  const r = Object.fromEntries(a.gr.rows.map((x) => [x.key, x.status]));
  const s = a.gr.safety;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card title="Djupvärde & säkerhetsmarginal" icon={Landmark}>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumInput id="g-pe" label="P/E-tal (3 års snitt)" value={g.pe3} onChange={up('pe3')} status={r.pe} hint="Godkänt under 15" />
          <NumInput id="g-pb" label="P/B-tal (pris / eget kapital)" value={g.pb} onChange={up('pb')} status={r.pb} hint="Godkänt under 1,5" />
          <NumInput id="g-eps" label="Vinst per aktie (EPS)" value={g.eps} onChange={up('eps')} suffix="kr" />
          <NumInput id="g-bvps" label="Eget kapital per aktie (BVPS)" value={g.bvps} onChange={up('bvps')} suffix="kr" />
          <NumInput id="g-cr" label="Balanslikviditet (current ratio)" value={g.currentRatio} onChange={up('currentRatio')} status={r.cr} hint="Godkänt över 2,0" />
        </div>
        <div className="mt-5 grid gap-3">
          <Toggle id="g-p10" label={`Positiv vinst alla redovisade år${d.years ? ` (${d.years} års data)` : ''}`} checked={g.profit10y} onChange={up('profit10y')} />
          <Toggle id="g-div" label={`Utdelning minst 10 år i rad${d.divYears !== undefined ? ` (just nu ${d.divYears} år)` : ''}`} checked={g.dividends} onChange={up('dividends')} />
        </div>
      </Card>
      <div className="grid grid-cols-1 content-start gap-5">
        <Card title="Grahams beräkningar">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Stat label="Graham-multipel (P/E × P/B)" value={fmt(a.gr.multiple, 1)} tone={r.mult === 'pass' ? 'pass' : r.mult === 'none' ? 'ink' : r.mult} note="Godkänt under 22,5" />
            <Stat label="Graham-talet (inneboende värde)" value={kr(a.gr.gNumber)} tone="primary" note="√(22,5 × EPS × BVPS)" />
            <Stat label="Aktuell kurs" value={kr(num(d.price))} />
            <Stat label="Säkerhetsmarginal" value={s === null ? '–' : `${s > 0 ? '+' : ''}${pctTxt(s)}`} tone={s === null ? 'ink' : s > 0.25 ? 'pass' : s > 0 ? 'warn' : 'fail'} note={s === null ? 'Kräver positiv EPS, BVPS och kurs' : s > 0 ? 'Kursen ligger under Graham-talet' : 'Kursen ligger över Graham-talet'} />
          </div>
        </Card>
        <Card title="Grahams krav" aside={<span className="text-sm font-semibold tabular-nums">{fmt(a.gr.pct, 0)} % uppfyllt</span>}>
          <Checklist rows={a.gr.rows} />
        </Card>
      </div>
    </div>
  );
}

function BuffettTab({ d, set, a }) {
  const b = d.buffett;
  const up = (k) => (v) => set((x) => { x.buffett[k] = v; });
  const r = Object.fromEntries(a.bu.rows.map((x) => [x.key, x.status]));
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <Card title="Kvalitet & vallgrav (moat)" icon={ShieldCheck}>
        <div className="grid gap-4 sm:grid-cols-2">
          <NumInput id="b-roe" label="ROE (5 års snitt)" value={b.roe5} onChange={up('roe5')} suffix="%" status={r.roe} hint="Godkänt över 15 %" />
          <NumInput id="b-om" label="Rörelsemarginal" value={b.opMargin} onChange={up('opMargin')} suffix="%" status={r.om} hint="Över 15 % och stabil/stigande" />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Marginalens trend</span>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-line bg-bg p-1" role="radiogroup" aria-label="Marginalens trend">
              {['stigande', 'stabil', 'fallande'].map((t) => (
                <button key={t} role="radio" aria-checked={b.marginTrend === t} onClick={() => up('marginTrend')(t)}
                  className={`h-9 rounded-lg text-sm capitalize focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${b.marginTrend === t ? 'bg-primary text-card font-semibold' : 'text-muted hover:text-ink'}`}>{t}</button>
              ))}
            </div>
          </div>
          <NumInput id="b-nd" label="Nettoskuld / EBITDA" value={b.netDebtEbitda} onChange={up('netDebtEbitda')} suffix="x" status={r.nd} hint="Godkänt under 2,0x. Nettokassa = negativt tal" />
          <NumInput id="b-ev" label="Värdering (EV/EBIT)" value={b.evEbit} onChange={up('evEbit')} status={r.ev} hint="Godkänt under 15 – rimligt pris på kvalitet" />
        </div>
        <div className="mt-5">
          <Toggle id="b-fcf" label="Fritt kassaflöde positivt och växande senaste 5 åren" checked={b.fcfGrowing} onChange={up('fcfGrowing')} />
        </div>
      </Card>
      <Card title="Buffetts krav" aside={<span className="text-sm font-semibold tabular-nums">{fmt(a.bu.pct, 0)} % uppfyllt</span>} className="content-start self-start">
        <Checklist rows={a.bu.rows} />
        <p className="mt-4 flex gap-2 rounded-xl bg-bg p-3 text-sm text-muted"><Info size={16} className="mt-0.5 shrink-0" />Gult betyder att värdet ligger inom 20 % från gränsen, eller att marginalen är hög men fallande.</p>
      </Card>
    </div>
  );
}

function FisherTab({ d, set, a }) {
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-5 lg:grid-cols-3">
        {FISHER_BLOCKS.map((blk) => {
          const st = d.fisher[blk.key];
          const avgB = a.fi.blocks.find((x) => x.key === blk.key).avg;
          return (
            <Card key={blk.key} title={blk.title} icon={Sprout} aside={<span className={`text-sm font-semibold tabular-nums text-${toneFor(((avgB - 1) / 4) * 100)}`}>{fmt(avgB, 1)} / 5</span>}>
              <div className="grid grid-cols-1 gap-5">
                {blk.questions.map((q, i) => (
                  <div key={i}>
                    <label htmlFor={`f-${blk.key}-${i}`} className="text-sm">{q}</label>
                    <div className="mt-2 flex items-center gap-3">
                      <input id={`f-${blk.key}-${i}`} type="range" min="1" max="5" step="1" value={st.scores[i]}
                        onChange={(e) => set((x) => { x.fisher[blk.key].scores[i] = Number(e.target.value); })}
                        className="h-11 w-full accent-[rgb(var(--primary))]" />
                      <span className="w-6 text-right text-lg font-semibold tabular-nums">{st.scores[i]}</span>
                    </div>
                    <div className="flex justify-between text-xs text-muted"><span>Svagt</span><span>Utmärkt</span></div>
                  </div>
                ))}
                <div>
                  <label htmlFor={`f-${blk.key}-note`} className="text-sm font-medium">Underlag och anteckningar</label>
                  <textarea id={`f-${blk.key}-note`} rows={3} value={st.note}
                    onChange={(e) => set((x) => { x.fisher[blk.key].note = e.target.value; })}
                    placeholder="Vad säger kunder, konkurrenter, före detta anställda?"
                    className="mt-1.5 w-full rounded-xl border border-line bg-bg p-3 text-base outline-none focus:ring-2 focus:ring-primary/40" />
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <Card>
        <ScoreBar label="Fishers samlade bedömning" pct={a.fi.pct} />
        <p className="mt-3 text-sm text-muted">Fisher var en kvalitativ investerare. Poängen här är räknad ur siffror: tillväxt, FoU-andel, marginaltrend, utspädning, vinst- och utdelningshistorik och ROE. Ledningens integritet och säljkraft går inte att mäta automatiskt, så dra gärna i reglagen när du vet mer.</p>
      </Card>
    </div>
  );
}

function ForecastTab({ d, set, a }) {
  const f = d.forecast;
  const fc = a.fc;
  const up = (k) => (v) => set((x) => { x.forecast[k] = v; });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <Card title="Dina antaganden" icon={TrendingUp} className="self-start">
        <div className="grid gap-4">
          <NumInput id="p-rev" label="Nuvarande omsättning" value={f.revenue} onChange={up('revenue')} suffix="MSEK" />
          <div>
            <div className="flex justify-between"><label htmlFor="p-g" className="text-sm font-medium">Förväntad årlig omsättningstillväxt</label><span className="text-sm font-semibold tabular-nums">{fmt(num(f.growth), 1)} %</span></div>
            <input id="p-g" type="range" min="0" max="30" step="0.5" value={num(f.growth) ?? 0} onChange={(e) => up('growth')(Number(e.target.value))} className="h-11 w-full accent-[rgb(var(--primary))]" />
            <div className="flex justify-between text-xs text-muted"><span>0 %</span><span>30 %</span></div>
          </div>
          <NumInput id="p-m" label="Förväntad framtida vinstmarginal (netto)" value={f.margin} onChange={up('margin')} suffix="%" />
          <NumInput id="p-pe" label="Mål-P/E om 5 år" value={f.targetPE} onChange={up('targetPE')} />
          <NumInput id="p-r" label="Avkastningskrav / diskonteringsränta" value={f.discount} onChange={up('discount')} suffix="%" />
          <p className="text-xs text-muted">Förifyllt från bolagets historik: tillväxt = snittet senaste åren (max 20 %), marginal = snittet av nettomarginalen, mål-P/E = dagens P/E inom 8–25. Ändra fritt. Räknar med {fmt(num(d.shares), 0)} miljoner aktier.</p>
        </div>
      </Card>
      <div className="grid grid-cols-1 content-start gap-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Motiverad kurs idag" value={kr(fc.fair)} tone="primary" note={fc.value5 ? `Värde om 5 år: ${kr(fc.value5)}` : 'Fyll i antagandena'} />
          <Stat label="Uppsida mot kurs" value={fc.upside === null || fc.upside === undefined ? '–' : `${fc.upside > 0 ? '+' : ''}${pctTxt(fc.upside)}`} tone={fc.upside == null ? 'ink' : fc.upside > 0.15 ? 'pass' : fc.upside > -0.15 ? 'warn' : 'fail'} note={`Aktuell kurs ${kr(num(d.price))}`} />
          <Stat small label="P/E idag → År 1 → År 3" value={`${fmt(fc.pe0, 1)} → ${fmt(fc.fpe1, 1)} → ${fmt(fc.fpe3, 1)}`} note="Forward P/E på dagens kurs" />
        </div>
        <Card title="Beräknad omsättning och nettovinst (MSEK)">
          {fc.ready ? (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fc.years} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#8a94a6" strokeOpacity={0.25} vertical={false} />
                  <XAxis dataKey="year" tick={{ fill: '#8a94a6', fontSize: 13 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#8a94a6', fontSize: 12 }} axisLine={false} tickLine={false} width={64} tickFormatter={(v) => v.toLocaleString('sv-SE')} />
                  <Tooltip formatter={(v) => `${Number(v).toLocaleString('sv-SE')} MSEK`} contentStyle={{ borderRadius: 12, border: '1px solid #d5dbe5', fontSize: 13 }} cursor={{ fill: '#8a94a6', fillOpacity: 0.1 }} />
                  <Legend wrapperStyle={{ fontSize: 13 }} />
                  <Bar dataKey="revenue" name="Omsättning" fill="#3b5b8c" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="profit" name="Nettovinst" fill="#10a874" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-muted">Fyll i omsättning, vinstmarginal och antal aktier för att se prognosen.</p>}
        </Card>
        {fc.ready && (
          <Card title="Prognostabell">
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-muted"><th className="py-2 font-medium">År</th><th className="py-2 text-right font-medium">Omsättning</th><th className="py-2 text-right font-medium">Nettovinst</th><th className="py-2 text-right font-medium">EPS</th><th className="py-2 text-right font-medium">P/E på dagens kurs</th></tr></thead>
                <tbody className="divide-y divide-line">
                  {fc.years.map((y) => (
                    <tr key={y.year} className="tabular-nums"><td className="py-2">{y.year}</td><td className="py-2 text-right whitespace-nowrap">{fmt(y.revenue, 0)}</td><td className="py-2 text-right whitespace-nowrap">{fmt(y.profit, 0)}</td><td className="py-2 text-right whitespace-nowrap">{fmt(y.eps, 2)} kr</td><td className="py-2 text-right">{num(d.price) && y.eps > 0 ? fmt(num(d.price) / y.eps, 1) : '–'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}

function TotalTab({ d, a }) {
  const [narrow, setNarrow] = useState(() => window.innerWidth < 520);
  useEffect(() => { const on = () => setNarrow(window.innerWidth < 520); window.addEventListener('resize', on); return () => window.removeEventListener('resize', on); }, []);
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="grid gap-3 sm:grid-cols-3">
        {[['Benjamin Graham', a.gr.pct], ['Warren Buffett', a.bu.pct], ['Philip Fisher', a.fi.pct]].map(([n, p]) => (
          <Stat key={n} label={n} value={`${fmt(p, 0)} %`} tone={toneFor(p)} note="av kraven uppfyllda" />
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Bolagets profil">
          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={a.radar} outerRadius={narrow ? '62%' : '70%'}>
                <PolarGrid stroke="#8a94a6" strokeOpacity={0.35} />
                <PolarAngleAxis dataKey={narrow ? 'short' : 'axis'} tick={{ fill: '#8a94a6', fontSize: 12 }} />
                <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                <Radar dataKey="v" name={d.name} stroke="#3b5b8c" fill="#3b5b8c" fillOpacity={0.3} strokeWidth={2} />
                <Tooltip formatter={(v) => `${v} / 100`} contentStyle={{ borderRadius: 12, border: '1px solid #d5dbe5', fontSize: 13 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <div className="grid grid-cols-1 content-start gap-5">
          <Card title="Automatisk slutsats" icon={Info}>
            <p className="text-[15px] leading-relaxed">{conclusion(d, a)}</p>
          </Card>
          <Card>
            <div className="grid gap-4">
              <ScoreBar label="Graham – värde" pct={a.gr.pct} />
              <ScoreBar label="Buffett – kvalitet" pct={a.bu.pct} />
              <ScoreBar label="Fisher – tillväxt" pct={a.fi.pct} />
              <ScoreBar label="Totalt" pct={a.total} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

/* ---------- Topplista ---------- */

function Picks({ rows, open }) {
  const groups = [{ key: 'total', name: 'Starkast totalt', style: 'Alla tre' }, ...INVESTORS];
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {groups.map((g) => {
        const top = [...rows].sort((p, q) => q.s[g.key] - p.s[g.key] || q.s.total - p.s.total).slice(0, 3);
        return (
          <Card key={g.key} title={g.key === 'total' ? g.name : `${g.short} – ${g.style.toLowerCase()}`} icon={g.key === 'total' ? Trophy : TABS.find((t) => t.id === g.key).icon}>
            <ol className="grid gap-2">
              {top.map((r, i) => (
                <li key={r.c.id}>
                  <button onClick={() => open(r.c.ticker)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-bg px-3 py-2.5 text-left hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
                    <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{i + 1}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.c.name}</span><span className="block text-xs text-muted">{r.c.ticker} · {kr(r.c.price)}</span></span>
                    <span className={`text-sm font-semibold tabular-nums text-${toneFor(r.s[g.key])}`}>{fmt(r.s[g.key], 0)} %</span>
                  </button>
                </li>
              ))}
            </ol>
          </Card>
        );
      })}
    </div>
  );
}

function ListView({ data, rows, open, favs, toggleFav }) {
  const [q, setQ] = useState('');
  const [seg, setSeg] = useState('Alla');
  const [onlyFav, setOnlyFav] = useState(false);
  const [sort, setSort] = useState({ key: 'total', dir: -1 });
  const cols = [
    { key: 'name', label: 'Bolag' }, { key: 'price', label: 'Kurs' }, { key: 'graham', label: 'Graham' }, { key: 'buffett', label: 'Buffett' },
    { key: 'fisher', label: 'Fisher' }, { key: 'total', label: 'Totalt' }, { key: 'safety', label: 'Säkerhetsmarg.' }, { key: 'upside', label: 'Uppsida 5 år' },
  ];
  const val = (r, k) => (k === 'name' ? r.c.name : k === 'price' ? r.c.price : k === 'safety' ? r.a.gr.safety : k === 'upside' ? r.a.fc.upside : r.s[k]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => seg === 'Alla' || r.c.segment === seg)
      .filter((r) => !onlyFav || favs.includes(r.c.ticker))
      .filter((r) => !needle || r.c.name.toLowerCase().includes(needle) || r.c.ticker.toLowerCase().includes(needle) || (r.c.sector || '').toLowerCase().includes(needle))
      .sort((p, x) => {
        const A = val(p, sort.key), B = val(x, sort.key);
        if (typeof A === 'string') return A.localeCompare(B, 'sv') * sort.dir;
        return ((A ?? -Infinity) - (B ?? -Infinity)) * sort.dir;
      });
  }, [rows, q, seg, onlyFav, favs, sort]);

  return (
    <div className="grid grid-cols-1 gap-6">
      <div>
        <h2 className="mb-3 text-lg font-semibold">Dagens förslag</h2>
        <Picks rows={rows} open={open} />
      </div>
      <Card title={`Alla bolag (${shown.length})`} aside={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-11 items-center gap-2 rounded-xl border border-line bg-bg px-3 focus-within:ring-2 focus-within:ring-primary/40">
            <Search size={16} className="text-muted" />
            <label htmlFor="q" className="sr-only">Sök bolag</label>
            <input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Sök bolag eller bransch" className="w-44 bg-transparent text-base outline-none" />
          </div>
          <label htmlFor="seg" className="sr-only">Segment</label>
          <select id="seg" value={seg} onChange={(e) => setSeg(e.target.value)} className="h-11 rounded-xl border border-line bg-bg px-3 text-base focus:outline-none focus:ring-2 focus:ring-primary/40">
            {['Alla', 'Large Cap', 'Mid Cap'].map((s) => <option key={s}>{s}</option>)}
          </select>
          <button onClick={() => setOnlyFav((v) => !v)} aria-pressed={onlyFav} className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${onlyFav ? 'border-warn bg-warn/10 text-warn' : 'border-line bg-bg'}`}>
            <Star size={16} fill={onlyFav ? 'currentColor' : 'none'} />Favoriter
          </button>
        </div>
      }>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="w-10 py-2"><span className="sr-only">Favorit</span></th>
                {cols.map((c) => (
                  <th key={c.key} className={`py-2 font-medium ${c.key === 'name' ? '' : 'text-right'}`}>
                    <button onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.key === 'name' ? 1 : -1 }))} className={`inline-flex items-center gap-1 hover:text-ink ${sort.key === c.key ? 'text-ink' : ''}`}>
                      {c.label}<ArrowUpDown size={13} />
                    </button>
                  </th>
                ))}
                <th className="py-2 pl-4 font-medium">Passar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => {
                const fav = favs.includes(r.c.ticker);
                return (
                  <tr key={r.c.id} onClick={() => open(r.c.ticker)} className="cursor-pointer tabular-nums hover:bg-bg">
                    <td className="py-2">
                      <button onClick={(e) => { e.stopPropagation(); toggleFav(r.c.ticker); }} aria-label={fav ? `Ta bort ${r.c.name} från favoriter` : `Lägg till ${r.c.name} i favoriter`} aria-pressed={fav}
                        className={`inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-card ${fav ? 'text-warn' : 'text-muted'}`}>
                        <Star size={16} fill={fav ? 'currentColor' : 'none'} />
                      </button>
                    </td>
                    <td className="py-2"><div className="font-medium">{r.c.name}</div><div className="text-xs text-muted">{r.c.ticker} · {r.c.sector || r.c.segment}{r.edited ? ' · justerad av dig' : ''}</div></td>
                    <td className="py-2 text-right whitespace-nowrap"><div>{kr(r.c.price)}</div><Change v={r.c.change} className="text-xs" /></td>
                    {['graham', 'buffett', 'fisher', 'total'].map((k) => <td key={k} className={`py-2 text-right font-medium text-${toneFor(r.s[k])} ${k === 'total' ? 'font-semibold' : ''}`}>{fmt(r.s[k], 0)} %</td>)}
                    <td className="py-2 text-right whitespace-nowrap">{sgn(r.a.gr.safety)}</td>
                    <td className="py-2 text-right whitespace-nowrap">{sgn(r.a.fc.upside)}</td>
                    <td className="py-2 pl-4 whitespace-nowrap text-muted">{r.fit.short}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {shown.length === 0 && <p className="py-6 text-center text-sm text-muted">Inga bolag matchar filtret.</p>}
        </div>
      </Card>
      {data.failed?.length > 0 && (
        <details className="text-sm text-muted">
          <summary className="cursor-pointer">{data.failed.length} bolag kunde inte hämtas senast</summary>
          <p className="mt-2">{data.failed.map((x) => x.ticker).join(', ')}</p>
        </details>
      )}
    </div>
  );
}

/* ---------- Bolagsvy ---------- */

function CompanyView({ base, edits, setEdits, tab, setTab, back, favs, toggleFav }) {
  const d = edits[base.ticker] ? { ...edits[base.ticker], price: base.price, graham: { ...edits[base.ticker].graham }, change: base.change } : base;
  const edited = !!edits[base.ticker];
  const set = (fn) => setEdits((e) => { const n = clone(e[base.ticker] || base); fn(n); return { ...e, [base.ticker]: n }; });
  const reset = () => setEdits((e) => { const n = { ...e }; delete n[base.ticker]; return n; });
  const a = useMemo(() => analyze(d), [d]);
  const fit = bestFit(a);
  const fav = favs.includes(base.ticker);
  const props = { d, set, a };
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button onClick={back} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-medium hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"><ArrowLeft size={16} />Topplistan</button>
        <div className="flex flex-wrap gap-2">
          {edited && <button onClick={reset} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-medium hover:border-primary"><RotateCcw size={16} />Återställ till live-data</button>}
          <button onClick={() => toggleFav(base.ticker)} aria-pressed={fav} className={`inline-flex h-11 items-center gap-2 rounded-xl border px-3 text-sm font-medium ${fav ? 'border-warn bg-warn/10 text-warn' : 'border-line bg-card'}`}><Star size={16} fill={fav ? 'currentColor' : 'none'} />{fav ? 'Favorit' : 'Lägg till favorit'}</button>
        </div>
      </div>
      <section className="rounded-2xl border border-line bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold sm:text-[32px] sm:leading-tight">{base.name}</h2>
            <p className="mt-1 text-sm text-muted">{base.ticker} · {base.sector || ''} · {base.segment}{edited ? ' · du har justerat värden' : ''}</p>
          </div>
          <div className="flex flex-wrap gap-6 tabular-nums">
            <div><div className="text-xs text-muted">Kurs</div><div className="text-xl font-semibold whitespace-nowrap">{kr(num(d.price))} <Change v={base.change} className="text-sm font-medium" /></div></div>
            <div><div className="text-xs text-muted">Totalt</div><div className={`text-xl font-semibold text-${toneFor(a.total)}`}>{fmt(a.total, 0)} %</div></div>
            <div><div className="text-xs text-muted">Passar bäst</div><div className="text-xl font-semibold">{fit.short}</div></div>
          </div>
        </div>
        <nav className="mt-5 -mb-px flex gap-1 overflow-x-auto border-b border-line" aria-label="Vyer">
          {TABS.map((t, i) => {
            const I = t.icon; const on = tab === t.id;
            return (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={on ? 'page' : undefined}
                className={`flex flex-none items-center gap-2 border-b-2 px-3 py-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${on ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:text-ink'}`}>
                <I size={17} /><span className="whitespace-nowrap">{i + 1}. {t.label}</span><span className="hidden whitespace-nowrap text-xs text-muted md:inline">{t.sub}</span>
              </button>
            );
          })}
        </nav>
      </section>
      {tab === 'graham' && <GrahamTab {...props} />}
      {tab === 'buffett' && <BuffettTab {...props} />}
      {tab === 'fisher' && <FisherTab {...props} />}
      {tab === 'forecast' && <ForecastTab {...props} />}
      {tab === 'total' && <TotalTab {...props} />}
    </div>
  );
}

/* ---------- Börsstatus ---------- */

function marketOpen(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now).map((x) => [x.type, x.value]));
  const m = Number(p.hour) * 60 + Number(p.minute);
  return !['Sat', 'Sun'].includes(p.weekday) && m >= 540 && m <= 1050;
}

function MarketStatus({ data }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 60000); return () => clearInterval(id); }, []);
  const open = marketOpen();
  const pricesAt = data.pricesUpdated || data.updated;
  return (
    <div className="text-sm text-muted sm:text-right">
      <p className="flex items-center gap-2 sm:justify-end">
        <span className="relative flex h-2.5 w-2.5">
          {open && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pass opacity-60 motion-reduce:animate-none" />}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${open ? 'bg-pass' : 'bg-muted'}`} />
        </span>
        <span className={open ? 'font-medium text-pass' : 'font-medium'}>{open ? 'Börsen är öppen' : 'Börsen är stängd'}</span>
        <span>· kurser {dateTxt(pricesAt)}</span>
      </p>
      <p className="mt-0.5 flex items-center gap-1.5 sm:justify-end"><RefreshCw size={13} />Nyckeltal {dateTxt(data.updated)} · {data.companies.length} bolag · {data.source}</p>
    </div>
  );
}

const Change = ({ v, className = '' }) => (v === null || v === undefined ? null : (
  <span className={`tabular-nums whitespace-nowrap ${v > 0 ? 'text-pass' : v < 0 ? 'text-fail' : 'text-muted'} ${className}`}>{v > 0 ? '+' : ''}{fmt(v * 100, 2)} %</span>
));

/* ---------- Appen ---------- */

const parseHash = () => {
  const [t, tab] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { ticker: t || null, tab: TABS.some((x) => x.id === tab) ? tab : 'total' };
};

function App() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [edits, setEdits] = useState(() => load(LS_EDITS, {}));
  const [favs, setFavs] = useState(() => load(LS_FAV, []));
  const [route, setRoute] = useState(parseHash);

  useEffect(() => {
    let first = true;
    const pull = () => fetch(`./data.json?t=${Date.now()}`)
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { setData(j); setErr(''); first = false; })
      .catch(() => { if (first) setErr('Kunde inte läsa in börsdatan. Första hämtningen kanske inte har körts än – vänta några minuter och ladda om.'); });
    pull();
    const id = setInterval(() => { if (!document.hidden) pull(); }, 3 * 60 * 1000);
    const vis = () => { if (!document.hidden) pull(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => store(LS_EDITS, edits), [edits]);
  useEffect(() => store(LS_FAV, favs), [favs]);
  useEffect(() => { const on = () => setRoute(parseHash()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);

  const go = (ticker, tab = 'total') => { location.hash = ticker ? `${ticker}/${tab}` : ''; window.scrollTo(0, 0); };
  const toggleFav = (t) => setFavs((f) => (f.includes(t) ? f.filter((x) => x !== t) : [...f, t]));

  const rows = useMemo(() => (data ? data.companies.map((c) => {
    const d = edits[c.ticker] ? { ...edits[c.ticker], price: c.price } : c;
    const a = analyze(d);
    return { c, a, s: scores(a), fit: bestFit(a), edited: !!edits[c.ticker] };
  }) : []), [data, edits]);

  const base = data && route.ticker ? data.companies.find((c) => c.ticker === route.ticker) : null;

  return (
    <div className="min-h-screen bg-card text-ink">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-3 px-4 py-6 sm:px-6">
          <div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[32px]"><a href="#" onClick={(e) => { e.preventDefault(); go(null); }}>The Value & Growth Triad</a></h1>
            <p className="mt-1 text-sm text-muted">Stockholmsbörsen analyserad automatiskt med Graham, Buffett och Fisher</p>
          </div>
          {data && <MarketStatus data={data} />}
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        {err && <Card><p className="text-sm">{err}</p></Card>}
        {!data && !err && <p className="py-20 text-center text-muted">Läser in börsdata…</p>}
        {data && !route.ticker && <ListView data={data} rows={rows} open={(t) => go(t)} favs={favs} toggleFav={toggleFav} />}
        {data && route.ticker && base && (
          <CompanyView key={base.ticker} base={base} edits={edits} setEdits={setEdits} tab={route.tab} setTab={(t) => go(base.ticker, t)} back={() => go(null)} favs={favs} toggleFav={toggleFav} />
        )}
        {data && route.ticker && !base && <Card><p className="text-sm">Hittade inte {route.ticker}. <a href="#" className="text-primary underline">Till topplistan</a></p></Card>}
        <p className="mt-8 text-center text-xs text-muted">Ett analysverktyg, inte investeringsrådgivning. Siffrorna hämtas automatiskt och kan innehålla fel – kontrollera mot bolagets rapporter innan du köper.</p>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
