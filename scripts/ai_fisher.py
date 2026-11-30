"""AI-bedömning av Philip Fishers kvalitativa punkter (P4, P7, P8, P9, P11, P14, P15).

Använder Googles Gemini (gratisnivå). Kräver en API-nyckel i GitHub-hemligheten
GEMINI_API_KEY. Utan nyckel hoppar skriptet över allt och appen visar punkterna
som "Ej bedömd". Körs en gång i veckan och skriver docs/ai.json.
"""
import json
import os
import sys
import time
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
KEY = os.environ.get("GEMINI_API_KEY", "").strip()
MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-latest")
POINTS = {
    "P4": "Har bolaget en säljorganisation som är bättre än konkurrenternas?",
    "P7": "Har bolaget goda relationer med sina anställda?",
    "P8": "Har bolaget goda relationer inom ledningen (stabil, samspelt ledning)?",
    "P9": "Finns det kompetent ledning på djupet, under VD?",
    "P11": "Har bolaget branschspecifika fördelar (vallgrav) som visar hur det står sig mot konkurrenterna?",
    "P14": "Pratar ledningen öppet även när det går dåligt, eller tystnar den vid motgångar?",
    "P15": "Har ledningen en otvetydig hederlighet och hög etik?",
}


def ask(company):
    m = company["m"]
    facts = (f"Omsättning 12 mån: {m.get('revenueMsek')} MSEK. Rörelsemarginal: {m.get('opMargin')} %. "
             f"ROE-snitt: {m.get('roeAvg')} %. Omsättningstillväxt/år: {m.get('revCagr')} %. "
             f"Förändring i antal aktier: {m.get('dilution')} %. Sektor: {company.get('sector')}.")
    questions = "\n".join(f"{k}: {q}" for k, q in POINTS.items())
    prompt = (
        f"Du är en aktieanalytiker som följer Philip Fishers metod i 'Common Stocks and Uncommon Profits'. "
        f"Bedöm det börsnoterade svenska bolaget {company['name']} ({company['ticker']} på Nasdaq Stockholm). {facts}\n"
        f"Svara på varje fråga med en poäng 1–5 (1 = mycket svagt, 3 = neutralt/okänt, 5 = utmärkt) och en kort "
        f"motivering på svenska (max 25 ord) som bygger på vad som är känt om bolaget: rapporter, nyheter, "
        f"ledningsbyten, personalfrågor, skandaler. Om du inte vet: ge 3 och skriv att underlaget är svagt.\n"
        f"{questions}\n"
        'Svara ENDAST med JSON: {"P4":{"score":3,"why":"..."}, ... , "summary":"en mening om ledning och konkurrenskraft"}'
    )
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2},
    }).encode()
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{MODEL}:generateContent",
        data=body, headers={"Content-Type": "application/json", "x-goog-api-key": KEY},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        out = json.loads(resp.read())
    text = out["candidates"][0]["content"]["parts"][0]["text"]
    res = json.loads(text)
    clean = {}
    for k in POINTS:
        v = res.get(k) or {}
        s = int(v.get("score", 3)) if str(v.get("score", "")).strip().isdigit() else 3
        clean[k] = {"score": max(1, min(5, s)), "why": str(v.get("why", ""))[:200]}
    clean["summary"] = str(res.get("summary", ""))[:300]
    return clean


def main():
    if not KEY:
        print("Ingen GEMINI_API_KEY – hoppar över AI-bedömningen.")
        return
    data = json.loads((DOCS / "data.json").read_text(encoding="utf-8"))
    path = DOCS / "ai.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"items": {}}
    items, ok = dict(old.get("items", {})), 0
    for c in data["companies"]:
        for attempt in range(3):
            try:
                items[c["ticker"]] = ask(c)
                ok += 1
                print("ok  ", c["ticker"])
                break
            except Exception as e:  # gratisnivån har en gräns per minut – vänta och försök igen
                print("fel ", c["ticker"], str(e)[:120])
                time.sleep(20 * (attempt + 1))
        time.sleep(4.5)
    if ok == 0:
        sys.exit("Inga AI-bedömningar lyckades – behåller förra filen.")
    path.write_text(json.dumps({"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "items": items}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Klart: {ok} bolag bedömda")


if __name__ == "__main__":
    main()
