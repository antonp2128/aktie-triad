import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis, AreaChart, Area,
} from 'recharts';
import {
  Landmark, ShieldCheck, Sprout, TrendingUp, LayoutDashboard, CheckCircle2, AlertTriangle,
  XCircle, Circle, Star, ArrowLeft, ArrowUpDown, Info, Search, Trophy, RefreshCw, Target, Eye, X, ShieldAlert,
} from 'lucide-react';
import {
  INVESTORS, analyze, conclusion, bestFit, scores, verdict, num, fmt, kr, pctTxt,
} from './data.js';
import { EXPLAIN_GRAHAM, EXPLAIN_BUFFETT, EXPLAIN_FISHER } from './explain.js';

const LS_FAV = 'triad.favs.v1';
const LS_GROWTH = 'triad.growth.v1';
const LS_ASSUME = 'triad.assume.v1';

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

function NumInput({ label, value, suffix, hint, status }) {
  const n = num(value);
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-line bg-bg p-3.5">
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        {status && <Pill status={status} />}
      </div>
      <div className="text-xl font-semibold tabular-nums whitespace-nowrap">{n === null ? '–' : fmt(n, Math.abs(n) >= 1000 ? 0 : Math.abs(n) >= 100 ? 1 : 2)}{n !== null && suffix ? <span className="ml-1 text-sm font-normal text-muted">{suffix}</span> : null}</div>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Toggle({ label, checked }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-bg px-4 py-3">
      <span className="text-sm font-medium">{label}</span>
      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${checked ? 'bg-pass/10 text-pass' : 'bg-fail/10 text-fail'}`}>{checked ? 'Ja' : 'Nej'}</span>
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

function CriteriaList({ rows, explain = {} }) {
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.key} className="py-4">
          <div className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-4">
            <div>
              <div className="text-[15px] font-semibold">{r.label}</div>
              <div className="text-xs text-muted">Krav: {r.rule}{r.note ? ` · ${r.note}` : ''}</div>
            </div>
            <div className="flex items-center gap-3 sm:justify-end">
              <span className="text-sm font-semibold tabular-nums">{r.value}</span>
              <Pill status={r.status} />
            </div>
          </div>
          {explain[r.key] && <p className="mt-2 max-w-[75ch] text-sm leading-relaxed text-ink/80">{explain[r.key]}</p>}
        </li>
      ))}
    </ul>
  );
}

function GrahamTab({ d, a }) {
  const s = a.gr.safety;
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card title="Grahams 7 kriterier för den försiktiga investeraren" icon={Landmark} aside={<span className="text-sm font-semibold tabular-nums">{fmt(a.gr.pct, 0)} % uppfyllt</span>}>
        <CriteriaList rows={a.gr.rows} explain={EXPLAIN_GRAHAM} />
      </Card>
      <div className="grid grid-cols-1 content-start gap-3">
        <Stat label="Graham-talet (inneboende värde)" value={kr(a.gr.gNumber)} tone="primary" note="√(22,5 × vinst per aktie × eget kapital per aktie)" />
        <Stat label="Aktuell kurs" value={kr(num(d.price))} />
        <Stat label="Säkerhetsmarginal" value={s === null ? '–' : `${s > 0 ? '+' : ''}${pctTxt(s)}`} tone={s === null ? 'ink' : s > 0.25 ? 'pass' : s > 0 ? 'warn' : 'fail'} note={s === null ? 'Kräver positiv vinst och eget kapital' : s > 0 ? 'Kursen ligger under Graham-talet' : 'Kursen ligger över Graham-talet'} />
        <p className="rounded-xl bg-bg p-3 text-sm text-muted">Graham säger köp när minst 70 % av kriterierna är uppfyllda och kursen ligger under Graham-talet. Kriterier där data saknas räknas inte.</p>
      </div>
    </div>
  );
}

function BuffettTab({ a }) {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Card title="Buffetts kvalitetskrav" icon={ShieldCheck} aside={<span className="text-sm font-semibold tabular-nums">{fmt(a.bu.pct, 0)} % uppfyllt</span>}>
        <CriteriaList rows={a.bu.rows} explain={EXPLAIN_BUFFETT} />
      </Card>
      <div className="grid grid-cols-1 content-start gap-3">
        <Stat label="EV/EBIT (live)" value={fmt(a.bu.L.evEbit, 1)} note="Företagsvärde / rörelseresultat 12 mån" />
        <Stat label="Ägarresultatsavkastning (live)" value={a.bu.L.oeYield === null ? '–' : `${fmt(a.bu.L.oeYield, 1)} %`} note="Ägarresultat / börsvärde" />
        <p className="rounded-xl bg-bg p-3 text-sm text-muted">Buffett köper bolag som tjänar bra på kapitalet, har låg skuld och ärlig ledning – till ett vettigt pris. Appen säger köp vid minst 80 % uppfyllt och pris högst 10 % över motiverat värde.</p>
      </div>
    </div>
  );
}

function FisherTab({ a }) {
  const fi = a.fi;
  return (
    <div className="grid grid-cols-1 gap-5">
      <Card title="Fishers 15 punkter" icon={Sprout} aside={<span className="text-sm font-semibold tabular-nums">{fmt(fi.pct, 0)} % av maxpoäng · {fi.scored} av 15 bedömda</span>}>
        <ul className="divide-y divide-line">
          {fi.rows.map((r) => (
            <li key={r.key} className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_200px] sm:items-start sm:gap-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                  <span className="text-muted tabular-nums">{r.key}</span>{r.q}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${r.ai ? 'bg-primary/10 text-primary' : 'bg-line/70 text-muted'}`}>{r.ai ? 'AI-bedömning' : 'Siffror'}</span>
                </div>
                <div className="mt-0.5 text-xs text-muted">{r.ai ? 'AI:ns bedömning: ' : 'Mätt: '}{r.why}</div>
                <p className="mt-2 max-w-[75ch] text-sm leading-relaxed text-ink/80">{EXPLAIN_FISHER[r.key]}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex flex-1 gap-1" aria-label={r.score ? `${r.score} av 5` : 'Ej bedömd'}>
                  {[1, 2, 3, 4, 5].map((k) => <span key={k} className={`h-2.5 flex-1 rounded-full ${r.score && k <= r.score ? (r.score >= 4 ? 'bg-pass' : r.score === 3 ? 'bg-warn' : 'bg-fail') : 'bg-line'}`} />)}
                </div>
                <span className="w-9 text-right text-sm font-semibold tabular-nums">{r.score ? `${r.score}/5` : '–'}</span>
              </div>
            </li>
          ))}
        </ul>
        {fi.summary && <p className="mt-4 rounded-xl bg-primary/5 p-3 text-sm"><b>AI-sammanfattning:</b> {fi.summary}</p>}
        <p className="mt-4 text-sm text-muted">{fi.aiCount === 0 ? 'Punkterna om ledning och personal bedöms av AI när en gratis Gemini-nyckel är kopplad. Tills dess räknas Fisher-poängen på de 8 punkter som går att mäta i siffror.' : 'AI-bedömningarna bygger på vad som är känt om bolaget och uppdateras varje vecka – gör gärna egen research ("scuttlebutt").'} Fisher säger köp vid minst 65 % av maxpoängen och uppsida i 5-årsprognosen.</p>
      </Card>
    </div>
  );
}

