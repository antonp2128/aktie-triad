"""Uppdaterar kurserna i docs/data.json under börsdagen (ca var 5:e minut).
Alla kursberoende nyckeltal (P/E, P/B, EV/EBIT, ägarresultatsavkastning) räknas i appen
utifrån kursen, så här behöver bara kurs och dagens förändring uppdateras."""
import json
from datetime import datetime, timezone
from pathlib import Path

import yfinance as yf

DATA = Path(__file__).resolve().parent.parent / "docs" / "data.json"


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    comps = data["companies"]
    px = yf.download([c["id"] for c in comps], period="5d", interval="5m", progress=False, auto_adjust=False, group_by="ticker", threads=True)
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
        if price > 0:
            c["price"] = round(price, 2)
            c["change"] = None if change is None else round(change, 4)
            changed += 1
    if changed < 10:
        raise SystemExit(f"För få kurser ({changed}) – låter datan vara.")
    data["pricesUpdated"] = datetime.now(timezone.utc).isoformat(timespec="minutes")
    DATA.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Uppdaterade {changed} kurser")


if __name__ == "__main__":
    main()
