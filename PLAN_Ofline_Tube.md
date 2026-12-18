# Offline Tube — Studiu și plan (faza de analiză)

Data: 17 decembrie 2026 · Stare: **analiză, nimic construit încă**

Documentul pornește de la `Proiect_iPhone_Media_PWA.txt` și îl actualizează cu ce am verificat acum. Fiecare afirmație e marcată:
- ✅ **verificat**: sursă recentă găsită
- ⚠️ **probabil**: rapoarte de utilizatori, neconfirmate oficial
- ❓ **de testat**: doar un test pe iPhone-ul tău poate răspunde

---

## STADIU ACTUAL (18.12.2026) — aplicația nativă descarcă pe iPhone ✅

- **Aplicația:** Capacitor (iOS), compilată gratuit pe GitHub Actions, instalată prin **AltStore Classic**, alături de Nuvio.
- **Rețea:** cereri directe de pe telefon, prin plugin-ul Swift propriu `RawHttp`, fără releu.
- **Descărcare:** clientul VISIONOS, cu verificarea limitei de 1–2 MB (test la 3,5 MB în fișier), tokenuri PO prin BotGuard (bgutils-js), sesiune nouă la fiecare pornire și reîncercare cu alte variante.
- **Confirmat de utilizator:** 3 descărcări pe iPhone, inclusiv una de peste 1 GB.
- **Redare confirmată pe iPhone:**
  - audio și video continuă cu ecranul blocat (video-ul e reluat automat după pauza pusă de iOS);
  - trecerea automată la piesa următoare funcționează;
  - pe Lock Screen apar butoanele de piesa anterioară și următoare;
  - cardul de pe Lock Screen deschide aplicația corectă;
  - video-ul se deschide cu imagine.
- **Cloudflare:** releul și versiunea web au fost șterse (18.12.2026).

**Probleme rezolvate pe drum:**
1. Releul Cloudflare: IP-uri blocate de YouTube și IP de ieșire variabil (403). Soluția: varianta nativă.
2. CapacitorHttp strica răspunsul de sesiune → fără visitorData → „not a bot”. Soluția: plugin-ul `RawHttp`.
3. Limita de 1–2 MB fără token PO (testul de 1 KB era înșelător). Soluția: test la 3,5 MB, tokenuri PO, sesiuni noi.

**Rezervă dacă VISIONOS e restricționat pe viitor:** descărcare prin protocolul SABR (biblioteca `googlevideo`, clasa `SabrStream`), cu client web și token PO legat de clip.

## 0a. REZULTATE TESTE PE PC (17.12.2026)

- Drumul 1 este **tehnic confirmat pe PC**, cu un releu local: căutare, descărcare audio/video și asamblare MP4 direct în browser.
- Detalii și pașii următori: `TESTE_IPHONE.md`.
- Rămân de testat **releul pe Cloudflare** și **iPhone-ul**.

**Actualizare 17.12.2026, seara — releul Cloudflare NU e fiabil (Test B2/B3 picat pe iPhone):**
- **YouTube blochează intermitent IP-urile Cloudflare** cu „Sign in to confirm you're not a bot”. Blocajul apare la toți clienții: VISIONOS, ANDROID_VR, IOS, MWEB, TV. A apărut după câteva zeci de cereri; înainte mergea.
- **IP-ul de ieșire al Cloudflare se schimbă de la o cerere la alta.** Am văzut 172.70.240.15, 172.69.150.234 și IPv6 2a06:98c0:… Pentru că linkul video e legat de IP-ul care l-a cerut (`ip=`), bucățile video primesc **HTTP 403**. Exact asta a văzut utilizatorul pe iPhone.
- **PO token nu rezolvă problema.** Ghidul yt-dlp îl tratează ca soluție pentru accesul la formate, nu pentru blocarea IP-ului.
- **Concluzie:** cererile către YouTube trebuie să plece de pe **IP-ul telefonului**. Dintr-o pagină web asta e imposibil, din cauza CORS.
- **Propunere:** aplicație nativă construită cu **Capacitor**, care reutilizează tot codul actual (player, bibliotecă, mediabunny, youtubei.js). Cererile HTTP native nu au restricții CORS și pleacă de pe IP-ul telefonului.
  - Compilare: gratuit pe GitHub Actions (macOS).
  - Instalare: prin SideStore, cu reînnoire automată la 7 zile.