const ASSUME = {
  growth: { label: 'Förväntad årlig omsättningstillväxt', min: -10, max: 30, step: 0.5, suffix: '%', lo: -20, hi: 50,
    appNote: 'Appens försiktiga antagande, som avtar mot 3 % år 5.', ownNote: 'Ditt antagande gäller varje år i fem år.' },
  margin: { label: 'Förväntad framtida vinstmarginal (netto)', min: 0, max: 60, step: 0.5, suffix: '%', lo: -50, hi: 90,
    appNote: 'Appens värde: lägsta av snittet och senaste årets nettomarginal.' },
  targetPE: { label: 'Mål-P/E om 5 år', min: 5, max: 40, step: 0.5, suffix: '', lo: 1, hi: 100,
    appNote: 'Appens värde: dagens P/E, begränsat till 8–25.' },
  discount: { label: 'Avkastningskrav / diskonteringsränta', min: 4, max: 20, step: 0.5, suffix: '%', lo: 0, hi: 40,
    appNote: 'Standard är 10 % per år – högre krav ger lägre motiverad kurs.' },
};

function AssumptionEditor({ k, f, setAssume }) {
  const cfg = ASSUME[k];
  const own = f.own?.[k] !== undefined;
  const val = num(f[k]) ?? 0;
  const appVal = own ? f.app?.[k] : f[k];
  const [text, setText] = useState(fmt(val, 1));
  useEffect(() => { setText(fmt(val, 1)); }, [val]);
  const commit = (v) => { const n = num(v); if (n !== null) setAssume(k, Math.max(cfg.lo, Math.min(cfg.hi, n))); else setText(fmt(val, 1)); };
  const id = `p-${k}`;
  return (
    <div className={`rounded-xl border p-3.5 ${own ? 'border-primary/50 bg-primary/5' : 'border-line bg-bg'}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">{cfg.label}</label>
        <div className="flex items-center gap-1">
          <input aria-label={`${cfg.label}, värde`} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value); }}
            className="h-10 w-20 rounded-lg border border-line bg-card px-2 text-right text-base font-semibold tabular-nums outline-none focus:ring-2 focus:ring-primary/40" />
          <span className="w-4 text-sm text-muted">{cfg.suffix}</span>
        </div>
      </div>
      <input id={id} type="range" min={cfg.min} max={cfg.max} step={cfg.step} value={Math.max(cfg.min, Math.min(cfg.max, val))} onChange={(e) => setAssume(k, Number(e.target.value))} className="mt-2 h-11 w-full accent-[rgb(var(--primary))]" />
      <div className="flex justify-between text-xs text-muted"><span>{cfg.min}{cfg.suffix ? ` ${cfg.suffix}` : ''}</span><span>{cfg.max}{cfg.suffix ? ` ${cfg.suffix}` : ''}</span></div>
      <p className="mt-2 text-xs text-muted">
        {own ? <>{cfg.ownNote ? `${cfg.ownNote} ` : 'Ditt eget antagande. '}Appens värde var {fmt(num(appVal), 1)}{cfg.suffix ? ` ${cfg.suffix}` : ''}. <button onClick={() => setAssume(k, null)} className="font-semibold text-primary underline">Återställ</button></>
          : <>{cfg.appNote} Dra eller skriv vad ni tror.</>}
      </p>
    </div>
  );
}

function ForecastTab({ d, set, a, setAssume }) {
  const f = d.forecast;
  const fc = a.fc;
  const up = (k) => (v) => set((x) => { x.forecast[k] = v; });
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
      <Card title="Antaganden" icon={TrendingUp} className="self-start">
        <div className="grid gap-4">
          <NumInput id="p-rev" label="Nuvarande omsättning" value={f.revenue} onChange={up('revenue')} suffix="MSEK" />
          <AssumptionEditor k="growth" f={f} setAssume={setAssume} />
          <AssumptionEditor k="margin" f={f} setAssume={setAssume} />
          <AssumptionEditor k="targetPE" f={f} setAssume={setAssume} />
          <AssumptionEditor k="discount" f={f} setAssume={setAssume} />
          {f.own && Object.keys(f.own).length > 1 && <button onClick={() => Object.keys(ASSUME).forEach((k) => setAssume(k, null))} className="h-11 rounded-xl border border-line bg-card text-sm font-medium hover:border-primary">Återställ alla till appens värden</button>}
          <p className="text-xs text-muted">Appens försiktiga grund: tillväxten är den lägsta av snittet och senaste året (max 20 %); marginalen är den lägsta av snittet och senaste året; mål-P/E = dagens P/E inom 8–25. Räknar med {fmt(num(d.shares), 0)} miljoner aktier.</p>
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

/* ---------- Köpläge ---------- */

const LEVEL = {
  strong: { cls: 'bg-pass text-card', soft: 'bg-pass/10 text-pass border-pass/30', icon: Target },
  buy: { cls: 'bg-pass/15 text-pass', soft: 'bg-pass/10 text-pass border-pass/30', icon: Target },
  watch: { cls: 'bg-warn/15 text-warn', soft: 'bg-warn/10 text-warn border-warn/30', icon: Eye },
  no: { cls: 'bg-line/70 text-muted', soft: 'bg-line/40 text-muted border-line', icon: XCircle },
};

function VerdictBadge({ v, size = 'sm' }) {
  const L = LEVEL[v.level]; const I = L.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full font-semibold whitespace-nowrap ${L.cls} ${size === 'lg' ? 'px-3.5 py-1.5 text-sm' : 'px-2.5 py-1 text-xs'}`}>
      <I size={size === 'lg' ? 16 : 13} aria-hidden="true" className="flex-none" />{v.label}
    </span>
  );
}

