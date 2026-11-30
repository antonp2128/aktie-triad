"""AI-bedömning av Philip Fishers kvalitativa punkter (P4, P7, P8, P9, P11, P14, P15).

Använder Googles Gemini (gratisnivå). Kräver en API-nyckel i GitHub-hemligheten
GEMINI_API_KEY. Utan nyckel hoppar skriptet över allt och appen visar punkterna
som "Ej bedömd". Körs en gång i veckan och skriver docs/ai.json.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

DOCS = Path(__file__).resolve().parent.parent / "docs"
KEY = os.environ.get("GEMINI_API_KEY", "").strip()
MODELS = [m for m in [os.environ.get("GEMINI_MODEL", "").strip(), "gemini-3.8-flash", "gemini-flash-latest", "gemini-flash-lite-latest"] if m]
MODEL = MODELS[0]
POINTS = {
    "P4": "Har bolaget en säljorganisation som är bättre än konkurrenternas?",
    "P7": "Har bolaget goda relationer med sina anställda?",
    "P8": "Har bolaget goda relationer inom ledningen (stabil, samspelt ledning)?",
    "P9": "Finns det kompetent ledning på djupet, under VD?",
    "P11": "Har bolaget branschspecifika fördelar (vallgrav) som visar hur det står sig mot konkurrenterna?",
    "P14": "Pratar ledningen öppet även när det går dåligt, eller tystnar den vid motgångar?",
    "P15": "Har ledningen en otvetydig hederlighet och hög etik?",
}


def ask(company, model=None):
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
        f"https://generativelanguage.googleapis.com/v1beta/models/{model or MODEL}:generateContent",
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


def http_error(e):
    if isinstance(e, urllib.error.HTTPError):
        try:
            body = e.read().decode()[:300]
        except Exception:
            body = ""
        return f"HTTP {e.code}: {body}"
    return str(e)[:300]


def main():
    global MODEL
    if not KEY:
        print("Ingen GEMINI_API_KEY – hoppar över AI-bedömningen.", flush=True)
        return
    data = json.loads((DOCS / "data.json").read_text(encoding="utf-8"))
    comps = data["companies"]
    # Hitta en modell som fungerar med nyckeln innan vi kör alla bolag
    errors = {}
    found = False
    for m in MODELS:
        for attempt in range(3):  # 503 = tillfälligt överbelastad, försök igen
            try:
                ask(comps[0], m)
                MODEL, found = m, True
                print(f"Använder modellen {m}", flush=True)
                break
            except Exception as e:
                errors[m] = http_error(e).replace(KEY, "***")
                print(f"Modellen {m} fungerar inte: {errors[m][:150]}", flush=True)
                if "503" not in errors[m] and "429" not in errors[m]:
                    break
                time.sleep(20)
        if found:
            break
    if not found:
        (DOCS / "ai_status.json").write_text(json.dumps({"ok": False, "time": datetime.now(timezone.utc).isoformat(timespec="minutes"), "errors": errors}, ensure_ascii=False), encoding="utf-8")
        sys.exit("Ingen Gemini-modell svarade – kontrollera nyckeln.")
    path = DOCS / "ai.json"
    old = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {"items": {}}
    items, ok, fails_in_row = dict(old.get("items", {})), 0, 0

    def save():
        path.write_text(json.dumps({"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "items": items}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    only_missing = "--missing" in sys.argv
    todo = [c for c in comps if not (only_missing and c["ticker"] in items)]
    print(f"{len(todo)} bolag att bedöma" + (" (bara de som saknas)" if only_missing else ""), flush=True)
    if not todo:
        return
    for c in todo:
        done = False
        for attempt in range(3):
            try:
                items[c["ticker"]] = ask(c)
                ok, fails_in_row, done = ok + 1, 0, True
                print("ok  ", c["ticker"], flush=True)
                break
            except Exception as e:
                print("fel ", c["ticker"], http_error(e), flush=True)
                time.sleep(30)
        if not done:
            fails_in_row += 1
            if fails_in_row >= 4:
                print("Fyra bolag i rad misslyckades (troligen dagsgränsen) – sparar det som hunnits.", flush=True)
                break
        if ok and ok % 10 == 0:
            save()
        time.sleep(6.5)
    if ok == 0:
        sys.exit("Inga AI-bedömningar lyckades – behåller förra filen.")
    save()
    (DOCS / "ai_status.json").write_text(json.dumps({"ok": True, "time": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "count": ok}), encoding="utf-8")
    print(f"Klart: {ok} bolag bedömda", flush=True)


if __name__ == "__main__":
    main()