## 0. ACTUALIZARE după răspunsurile tale (17.12.2026)

**Ce ai stabilit:**
- Telefoane: iPhone 13 Pro Max și iPhone 16 Plus, ambele pe iOS 27.2.1.
- Nu ai nimic instalat (nici Palladium, nici AltStore).
- Vrei și audio, și video.
- Nu ai PC mereu pornit și nici telefon Android vechi.
- Totul trebuie să fie **gratis**.
- **O singură aplicație, fără import manual**. Poate fi web.
- Ai cont GitHub.

**Ce elimină asta:**
- **C** (server acasă): nu ai dispozitiv mereu pornit.
- **D și E** (a-Shell / Palladium + import): sunt două aplicații și un pas de import.
- **F cu 99 USD/an** sau AltStore PAL cu aplicație proprie: nu sunt gratuite.

**Rămân două drumuri:**

### Drumul 1 (preferat): PWA + „releu” gratuit în cloud — totul într-o singură aplicație web
- **Ideea:** toată logica YouTube rulează **în PWA, pe telefon**: YouTube.js, rezolvarea provocărilor JS (browserul *este* un motor JS) și PO Token prin BotGuard în browser.
- Un **Cloudflare Worker gratuit** face doar un singur lucru: trece cererile mai departe și adaugă headerele CORS. Nu stochează nimic. E protejat cu o cheie secretă și acceptă doar domeniile YouTube/googlevideo.
- Fișierul descărcat ajunge direct în OPFS, în aceeași aplicație. **Fără import, fără PC, fără refresh, gratis.**
- **Riscul care decide totul:** dacă YouTube blochează IP-urile Cloudflare („not a bot”). Nu am găsit un raport clar nici pro, nici contra pentru Workers. Pe Cloudflare **WARP** există rapoarte că trece de restricții.
- E singurul drum care îți bifează **toate** dorințele, iar testul costă puțin (1–2 seri, cont Cloudflare gratuit). **Merită testat primul.**
- Alternative gratuite dacă Cloudflare e blocat: Deno Deploy, Vercel, Netlify Functions. Toate sunt tot datacenter, deci șanse mai mici.
- De verificat: termenii Cloudflare pentru trafic video prin Workers și limita gratuită de 100.000 cereri/zi. Descărcarea prin SABR face multe cereri mici, deci trebuie măsurat.

### Drumul 2 (rezervă): aplicație nativă proprie prin SideStore — gratuit, dar cu refresh automat la 7 zile
- O singură aplicație nativă: descarcă de pe **IP-ul telefonului** (cel mai fiabil), are player cu fundal sigur și bibliotecă.
- Cod Swift, compilat gratuit pe **GitHub Actions (runner macOS)**. Instalare prin SideStore, cu un Apple ID gratuit.
- Pe iOS 27 se pare că instalarea inițială se poate face **fără PC** (încredere wireless pentru conturi developer). Altfel, PC-ul e necesar o singură dată, cu iloader.
- **Minus:** refresh la 7 zile, făcut automat de SideStore pe telefon. Există rapoarte că iOS 26.4 a stricat temporar refresh-ul; pentru iOS 27 nu am găsit confirmări. Fiecare telefon ocupă un slot din limita Apple ID gratuit.
- **Alternativă fără cod propriu:** uYouEnhanced prin SideStore face deja ce vrei (descărcare + player). E util ca reper sau soluție temporară.

### Ce testăm acum (ordinea propusă)
1. **Test A — player PWA pe iOS 27.2.1** (ambele telefoane). Import manual *doar pentru test*: redare offline, ecran blocat, redeschidere, trecere automată la piesa următoare, video de 500 MB.
   - Dacă pică → mergem direct pe Drumul 2.
2. **Test B — descărcare prin releu:**
   - B1: YouTube.js în browser pe PC-ul tău, cu un proxy local. Validează codul, pe IP de acasă.
   - B2: același cod prin Cloudflare Worker. Validează că IP-ul Cloudflare nu e blocat.
   - B3: de pe iPhone, prin Worker, salvare în OPFS.
   - Bonus: verificăm dacă `googlevideo.com` răspunde direct telefonului (CORS + legare de IP). Dacă da, Worker-ul ar intermedia doar API-ul, nu și videoclipurile.
