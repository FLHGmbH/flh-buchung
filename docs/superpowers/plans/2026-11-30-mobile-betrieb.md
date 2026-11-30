# Mobile Version der Betriebs-App (Salon-Betreiber)

Stand: 2026-11-30 · Status: **Plan, noch nichts umgesetzt**

## Ziel und Rahmen

Der Salon-Betreiber (`/app/*`) bekommt neben der Desktop-Variante eine **für das Handy optimierte Oberfläche**. Ein Codebestand, zwei Layouts: ab `52rem` Breite bleibt alles wie heute, darunter greift der Mobile-Modus.

**Entschieden:**
- Zielgruppe sind nur die Salon-Betreiber. Ihr Alltag am Handy ist: heutigen Tag ansehen, Termin prüfen oder verschieben, Termin anlegen, Gast anrufen.
- Normale Website, keine PWA. Kein Manifest, kein Service Worker, kein Push.
- Navigation so, wie sie mobil am besten ist: **untere Tab-Leiste**.
- FLH-Admin (`/admin/*`) bleibt reiner Desktop. Es wird nichts mobil gebaut.

**Nicht Teil dieses Plans:** Gast-Buchungsfenster `/b/slug`. Beim Audit ist dort ein eigener Fehler aufgefallen (Schritt 1 quetscht die Leistungsliste neben dem 15,5 rem breiten Warenkorb, `styles.css:1670`). Das gehört in einen eigenen Plan.

## Ausgangslage (Audit, 390×844)

Es gibt schon eine mobile Schicht (`@media (max-width: 52rem)`, `styles.css:2306`), alles an `body[data-app="tenant"]` gebunden. Sie ist ein Desktop-Umbau und noch nicht auf den Alltag zugeschnitten.

| Bereich | Heute | Problem |
|---|---|---|
| Navigation | Hamburger, Drawer mit 7 Punkten | Der Kalender, die Hauptaufgabe, liegt hinter einem Tipp. Oben links ist die schwerste Stelle für den Daumen. |
| Kalender Woche | 51 rem breit, horizontal scrollen | Etwa 2,5 Tage sichtbar. Für die Orientierung ungeeignet. |
| Kalender Tag | sauber | Kein Wischen zum nächsten oder vorherigen Tag. Pfeile oben sind weit weg vom Daumen. |
| Neuer Termin | Bottom-Sheet, 7 Felder untereinander | Lang, Datum und Uhrzeit könnten nebeneinander stehen. Die Tastatur verdeckt Felder. |
| Termine, Leistungen | Tabelle als Karte, je 6 Zeilen mit Label | „Wann“ und „Status“ sind nicht auf einen Blick lesbar. Lange Listen. |
| Dashboard | 2×2 Kacheln, langer Einleitungsabsatz | Ok. Der Text schiebt die Zahlen nach unten. |
| Tap-Ziele | Checkboxen bei „Unternehmen“ 22 px | Unter 44 px. |
| Tablet | Sonderregel nur mit `pointer: coarse` | Ein schmales Desktop-Fenster bekommt sie nicht. |

Gut und beizubehalten: Bottom-Sheets für Modals, klebende Aktionsleiste, Safe-Area-Abstände, Tabellen-zu-Karten-Mechanik (`data-label`), 16-px-Eingabefelder.

## Design

### 1. Navigation: untere Tab-Leiste
```
┌──────────────────────────────┐
│ Salon Demo                   │  Topbar, schlank, ohne Hamburger
├──────────────────────────────┤
│        … Inhalt …            │
│                      ( + )   │  Neuer Termin (nur Kalender)
├──────────────────────────────┤
│ Kalender Termine  Zahlen Mehr│  4 Tabs, je mindestens 48 px hoch
└──────────────────────────────┘
```
- **Tabs:** Kalender · Termine · Dashboard · Mehr.
- **„Mehr“** öffnet ein Sheet mit: Mitarbeiter, Abwesenheit, Leistungen, Unternehmen, Rundgang, Datenschutz, Abmelden. Das sind die selten genutzten Pflege-Seiten.
- Aktiver Tab in Petrol, mit Icon und Label (die Icons gibt es schon in `Shell.tsx`).
- Auf Unterseiten von „Mehr“ steht „Mehr“ aktiv, die Topbar zeigt einen Zurück-Pfeil und den Seitennamen.
- Die Leiste bekommt `padding-bottom: env(safe-area-inset-bottom)`. Sie wird ausgeblendet, wenn ein Modal oder die Tastatur offen ist.
- Ab `52rem` bleibt die Sidebar unverändert. Der Hamburger-Drawer entfällt mobil.

