"""Hämtar kurser och nyckeltal för Stockholmsbörsen från Yahoo Finance
och skriver docs/data.json. Körs automatiskt av GitHub Actions varje vardagskväll.

All poängsättning (Graham/Buffett/totalt) görs i appen, så att reglerna finns på ett ställe.
Här räknas råa nyckeltal fram, plus Fishers kvantitativa approximationer.
"""
import json
import math
import time
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd
import yfinance as yf

from tickers import TICKERS

OUT = Path(__file__).resolve().parent.parent / "docs" / "data.json"
HIST = OUT.parent / "history"


def f(x):
    """Gör om till float, None om det saknas eller är NaN."""
    try:
        v = float(x)
        return None if math.isnan(v) or math.isinf(v) else v
    except (TypeError, ValueError):
        return None


def row(df, *names):
    """Hämtar en rad ur en årsredovisningstabell, äldst först, utan NaN."""
    if df is None or df.empty:
        return []
    for n in names:
        if n in df.index:
            s = df.loc[n]
            s = s[~s.isna()].sort_index()
            return [float(v) for v in s.values]
    return []


def pair(a, b):
    """Parar ihop två årsserier från slutet (senaste året matchar senaste året)."""
    n = min(len(a), len(b))
    return list(zip(a[len(a) - n:], b[len(b) - n:])) if n else []


def r(x, d=2):
    return None if x is None else round(x, d)


def cagr(series):
    if len(series) < 2 or series[0] <= 0 or series[-1] <= 0:
        return None
    return (series[-1] / series[0]) ** (1 / (len(series) - 1)) - 1


def score(v, steps):
    """steps: lista av (gräns, poäng) i fallande ordning. Returnerar 1–5."""
    if v is None:
        return 3
    for limit, pts in steps:
        if v >= limit:
            return pts
    return 1


_fx = {}


def fx_rate(frm, to):
    if not frm or not to or frm == to:
        return 1.0
    key = f"{frm}{to}"
    if key not in _fx:
        try:
            h = yf.Ticker(f"{key}=X").history(period="5d")
            _fx[key] = float(h["Close"].iloc[-1])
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
        last -= 1  # utdelning för förra året kan ligga i år
    n = 0
    while last - n in years:
        n += 1
    return n


def save_history(t, ticker):
    """Sparar två års dagskurser till docs/history/<ticker>.json för grafen."""
    try:
        h = t.history(period="2y", interval="1d", auto_adjust=False)["Close"].dropna()
    except Exception:
        return
    if h.empty:
        return
    HIST.mkdir(parents=True, exist_ok=True)
    pts = [[d.strftime("%Y-%m-%d"), round(float(v), 2)] for d, v in h.items()]
    (HIST / f"{ticker}.json").write_text(json.dumps(pts, separators=(",", ":")), encoding="utf-8")