3. **Decizie:** A✅ + B✅ → Drumul 1. Altfel → Drumul 2.

**Nota iOS 27:** Safari 27 nu aduce funcții noi importante pentru web apps (doar îmbunătățiri la Service Worker). Bug-urile de redare raportate pe iOS 26 trebuie retestate pe 27.2.1. Asta face Testul A.

**De la tine vom avea nevoie de:**
- un cont **Cloudflare** gratuit, creat de tine;
- repo-ul GitHub pentru hosting PWA (GitHub Pages);
- să instalezi PWA-ul pe telefoane și să rulezi testele cu noi.

---

## 1. Concluzia pe scurt (analiza inițială)

Problema are **două jumătăți**, cu dificultăți foarte diferite:

| Jumătatea | Dificultate | De ce |
|---|---|---|
| **Player + bibliotecă offline** (redare, playlisturi, ștergere, spațiu) | Ușoară–medie | Tehnologie standard. Singurul risc real: bug-urile iOS 26 pentru web apps (vezi §3). |
| **Descărcarea de pe YouTube** | **Grea și instabilă** | YouTube a înăsprit mult protecția în 2025–2026. Orice soluție cere întreținere continuă. |

**Regula de aur aflată din cercetare:** descărcarea funcționează fiabil doar dacă cererile către YouTube pleacă de pe un **IP de acasă/mobil** (nu de pe un server cloud) **și** există un motor JavaScript care rezolvă „provocările” playerului YouTube.
→ Asta elimină practic varianta „PWA + proxy Cloudflare” și favorizează:
- descărcarea **direct pe telefon** (IP-ul telefonului), sau
- un dispozitiv **acasă** (PC, Raspberry Pi, telefon Android vechi).

---

## 2. Ce s-a schimbat la YouTube (de ce e greu)

1. ✅ **yt-dlp are nevoie acum de un motor JavaScript extern** (Deno implicit; acceptă și Node, QuickJS, Bun). Fără el apare „No supported JavaScript runtime could be found” și descărcările YouTube eșuează. Relația e la fel ca aceea cu FFmpeg: o dependență obligatorie.
2. ✅ **PO Token** („proof of origin”): o dovadă că cererea vine de la un client real. Unele formate o cer. Se generează cu un plugin separat.
3. ✅ **Linkurile de stream sunt legate de IP**: URL-ul `googlevideo.com` conține `ip=`. Dacă îl generezi de pe un IP și îl descarci de pe altul, primești **403**.
4. ✅ **IP-urile de datacenter sunt blocate** cu mesajul „Sign in to confirm you're not a bot”. Asta include servere cloud, VPS-uri și foarte probabil Cloudflare Workers. De pe o conexiune de acasă, aceeași comandă merge.
5. ✅ **SABR / UMP**: clientul web YouTube trece la un protocol de streaming propriu. Biblioteca `googlevideo` (LuanRT) îl implementează. YouTube.js în browser **cere obligatoriu un proxy propriu** (documentație oficială ytjs.dev).
6. ⚠️ **Apple taie descărcarea din aplicațiile App Store**: Brave Playlist și-a pierdut descărcarea offline în iunie 2026 („disallowed by Apple”), cu reveniri parțiale incerte. Nici Palladium nu mai primește update-uri în App Store. **Nu te baza pe Brave.**
7. ⚠️ **Cobalt.tools**: există rapoarte că instanța oficială a renunțat la YouTube. Nu e o bază pentru proiect.
8. ⚠️ Pagina Wikipedia despre Deno menționează o „deprecare” anunțată în oct. 2026. Neconfirmat; contează doar pentru varianta cu backend, unde putem folosi Node sau QuickJS.

**Consecință practică:** oricare variantă aleasă, componenta de descărcare trebuie să poată fi **actualizată ușor** (yt-dlp primește update-uri des tocmai din cauza asta). O soluție „scrisă o dată și uitată” nu există.

---

## 3. Ce poate și ce nu poate o PWA pe iOS (decembrie 2026)

