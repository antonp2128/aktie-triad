# The Value & Growth Triad

Analyserar ett hundratal bolag på Stockholmsbörsen automatiskt enligt Benjamin Graham, Warren Buffett och Philip Fisher.

- **Kurser** uppdateras ungefär var 15:e minut under börsdagen (Yahoo Finance, ca 15 min fördröjning).
- **Nyckeltal** från rapporterna hämtas varje vardagskväll.
- Allt körs gratis med GitHub Actions och visas på GitHub Pages.

## Filer
- `scripts/fetch.py` – hämtar nyckeltal och räknar fram underlaget (kvällskörning)
- `scripts/prices.py` – uppdaterar kurser och kursberoende nyckeltal (under dagen)
- `scripts/tickers.py` – vilka bolag som följs; lägg till eller ta bort rader
- `web/` – appens källkod (React, Tailwind, Recharts, Lucide). Bygg med `npm install && ./build.sh`
- `docs/` – den färdiga appen och `data.json`

Ett analysverktyg, inte investeringsrådgivning.
