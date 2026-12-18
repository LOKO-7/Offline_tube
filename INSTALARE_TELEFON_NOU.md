# Offline Tube — instalare pe alt iPhone

Ghid pas cu pas pentru a pune aplicația pe un telefon nou (al tău sau al altcuiva).
Durează cam 20–30 de minute prima dată. După aceea, actualizările durează 1 minut.

---

## Ce îți trebuie

| | |
|---|---|
| 📱 | iPhone cu iOS 16 sau mai nou (testat pe iOS 27.2.1) |
| 💻 | PC cu Windows (doar la prima instalare) și cablu USB pentru iPhone |
| 🍏 | Un **Apple ID** (cont Apple gratuit), al persoanei care va folosi telefonul |
| 📦 | Fișierul **`OfflineTube.ipa`** (vezi Pasul 1) |

> **De știut dinainte**
> - Aplicația nu e în App Store. Se instalează cu **AltStore Classic** (gratuit), iar „semnătura” ei e valabilă **7 zile**. AltStore o reînnoiește singur; vezi Pasul 6.
> - Un Apple ID gratuit poate avea **3 aplicații** instalate astfel pe un telefon, inclusiv AltStore. Deci rămân 2 locuri libere.
> - Fiecare telefon are **propria bibliotecă**. Descărcările nu se sincronizează între telefoane.

---

## Pasul 1 — Iei fișierul aplicației (`OfflineTube.ipa`)

1. Pe PC, deschide **https://github.com/LOKO-7/Offline_tube/releases**, logat în contul GitHub LOKO-7 (repo-ul e privat).
2. La cel mai nou „build”, descarcă **`OfflineTube.ipa`**.
3. Trimite fișierul pe telefonul nou, prin una dintre variante:
   - **iCloud Drive:** pe PC, la icloud.com → Drive → încarci fișierul; pe telefon apare în aplicația **Fișiere**.
   - **Email / WhatsApp către tine:** pe telefon, ții apăsat pe fișier → **Salvează în Fișiere**.
4. Reține unde l-ai salvat în **Fișiere** (de exemplu, „Pe iPhone” → „Descărcări”).

> Arhiva de backup conține și ultimul `OfflineTube.ipa` descărcat, dacă îl pui în folderul `ipa/` (vezi `BACKUP.md`).

---

## Pasul 2 — Pregătești PC-ul (o singură dată)

1. Instalează **iTunes** și **iCloud** de pe **site-ul Apple**, nu din Microsoft Store:
   - https://www.apple.com/itunes/download/win64
   - https://support.apple.com/en-us/103232 (iCloud pentru Windows)
2. Instalează **AltServer** pentru Windows de pe **https://altstore.io** (butonul „Download AltServer for Windows”).
3. Pornește **AltServer**. Apare ca o iconiță în bara de jos a Windows, lângă ceas (zona ascunsă ^).

---

## Pasul 3 — Instalezi AltStore pe iPhone

1. Conectează iPhone-ul la PC cu **cablul USB**.
2. Pe iPhone apare „Ai încredere în acest computer?” → **Ai încredere** → introduci codul telefonului.
3. Deschide **iTunes** pe PC → selectează telefonul → bifează **„Sincronizează cu acest iPhone prin Wi-Fi”** → **Aplică**. Așa AltServer poate reînnoi aplicațiile fără cablu.
4. Click pe iconița **AltServer** (lângă ceas) → **Install AltStore** → alegi iPhone-ul.
5. Introduci **Apple ID-ul și parola** persoanei care folosește telefonul. Datele merg doar la Apple, pentru semnătură.
6. Aștepți mesajul „Installation Succeeded”.

---

## Pasul 4 — Activezi aplicația pe iPhone

1. **Setări → General → VPN și gestionare dispozitiv** → la „Aplicație dezvoltator” atingi contul tău (Apple ID) → **Ai încredere** → **Ai încredere**.
2. **Setări → Confidențialitate și securitate** → derulezi jos → **Mod dezvoltator** → **ON**. Telefonul repornește; după repornire confirmi **Activează**.
3. Deschide **AltStore**. Dacă cere, te loghezi cu **același Apple ID**.

---

## Pasul 5 — Instalezi Offline Tube

1. În **AltStore** → tab-ul **My Apps** → butonul **+** (stânga sus).
2. Alegi **`OfflineTube.ipa`** din Fișiere (de la Pasul 1).
3. Aștepți să se instaleze. Apare iconița **Offline Tube** pe ecran. ✅

**Prima deschidere a aplicației:**
- **Setări → Aspect:** alegi tema (Automat / Întunecat / Luminos) și culoarea.
- **Setări → Descărcări:** formatul implicit (Audio sau Video) și „Doar pe Wi-Fi”, dacă vrei.
- Ca să meargă PiP: **Setări iPhone → General → Imagine în imagine** → activat.

---

## Pasul 6 — Reînnoirea la 7 zile (important)

- Aplicațiile instalate prin AltStore **expiră după 7 zile** dacă nu sunt reînnoite.
- AltStore le reînnoiește **singur, în fundal**, cât timp:
  - **AltServer** rulează pe PC, **sau** e configurat **Remote AltServer** (cum ai pe telefonul tău);
  - telefonul și serverul sunt **pe aceeași rețea Wi-Fi**.
- Manual: **AltStore → My Apps → „Refresh All”**.
- Dacă aplicația a expirat, **nu o șterge**, altfel pierzi biblioteca. Deschide AltStore → **Refresh**. Biblioteca rămâne.

---

## Pasul 7 (opțional) — Partajare direct din YouTube

În aplicația **Scurtături** (Shortcuts) de pe telefonul nou:

1. **+** sus dreapta → scurtătură nouă.
2. Atingi numele de sus → **Redenumește** → `Offline Tube`.
3. Atingi din nou numele → **Detalii** → activezi **Afișează în foaia de partajare** → **Gata**.
4. Jos, în „Caută acțiuni”, scrii `URL` → alegi **Deschide URL-urile**.
5. Atingi câmpul albastru **URL**, scrii `offlinetube://add?url=` și, lipit de text, alegi **Intrarea scurtăturii** din bara de deasupra tastaturii.
6. **Gata**.

Folosire: YouTube → **Distribuie** → (dacă nu apare: **Mai multe**) → **Offline Tube** → la prima folosire, **Permite**.

---

## Actualizare la o versiune nouă

1. Descarci noul `OfflineTube.ipa` (Pasul 1).
2. **AltStore → My Apps → +** → alegi fișierul nou.
3. Se instalează **peste** cea veche, iar biblioteca rămâne. **Nu șterge aplicația înainte.**

---

## Probleme frecvente

| Problemă | Ce faci |
|---|---|
| AltServer nu vede telefonul | Cablu conectat, „Ai încredere” acceptat, iTunes și iCloud **de pe site-ul Apple** (nu din Microsoft Store), repornește AltServer. |
| Eroare la login Apple (503 sau similar) | Problemă temporară la Apple. Mai încerci peste câteva ore. |
| „Maximum number of apps” | Apple ID-ul gratuit are deja 3 aplicații pe telefon. Ștergi una instalată prin AltStore. |
| Aplicația nu se deschide (a expirat) | AltStore → My Apps → **Refresh**. Nu o șterge. |
| Descărcarea dă eroare 403 | Încerci din nou mai târziu sau pe altă rețea (Wi-Fi / date mobile). Trimiți jurnalul: Setări → Jurnal evenimente → Copiază. |
| PiP nu pornește | Setări iPhone → General → Imagine în imagine → activat. |

Documentație oficială AltStore: https://faq.altstore.io