### 2. Kalender
- **Standard am Handy ist die Tagesansicht.** Die Woche bleibt wählbar und wird zu einer **Wochenleiste (Mo–So)** über dem Raster. Ein Tipp auf einen Tag wählt ihn, Punkte zeigen Termine. So geht die 51-rem-Tabelle weg.
- Wischen nach links und rechts auf der **Tagesleiste** wechselt den Tag. Pfeile bleiben als Alternative. Im Raster selbst wird nicht gewischt, damit Verschieben per Drag nicht kollidiert.
- Beim Öffnen springt das Raster auf die aktuelle Uhrzeit.
- **Schwebender „+“-Button** unten rechts, über der Tab-Leiste, statt „+ Neuer Termin“ oben.
- Mitarbeiter-Filter wird eine Chip-Reihe zum horizontalen Scrollen statt des Dropdowns, mit „Alle“ zuerst.
- Monatsansicht: wie heute (Punkte, Tipp öffnet den Tag), mit Tippziel 44 px.
- Neue Termine lassen sich weiterhin per Tipp auf einen freien Bereich anlegen. Verschieben per Long-Press bleibt.

### 3. Termin ansehen und anlegen
- **Termin-Sheet:** Uhrzeit und Leistung groß, Gast, Person, Status. Darunter ein Aktionsblock mit großen Buttons: **Anrufen** (`tel:`), **Verschieben**, **Nicht erschienen**, **Stornieren**. Stornieren ist abgesetzt und rot, nicht neben den häufigen Aktionen.
- **Neuer Termin:** Datum und Uhrzeit nebeneinander. Reihenfolge Gast, Leistung, Person, Zeit. Telefon mit `inputmode="tel"`, E-Mail mit `type="email"`. Die Aktionsleiste bleibt über der Tastatur (`dvh`/`visualViewport`).
- Beim Fokussieren eines Feldes scrollt das Sheet es sichtbar nach oben.

### 4. Listen
- **Termine:** Karte in 2 Zeilen: Zeit und Datum fett links, Status-Pille rechts. Darunter Gast, Leistung und Person. Suche oben fest, Filter („Termine“, „No Show“) als Chips. Vergangene Termine zeigen als Block „Vergangen“, zusammengeklappt.
- **Leistungen und Mitarbeiter:** kompakte Karten, Name und Dauer und Preis in einer Zeile. Bearbeiten über Tipp auf die ganze Karte.
- Zeilen mit Aktionen bekommen 48 px hohe Tap-Flächen.

### 5. Dashboard und Unternehmen
- Der Einleitungsabsatz klappt unter ein „Info“-Symbol, die Zahlen rücken nach oben.
- Checkboxen, Zeitfelder und Farbwahl: mindestens 44 px, Abstände vergrößern.
- Kennzahlen-Kacheln bleiben 2×2.

### 6. Rundgang und Live-Hinweis
- Die Tour hängt an `data-tour="nav-*"` der Sidebar. Mobil müssen die Anker auf die Tabs und das „Mehr“-Sheet zeigen. Beim Rundgang öffnet sich „Mehr“ automatisch für die Schritte Mitarbeiter, Leistungen und Unternehmen.
- `LiveBookings`-Toasts liegen oberhalb der Tab-Leiste und des „+“-Buttons.

## Umsetzung

Alle Regeln bleiben in `client/src/styles.css`. Neue Komponenten werden klein gehalten.