| Funcție | Stare | Note |
|---|---|---|
| Instalare pe Home Screen fără App Store, fără refresh | ✅ | În iOS 26, orice site adăugat pe Home Screen se deschide implicit ca web app. |
| Funcționare offline (Service Worker) | ✅ | Standard. |
| Stocare fișiere mari în OPFS | ✅ / ❓ | `createWritable` există abia **din iOS 26**. Înainte merge doar `createSyncAccessHandle` într-un Worker, cu un bug raportat: fișiere citite ca 0 bytes. |
| Cotă de stocare mare (≈60% disc) | ⚠️ | Politica WebKit; nu e garantată. `persist()` trebuie testat. |
| Media Session (controale pe Lock Screen) | ✅ / ⚠️ | Funcționează, dar există rapoarte că controalele „îngheață” după un timp. |
| **Audio în fundal / ecran blocat** | ⚠️ **risc mare** | Istoric buggy în modul standalone. |
| **Redare după închidere și redeschidere** | ⚠️ **risc mare** | În iOS 26 există bug-uri WebKit raportate (291892, 295518, 300990): audio/video merge la prima lansare și nu mai merge după redeschiderea web app-ului. Uneori un sursă tip blob ocolește problema. |
| Trecere automată la piesa următoare cu ecranul blocat | ❓ | Trebuie testat. |
| Video în fundal | ❌ | iOS pune video pe pauză; doar Picture-in-Picture e posibil. |
| Cereri directe către YouTube din pagină | ❌ | Blocat de CORS. Brave **nu** schimbă asta pentru codul paginii. O PWA de pe Home Screen rulează oricum în WebKit, nu în Brave. |

**Concluzie PWA:** e potrivită ca player/bibliotecă **dacă** bug-urile iOS 26 de redare nu te afectează pe versiunea ta de iOS. Asta e **primul lucru de testat**, înainte de orice altceva.

---

## 4. Variantele de arhitectură, reevaluate

### A. PWA pură (totul în browser)
- ❌ **Nefezabilă pentru descărcare.** CORS blochează API-ul YouTube și stream-urile. Documentația YouTube.js confirmă că în browser e nevoie de proxy.

### B. PWA + proxy cloud (Cloudflare Workers etc.)
- ❌ **Practic nefezabilă.** Pentru că linkurile sunt legate de IP, **tot** traficul video ar trebui să treacă prin proxy, iar IP-urile de datacenter primesc „not a bot”.
- În plus: limite de trafic, termeni de serviciu, iar fișierele tale trec printr-un terț.
- O păstrăm doar ca idee teoretică.

### C. PWA + server acasă (PC / Raspberry Pi / telefon Android vechi)
- ✅ **Cea mai fiabilă pentru descărcare.** yt-dlp complet, cu Deno, FFmpeg și plugin PO Token, rulează pe un IP rezidențial și se actualizează ușor.
- Acces privat de oriunde prin **Tailscale** (gratuit pentru uz personal). Telefonul descarcă fișierul final în PWA (OPFS).
- Minus: dispozitivul de acasă trebuie să fie pornit **în momentul descărcării** (nu și la redare).
- 💡 **Alternativă ieftină la PC:** un telefon Android vechi cu Termux (yt-dlp + Python), mereu în priză pe Wi-Fi, consumă foarte puțin.

### D. Totul pe iPhone prin a-Shell + Shortcuts + PWA
- ✅ **a-Shell** e o aplicație gratuită din App Store, cu Python. `pip install yt-dlp` merge (testat de GIGAZINE, iunie 2026). Există și shortcut-ul **SW-DLT**, care descarcă din meniul Share al aplicației YouTube.
- ❓ **Necunoscuta critică:** motorul JS cerut acum de yt-dlp. a-Shell nu are Deno. Trebuie verificat dacă are QuickJS (`qjs`) sau dacă merge pluginul `ytdlp-jsc`. Fără motor JS, YouTube va da erori.
- Fișierul ajunge în aplicația Files, iar **PWA-ul îl importă manual** (selector de fișiere). Shortcuts **nu** poate scrie direct în OPFS.
- Plus: fără PC, fără server, IP-ul telefonului. Minus: 2–3 aplicații și un pas manual de import.