def analyze(symbol, meta):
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
    revenue = row(inc, "Total Revenue", "Operating Revenue")
    net = row(inc, "Net Income Common Stockholders", "Net Income")
    op = row(inc, "Operating Income", "EBIT")
    ebitda_s = row(inc, "EBITDA", "Normalized EBITDA")
    rnd = row(inc, "Research And Development")
    dil_shares = row(inc, "Diluted Average Shares", "Basic Average Shares")
    equity = row(bal, "Stockholders Equity", "Common Stock Equity")
    cur_assets = row(bal, "Current Assets")
    cur_liab = row(bal, "Current Liabilities")
    net_debt_s = row(bal, "Net Debt")
    total_debt = row(bal, "Total Debt")
    cash = row(bal, "Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents")
    fcf = row(cf, "Free Cash Flow")

    # Senaste kvartalsrapporterna: rullande 12 månader (TTM) och senaste balansräkning,
    # så att nyckeltalen stämmer med det man ser hos Avanza/Nordnet.
    qinc, qbal = t.quarterly_income_stmt, t.quarterly_balance_sheet

    def ttm(*names):
        v = row(qinc, *names)
        return sum(v[-4:]) if len(v) >= 4 else None

    def latest(df_q, annual, *names):
        v = row(df_q, *names)
        return v[-1] if v else (annual[-1] if annual else None)

    net_ttm = ttm("Net Income Common Stockholders", "Net Income") or (net[-1] if net else None)
    op_ttm = ttm("Operating Income", "EBIT") or (op[-1] if op else None)
    rev_ttm = ttm("Total Revenue", "Operating Revenue") or (revenue[-1] if revenue else None)
    ebitda_ttm = ttm("EBITDA", "Normalized EBITDA") or (ebitda_s[-1] if ebitda_s else f(info.get("ebitda")))
    eq_now = latest(qbal, equity, "Stockholders Equity", "Common Stock Equity")
    ca_now = latest(qbal, cur_assets, "Current Assets")
    cl_now = latest(qbal, cur_liab, "Current Liabilities")
    nd_q = row(qbal, "Net Debt")
    td_q = row(qbal, "Total Debt")
    cash_q = row(qbal, "Cash Cash Equivalents And Short Term Investments", "Cash And Cash Equivalents")
    report_date = None
    if qbal is not None and not qbal.empty:
        report_date = max(qbal.columns).strftime("%Y-%m-%d")

    # Totalt antal aktier (alla aktieslag) – Yahoos sharesOutstanding räknar ibland bara ett aktieslag
    q_shares = row(qinc, "Diluted Average Shares", "Basic Average Shares")
    shares = (q_shares[-1] if q_shares else None) or (dil_shares[-1] if dil_shares else None) or f(info.get("impliedSharesOutstanding")) or f(info.get("sharesOutstanding"))
    if not shares:
        raise ValueError("inget aktieantal")

    # Per aktie i handelsvalutan
    eps_hist = [n * fx / s for n, s in pair(net, dil_shares) if s]
    eps = (net_ttm * fx / shares) if net_ttm is not None else None          # senaste 12 mån
    bvps = (eq_now * fx / shares) if eq_now else None                        # senaste rapport
    eps3_list = eps_hist[-2:] + ([eps] if eps is not None else [])          # Graham: snitt ~3 år
    eps3 = sum(eps3_list) / len(eps3_list) if eps3_list else None
    pe3 = price / eps3 if eps3 and eps3 > 0 else None
    pe_ttm = price / eps if eps and eps > 0 else None
    pb = price / bvps if bvps and bvps > 0 else None

    current_ratio = (ca_now / cl_now) if ca_now and cl_now else f(info.get("currentRatio"))
    profit_all = bool(net) and all(n > 0 for n in net) and (net_ttm is None or net_ttm > 0)

    # Buffett
    roes = [n / e for n, e in pair(net, equity) if e > 0]
    if net_ttm is not None and eq_now and eq_now > 0:
        roes.append(net_ttm / eq_now)
    roe5 = sum(roes) / len(roes) * 100 if roes else (f(info.get("returnOnEquity")) or 0) * 100 or None
    margins = [o / rv * 100 for o, rv in pair(op, revenue) if rv]
    op_margin = (op_ttm / rev_ttm * 100) if op_ttm is not None and rev_ttm else (margins[-1] if margins else None)
    trend = "stabil"
    if margins and op_margin is not None:
        diff = op_margin - margins[0]
        trend = "stigande" if diff > 1 else "fallande" if diff < -1 else "stabil"
    if nd_q:
        nd = nd_q[-1]
    elif td_q and cash_q:
        nd = td_q[-1] - cash_q[-1]
    else:
        nd = net_debt_s[-1] if net_debt_s else ((total_debt[-1] - cash[-1]) if total_debt and cash else None)
    ebitda = ebitda_ttm
    nd_ebitda = nd / ebitda if nd is not None and ebitda and ebitda > 0 else None
    if nd is None and (cash_q or cash) and not (td_q or total_debt):
        nd_ebitda = -1.0  # ingen skuld
    fcf_growing = len(fcf) >= 2 and all(x > 0 for x in fcf) and fcf[-1] >= fcf[0]
    ev = price * shares + (nd * fx if nd is not None else 0)
    ev_ebit = ev / (op_ttm * fx) if op_ttm and op_ttm > 0 else None
    prev_close = f(info.get("regularMarketPreviousClose")) or f(info.get("previousClose"))
    change = price / prev_close - 1 if prev_close else None

    # Fisher – kvantitativa approximationer (Fisher var kvalitativ; se varje motivering)
    rev_cagr = cagr(revenue)
    rd_share = rnd[-1] / revenue[-1] * 100 if rnd and revenue and revenue[-1] else None
    dilution = (dil_shares[-1] / dil_shares[0] - 1) * 100 if len(dil_shares) >= 2 and dil_shares[0] else None
    g1 = score(None if rev_cagr is None else rev_cagr * 100, [(12, 5), (8, 4), (4, 3), (0, 2)])
    if rd_share is None:
        g2 = 3
    else:
        g2 = 5 if rd_share >= 5 and (op_margin or 0) >= 15 else 4 if rd_share >= 3 and (op_margin or 0) >= 10 else 3 if rd_share >= 1 else 2
    m1 = {"stigande": 5, "stabil": 4, "fallande": 2}[trend] if margins else 3
    m2 = 3 if dilution is None else 5 if dilution <= 0.5 else 4 if dilution <= 2 else 3 if dilution <= 5 else 2 if dilution <= 10 else 1
    div_years = dividend_streak(t)
    l1 = 5 if profit_all and div_years >= 10 else 4 if profit_all else 2
    l2 = score(roe5, [(20, 5), (15, 4), (10, 3), (5, 2)])

    def pct(x):
        return "–" if x is None else f"{x:.1f} %".replace(".", ",")

    fisher = {
        "growth": {"scores": [g1, g2], "note": f"Omsättningstillväxt {pct(None if rev_cagr is None else rev_cagr*100)} per år ({len(revenue)} år). FoU-andel: {pct(rd_share) if rd_share is not None else 'redovisas ej'}."},
        "margins": {"scores": [m1, m2], "note": f"Rörelsemarginal {trend} ({pct(margins[0] if margins else None)} → {pct(op_margin)}). Förändring i antal aktier: {pct(dilution)}."},
        "mgmt": {"scores": [l1, l2], "note": f"{'Vinst alla redovisade år' if profit_all else 'Förlust något år'}, utdelning {div_years} år i rad, ROE-snitt {pct(roe5)}. Ledningens integritet går inte att mäta i siffror – gör egen scuttlebutt."},
    }

    # Prognos – utgår från historiken, går att justera i appen
    net_margins = [n / rv * 100 for n, rv in pair(net, revenue) if rv]
    growth = max(0.0, min(20.0, (rev_cagr or f(info.get("revenueGrowth")) or 0.03) * 100))
    margin = max(0.0, min(60.0, sum(net_margins) / len(net_margins))) if net_margins else None
    base_pe = pe3 or (price / eps if eps and eps > 0 else None)
    target_pe = max(8.0, min(25.0, base_pe)) if base_pe else 15.0

    save_history(t, symbol.replace(".ST", ""))

    return {
        "id": symbol,
        "name": meta[0],
        "ticker": symbol.replace(".ST", ""),
        "sector": info.get("sector") or meta[1],
        "segment": meta[1],
        "price": r(price),
        "change": r(change, 4),
        "peTtm": r(pe_ttm),
        "reportDate": report_date,
        "shares": r(shares / 1e6, 1),
        "currency": cur,
        "years": len(revenue),
        "divYears": div_years,
        "graham": {"pe3": r(pe3), "pb": r(pb), "eps": r(eps), "bvps": r(bvps), "currentRatio": r(current_ratio), "profit10y": profit_all, "dividends": div_years >= 10},
        "buffett": {"roe5": r(roe5, 1), "opMargin": r(op_margin, 1), "marginTrend": trend, "netDebtEbitda": r(nd_ebitda), "fcfGrowing": fcf_growing, "evEbit": r(ev_ebit, 1)},
        "fisher": fisher,
        # Råvärden så att kursuppdateringarna under dagen kan räkna om värderingen
        "raw": {"eps3": r(eps3, 4), "eps": r(eps, 4), "bvps": r(bvps, 4), "netDebt": r(nd * fx) if nd is not None else None, "ebit": r(op_ttm * fx) if op_ttm else None},
        "forecast": {"revenue": round(rev_ttm * fx / 1e6) if rev_ttm else None, "growth": round(growth * 2) / 2, "margin": r(margin, 1), "targetPE": r(target_pe, 1), "discount": 10},
    }


def main():
    out, failed = [], []
    for symbol, meta in TICKERS.items():
        try:
            out.append(analyze(symbol, meta))
            print("ok  ", symbol)
        except Exception as e:  # ett trasigt bolag ska inte stoppa resten
            failed.append({"ticker": symbol, "error": str(e)[:120]})
            print("fel ", symbol, e)
        time.sleep(0.4)
    if len(out) < 10:
        raise SystemExit(f"För få bolag hämtades ({len(out)}) – behåller förra datan.")
    data = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "source": "Yahoo Finance", "companies": out, "failed": failed}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Klart: {len(out)} bolag, {len(failed)} misslyckades")


if __name__ == "__main__":
    main()
