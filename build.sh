#!/bin/sh
# Bygger appen till docs/index.html (en enda fil). Kräver: npm install
set -e
BUILD=$(date -u +%Y%m%d%H%M%S)
npx esbuild web/App.jsx --define:__BUILD__=\"$BUILD\" --bundle --minify --format=iife --jsx=automatic --define:process.env.NODE_ENV='"production"' --outfile=/tmp/app.js --log-level=warning
npx tailwindcss -i web/style.css -o /tmp/app.css --minify
python3 - <<'PY'
js=open('/tmp/app.js').read().replace('</script','<\\/script'); css=open('/tmp/app.css').read()
open('docs/index.html','w').write(f'''<!DOCTYPE html><html lang="sv"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Value & Growth Triad</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>{css}</style></head><body><div id="root"></div><script>{js}</script></body></html>''')
PY
echo "{\"build\":\"$BUILD\"}" > docs/version.json
