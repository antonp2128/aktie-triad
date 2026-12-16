"""Hämtar kurser och nyckeltal för Stockholmsbörsen från Yahoo Finance och skriver
docs/data.json. Körs automatiskt av GitHub Actions varje vardagskväll.

Här räknas råa nyckeltal fram. Själva bedömningen (godkänt/ej godkänt, köpläge) görs
i appen (web/data.js) så att reglerna finns på ett ställe och följer kursen live.

Obs: Yahoo ger gratis bara 4–5 års årsdata. Kriterier som enligt Graham gäller 10 år
räknas därför på de år som finns, och antalet år visas i appen.
"""
import json
import math
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path

import yfinance as yf

from tickers import TICKERS

OUT = Path(__file__).resolve().parent.parent / "docs" / "data.json"
HIST = OUT.parent / "history"


def f(x):
    try:
        v = float(x)
        return None if math.isnan(v) or math.isinf(v) else v
    except (TypeError, ValueError):
        return None


def row(df, *names):
    """En rad ur en rapporttabell, äldst först, utan tomma värden."""
    if df is None or df.empty:
        return []
    for n in names:
        if n in df.index:
            s = df.loc[n]
            s = s[~s.isna()].sort_index()
            return [float(v) for v in s.values]
    return []


def pair(a, b):
    n = min(len(a), len(b))
    return list(zip(a[len(a) - n:], b[len(b) - n:])) if n else []


def r(x, d=2):
    return None if x is None else round(x, d)


def cagr(s):
    if len(s) < 2 or s[0] <= 0 or s[-1] <= 0:
        return None
    return (s[-1] / s[0]) ** (1 / (len(s) - 1)) - 1


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


_fx = {}


def fx_rate(frm, to):
    if not frm or not to or frm == to:
        return 1.0
    key = f"{frm}{to}"
    if key not in _fx:
        try:
            _fx[key] = float(yf.Ticker(f"{key}=X").history(period="5d")["Close"].iloc[-1])
        except Exception:
            _fx[key] = None
    return _fx[key]


def dividend_streak(t):
    """Antal år i rad (bakåt från förra året) med utdelning."""
    try:
        d = t.dividends
    except Exception:
        return 0
    if d is None or d.empty:
        return 0
    years = set(d.index.year)
    last = datetime.now().year - 1
    if last not in years and (last - 1) in years:
        last -= 1
    n = 0
    while last - n in years:
        n += 1
    return n


def save_history(t, ticker):
    """Sparar två års dagskurser och returnerar högsta kurs senaste året."""
    try:
        h = t.history(period="2y", interval="1d", auto_adjust=False)["Close"].dropna()
    except Exception:
        return None
    if h.empty:
        return None
    HIST.mkdir(parents=True, exist_ok=True)
    pts = [[d.strftime("%Y-%m-%d"), round(float(v), 2)] for d, v in h.items()]
    (HIST / f"{ticker}.json").write_text(json.dumps(pts, separators=(",", ":")), encoding="utf-8")
    return float(h.iloc[-252:].max())