const Change = ({ v, className = '' }) => (v === null || v === undefined ? null : (
  <span className={`tabular-nums whitespace-nowrap ${v > 0 ? 'text-pass' : v < 0 ? 'text-fail' : 'text-muted'} ${className}`}>{v > 0 ? '+' : ''}{fmt(v * 100, 2)} %</span>
));

/* ---------- Sökmotor ---------- */

function SearchBox({ rows, open, big }) {
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const needle = q.trim().toLowerCase();
  const rank = (r) => { const n = r.c.name.toLowerCase(), t = r.c.ticker.toLowerCase(); return t === needle ? 0 : n.startsWith(needle) || t.startsWith(needle) ? 1 : n.split(/[\s&-]+/).some((w) => w.startsWith(needle)) ? 2 : 3; };
  const hits = needle ? rows.filter((r) => r.c.name.toLowerCase().includes(needle) || r.c.ticker.toLowerCase().includes(needle)).sort((p, q) => rank(p) - rank(q) || p.c.name.localeCompare(q.c.name, 'sv')).slice(0, 7) : [];
  const pick = (r) => { setQ(''); open(r.c.ticker); };
  return (
    <div className="relative">
      <div className={`flex items-center gap-3 rounded-2xl border border-line bg-card px-4 shadow-[0_1px_3px_rgba(15,27,45,0.06)] focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30 ${big ? 'h-14' : 'h-11'}`}>
        <Search size={big ? 20 : 17} className="flex-none text-muted" />
        <label htmlFor={big ? 'search-big' : 'search'} className="sr-only">Sök bolag</label>
        <input id={big ? 'search-big' : 'search'} value={q} autoComplete="off" placeholder="Sök bolag, t.ex. Volvo eller INVE-B"
          onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => Math.min(h + 1, hits.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
            if (e.key === 'Enter' && hits[hi]) pick(hits[hi]);
            if (e.key === 'Escape') setQ('');
          }}
          className={`w-full bg-transparent outline-none ${big ? 'text-lg' : 'text-base'}`} />
        {q && <button onClick={() => setQ('')} aria-label="Rensa sökningen" className="flex h-9 w-9 flex-none items-center justify-center rounded-lg text-muted hover:text-ink"><X size={17} /></button>}
      </div>
      {needle && (
        <ul className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-line bg-card shadow-lg" role="listbox">
          {hits.length === 0 && <li className="px-4 py-3 text-sm text-muted">Inget bolag matchar "{q}". Appen följer Large och Mid Cap.</li>}
          {hits.map((r, i) => (
            <li key={r.c.id} role="option" aria-selected={i === hi}>
              <button onMouseEnter={() => setHi(i)} onClick={() => pick(r)} className={`flex w-full items-center gap-3 px-4 py-3 text-left ${i === hi ? 'bg-bg' : ''}`}>
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.c.name}</span><span className="block text-xs text-muted">{r.c.ticker} · {r.c.segment}</span></span>
                <span className="text-right tabular-nums"><span className="block font-medium whitespace-nowrap">{kr(r.c.price)}</span><Change v={r.c.change} className="text-xs" /></span>
                <VerdictBadge v={r.v} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- Startsida ---------- */

function BuyCard({ r, open }) {
  return (
    <button onClick={() => open(r.c.ticker)} className="flex w-full flex-col gap-3 rounded-2xl border border-line bg-card p-4 text-left shadow-[0_1px_3px_rgba(15,27,45,0.06)] hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="truncate font-semibold">{r.c.name}</div><div className="text-xs text-muted">{r.c.ticker}</div></div>
        <div className="flex flex-col items-end gap-1"><VerdictBadge v={r.v} />{r.v.trap && r.v.trap.level !== 'none' && <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${r.v.trap.level === 'low' ? 'text-warn' : 'text-fail'}`}><ShieldAlert size={12} />{r.v.trap.signals.length} varningstecken</span>}</div>
      </div>
      <div className="flex items-baseline gap-2"><span className="text-xl font-semibold tabular-nums whitespace-nowrap">{kr(r.c.price)}</span><Change v={r.c.change} className="text-sm" /></div>
      <div className="flex flex-wrap gap-1.5">
        {r.v.items.map((i) => (
          <span key={i.key} className={`rounded-full border px-2 py-0.5 text-xs font-medium ${i.buy ? 'border-pass/30 bg-pass/10 text-pass' : 'border-line text-muted'}`}>{INVESTORS.find((x) => x.key === i.key).short} {i.buy ? '✓' : '–'}</span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs text-muted tabular-nums">
        <span>Säkerhetsmarginal<b className="block text-sm font-semibold text-ink whitespace-nowrap">{sgn(r.a.gr.safety)}</b></span>
        <span>Uppsida 5 år<b className="block text-sm font-semibold text-ink whitespace-nowrap">{sgn(r.a.fc.upside)}</b></span>
      </div>
    </button>
  );
}

function Home({ data, rows, open, favs, toggleFav }) {
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState({ key: 'rank', dir: -1 });
  const buys = rows.filter((r) => r.v.n > 0 && (filter === 'all' || r.v.items.find((i) => i.key === filter).buy)).sort((p, q) => q.v.rank - p.v.rank);
  const cols = [
    { key: 'name', label: 'Bolag' }, { key: 'price', label: 'Kurs' }, { key: 'rank', label: 'Köpläge' },
    { key: 'graham', label: 'Graham' }, { key: 'buffett', label: 'Buffett' }, { key: 'fisher', label: 'Fisher' },
    { key: 'safety', label: 'Säkerhetsmarg.' }, { key: 'upside', label: 'Uppsida 5 år' },
  ];
  const val = (r, k) => (k === 'name' ? r.c.name : k === 'price' ? r.c.change : k === 'rank' ? r.v.rank : k === 'safety' ? r.a.gr.safety : k === 'upside' ? r.a.fc.upside : r.s[k]);
  const all = [...rows].sort((p, x) => {
    const A = val(p, sort.key), B = val(x, sort.key);
    if (typeof A === 'string') return A.localeCompare(B, 'sv') * sort.dir;
    return ((A ?? -Infinity) - (B ?? -Infinity)) * sort.dir;
  });
  const counts = { strong: rows.filter((r) => r.v.level === 'strong').length, buy: rows.filter((r) => r.v.level === 'buy').length };

  return (
    <div className="grid grid-cols-1 gap-8">
      <section className="grid gap-4">
        <SearchBox rows={rows} open={open} big />
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">Köpläge just nu</h2>
            <p className="mt-0.5 text-sm text-muted">{counts.strong} bolag i starkt köpläge och {counts.buy} i köpläge av {rows.length} analyserade. Räknas om vid varje kursuppdatering.</p>
          </div>
          <div className="flex flex-wrap gap-1 rounded-xl border border-line bg-bg p-1" role="group" aria-label="Filtrera på investerare">
            {[{ key: 'all', short: 'Alla' }, ...INVESTORS].map((x) => (
              <button key={x.key} onClick={() => setFilter(x.key)} aria-pressed={filter === x.key}
                className={`h-9 rounded-lg px-3 text-sm ${filter === x.key ? 'bg-card font-semibold text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{x.short}</button>
            ))}
          </div>
        </div>
        {buys.length === 0
          ? <Card><p className="text-sm text-muted">Inga bolag uppfyller köplägeskraven just nu. Det händer när marknaden är högt värderad – då är det enligt Graham och Buffett klokt att vänta.</p></Card>
          : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{buys.slice(0, 12).map((r) => <BuyCard key={r.c.id} r={r} open={open} />)}</div>}
        {buys.length > 12 && <p className="mt-3 text-sm text-muted">+ {buys.length - 12} fler i tabellen nedan.</p>}
      </section>

      <Card title={`Alla bolag (${rows.length})`}>
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="text-left text-muted">
                <th className="w-10 py-2"><span className="sr-only">Favorit</span></th>
                {cols.map((c) => (
                  <th key={c.key} className={`py-2 font-medium ${['name', 'rank'].includes(c.key) ? '' : 'text-right'} ${c.key === 'price' ? 'pr-5' : ''}`}>
                    <button onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.key === 'name' ? 1 : -1 }))} className={`inline-flex items-center gap-1 hover:text-ink ${sort.key === c.key ? 'text-ink' : ''}`}>{c.label}<ArrowUpDown size={13} /></button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {all.map((r) => {
                const fav = favs.includes(r.c.ticker);
                return (
                  <tr key={r.c.id} onClick={() => open(r.c.ticker)} className="cursor-pointer tabular-nums hover:bg-bg">
                    <td className="py-2">
                      <button onClick={(e) => { e.stopPropagation(); toggleFav(r.c.ticker); }} aria-pressed={fav} aria-label={fav ? `Ta bort ${r.c.name} från favoriter` : `Lägg till ${r.c.name} i favoriter`} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg ${fav ? 'text-warn' : 'text-muted'}`}><Star size={16} fill={fav ? 'currentColor' : 'none'} /></button>
                    </td>
                    <td className="py-2"><div className="font-medium">{r.c.name}</div><div className="text-xs text-muted">{r.c.ticker} · {r.c.segment}{r.c.forecast?.own ? ' · egna antaganden' : ''}</div></td>
                    <td className="py-2 pr-5 text-right whitespace-nowrap"><div>{kr(r.c.price)}</div><Change v={r.c.change} className="text-xs" /></td>
                    <td className="py-2"><div className="flex items-center gap-1.5"><VerdictBadge v={r.v} />{r.v.trap && (r.v.trap.level === 'medium' || r.v.trap.level === 'high') && <ShieldAlert size={15} className="text-fail" aria-label="Varning för värdefälla" />}</div></td>
                    {['graham', 'buffett', 'fisher'].map((k) => <td key={k} className={`py-2 text-right font-medium text-${toneFor(r.s[k])}`}>{fmt(r.s[k], 0)} %</td>)}
                    <td className="py-2 text-right whitespace-nowrap">{sgn(r.a.gr.safety)}</td>
                    <td className="py-2 text-right whitespace-nowrap">{sgn(r.a.fc.upside)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      <details className="text-sm text-muted">
        <summary className="cursor-pointer font-medium">Så bestämmer appen köpläge</summary>
        <ul className="mt-2 grid list-disc gap-1 pl-5">
          <li><b>Graham:</b> minst 70 % av Grahams krav uppfyllda och kursen under Graham-talet (säkerhetsmarginal).</li>
          <li><b>Buffett:</b> minst 80 % av kvalitetskraven och priset inte mer än 10 % över det motiverade värdet.</li>
          <li><b>Fisher:</b> minst 65 % på tillväxtsignalerna och uppsida i 5-årsprognosen.</li>
          <li><b>Värdefälle-varning:</b> kursras över 40 % från årshögsta, fallande marginal, inbromsande tillväxt och negativa nyheter. Två tecken ger högst "Köpläge", tre eller fler ger inget köpläge.</li>
          <li><b>Starkt köpläge</b> = två eller tre teorier säger köp. <b>Köpläge</b> = en teori. <b>Bevaka</b> = inget köpläge men totalpoäng över 55 %.</li>
        </ul>
        {data.failed?.length > 0 && <p className="mt-2">{data.failed.length} bolag kunde inte hämtas senast: {data.failed.map((x) => x.ticker).join(', ')}</p>}
      </details>
    </div>
  );
}

/* ---------- Live-graf från TradingView ---------- */

function TVChart({ ticker }) {
  const ref = React.useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = '<div class="tradingview-widget-container__widget" style="height:100%;width:100%"></div>';
    const s = document.createElement('script');
    s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';
    s.async = true;
    s.innerHTML = JSON.stringify({
      symbol: `OMXSTO:${ticker.replace(/-/g, '_')}`, interval: 'D', range: '12M', timezone: 'Europe/Stockholm',
      theme: 'light', style: '3', locale: 'sv_SE', autosize: true, hide_top_toolbar: false, hide_side_toolbar: true,
      allow_symbol_change: false, save_image: false, calendar: false, hide_volume: true, support_host: 'https://www.tradingview.com',
    });
    el.appendChild(s);
    return () => { el.innerHTML = ''; };
  }, [ticker]);
  return <div ref={ref} className="tradingview-widget-container h-[420px] w-full overflow-hidden rounded-xl border border-line" />;
}

/* ---------- Kursgraf ---------- */

const RANGES = [['1M', 22], ['3M', 66], ['6M', 130], ['1Å', 252], ['2Å', 520]];

function PriceChart({ ticker, price, gNumber, fair }) {
  const [hist, setHist] = useState(null);
  const [range, setRange] = useState('1Å');
  useEffect(() => {
    setHist(null);
    fetch(`./history/${encodeURIComponent(ticker)}.json?t=${new Date().toDateString()}`).then((r) => (r.ok ? r.json() : [])).then(setHist).catch(() => setHist([]));
  }, [ticker]);
  const pts = useMemo(() => {
    if (!hist) return [];
    const n = RANGES.find((x) => x[0] === range)[1];
    const p = hist.slice(-n).map(([d, c]) => ({ d, c }));
    const today = new Date().toISOString().slice(0, 10);
    if (price && p.length) { if (p[p.length - 1].d === today) p[p.length - 1] = { d: today, c: price }; else p.push({ d: today, c: price }); }
    return p;
  }, [hist, range, price]);
  const first = pts[0]?.c, last = pts[pts.length - 1]?.c;
  const ch = first && last ? last / first - 1 : null;
  const color = ch === null || ch >= 0 ? '#048a5e' : '#c63030';
  const lo = pts.length ? Math.min(...pts.map((x) => x.c)) : 0, hiV = pts.length ? Math.max(...pts.map((x) => x.c)) : 0;
  const short = (d) => { const [y, m, dd] = d.split('-'); return range === '1M' || range === '3M' ? `${Number(dd)}/${Number(m)}` : `${['jan', 'feb', 'mar', 'apr', 'maj', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'][Number(m) - 1]}${range === '2Å' ? ` ${y.slice(2)}` : ''}`; };
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">Utveckling {range}: <Change v={ch} className="font-semibold" /></span>
        <div className="flex gap-1 rounded-xl border border-line bg-bg p-1" role="group" aria-label="Tidsperiod">
          {RANGES.map(([k]) => <button key={k} onClick={() => setRange(k)} aria-pressed={range === k} className={`h-8 rounded-lg px-2.5 text-sm ${range === k ? 'bg-card font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}>{k}</button>)}
        </div>
      </div>
      <div className="h-72">
        {hist === null ? <p className="pt-24 text-center text-sm text-muted">Laddar graf…</p> : pts.length < 2 ? <p className="pt-24 text-center text-sm text-muted">Ingen kurshistorik tillgänglig ännu.</p> : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={pts} margin={{ top: 6, right: 4, left: 0, bottom: 0 }}>
              <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.18} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke="#8a94a6" strokeOpacity={0.18} vertical={false} />
              <XAxis dataKey="d" tickFormatter={short} tick={{ fill: '#8a94a6', fontSize: 12 }} axisLine={false} tickLine={false} minTickGap={40} />
              <YAxis domain={[lo * 0.97, hiV * 1.03]} tick={{ fill: '#8a94a6', fontSize: 12 }} axisLine={false} tickLine={false} width={52} tickFormatter={(v) => v.toLocaleString('sv-SE', { maximumFractionDigits: v < 100 ? 1 : 0 })} orientation="right" />
              <Tooltip formatter={(v) => [kr(v), 'Kurs']} labelFormatter={(d) => new Date(d).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' })} contentStyle={{ borderRadius: 12, border: '1px solid #e2e7ee', fontSize: 13 }} />
              <Area type="monotone" dataKey="c" stroke={color} strokeWidth={2} fill="url(#g)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted tabular-nums">
        <span>Graham-talet: <b className="font-semibold text-ink">{kr(gNumber)}</b></span>
        <span>Motiverad kurs (prognos): <b className="font-semibold text-ink">{kr(fair)}</b></span>
        <span>Lägsta/högsta {range}: <b className="font-semibold text-ink">{kr(lo)} / {kr(hiV)}</b></span>
      </div>
    </div>
  );
}

function ChartSwitch({ c, a }) {
  const [mode, setMode] = useState('live');
  return (
    <div className="mt-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 rounded-xl border border-line bg-bg p-1" role="group" aria-label="Graf">
          {[['live', 'Live-graf'], ['value', 'Kurs mot värde']].map(([k, l]) => (
            <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k} className={`h-8 rounded-lg px-3 text-sm ${mode === k ? 'bg-card font-semibold shadow-sm' : 'text-muted hover:text-ink'}`}>{l}</button>
          ))}
        </div>
        <span className="text-xs text-muted">{mode === 'live' ? 'Live från TradingView (Nasdaq Stockholm)' : 'Dagskurser med Graham-talet och motiverad kurs'}</span>
      </div>
      {mode === 'live' ? <TVChart ticker={c.ticker} /> : <PriceChart ticker={c.ticker} price={num(c.price)} gNumber={a.gr.gNumber} fair={a.fc.fair} />}
    </div>
  );
}

function TrapCard({ trap, news }) {
  if (!trap || trap.level === 'none') return null;
  const strong = trap.level === 'high' || trap.level === 'medium';
  return (
    <section className={`rounded-2xl border p-5 sm:p-6 ${strong ? 'border-fail/40 bg-fail/5' : 'border-warn/40 bg-warn/5'}`}>
      <h3 className={`flex items-center gap-2 text-lg font-semibold ${strong ? 'text-fail' : 'text-warn'}`}>
        <ShieldAlert size={20} />{strong ? 'Varning: möjlig värdefälla' : 'Värt att hålla koll på'}
      </h3>
      <p className="mt-1 text-sm text-muted">{trap.level === 'high' ? 'Tre eller fler varningstecken – appen ger därför inget köpläge, oavsett nyckeltalen.' : trap.level === 'medium' ? 'Två varningstecken – appen ger därför högst "Köpläge", aldrig "Starkt köpläge".' : 'Ett varningstecken – påverkar inte domen men är bra att känna till.'}</p>
      <ul className="mt-3 grid gap-1.5 text-sm">{trap.signals.map((s) => <li key={s.key} className="flex gap-2"><span aria-hidden="true">•</span><span>{s.text}</span></li>)}</ul>
      {news && news.summary && !trap.signals.some((s) => s.key === 'news') && <p className="mt-3 text-sm text-muted"><b>Senaste nyheterna (AI):</b> {news.summary}</p>}
    </section>
  );
}

function NewsCard({ news }) {
  if (!news || !news.summary) return null;
  const tone = news.sentiment === 'negativ' ? 'text-fail' : news.sentiment === 'positiv' ? 'text-pass' : 'text-muted';
  return (
    <section className="rounded-2xl border border-line bg-card p-5 shadow-[0_1px_3px_rgba(15,27,45,0.06)] sm:p-6">
      <h3 className="text-lg font-semibold">Senaste nyheterna <span className={`ml-1 text-sm font-medium ${tone}`}>({news.sentiment || 'neutral'})</span></h3>
      <p className="mt-2 text-[15px] leading-relaxed">{news.summary}</p>
      <p className="mt-2 text-xs text-muted">AI-sammanfattning från nyhetssökning{news.date ? `, ${news.date}` : ''}. Kontrollera gärna själv.</p>
    </section>
  );
}

/* ---------- Bolagsvy ---------- */

function CompanyView({ c, rows, tab, setTab, back, open, favs, toggleFav, setAssume }) {
  const d = c;
  const a = useMemo(() => analyze(d), [d]);
  const v = verdict(a);
  const fav = favs.includes(c.ticker);
  const props = { d, set: () => {}, a, setAssume: (k, v) => setAssume(c.ticker, k, v) };
  return (
    <div className="grid grid-cols-1 gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={back} className="inline-flex h-11 flex-none items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-medium hover:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"><ArrowLeft size={16} />Start</button>
        <div className="min-w-[220px] flex-1"><SearchBox rows={rows} open={open} /></div>
      </div>

      <section className="rounded-2xl border border-line bg-card p-5 shadow-[0_1px_3px_rgba(15,27,45,0.06)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-2xl font-semibold sm:text-[32px] sm:leading-tight">{c.name}</h2>
              <button onClick={() => toggleFav(c.ticker)} aria-pressed={fav} aria-label={fav ? 'Ta bort från favoriter' : 'Lägg till i favoriter'} className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border border-line ${fav ? 'text-warn' : 'text-muted'}`}><Star size={17} fill={fav ? 'currentColor' : 'none'} /></button>
            </div>
            <p className="mt-1 text-sm text-muted">{c.ticker} · {c.sector || ''} · {c.segment}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
              <span className="text-muted">P/E (12 mån) <b className="font-semibold text-ink">{fmt(a.gr.L.pe, 1)}</b></span>
              <span className="text-muted">P/B <b className="font-semibold text-ink">{fmt(a.gr.L.pb, 2)}</b></span>
              <span className="text-muted">Vinst/aktie (12 mån) <b className="font-semibold text-ink">{kr(num(c.m?.eps))}</b></span>
              {c.reportDate && <span className="text-muted">Senaste rapport {c.reportDate}</span>}
            </p>
          </div>
          <div className="text-right">
            <div className="text-3xl font-semibold tabular-nums whitespace-nowrap">{kr(num(c.price))}</div>
            <Change v={c.change} className="text-sm font-medium" /> <span className="text-xs text-muted">idag</span>
          </div>
        </div>
        <ChartSwitch c={c} a={a} />
      </section>

      <TrapCard trap={a.trap} news={c.ai?.news} />
      <section className="rounded-2xl border border-line bg-card p-5 shadow-[0_1px_3px_rgba(15,27,45,0.06)] sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-lg font-semibold">Köpläge enligt teorierna</h3>
          <VerdictBadge v={v} size="lg" />
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {v.items.map((i) => (
            <div key={i.key} className={`rounded-xl border p-4 ${i.buy ? 'border-pass/40 bg-pass/5' : 'border-line bg-bg'}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">{i.name}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${i.buy ? 'bg-pass text-card' : 'bg-line/70 text-muted'}`}>{i.buy ? 'Köp' : 'Inte köp'}</span>
              </div>
              <p className="mt-2 text-sm text-muted">{i.why}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[15px] leading-relaxed">{conclusion(d, a)}</p>
      </section>

      {(!a.trap || a.trap.level === 'none' || a.trap.level === 'low') && <NewsCard news={c.ai?.news} />}
      <section>
        <h3 className="mb-2 text-lg font-semibold">Beräkningarna bakom</h3>
        <nav className="flex gap-1 overflow-x-auto border-b border-line" aria-label="Detaljer">
          {TABS.map((t) => {
            const I = t.icon; const on = tab === t.id;
            return (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={on ? 'page' : undefined}
                className={`-mb-px flex flex-none items-center gap-2 border-b-2 px-3 py-3 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 ${on ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:text-ink'}`}>
                <I size={17} /><span className="whitespace-nowrap">{t.label}</span>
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
  return (
    <div className="text-sm text-muted sm:text-right">
      <p className="flex items-center gap-2 sm:justify-end">
        <span className="relative flex h-2.5 w-2.5">
          {open && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pass opacity-60 motion-reduce:animate-none" />}
          <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${open ? 'bg-pass' : 'bg-muted'}`} />
        </span>
        <span className={open ? 'font-medium text-pass' : 'font-medium'}>{open ? 'Börsen är öppen' : 'Börsen är stängd'}</span>
        <span>· kurser {dateTxt(data.pricesUpdated || data.updated)}</span>
      </p>
      <p className="mt-0.5 flex items-center gap-1.5 sm:justify-end"><RefreshCw size={13} />Nyckeltal {dateTxt(data.updated)} · {data.companies.length} bolag · {data.source}</p>
    </div>
  );
}

/* ---------- Appen ---------- */

// Ny version publicerad? Ladda om automatiskt (webbläsaren sparar annars sidan i upp till 10 min)
const BUILD = typeof __BUILD__ !== 'undefined' ? __BUILD__ : 'dev';
function checkVersion() {
  fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((v) => {
    if (v && v.build && BUILD !== 'dev' && v.build !== BUILD) {
      const u = new URL(location.href); u.searchParams.set('v', v.build); location.replace(u.toString());
    }
  }).catch(() => {});
}

const parseHash = () => {
  const [t, tab] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { ticker: t || null, tab: TABS.some((x) => x.id === tab) ? tab : 'graham' };
};

function App() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [favs, setFavs] = useState(() => load(LS_FAV, []));
  // Egna antaganden per bolag: { TICKER: { growth, margin, targetPE, discount } }
  const [assume, setAssumeMap] = useState(() => {
    const m = load(LS_ASSUME, null);
    if (m) return m;
    const old = load(LS_GROWTH, {}); // flytta över gamla tillväxtvärden
    return Object.fromEntries(Object.entries(old).map(([t, g]) => [t, { growth: g }]));
  });
  useEffect(() => store(LS_ASSUME, assume), [assume]);
  const setAssume = (t, k, v) => setAssumeMap((m) => {
    const cur = { ...(m[t] || {}) };
    if (v === null || v === undefined) delete cur[k]; else cur[k] = v;
    const n = { ...m };
    if (Object.keys(cur).length) n[t] = cur; else delete n[t];
    return n;
  });
  const [route, setRoute] = useState(parseHash);
  const [ai, setAi] = useState(null);
  useEffect(() => { fetch(`./ai.json?t=${new Date().toDateString()}`).then((r) => (r.ok ? r.json() : null)).then(setAi).catch(() => {}); }, []);

  useEffect(() => {
    let first = true;
    const pull = () => fetch(`./data.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((j) => { setData(j); setErr(''); first = false; })
      .catch(() => { if (first) setErr('Kunde inte läsa in börsdatan. Första hämtningen kanske inte har körts än – vänta några minuter och ladda om.'); });
    pull(); checkVersion();
    const id = setInterval(() => { if (!document.hidden) { pull(); checkVersion(); } }, 3 * 60 * 1000);
    const vis = () => { if (!document.hidden) { pull(); checkVersion(); } };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => store(LS_FAV, favs), [favs]);
  useEffect(() => { const on = () => setRoute(parseHash()); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);

  const go = (ticker, tab) => { location.hash = ticker ? `${ticker}${tab ? `/${tab}` : ''}` : ''; window.scrollTo(0, 0); };
  const toggleFav = (t) => setFavs((f) => (f.includes(t) ? f.filter((x) => x !== t) : [...f, t]));

  const companies = useMemo(() => (data ? data.companies.map((c) => {
    const own = assume[c.ticker];
    const forecast = !own ? c.forecast : { ...c.forecast, ...own, own, app: c.forecast, growthOverridden: own.growth !== undefined };
    return { ...c, forecast, ai: ai?.items?.[c.ticker] || null };
  }) : []), [data, ai, assume]);
  const rows = useMemo(() => (data ? companies.map((c) => {
    const a = analyze(c);
    return { c, a, s: scores(a), v: verdict(a), fit: bestFit(a) };
  }) : []), [data, companies]);

  const c = data && route.ticker ? companies.find((x) => x.ticker === route.ticker) : null;

  return (
    <div className="min-h-screen bg-card text-ink">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-3 px-4 py-6 sm:px-6">
          <div>
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[32px]"><a href="#" onClick={(e) => { e.preventDefault(); go(null); }}>The Value & Growth Triad</a></h1>
            <p className="mt-1 text-sm text-muted">Hittar köplägen på Stockholmsbörsen med Graham, Buffett och Fisher</p>
          </div>
          {data && <MarketStatus data={data} />}
        </div>
      </header>
      <main className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6">
        {err && <Card><p className="text-sm">{err}</p></Card>}
        {!data && !err && <p className="py-20 text-center text-muted">Läser in börsdata…</p>}
        {data && !route.ticker && <Home data={data} rows={rows} open={(t) => go(t)} favs={favs} toggleFav={toggleFav} />}
        {data && c && <CompanyView key={c.ticker} c={c} rows={rows} tab={route.tab} setTab={(t) => history.replaceState(null, '', `#${c.ticker}/${t}`) || setRoute({ ticker: c.ticker, tab: t })} back={() => go(null)} open={(t) => go(t)} favs={favs} toggleFav={toggleFav} setAssume={setAssume} />}
        {data && route.ticker && !c && <Card><p className="text-sm">Hittade inte {route.ticker}. <a href="#" className="text-primary underline">Till startsidan</a></p></Card>}
        <p className="mt-10 text-center text-xs text-muted">Ett analysverktyg, inte investeringsrådgivning. Köplägen räknas fram automatiskt ur Yahoo Finance-data (ca 15 min fördröjning) och kan innehålla fel – kontrollera mot bolagets rapporter innan du köper.</p>
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
