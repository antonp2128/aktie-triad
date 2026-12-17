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
MODELS = [m for m in [os.environ.get("GEMINI_MODEL", "").strip(), "gemini-flash-lite-latest", "gemini-flash-latest", "gemini-3.8-flash"] if m]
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


SEARCH_ERRORS = []
ERRORS = []
SEARCH = {"ok": True, "fails": 0}
VERSION = 2  # 2 = bedömning med Google-sökning efter aktuella nyheter
TODAY = datetime.now(timezone.utc).strftime("%Y-%m-%d")


def headlines(company, n=12):
    """Senaste nyhetsrubrikerna från Google Nyheter (RSS, gratis, ingen kvot)."""
    import html
    import re
    import urllib.parse
    q = urllib.parse.quote(f'"{company["name"]}" aktie when:1y')
    url = f"https://news.google.com/rss/search?q={q}&hl=sv&gl=SE&ceid=SE:sv"
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=20) as r:
            xml = r.read().decode("utf-8", "ignore")
    except Exception as e:
        print("  (inga rubriker:", str(e)[:80], ")", flush=True)
        return []
    out = []
    for item in re.findall(r"<item>(.*?)</item>", xml, re.S)[:n]:
        t = re.search(r"<title>(.*?)</title>", item, re.S)
        d = re.search(r"<pubDate>(.*?)</pubDate>", item, re.S)
        if t:
            title = html.unescape(re.sub(r"<!\[CDATA\[|\]\]>", "", t.group(1))).strip()
            date = d.group(1)[5:16] if d else ""
            out.append(f"- {date}: {title}")
    return out


def call(model, prompt, search):
    body = {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.2}}
    if search:
        body["tools"] = [{"google_search": {}}]
    else:
        body["generationConfig"]["responseMimeType"] = "application/json"
    req = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-goog-api-key": KEY},
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        out = json.loads(resp.read())
    parts = out["candidates"][0]["content"]["parts"]
    text = "".join(p.get("text", "") for p in parts)
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b < 0:
        raise ValueError("inget JSON i svaret")
    return json.loads(text[a:b + 1])


