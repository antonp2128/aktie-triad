"""Uppdaterar kurserna i docs/data.json under börsdagen och räknar om
de nyckeltal som beror på kursen (P/E, P/B, EV/EBIT). Körs ca var 15:e minut."""
import json
from datetime import datetime, timezone
from pathlib import Path

import yfinance as yf

DATA = Path(__file__).resolve().parent.parent / "docs" / "data.json"


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    comps = data["companies"]
    symbols = [c["id"] for c in comps]
    px = yf.download(symbols, period="2d", interval="5m", progress=False, auto_adjust=False, group_by="ticker", threads=True)
    changed = 0
    for c in comps:
        try:
            s = px[c["id"]]["Close"].dropna()
            if s.empty:
                continue
            price = float(s.iloc[-1])
            prev = s[s.index.date < s.index[-1].date()]
            change = price / float(prev.iloc[-1]) - 1 if not prev.empty else None
        except Exception:
            continue
        if price <= 0:
            continue
        c["price"] = round(price, 2)
        c["change"] = None if change is None else round(change, 4)
        raw, g, b = c.get("raw") or {}, c["graham"], c["buffett"]
        if raw.get("eps3") and raw["eps3"] > 0:
            g["pe3"] = round(price / raw["eps3"], 2)
        if raw.get("eps") and raw["eps"] > 0:
            c["peTtm"] = round(price / raw["eps"], 2)
        if raw.get("bvps") and raw["bvps"] > 0:
            g["pb"] = round(price / raw["bvps"], 2)
        if raw.get("ebit") and raw["ebit"] > 0 and raw.get("netDebt") is not None and c.get("shares"):
            b["evEbit"] = round((price * c["shares"] * 1e6 + raw["netDebt"]) / raw["ebit"], 1)
        changed += 1
    if changed < 10:
        raise SystemExit(f"För få kurser ({changed}) – låter datan vara.")
    data["pricesUpdated"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Uppdaterade {changed} kurser")


if __name__ == "__main__":
    main()