def analyze(symbol, meta):  # meta = bolagsnamn
    t = yf.Ticker(symbol)
    info = t.info or {}
    price = f(info.get("currentPrice")) or f(info.get("regularMarketPrice"))
    if not price:
        raise ValueError("ingen kurs")
    cur = info.get("currency") or "SEK"
    fin_cur = info.get("financialCurrency") or cur
    fx = fx_rate(fin_cur, cur)
    if fx is None:
        raise ValueError(f"ingen växelkurs {fin_cur}->{cur}")

    inc, bal, cf = t.income_stmt, t.balance_sheet, t.cashflow
    qinc, qbal, qcf = t.quarterly_income_stmt, t.quarterly_balance_sheet, t.quarterly_cashflow

    # Årsserier (äldst först)
    revenue = row(inc, "Total Revenue", "Operating Revenue")
    net = row(inc, "Net Income Common Stockholders", "Net Income")
    op = row(inc, "Operating Income", "EBIT")
    gross = row(inc, "Gross Profit")
    rnd = row(inc, "Research And Development")
    dil = row(inc, "Diluted Average Shares", "Basic Average Shares")
    equity = row(bal, "Stockholders Equity", "Common Stock Equity")
    da = row(cf, "Depreciation And Amortization", "Depreciation Amortization Depletion")
    capex = [abs(x) for x in row(cf, "Capital Expenditure")]
    fcf = row(cf, "Free Cash Flow")

    # Senaste 12 månader (summa av 4 kvartal) och senaste balansräkning
    def ttm(df, annual, *names):
        v = row(df, *names)
        return sum(v[-4:]) if len(v) >= 4 else (annual[-1] if annual else None)

    def now(*names):
        v = row(qbal, *names) or row(bal, *names)
        return v[-1] if v else None

    net_t = ttm(qinc, net, "Net Income Common Stockholders", "Net Income")
    op_t = ttm(qinc, op, "Operating Income", "EBIT")
    rev_t = ttm(qinc, revenue, "Total Revenue", "Operating Revenue")
    ebitda_t = ttm(qinc, row(inc, "EBITDA", "Normalized EBITDA"), "EBITDA", "Normalized EBITDA")
    da_t = ttm(qcf, da, "Depreciation And Amortization", "Depreciation Amortization Depletion")
    capex_t = ttm(qcf, capex, "Capital Expenditure")
    capex_t = abs(capex_t) if capex_t is not None else None

    eq = now("Stockholders Equity", "Common Stock Equity")
    ca = now("Current Assets")
    cl = now("Current Liabilities")
    lt_debt = now("Long Term Debt And Capital Lease Obligation", "Long Term Debt")
    tot_debt = now("Total Debt")
    cash = now("Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents")
    net_debt = now("Net Debt")
    if net_debt is None and tot_debt is not None:
        net_debt = tot_debt - (cash or 0)
    intang = now("Goodwill And Other Intangible Assets")
    if intang is None:
        intang = (now("Goodwill") or 0) + (now("Other Intangible Assets") or 0)
    report_date = max(qbal.columns).strftime("%Y-%m-%d") if qbal is not None and not qbal.empty else None

    q_sh = row(qinc, "Diluted Average Shares", "Basic Average Shares")
    # Rimlighetskontroll: Yahoo har ibland fel skala på aktieantalet i någon tabell
    # (t.ex. miljoner i stället för styck). Ta det första som stämmer med de övriga.
    cands = [x for x in [q_sh[-1] if q_sh else None, dil[-1] if dil else None,
                         f(info.get("impliedSharesOutstanding")), f(info.get("sharesOutstanding"))] if x and x > 0]
    shares = None
    if cands:
        med = statistics.median(cands)
        ok = [x for x in cands if med / 3 <= x <= med * 3]
        shares = ok[0] if ok else med
    if dil and shares:
        dil = [d if shares / 3 <= d <= shares * 3 else None for d in dil]
        dil = [d for d in dil if d]
    if q_sh and shares and not (shares / 3 <= q_sh[-1] <= shares * 3):
        q_sh = []
    if not shares:
        raise ValueError("inget aktieantal")
    S = fx / shares

    # Per aktie (handelsvaluta)
    eps_hist = [n * fx / s for n, s in pair(net, dil) if s]
    eps = net_t * S if net_t is not None else None
    eps3 = mean(eps_hist[-2:] + ([eps] if eps is not None else []))
    bvps = eq * S if eq else None
    eps_growth = None
    if len(eps_hist) >= 3:
        first, last = mean(eps_hist[:2]), mean(eps_hist[-2:])
        if first and first > 0:
            eps_growth = (last / first - 1) * 100

    # Buffett
    roes = [n / e * 100 for n, e in pair(net, equity) if e > 0]
    if net_t is not None and eq and eq > 0:
        roes.append(net_t / eq * 100)
    roe_avg = mean(roes)
    roe_stable = len(roes) >= 3 and min(roes) > 10
    tangible_cap = (eq or 0) + (tot_debt or 0) - (intang or 0)
    rotc = op_t / tangible_cap * 100 if op_t is not None and tangible_cap > 0 else None
    nd_ebitda = net_debt / ebitda_t if net_debt is not None and ebitda_t and ebitda_t > 0 else None
    debt_eq = tot_debt / eq if tot_debt is not None and eq and eq > 0 else None
    oe = [n + d - c for (n, d), c in pair(pair(net, da), capex)] if net and da and capex else []
    oe_t = net_t + da_t - capex_t if None not in (net_t, da_t, capex_t) else None
    oe_ok = len(oe) >= 2 and all(x > 0 for x in oe) and oe[-1] >= oe[0]
    fcf_ok = len(fcf) >= 2 and all(x > 0 for x in fcf)
    margins = [o / rv * 100 for o, rv in pair(op, revenue) if rv]
    op_margin = op_t / rev_t * 100 if op_t is not None and rev_t else (margins[-1] if margins else None)
    trend = None
    if margins and op_margin is not None:
        d = op_margin - margins[0]
        trend = "stigande" if d > 1 else "fallande" if d < -1 else "stabil"
    latest_sh = q_sh[-1] if q_sh else (dil[-1] if dil else None)
    dilution = latest_sh / dil[0] * 100 - 100 if dil and dil[0] and latest_sh else None

    # Fisher, siffror
    rev_cagr = cagr(revenue)
    rev_recent = (revenue[-1] / revenue[-2] - 1) * 100 if len(revenue) >= 2 and revenue[-2] > 0 else None
    rd_share = rnd[-1] / revenue[-1] * 100 if rnd and revenue and revenue[-1] else None
    gms = [g / rv * 100 for g, rv in pair(gross, revenue) if rv]
    gm_std = statistics.pstdev(gms) if len(gms) >= 3 else None
    invest = [c + rd for c, rd in pair(capex, rnd)] if rnd else capex
    imp = [abs(x) for x in (row(cf, "Asset Impairment Charge", "Impairment Of Capital Assets") or row(inc, "Impairment Of Capital Assets", "Write Off"))]
    big_impairment = any(i > 0.05 * rv for i, rv in pair(imp, revenue) if rv) if imp else False
    invest_kept = (min(invest) / mean(invest)) if len(invest) >= 3 and mean(invest) else None

    # Prognos (från historiken)
    nms = [n / rv * 100 for n, rv in pair(net, revenue) if rv]
    # Försiktig prognos: den LÄGSTA av snittillväxten och senaste årets tillväxt,
    # och den lägsta av snittmarginalen och senaste årets marginal.
    g_opts = [x for x in [rev_cagr * 100 if rev_cagr is not None else None, rev_recent] if x is not None]
    growth = max(0.0, min(20.0, min(g_opts) if g_opts else 3.0))
    margin = max(0.0, min(60.0, min(mean(nms), nms[-1]))) if nms else None
    pe_now = price / eps if eps and eps > 0 else None
    target_pe = max(8.0, min(25.0, pe_now)) if pe_now else 15.0

    mcap_msek = price * shares / 1e6
    segment = "Large Cap" if mcap_msek >= 11000 else "Mid Cap" if mcap_msek >= 1700 else "Small Cap"
    prev = f(info.get("regularMarketPreviousClose")) or f(info.get("previousClose"))
    high52 = save_history(t, symbol.replace(".ST", ""))
    M = lambda x: r(x * fx / 1e6, 0) if x is not None else None  # noqa: E731  -> MSEK

    return {
        "id": symbol,
        "name": meta,
        "ticker": symbol.replace(".ST", ""),
        "sector": info.get("sector") or "",
        "segment": segment,
        "price": r(price),
        "change": r(price / prev - 1, 4) if prev else None,
        "currency": cur,
        "reportDate": report_date,
        "shares": r(shares / 1e6, 1),
        "m": {
            "revenueMsek": M(rev_t),
            "eps": r(eps, 4), "eps3": r(eps3, 4), "bvps": r(bvps, 4),
            "epsGrowth": r(eps_growth, 1), "epsYears": len(eps_hist),
            "currentRatio": r(ca / cl, 2) if ca and cl else None,
            "ltDebtMsek": M(lt_debt), "netCurrentAssetsMsek": M(ca - cl) if ca is not None and cl is not None else None,
            "profitAll": bool(net) and all(n > 0 for n in net) and (net_t is None or net_t > 0), "profitYears": len(net),
            "divYears": dividend_streak(t),
            "roeAvg": r(roe_avg, 1), "roeStable": roe_stable, "roeYears": len(roes),
            "rotc": r(rotc, 1),
            "ndEbitda": r(nd_ebitda, 2), "debtEquity": r(debt_eq, 2),
            "oeGrowing": oe_ok, "oeYears": len(oe), "oeMsek": M(oe_t),
            "fcfPositive": fcf_ok, "fcfYears": len(fcf),
            "opMargin": r(op_margin, 1), "opMarginFirst": r(margins[0], 1) if margins else None, "marginTrend": trend,
            "dilution": r(dilution, 1),
            "netDebtMsek": M(net_debt), "ebitMsek": M(op_t),
            "revCagr": r(rev_cagr * 100, 1) if rev_cagr is not None else None, "revYears": len(revenue),
            "revRecent": r(rev_recent, 1),
            "rdShare": r(rd_share, 1),
            "grossStd": r(gm_std, 1),
            "bigImpairment": big_impairment,
            "high52": r(high52),
            "investKept": r(invest_kept, 2),
            "sectorMargin": None,
        },
        "forecast": {"revenue": M(rev_t), "growth": round(growth * 2) / 2, "margin": r(margin, 1), "targetPE": r(target_pe, 1), "discount": 10},
    }


def main():
    out, failed = [], []
    for symbol, meta in TICKERS.items():
        try:
            out.append(analyze(symbol, meta))
            print("ok  ", symbol)
        except Exception as e:
            failed.append({"ticker": symbol, "error": str(e)[:120]})
            print("fel ", symbol, e)
        time.sleep(0.4)
    if len(out) < 10:
        raise SystemExit(f"För få bolag hämtades ({len(out)}) – behåller förra datan.")
    by_sector = {}
    for c in out:
        if c["m"]["opMargin"] is not None and c["sector"]:
            by_sector.setdefault(c["sector"], []).append(c["m"]["opMargin"])
    for c in out:
        vals = by_sector.get(c["sector"], [])
        c["m"]["sectorMargin"] = r(statistics.median(vals), 1) if len(vals) >= 3 else None
    data = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "source": "Yahoo Finance", "companies": out, "failed": failed}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Klart: {len(out)} bolag, {len(failed)} misslyckades")


if __name__ == "__main__":
    main()