### E. Palladium (deja existent) + PWA-ul nostru ca player
- ✅ **Palladium** rulează yt-dlp + FFmpeg **pe telefon** (prin PythonKit). E disponibil în **AltStore PAL**: fără refresh la 7 zile, update-uri primite acolo. Ultima versiune văzută: v1.5.0.
- Noi construim doar **player-ul/biblioteca** (PWA). Palladium salvează în Files, iar PWA-ul importă.
- Plus: nu întreținem noi lupta cu YouTube, o face autorul Palladium. Minus: tot două aplicații plus import manual.
- ❓ De verificat dacă Palladium acceptă Shortcuts sau Share, ca să automatizăm cât mai mult.

### F. Aplicație nativă proprie (de ex. fork Palladium + player integrat)
- ✅ **Cea mai bună experiență:** o singură aplicație, redare în fundal sigură, descărcare pe telefon.
- Obstacolul e **semnarea și instalarea**:

| Metodă | Cost | Refresh | Note |
|---|---|---|---|
| AltStore Classic / SideStore (Apple ID gratuit) | 0 | la 7 zile (SideStore îl face pe telefon, fără PC) | Limită de 3 aplicații; LiveContainer o ocolește. Există rapoarte de expirări neașteptate. |
| Apple Developer plătit, instalare ad-hoc | 99 USD/an | la 1 an | Fără AltStore. Înregistrezi UDID-ul telefonului. |
| AltStore PAL cu propria aplicație | 99 USD/an + notarizare + găzduire sursă | fără | Cel mai complex; notarizarea nu e garantată. |

- Compilarea iOS cere **macOS**. Pe Windows se poate prin **GitHub Actions** cu runner macOS: gratuit pentru repo public, cu minute limitate pentru repo privat.

---

## 5. Recomandarea mea

Nu există o variantă care să le bifeze pe toate: gratuită, fără refresh, fără PC, o singură aplicație, fiabilă. Trebuie să renunți la ceva. Propun **o decizie bazată pe teste, nu pe presupuneri**:

**Pasul 1 — două teste rapide, în paralel (1–2 seri):**
1. **Test player PWA pe iPhone-ul tău.** Construim o PWA minimă care:
   - importă un MP3 și un MP4 din Files,
   - le salvează în OPFS,
   - le redă offline și în modul avion,
   - continuă cu ecranul blocat, inclusiv **după închiderea și redeschiderea aplicației** (bug-ul iOS 26),
   - trece automat la piesa următoare.
2. **Test descărcare pe telefon:**
   - (a) verifici dacă Palladium descarcă acum de pe YouTube;
   - (b) încercăm a-Shell + yt-dlp și vedem dacă rezolvă problema motorului JS.

**Pasul 2 — alegem drumul după rezultate:**

| Player PWA merge? | Descărcare pe telefon merge? | Drum recomandat |
|---|---|---|
| Da | Da (Palladium sau a-Shell) | **E sau D**: PWA proprie ca player + descărcător pe telefon + import. Zero costuri, zero refresh, zero PC. |
| Da | Nu | **C**: PWA + server acasă (PC/Android vechi + Tailscale). Cea mai fiabilă descărcare. |
| Nu (bug-uri iOS) | oricum | **F**: aplicație nativă. Alegi între SideStore (gratis, refresh automat) și 99 USD/an (fără griji). |

Indiferent de drum, codul player-ului (bibliotecă, playlisturi, stocare) se poate scrie astfel încât să fie reutilizat.

---

## 6. Plan de lucru detaliat (după alegere)

**Faza 0 — Pregătire**
- Repo git local, structură de proiect.
- Hosting HTTPS gratuit pentru PWA: GitHub Pages sau Cloudflare Pages, cu URL greu de ghicit. PWA-ul conține doar cod, nu fișierele tale.
- Alternativ: Tailscale, dacă alegem varianta C.

**Faza 1 — PoC player (decisiv)**
- Stack: Vite + React + TypeScript, Service Worker (vite-plugin-pwa), IndexedDB (metadate), OPFS (fișiere), `<audio>`/`<video>`, Media Session.
- Testele 1–6 și 10 din documentul original, plus testul „închide și redeschide” pentru iOS 26.