def ask(company, model=None):
    m = company["m"]
    facts = (f"Omsättning 12 mån: {m.get('revenueMsek')} MSEK. Rörelsemarginal: {m.get('opMargin')} % "
             f"(trend: {m.get('marginTrend')}). Omsättningstillväxt senaste året: {m.get('revRecent')} %, snitt: {m.get('revCagr')} %. "
             f"Aktiekurs nu: {company.get('price')} kr, högsta senaste året: {m.get('high52')} kr. Sektor: {company.get('sector')}.")
    questions = "\n".join(f"{k}: {q}" for k, q in POINTS.items())
    news_lines = headlines(company)
    news_block = ("Senaste nyhetsrubrikerna (Google Nyheter, nyast först):\n" + "\n".join(news_lines) + "\n") if news_lines else "Inga nyhetsrubriker hittades.\n"
    prompt = (
        f"Dagens datum är {TODAY}. Du är en kritisk aktieanalytiker som följer Philip Fishers metod och gör "
        f"'scuttlebutt'. SÖK FÖRST på nätet efter nyheter om {company['name']} ({company['ticker']}, Nasdaq Stockholm) "
        f"från de senaste 12 månaderna: kvartalsrapporter, vinstvarningar, konkurrenter, kundflykt, myndighetsgranskningar, "
        f"ledningsbyten, strejker, skandaler, AI-hot mot affärsmodellen. {facts}\n{news_block}"
        f"Var skeptisk: ett bolag som var starkt historiskt kan ha försvagats. Väg in de senaste nyheterna tyngst. "
        f"Ge varje fråga en poäng 1–5 (1 = mycket svagt, 3 = neutralt/okänt, 5 = utmärkt) och en kort motivering "
        f"på svenska (max 25 ord). Saknas underlag: ge 3.\n{questions}\n"
        "Svara ENDAST med JSON, inget annat: "
        '{"P4":{"score":3,"why":"..."}, ..., "P15":{...}, "summary":"en mening om ledning och konkurrenskraft", '
        '"news":{"sentiment":"positiv|neutral|negativ","summary":"2–3 meningar om det viktigaste som hänt senaste 12 månaderna"}}'
    )
    grounded = SEARCH["ok"]
    try:
        if news_lines:  # rubrikerna räcker – spara Googles sökkvot
            raise RuntimeError("rubriker från Google Nyheter används")
        if not SEARCH["ok"]:
            raise RuntimeError("sökning avstängd efter upprepade fel")
        res = call(model or MODEL, prompt, True)
        SEARCH["fails"] = 0
    except Exception as e:
        if SEARCH["ok"] and not news_lines:
            SEARCH["fails"] += 1
            if SEARCH["fails"] >= 5:
                SEARCH["ok"] = False  # sparar kvot: sluta försöka söka om det aldrig fungerar  # sökning inte tillgänglig för modellen/kvoten – fall tillbaka utan sökning
        if not news_lines:
            SEARCH_ERRORS.append(http_error(e).replace(KEY, "***")[:300])
            print("  (utan sökning:", SEARCH_ERRORS[-1][:120], ")", flush=True)
        res, grounded = call(model or MODEL, prompt.replace("SÖK FÖRST på nätet efter", "Utgå från vad du vet om"), False), False
    clean = {}
    for k in POINTS:
        v = res.get(k) or {}
        sc = str(v.get("score", "")).strip()
        clean[k] = {"score": max(1, min(5, int(sc))) if sc.isdigit() else 3, "why": str(v.get("why", ""))[:200]}
    clean["summary"] = str(res.get("summary", ""))[:300]
    n = res.get("news") or {}
    sent = str(n.get("sentiment", "neutral")).lower()
    clean["news"] = {"sentiment": sent if sent in ("positiv", "neutral", "negativ") else "neutral",
                     "summary": str(n.get("summary", ""))[:500], "date": TODAY, "grounded": grounded or bool(news_lines), "headlines": len(news_lines)}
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
    old_version = old.get("version", 1)

    def save():
        path.write_text(json.dumps({"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "version": VERSION, "items": items}, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    only_missing = "--missing" in sys.argv
    # Äldre bedömningar (utan nyhetssökning) räknas som saknade och görs om
    todo = [c for c in comps if not (only_missing and c["ticker"] in items and old_version >= VERSION and (items[c["ticker"]].get("news") or {}).get("grounded"))]

    # Gratiskvoten räcker bara till ett tiotal bolag per dag – ta de viktigaste först:
    # 1) saknar nyhetsbedömning, 2) lågt P/E (de som ser billiga ut och kan bli köpförslag
    # eller vara värdefällor), 3) äldst bedömning.
    def prio(c):
        nw = (items.get(c["ticker"]) or {}).get("news") or {}
        eps = (c.get("m") or {}).get("eps")
        pe = c["price"] / eps if eps and eps > 0 and c.get("price") else 999
        return (bool(nw.get("grounded")), pe, nw.get("date") or "")
    todo.sort(key=prio)
    print(f"{len(todo)} bolag att bedöma" + (" (bara de som saknas)" if only_missing else ""), flush=True)
    if not todo:
        return
    started = time.time()
    for c in todo:
        if time.time() - started > 75 * 60:
            print("Tidsgränsen nådd – sparar det som hunnits, resten tas vid nästa körning.", flush=True)
            break
        done = False
        for attempt in range(3):
            try:
                items[c["ticker"]] = ask(c)
                ok, fails_in_row, done = ok + 1, 0, True
                print("ok  ", c["ticker"], flush=True)
                break
            except Exception as e:
                err = http_error(e).replace(KEY, "***")
                ERRORS.append(f'{c["ticker"]} {MODEL}: {err[:160]}')
                print("fel ", c["ticker"], err[:200], flush=True)
                if "429" in err or "RESOURCE_EXHAUSTED" in err:
                    if MODELS.index(MODEL) + 1 < len(MODELS):
                        MODEL = MODELS[MODELS.index(MODEL) + 1]  # kvoten slut – byt modell
                        print("Byter till modellen", MODEL, flush=True)
                        continue
                    fails_in_row = 99  # alla modellers dagskvot slut – spara och sluta
                    break
                time.sleep(30)
        if not done:
            fails_in_row += 1
            if fails_in_row >= 6:  # (99 = dagskvoten slut)
                print("Fyra bolag i rad misslyckades (troligen dagsgränsen) – sparar det som hunnits.", flush=True)
                break
        if ok and ok % 10 == 0:
            save()
        time.sleep(4)
    if ok == 0:
        (DOCS / "ai_status.json").write_text(json.dumps({"ok": False, "time": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "count": 0, "errors": ERRORS[-15:], "searchErrors": [e for e in SEARCH_ERRORS if "avstängd" not in e][:3], "searchErrorCount": len(SEARCH_ERRORS)}, ensure_ascii=False), encoding="utf-8")
        sys.exit("Inga AI-bedömningar lyckades – behåller förra filen.")
    save()
    (DOCS / "ai_status.json").write_text(json.dumps({"ok": True, "time": datetime.now(timezone.utc).isoformat(timespec="minutes"), "model": MODEL, "count": ok, "errors": ERRORS[-15:], "searchErrors": [e for e in SEARCH_ERRORS if "avstängd" not in e][:3], "searchErrorCount": len(SEARCH_ERRORS)}, ensure_ascii=False), encoding="utf-8")
    print(f"Klart: {ok} bolag bedömda", flush=True)


if __name__ == "__main__":
    main()
