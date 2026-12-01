# ⚡ RAM Guard – Hybrid Tab & Memory Saver (Chrome Extension)

Eine ultra-schlanke, datenschutzfreundliche **Manifest-V3 Chrome-Extension** im **Apple Human Interface Guidelines (Liquid Glass)** Design (automatischer Light & Dark Mode, reines Vanilla JS/HTML/CSS, ohne Frameworks und ohne Tracking), die den Arbeitsspeicherverbrauch von Google Chrome drastisch reduziert.

---

## ✨ Funktionen

### 🎨 Apple Liquid Glass UI (neu in v1.1.0)
- Gestaltet nach den **Apple Human Interface Guidelines**: ruhige, gruppierte iOS-Flächen für Inhalte kombiniert mit echtem **Liquid Glass** für schwebende Navigationsleisten, Toasts und In-Page-Vorschlagsbanner.
- Automatischer **Light & Dark Mode** (`prefers-color-scheme`), SF-Pro-Typografie, adaptive Apple-Systemfarben und native iOS-Switches.

### 🔍 Smarte Tab-Parkplatz-Vorschläge & Apple Spotlight Neuer Tab (v1.3.0)
- **Apple Liquid-Glass Neuer Tab (jederzeit an-/abschaltbar)**: Optionales Apple-Spotlight-Suchfeld für neue Tabs mit dynamisch darunter angedockter Ergebnisliste in fester Reihenfolge: **1. Standard-Website → 2. Passende Tabs aus deinem Tab-Parkplatz → 3. Google-Suche** (komplett per Tastatur mit `↑`/`↓` + `Enter` bedienbar, inkl. eigener Schnellzugriffe und zuletzt geparkter Tabs). Wenn ausgeschaltet, bleibt Chromes Standard-Neuer-Tab zu 100 % unberührt.
- **Direkt in der normalen Chrome-Adressleiste (ohne Kürzel!)**: Geparkte Tabs werden automatisch in *Weitere Lesezeichen → `📦 RAM Guard Parkplatz`* im klaren Link-Format **`domain/… [📦 Parkplatz]`** synchronisiert. Tippst du einfach **`youtube`** in einen neuen Tab ein, schlägt Chrome dir sofort deine geparkten YouTube-Tabs vor – und räumt sie beim Öffnen automatisch wieder aus dem Parkplatz!
- **Live-Vorschlag in der Google-Suche & auf Websites**: Beim Tippen in die Google-/Bing-/DuckDuckGo-Suche oder beim Öffnen einer Domain mit geparkten Tabs gleitet oben rechts eine Apple-Liquid-Glass-Karte mit deutlichem **`AUS DEINEM TAB-PARKPLATZ`**-Badge herein.
- **Zusätzliche Adressleisten-Suche (`p `)**: Tippe `p` + Leerzeichen + Suchbegriff für eine reine Parkplatz-Suche ohne Google-Treffer.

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

## 📦 Versionen & Releases (auch ältere Versionen laden)

