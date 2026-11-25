# ⚡ RAM Guard – Hybrid Tab & Memory Saver (Chrome Extension)

Eine ultra-schlanke, datenschutzfreundliche **Manifest-V3 Chrome-Extension** (reines Vanilla JS/HTML/CSS, ohne Frameworks und ohne Tracking), die den Arbeitsspeicherverbrauch von Google Chrome drastisch reduziert.

---

## ✨ Funktionen

### ❄📦 2-Stufen-Hybrid-System
1. **Stufe 1 – Aggressives Einfrieren (`chrome.tabs.discard`)**: Inaktive Tabs werden nach einem frei einstellbaren Timer (Standard: **5 Minuten**) aus dem RAM entladen. Der Tab bleibt in der Tableiste sichtbar und lädt erst beim Anklicken neu.
2. **Stufe 2 – Auto-Parken (Tab-Parkplatz)**: Lang inaktive Tabs werden nach dem zweiten Timer (Standard: **30 Minuten**) automatisch geschlossen und sicher im integrierten **Tab-Parkplatz** gespeichert – **0 MB RAM**.
   - Durchsuchbare Liste aller geparkten Tabs
   - Einzeln oder alle auf einmal wiederherstellen
   - JSON-Export & -Import als Backup

### 🛡 Intelligenter Schutz (kein Datenverlust)
- **Angepinnte Tabs**: Frei einstellbar in den Optionen – entweder *komplett ignorieren* (nie einfrieren, nie parken, keine RAM-Warnung), *eigener Einfrier-Timer (nie parken)* oder *eigene Timer für beides*.
- **Audio-Schutz**: Tabs mit laufender Wiedergabe (Musik, Videos, Calls) werden niemals angerührt.
- **Formular- & Eingabeschutz**: Erkennt automatisch ungespeicherte Eingaben in Textfeldern/Formularen und schützt diese Tabs vor dem Einfrieren oder Parken.
- **Eigene Website-Whitelist**: Per 1-Klick im Popup oder in den Einstellungen (inkl. Schnell-Buttons für Gmail, WhatsApp Web, Spotify, Discord, YouTube, ChatGPT).

### 🧹 Lautloser Duplikat-Schließer
- Erkennt doppelt geöffnete URLs automatisch und schließt den doppelten Tab still im Hintergrund – **komplett ohne Pop-up**.
- Wechselt direkt zum bereits geöffneten Tab, sodass Scroll-Position und Zustand erhalten bleiben.

### 📊 RAM-Erkennung & kleine Warnung
- Schätzt den Speicherverbrauch jedes aktiven Tabs über Chromes echten **JavaScript-Heap (`performance.memory`)** plus DOM-/Video-/Canvas-/Iframe-Last.
- Überschreitet ein nicht-geschützter Tab deine Warnschwelle (Standard: **220 MB**), erscheint eine dezente Benachrichtigung mit **„Tab jetzt einfrieren“**-Button (max. 1× alle 30 Min. pro Tab).
- Angepinnte Tabs (im Ignorier-Modus) und Whitelist-Seiten lösen niemals Warnungen aus.

### ⚡ Ultra-Sparmodus (per Schalter jederzeit An/Aus)
Nutzt Chromes schnelle, native Netzwerk-Engine (`declarativeNetRequest`):
- **Tracker, Analytics & Werbe-Skripte blockieren** *(Standard: An im Ultra-Modus)* – spart oft 20–40 % RAM & CPU pro Seite.
- **Autoplay-Videos pausieren** *(Standard: An im Ultra-Modus)* – stoppt automatisch startende Videos, bis du selbst auf Play klickst.
- **Externe Webfonts blockieren** *(optional)* – nutzt schnelle Systemschriften.
- **Bilder & Medien blockieren** *(optionaler Extrem-Modus)* – maximale Ersparnis für reine Text-Recherche.
- **Whitelist bleibt geschützt**: Websites auf deiner Whitelist funktionieren auch im Ultra-Sparmodus uneingeschränkt.
- **Beim Ausschalten**: Alle Blockier-Regeln werden sofort deaktiviert. Neue Seiten laden wieder 100 % normal, bereits offene Tabs nach einem kurzen `F5`. Es werden keine Cookies oder Logins gelöscht.

---

## 📥 Installation auf jedem PC (Chrome / Edge / Brave)

Da die Extension als entpackte Entwickler-Erweiterung läuft, kannst du sie in unter 30 Sekunden auf jedem Rechner installieren:

1. **Repository herunterladen**:
   - Entweder per Git klonen:
     ```bash
     git clone https://github.com/adomasmockaitis/chrome-ram-saver.git
     ```
   - Oder auf GitHub oben rechts auf **Code → Download ZIP** klicken und das ZIP-Archiv in einen festen Ordner entpacken.
2. Öffne in Chrome die Adresse:
   ```text
   chrome://extensions
   ```
3. Aktiviere oben rechts den **Entwicklermodus** (*Developer mode*).
4. Klicke oben links auf **„Entpackte Erweiterung laden“** (*Load unpacked*).
5. Wähle den entpackten Projektordner aus (den Ordner, in dem die `manifest.json` liegt).
6. Pinne **RAM Guard** über das Puzzle-Symbol in deiner Chrome-Leiste an – fertig!

### Updates auf einem anderen PC einspielen
Wenn du per `git clone` installiert hast:
```bash
git pull
```
Danach in `chrome://extensions` bei **RAM Guard** einfach auf das **Neu-laden-Symbol (↻)** klicken.

---

## ⌨️ Tastenkürzel

Die Tastenkürzel lassen sich jederzeit unter `chrome://extensions/shortcuts` anpassen:

| Shortcut | Aktion |
|---|---|
| `Alt + Shift + F` | Alle anderen Tabs sofort einfrieren |
| `Alt + Shift + P` | Alle anderen Tabs sofort in den Tab-Parkplatz verschieben |
| `Alt + Shift + O` | Tab-Parkplatz öffnen |

---

## 🗂 Projektstruktur

```text
chrome-ram-saver/
├── manifest.json       # Manifest V3 Konfiguration, Berechtigungen & Shortcuts
├── background.js       # Event-basierter Service Worker (Timer, Freeze, Park, Duplikate, DNR)
├── content.js          # Minimalistisches Content-Script (Formularschutz, RAM-Messung, Autoplay)
├── popup.html/css/js   # Dashboard-Popup mit 1-Klick-Aktionen & Tab-RAM-Übersicht
├── parkplatz.html/js   # Tab-Parkplatz (Suche, Wiederherstellen, JSON Export/Import)
├── options.html/js     # Vollständige Einstellungsseite inkl. Ultra-Sparmodus-Erklärung
├── styles.css          # Gemeinsames Dark-Theme Styling
├── rules/
│   ├── trackers.json   # declarativeNetRequest Regeln für Tracker/Analytics
│   ├── fonts.json      # Optionale Webfont-Blockierregel
│   └── media.json      # Optionale Bild-/Medien-Blockierregel
└── icons/              # Extension-Icons (16, 48, 128 px)
```

---

## 🔒 Datenschutz

- **100 % lokal**: Alle Einstellungen, deine Whitelist und deine geparkten Tabs bleiben ausschließlich lokal in deinem Browser (`chrome.storage.local` / `chrome.storage.session`).
- **Keine Server, kein Tracking, keine Telemetrie**: Die Extension sendet keinerlei Daten ins Internet.

---

## 📄 Lizenz

Dieses Projekt steht unter der **MIT-Lizenz** – siehe [LICENSE](LICENSE).
