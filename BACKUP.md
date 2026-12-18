# Offline Tube — backup și restaurare

## Unde e backup-ul

- **Arhiva locală:** `backup/OfflineTube-backup-<data>.zip`, în folderul proiectului.
- **GitHub (copie online, privată):** https://github.com/LOKO-7/Offline_tube. Fiecare push salvează tot codul acolo.
- **Fișierele `.ipa` construite:** https://github.com/LOKO-7/Offline_tube/releases. Pune o copie a ultimului `OfflineTube.ipa` în folderul `ipa/` înainte de un backup nou, ca să fie inclus.

## Ce conține arhiva

| Folder / fișier | Ce e |
|---|---|
| `app/src/` | codul aplicației (TypeScript) |
| `app/ios/` | proiectul iOS (Swift: audio în fundal, modulul `RawHttp`) |
| `app/mockup/` | machetele de design aprobate |
| `app/tools/` | scripturi de test pe PC |
| `app/package.json`, `package-lock.json` | lista exactă de biblioteci |
| `.github/workflows/ios.yml` | compilarea automată a `.ipa` pe GitHub |
| `relay/` | releul vechi (folosit doar pentru teste pe PC) |
| `.git/` | tot istoricul modificărilor |
| `*.md` | ghidurile (plan, instalare, teste, backup) |
| `ipa/` | (dacă există) ultimul `OfflineTube.ipa` |

**Nu conține**:
- `node_modules/` și fișierele generate (`dist/`, build-uri iOS). Se refac cu o comandă, vezi mai jos.
- **Nicio parolă sau cheie secretă.** Cheia releului a fost ștearsă odată cu releul.

## Restaurare pe un PC nou

1. Instalezi **Node.js** (versiunea LTS) de pe https://nodejs.org și **Git** de pe https://git-scm.com.
2. Dezarhivezi `OfflineTube-backup-<data>.zip` într-un folder.
3. În PowerShell, în folderul `app`:

```powershell
npm.cmd ci
```

4. Testare locală în browser:

```powershell
npm.cmd run dev
```

5. Compilarea iOS se face pe GitHub. Dacă repo-ul nu mai există, creezi unul nou, privat, și urci codul:

```powershell
git remote set-url origin https://github.com/<cont>/<repo>.git; git push -u origin main
```

GitHub Actions construiește automat `OfflineTube.ipa` la fiecare push și îl pune la „Releases”.

## Backup nou (refacere arhivă)

Din folderul proiectului, în PowerShell:

```powershell
$d = Get-Date -Format 'yyyy-MM-dd'; New-Item -ItemType Directory -Force backup | Out-Null; tar.exe -a -c -f "backup/OfflineTube-backup-$d.zip" --exclude=node_modules --exclude=backup --exclude=dist --exclude=dev-dist --exclude=.wrangler --exclude=app/ios/App/App/public --exclude=app/ios/App/build --exclude=app/ios/DerivedData .
```
