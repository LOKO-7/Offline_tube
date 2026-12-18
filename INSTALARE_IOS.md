# Offline Tube — aplicația nativă iOS (Capacitor + SideStore)

## De ce nativ

- Releul Cloudflare nu e fiabil:
  - YouTube blochează intermitent IP-urile Cloudflare;
  - IP-ul de ieșire se schimbă de la o cerere la alta, iar descărcarea video dă HTTP 403.
- În aplicația nativă, cererile pleacă **direct de pe iPhone**, de pe IP-ul tău, fără CORS și fără releu.
- Bonus:
  - redare audio în fundal reală (`UIBackgroundModes=audio` + `AVAudioSession .playback`);
  - cardul de pe Lock Screen deschide aplicația corectă.

Codul e același cu al aplicației web. Doar rețeaua diferă: `src/native-http.ts` în loc de releu.

## Etapa 1 — compilare pe GitHub (gratuit)

1. Tu creezi pe https://github.com/new un repo **privat**, gol (fără README), de exemplu `ofline-tube`.
2. Eu fac commit și push la cod. Prima dată, Git îți cere autentificarea la GitHub în browser.
3. La fiecare push, GitHub Actions construiește aplicația pe un Mac virtual (`.github/workflows/ios.yml`). Rezultatul e `OfflineTube.ipa`, nesemnat, atașat la un **Release**.
   - Repo privat: 2000 minute gratuite pe lună. Pe Mac contează de 10 ori, deci cam 200 de minute, adică ~20–30 de compilări pe lună.

## Etapa 2 (varianta recomandată pentru tine) — AltStore Classic, pe care îl ai deja

AltStore Classic instalează orice `.ipa`, inclusiv nesemnat, și îl semnează cu Apple ID-ul tău, exact ca SideStore.

**Sloturi:** AltStore + Nuvio + Offline Tube = **3 aplicații active**, adică exact limita Apple ID-ului gratuit. Offline Tube folosește un singur App ID (nu are extensii). Nu trebuie să instalezi SideStore și nu se strică Nuvio.

**Pași:**
1. Descarci `OfflineTube.ipa` din Release, pe iPhone (Safari → Files → Downloads).
2. Verifici că AltServer-ul (Remote AltServer) e disponibil, la fel ca la refresh-ul pentru Nuvio.
3. AltStore → **My Apps** → **+** (stânga sus) → alegi `OfflineTube.ipa`.
4. Reînnoirea la 7 zile se face la fel ca pentru Nuvio.

**Notă:** AltStore **PAL** nu poate instala `.ipa`-uri arbitrare, ci doar aplicații notarizate din surse. Folosește **Classic**.

**Dacă reapare eroarea HTTP 503 de la Apple** (ai avut-o la uYouEnhanced): e o problemă temporară a serverelor Apple sau o limitare de rată. Reîncearcă după câteva ore. Dacă persistă, treci pe SideStore (mai jos).

## Etapa 2 (alternativă) — SideStore (o singură dată, de pe PC)

Sursă: https://docs.sidestore.io/docs/installation/prerequisites și https://docs.sidestore.io/docs/installation/install. Docs-urile nu menționează explicit iOS 26/27; vedem la instalare dacă apar probleme.

**Pe PC (Windows 64-bit):**
1. Instalezi **iTunes** (versiunea de la Apple), pentru driverul USB. Dacă nu merge, folosești aplicația **Apple Devices** din Microsoft Store.
2. Instalezi **iloader** (MSI) de pe https://github.com/nab138/iloader/releases. Doar iloader.app și GitHub sunt surse oficiale.
3. Conectezi iPhone-ul prin USB, apeși **Trust** pe telefon și introduci codul.
4. În iloader: te loghezi cu un Apple ID (gratuit; poate fi și altul decât cel de pe telefon), alegi telefonul, apoi **Install SideStore (Stable)**.

**Pe iPhone:**
1. Instalezi **LocalDevVPN** din App Store. Îl deschizi, apeși **Connect**, apoi accepți configurația VPN.
2. Settings → General → **VPN & Device Management** → Developer App → contul tău → **Trust**.
3. Settings → Privacy & Security → **Developer Mode** → ON. Telefonul repornește.
4. Deschizi **SideStore**, te loghezi cu **același** Apple ID ca în iloader.
5. În My Apps, apeși pe contorul „7 DAYS” de lângă SideStore, ca să termini configurarea.

**Probleme la login (503 / -22441 / -45063)?** În setările SideStore: dezactivează On-Device Anisette și alege serverul „SideStore (new)”.

## Etapa 3 — instalarea Offline Tube

1. Pe iPhone, în Safari: deschizi Release-ul de pe GitHub (logat în GitHub, pentru că repo-ul e privat) și descarci `OfflineTube.ipa`. Se salvează în Files → Downloads.
2. SideStore → My Apps → butonul **+** (stânga sus) → alegi `OfflineTube.ipa`. SideStore îl semnează cu Apple ID-ul tău.
3. **LocalDevVPN trebuie să fie conectat**, iar telefonul pe **Wi-Fi**, când instalezi, actualizezi sau reînnoiești.

**Actualizări:** instalezi noul `.ipa` peste cel vechi, tot din SideStore → +. **Nu șterge aplicația veche**, altfel pierzi biblioteca descărcată.

## Limite Apple ID gratuit

- **7 zile** de valabilitate. SideStore reînnoiește automat în fundal, cu LocalDevVPN și Wi-Fi active. Deschide SideStore din când în când, ca să verifici contorul.
- **3 aplicații active** în total, SideStore inclus, deci Offline Tube ocupă una. Aplicațiile instalate prin AltStore Classic se adună tot la limita asta. Aplicațiile din AltStore PAL sunt notarizate și nu folosesc Apple ID-ul tău.
- **10 App ID-uri pe săptămână**.
- ⚠️ **Ai deja AltStore Classic (cu Nuvio).** Dacă folosești **același Apple ID** în SideStore, la configurare SideStore îți poate cere să revoce certificatul existent. Asta ar strica reînnoirea din AltStore Classic.
  - Variantă sigură: folosește **alt Apple ID gratuit** pentru SideStore.
  - Altă variantă: mută și Nuvio în SideStore și renunți la AltStore Classic.
- Pe **două telefoane**: fiecare telefon are propria instalare SideStore. Același Apple ID se poate folosi pe ambele.

## Ce testăm apoi

În aplicația nativă:
- tab Test → „Testează conexiunea”, care trebuie să arate IP-ul telefonului;
- descărcare audio și video din tab-ul Descarcă;
- testele A4–A6 (ecran blocat, controale pe Lock Screen, piesa următoare);
- cardul Now Playing de pe Lock Screen deschide Offline Tube.

## Partajare din aplicația YouTube (scurtătură, o singură dată)

1. Aplicația **Scurtături** (Shortcuts) → **+**.
2. ⓘ (detalii) → activează **„Afișează în foaia de partajare”** și alege tipul **URL-uri**.
3. Adaugă acțiunea **„Codifică URL”** (URL Encode) pentru *Intrarea scurtăturii*.
4. Adaugă acțiunea **„Deschide URL-urile”** cu textul `offlinetube://add?url=`, urmat de variabila *Text codificat*.
5. Numește scurtătura **„Offline Tube”**.

În YouTube: **Distribuie → Offline Tube**. Aplicația se deschide în tab-ul Caută, cu clipul (sau playlistul) pregătit.
Legătura o poți testa din Setări → „Testează legătura”.
