# Offline Tube — publicare și teste pe iPhone

> **Notă 18.12.2026:** varianta web + releu Cloudflare a fost abandonată, iar releul a fost **șters**. Aplicația folosită acum e cea nativă (vezi `INSTALARE_IOS.md`). Codul releului rămâne în `relay/` doar pentru teste locale pe PC.

## Ce există deja (testat pe PC, 17.12.2026)

| Test | Rezultat |
|---|---|
| **B0** — YouTube.js din Node, IP de acasă | ✅ Clientul `VISIONOS` dă linkuri directe, fără PO token, pentru AAC (itag 140) și H.264 până la 1080p. Clienții WEB/MWEB/ANDROID nu dau linkuri; TV dă eroare. |
| CORS / legare de IP | ✅ Confirmat: `googlevideo` răspunde CORS doar pentru `youtube.com`, iar linkul conține `ip=`. Releul trebuie să transporte tot traficul. |
| **B1** — aplicația în browser, prin releu local | ✅ Audio 10,3 MB în 0,4 s. Video 360p 30 MB în 0,9 s. Asamblare fără re-encodare (mediabunny) într-un MP4 standard AAC + H.264, cu durată corectă; seek și redare OK. |

**Încă netestat:**
- releul pe **Cloudflare** (riscul cu blocarea IP-urilor de datacenter);
- toată partea pe **iPhone**.

## Pașii 1–2 — ✅ FĂCUȚI (17.12.2026)

- **Aplicația:** https://ofline-tube.busaga-danut.workers.dev
  - Conține doar fișiere statice; media ta nu ajunge acolo.
  - Cloudflare publică acum site-urile ca Worker cu fișiere statice, nu ca Pages.
- **Releul:** https://ofline-tube-relay.busaga-danut.workers.dev
  - Fără cheie răspunde 401.
  - Pentru alte site-uri decât YouTube răspunde 403.
- **Cheia releului:** se află în fișierul `relay/.relay-key` de pe PC. O tastezi o dată în aplicație, pe fiecare telefon.
- **Test B2 (YouTube prin IP-ul Cloudflare): ✅ merge.** Clientul VISIONOS dă formatele, iar audio, 360p și 1080p au răspuns HTTP 200 la 6–9 MB/s.

Republicare după modificări (după `npx.cmd wrangler login`):

```powershell
cd C:\Users\Daniel\Desktop\Ofline_Tube\app; npm.cmd run deploy
```

```powershell
cd C:\Users\Daniel\Desktop\Ofline_Tube\relay; npx.cmd wrangler deploy
```

## Pasul 3 — instalare pe iPhone (pe ambele)

1. Deschide adresa aplicației în **Safari**, apoi Share → **Add to Home Screen** („Adaugă pe ecranul principal”).
2. Pornește aplicația **de pe Home Screen**, nu din Safari. Biblioteca aplicației instalate e separată de cea din Safari.
3. Tab **Test** → secțiunea Releu: introdu adresa releului și cheia, apoi apasă Salvează și Testează. Trebuie să apară ✅ și IP-ul de ieșire al Cloudflare.
4. Tab **Test** → apasă **Cere** la „Stocare persistentă”.

## Pasul 4 — Testul A (player), pe fiecare telefon

Pentru fiecare punct notează ✅ / ❌. Apoi apasă **Copiază** în Jurnal și trimite-mi textul.

| # | Ce faci | Ce așteptăm |
|---|---|---|
| A1 | Tab Test: verifici rândurile Mediu | Instalată ✅, OPFS ✅, Media Session ✅, Service Worker ✅ (după a doua pornire) |
| A2 | Descarci 2–3 piese audio și un video 360p | Apar în Bibliotecă |
| A3 | **Mod avion**, închizi aplicația din app switcher, o redeschizi | Pornește, biblioteca e acolo |
| A4 | Pornești o piesă audio, apoi blochezi ecranul | Muzica continuă |
| A5 | Pe Lock Screen: pauză, play, următoarea | Controalele funcționează; apar titlul și coperta |
| A6 | Lași piesa să se termine cu ecranul blocat | Trece singură la următoarea |
| A7 | Închizi aplicația complet, o redeschizi, dai play (bug-ul iOS 26) | Redarea pornește normal |
| A8 | Video: play, seek, ecran complet | Merge fluent |
| A9 | Video 720p sau 1080p (100–300 MB) | Se descarcă și se asamblează fără ca aplicația să se închidă |
| A10 | Ștergi un element, apoi verifici tab-ul Stocare | Spațiul scade; „orfane” = 0 în tab-ul Test |
| A11 | După 1–2 zile fără folosire | Biblioteca e încă acolo |

## Pasul 5 — Testul B2/B3 (descărcare prin Cloudflare)

Se face odată cu A2. Dacă apare „Sign in to confirm you're not a bot” sau HTTP 403, IP-urile Cloudflare sunt blocate. Atunci încercăm alți clienți YouTube sau alt furnizor; dacă nu merge nimic, trecem pe Drumul 2 (aplicație nativă).

## Rulare locală pe PC (pentru dezvoltare)

```powershell
cd C:\Users\Daniel\Desktop\Ofline_Tube\relay; node dev-server.mjs
```

```powershell
cd C:\Users\Daniel\Desktop\Ofline_Tube\app; npm run dev
```

Apoi deschizi http://localhost:5173. Releul local are adresa http://localhost:8787 și cheia `dev-key`.