**Phase 0, Fundament**
1. `viewport-fit=cover` in `client/index.html`.
2. Gemeinsame Mobile-Variablen: `--tabbar-h`, `--touch: 2.75rem`, `--safe-b`.
3. Mobile-Block bleibt an `data-app="tenant"`, bekommt aber Unterabschnitte (Shell, Kalender, Listen, Formulare).

**Phase 1, Navigation (`Shell.tsx`, `styles.css`)**
1. Tab-Leiste und „Mehr“-Sheet rendern. Nur mobil sichtbar (`narrow` existiert bereits).
2. Hamburger und Drawer mobil entfernen, Topbar anpassen, Zurück-Pfeil auf Unterseiten.
3. Safe-Area, Sichtbarkeit bei Modal und Tastatur. `inert` und Fokussteuerung des Sheets prüfen.
4. Tour-Anker und Live-Toasts anpassen.

**Phase 2, Kalender (`Calendar.tsx`)**
1. Wochenleiste statt breitem Wochenraster, Standard Tag.
2. Wisch-Geste auf der Leiste, Sprung auf die aktuelle Uhrzeit.
3. Chips für den Mitarbeiter-Filter, „+“-Button.
4. Prüfen, dass Verschieben und Neu-Anlegen per Tipp weiter funktionieren.

**Phase 3, Termine und Formulare (`Calendar.tsx`, `Manage.tsx`)**
1. Termin-Sheet mit Aktionsblock inklusive `tel:`.
2. Neuer-Termin-Formular umordnen, Eingabearten setzen.
3. Termine-Liste als 2-Zeilen-Karte, Filter-Chips.
4. Leistungen und Mitarbeiter als kompakte Karten.

**Phase 4, Feinschliff**
1. Dashboard-Text einklappen, „Unternehmen“-Tap-Ziele auf 44 px.
2. Tablet-Regel von `pointer: coarse` auf die Breite umstellen.
3. Bewegung nur mit `prefers-reduced-motion` respektieren.

Empfohlene Reihenfolge: 0, 1, 2, 3, 4. Nach jeder Phase lässt sich die App ausliefern.

## Prüfung

Mit `playwright-cli` bei **360, 390, 430, 768, 1024 px** für jede `/app`-Route:
- Kein horizontaler Überlauf (`scrollWidth <= innerWidth`).
- Keine Tap-Ziele unter 44 px (Skript aus dem Audit wiederverwenden).
- Screenshots vorher und nachher vergleichen.
- Abläufe: Termin anlegen, verschieben, stornieren, No-Show, Suche, Tour durchlaufen, Live-Toast.
- Tastatur: Neuer-Termin-Formular mit eingeblendeter Tastatur, Aktionsleiste sichtbar.
- Echtes Gerät (iPhone Safari, Android Chrome): Safe-Area, Wischen, `tel:`, Datums- und Zeitfelder.
- Desktop ab 52 rem: unverändert, Stichprobe aller Seiten.

## Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Wischen auf der Leiste kollidiert mit Drag im Raster | Geste nur auf der Leiste, im Raster nicht |
| Tab-Leiste und Tastatur stapeln sich | Leiste bei Fokus auf einem Eingabefeld ausblenden |
| Rundgang verweist auf Sidebar-Elemente | Anker pro Layout, Test im Schritt „Mehr“ |
| Mehrere Mitarbeiter im Tag, eine Spalte ist zu schmal | Beim Umbau prüfen: Filter-Chips als Standard, bei „Alle“ Termine nach Zeit mit Personenfarbe |
| Mobile-Regeln überschreiben Desktop | alles hinter dem Breakpoint, Desktop-Stichprobe in jeder Phase |

## Offene Punkte
- Soll bei „Alle“ im Tag eine Spalte pro Mitarbeiter bleiben (breit scrollen) oder eine Zeitleiste mit farbigen Terminen? Empfehlung: Zeitleiste mit Farbe.
- Soll ein Admin-Login am Handy einen Hinweis „Bitte am Computer öffnen“ bekommen? Ein Einzeiler, nicht im Umfang.