Alle veröffentlichten Versionen (inkl. fertiger ZIP-Dateien & 1-Klick-Installer) findest du unter **[Releases](https://github.com/adomasmockaitis/chrome-ram-saver/releases)**:
- **`v1.9.0`** *(aktuell)* – **Chrome-1:1-Look + automatische Farben/Verknüpfungen, 1-Klick-Installer, Onboarding & 1-Klick-Updates**:
  - **Wählbares Neuer-Tab-Design**: Zwischen dem echten **Chrome-1:1-Look** (inkl. `Gmail`, `Bilder`, `9-Punkte`-Apps-Menü, Google-Konto-Avatar, Google-Logo, „Chrome anpassen“-Panel mit 15 Farbpaletten) und **Apple Liquid Glass** umschaltbar. Übernimmt auf Wunsch automatisch deine **Chrome-Theme-Farben & Verknüpfungen** (`Preferences` via Native Host + `chrome.topSites` / `chrome.storage.sync`).
  - **1-Klick-Windows-Installer (`install-ram-guard.bat`) + lokale `install-guide.html`**: Lädt automatisch das neueste Release nach `%LOCALAPPDATA%\RAM-Guard`, richtet den Native-Messaging-Updater ein, kopiert den Pfad in deine Zwischenablage und führt per Schritt-für-Schritt-Guide zu `chrome://extensions`.
  - **Erststart-Onboarding (`onboarding.html`)**: 5-Schritte-Assistent für Design, Spar-Profil, Whitelist, Ultra-Sparmodus & Auto-Updates.
  - **Täglicher Update-Check & 1-Klick-Update**: Prüft 1× alle 24 Stunden auf GitHub Releases, benachrichtigt im Popup & per Chrome-Meldung und aktualisiert via **Native Messaging** + `chrome.runtime.reload()` mit einem Klick.
- **`v1.8.0`** – **1:1 Chrome-Omnibox-Feeling + Parkplatz oben**: Ein einziger nahtloser Chrome-Container ohne Extra-Überschriften/Buttons, einheitliches Chrome-Ranking (10.000 Verlaufseinträge, stark gewichtetes `typedCount` & Lesezeichen, echte Seitentitel, Wortanfang-Fettmarkierung, 3px-Auswahlbalken & inline `Zu diesem Tab wechseln`-Pille direkt neben dem Text)
- **`v1.7.0`** – **Apple HIG Design-Audit & macOS-Feinschliff**: Neue macOS-Systemeinstellungen mit Kategorie-Sidebar (merkt sich die letzte Ansicht, `Strg+,`), 100 % WCAG-AA-geprüfte Kontraste in Light & Dark Mode & volle Tastatur-Fokusringe
- **`v1.6.6`** – Universelles A–Z Chrome-Omnibox-Ranking für alle Suchbegriffe (mit vorgeladenem 2.500-Einträge-Verlauf & Auto-Löschen im Tab-Parkplatz)
- **`v1.5.0`** – 1:1 Chrome-Verlauf & Suchverlauf (`🕒`) im Apple-Neuer-Tab
- **`v1.4.3`** – Apple Fluid Interfaces (Spring-Physik, 1:1 Swipe, Aurora-Logo, graues Chrome-Tab-Icon, `Tab`-Navigation, `youtube + Space` Site-Search, flüssige Höhen-Animation & schlankere Kästchen)
- **`v1.3.2`** – Apple Liquid-Glass Neuer Tab (Oben links / Zentriert) mit Live-Google-Vorschlägen & schwebendem Glas-Overlay
- **`v1.2.2`** – Direkte Link-/Domain-fokussierte **`[📦 Parkplatz]`**-Vorschläge in der normalen Chrome-Adressleiste + Live-Vorschläge in der Google-Suche
- **`v1.1.0`** – Apple HIG Liquid Glass Redesign (Light & Dark Mode) + Smarte Parkplatz-Vorschläge
- **`v1.0.0`** – Erste Version im klassischen Dark-Slate-Design

---

## 📥 Installation auf jedem PC (Chrome / Edge / Brave)

### Schnellste Methode unter Windows: 1-Klick-Installer (`install-ram-guard.bat`)
1. Lade unter **[Releases](https://github.com/adomasmockaitis/chrome-ram-saver/releases/latest)** die Datei **`install-ram-guard.bat`** herunter und starte sie per Doppelklick.
2. Sie entpackt automatisch die neueste Version nach `%LOCALAPPDATA%\RAM-Guard`, registriert den 1-Klick-Updater, kopiert den Ordnerpfad in die Zwischenablage und öffnet die lokale Schritt-für-Schritt-Anleitung (**`install-guide.html`**).
3. Danach `chrome://extensions` → **Entwicklermodus** → **Entpackte Erweiterung laden** → `Strg + V` → fertig! Beim 1. Start öffnet sich automatisch das Willkommens-Onboarding.
4. **Künftige Updates** lädst du einfach per 1 Klick auf **„Jetzt updaten“** direkt im RAM-Guard-Popup!

### Manuelle Methode (oder macOS / Linux / Git)
1. **Version herunterladen**:
   - Lade dir unter **[Releases](https://github.com/adomasmockaitis/chrome-ram-saver/releases)** die gewünschte `ram-guard-*.zip` herunter und entpacke sie in einen festen Ordner.
   - **Oder per Git:**
     ```bash
     git clone https://github.com/adomasmockaitis/chrome-ram-saver.git
     ```
2. Öffne `chrome://extensions`, aktiviere **Entwicklermodus**, klicke auf **„Entpackte Erweiterung laden“** und wähle den Ordner mit der `manifest.json`.
3. Pinne **RAM Guard** über das Puzzle-Symbol in deiner Chrome-Leiste an – fertig!

---

## ⌨️ Tastenkürzel & Omnibox

Die Tastenkürzel lassen sich jederzeit unter `chrome://extensions/shortcuts` anpassen:

| Shortcut / Befehl | Aktion |
|---|---|
| `Alt + Shift + F` | Alle anderen Tabs sofort einfrieren |
| `Alt + Shift + P` | Alle anderen Tabs sofort in den Tab-Parkplatz verschieben |
| `Alt + Shift + O` | Tab-Parkplatz öffnen |
| `p` + Leerzeichen *(Adressleiste)* | Geparkte Tabs direkt beim Tippen suchen & aus dem Parkplatz holen |

---

## 🔒 Datenschutz

- **100 % lokal**: Alle Einstellungen, deine Whitelist und deine geparkten Tabs bleiben ausschließlich lokal in deinem Browser (`chrome.storage.local` / `chrome.storage.session`).
- **Keine Server, kein Tracking, keine Telemetrie**: Die Extension sendet keinerlei Daten ins Internet.

---

## 📄 Lizenz

Dieses Projekt steht unter der **MIT-Lizenz** – siehe [LICENSE](LICENSE).