**Faza 2 — PoC descărcare** (după varianta aleasă)
- D/E: flux Share → descărcare → Files → import în PWA. Măsurăm câți pași manuali rămân.
- C: FastAPI + yt-dlp + Deno/Node + FFmpeg + plugin PO Token, endpoint protejat (token), acces doar prin Tailscale, coadă de descărcări, ștergere automată a temporarelor după transfer.
  - Format țintă **compatibil iOS fără transcodare**: audio M4A/AAC; video MP4 H.264/AAC sau HEVC.

**Faza 3 — Aplicația completă**
- Bibliotecă (Toate/Muzică/Video, căutare, sortare, playlisturi), Descarcă (progres, anulare, retry), Stocare (total, pe tip, ștergere multiplă), mini-player și player extins.

**Faza 4 — Robustețe**
- Restart telefon, update PWA, zile de neutilizare, spațiu plin, duplicate, descărcări întrerupte, mecanism ușor de update pentru yt-dlp.

---

## 7. Întrebări pentru tine (influențează decizia)

1. Ce **model de iPhone** și ce **versiune iOS** ai? Ce spațiu liber?
2. **Palladium** e instalat acum prin PAL? Descarcă în prezent de pe YouTube?
3. Ce raport ai între **audio și video**? Dacă e mai ales muzică, PWA e mult mai realistă.
4. Ai un **PC care stă des pornit**, sau un **telefon Android vechi** nefolosit?
5. Ai accepta **99 USD/an** dacă asta înseamnă o aplicație nativă fără griji? Sau gratis e o condiție fermă?
6. Cât de deranjant e un **pas manual** (de ex. „Import din Files” după descărcare)?
7. Ai un cont **GitHub**? E util pentru hosting gratuit și compilare iOS în cloud.

---

## 8. Notă legală (scurt)

Termenii YouTube interzic descărcarea în afara funcțiilor oferite de YouTube (de ex. Premium). Pentru uz strict personal, riscul practic îl porți tu, iar materialele trebuie să fie ale tale, cu licență liberă sau cu permisiune. Aplicația rămâne privată, fără distribuire și fără proxy deschis.

---

## Surse consultate

- yt-dlp, anunț despre motorul JS: https://github.com/yt-dlp/yt-dlp/issues/14404
- yt-dlp-ejs (runtimes suportate): https://github.com/yt-dlp/ejs · https://pypi.org/project/yt-dlp-ejs/
- ytdlp-jsc (solver fără runtime extern): https://dev.to/ahaoboy/ytdlp-jsc-a-js-challenge-solver-without-runtime-dependencies-3ag3
- URL-uri legate de IP: https://github.com/yt-dlp/yt-dlp/issues/16747 · https://gist.github.com/unixfox/1df5eda8fc3fec05b119de0e36915d8d
- Blocare datacenter: https://dev.to/osovsky/i-was-building-a-cloud-video-service-youtube-turned-me-into-an-ip-trafficker-1l9o
- Palladium: https://github.com/tfourj/Palladium · https://getpalladium.app/
- a-Shell + yt-dlp: https://gigazine.net/gsc_news/en/20260601-a-shell/ · SW-DLT: https://gigazine.net/gsc_news/en/20260605-sw-dlt-youtube-download/
- Brave Playlist: https://community.brave.app/t/notice-playlist-offline-video-on-ios-disallowed-by-apple/654965 · https://piunikaweb.com/2026/06/17/brave-for-ios-removes-free-offline-youtube-playlist-download-feature/
- YouTube.js în browser (necesită proxy): https://www.ytjs.dev/guide/browser-usage · googlevideo/SABR: https://www.ytjs.dev/googlevideo/
- Bug-uri PWA iOS 26: https://bugs.webkit.org/show_bug.cgi?id=291892 · https://bugs.webkit.org/show_bug.cgi?id=295518 · https://bugs.webkit.org/show_bug.cgi?id=300990 · https://developer.apple.com/forums/thread/762582 · https://heise.de/-10749652
- OPFS createWritable: https://caniuse.com/mdn-api_filesystemfilehandle_createwritable · https://bugs.webkit.org/show_bug.cgi?id=231706
- SideStore + LiveContainer: https://fr0stb1rd.is-a.dev/posts/ios-26-unlimited-sideload-sidestore-livecontainer/ · https://livecontainer.github.io/docs/guides/refresh-verification
- Cobalt (raport neconfirmat): https://news.ycombinator.com/item?id=50831570
