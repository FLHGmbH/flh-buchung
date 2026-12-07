# Mobile-Optimierung Gast-Buchungsfenster (`/b/:slug`)

Stand: 2026-12-07 · Status: **Ist-Analyse und Plan. Noch nichts umgesetzt.**

Das ist der eigene Plan, den `2026-11-30-mobile-betrieb.md` für das Gast-Buchungsfenster angekündigt hat.

## Ziel und Rahmen

Endkunden buchen am Handy, meistens über das iframe auf der Homepage des Salons, manchmal über den Direktlink (Instagram-Bio, Google-Profil). Beide Wege sollen auf einem Handy ab 360 px Breite ohne Hängen funktionieren, mit einer Hand, hochkant und quer.

**Randbedingungen:**
- **Bestehende Einbettungen bleiben, wie sie sind.** Salons haben das Snippet `style="width:100%;min-height:720px;border:0"` schon auf ihrer Homepage (`server/routes.ts:433`, `:534`) und kopieren es nicht neu. Phase 1 muss deshalb im unveränderten 720-px-iframe funktionieren.
- **Desktop bleibt unverändert.** Alle Änderungen gelten nur hinter Media Queries (`max-width` und `max-height`).
- **`position: fixed` und `sticky` beziehen sich auf das iframe, nicht auf das Handy.** Eine klebende Leiste unten (Warenkorb, Weiter-Knopf, Cookie-Hinweis) liegt im iframe am unteren Rand des 720-px-Rahmens, also unter dem sichtbaren Bereich. Mobile Muster mit klebendem Fuß fallen damit weg. Lösungen müssen im Fluss liegen.

## Wie gemessen wurde

- Lokal `npm run dev`, frisch gesäte Demo (`salon-demo`: Haarschnitt mit 2 Personen, Farbe mit 1 Person).
- `playwright-cli` mit Chromium und Geräteemulation „iPhone 13“ (390×664 sichtbarer Bereich).
- Eine Test-Homepage bettet das iframe exakt wie das ausgelieferte Snippet ein: Header, Text, iframe, Fußtext.
- Direktlink zusätzlich auf 375×667 (iPhone SE) hochkant und 667×375 quer.
- Pro Schritt gemessen: Tap-Ziele unter 44 px, Text unter 12 px, horizontaler Überlauf, Scroll-Container und die Lage der Kernelemente.

Screenshots liegen in `assets/2026-12-07-gast-mobile/`.

## Ist-Analyse

### Grundursache

Das Fenster ist als **„passt immer genau in den Bildschirm, scrollt nie“** gebaut:
- `.book-fit` und `body` haben `height: 100dvh; overflow: hidden` (`styles.css:1910–1929`).
- Der Kalender verteilt die Höhe mit `grid-auto-rows: minmax(0, 1fr)` und Schriftgrößen in `vh` (`styles.css:1945–1953`).
- Längere Schritte scrollen in einem inneren `.step-pane` (`styles.css:1937`).

Am Desktop ist das elegant. Am Handy entstehen daraus fast alle Fehler, und zwar unterschiedlich je nach Weg:

| Weg | `100dvh` bedeutet | Folge |
|---|---|---|
| **iframe** (Homepage) | 720 px, die feste Höhe des Rahmens | Der Rahmen ist höher als der Handy-Bildschirm (664 px, minus Header der Homepage). Es scrollen drei Ebenen: Homepage, iframe, `.step-pane`. |
| **Direktlink** | Höhe des Handy-Bildschirms | Bei wenig Höhe (quer, kleine Geräte, offene Tastatur) wird alles zusammengedrückt statt gescrollt. |

### Befunde nach Schwere

**Kritisch, Buchung praktisch blockiert**

1. **Schritt 1 „Leistung“ ist am Handy kaputt.** `.book-pick` hat zwei feste Spalten `minmax(0,1fr) 15.5rem` (`styles.css:1730`) und keine Mobile-Regel. Bei 358 px iframe-Breite bekommt die Leistungsliste **66 px**, der Warenkorb 248 px. Die Kategorien heißen nur noch „Frauen…“ und „Männe…“. Die Leistung „Farbe · 90 Min. · 89,00 €“ bricht Wort für Wort um, und der +/−-Knopf liegt über dem Text. Der Tap-Bereich der Zeile ist **20×160 px**. → `01-iframe-schritt1.png`, `02-schritt1-gewaehlt.png`
   Das ist der erste Schritt jeder Buchung, alle Handy-Nutzer kommen hier vorbei.

2. **Quer (Direktlink 667×375) fällt der Kalender in sich zusammen.** Die Tages-Buttons sind **7,7 px hoch**, Zahlen überlappen sich. Ein Tag lässt sich nicht gezielt antippen. Ursache: `1fr`-Zeilen in einem auf 100dvh gesperrten Container. → `05-quer-kalender.png`

**Hoch, Buchung möglich, aber mit Hängern**

3. **Formular: Der Knopf „Termin buchen“ ist nicht zu sehen.** In Schritt 5 ist `.step-pane` 505 px hoch, der Inhalt 665 px. Der Knopf liegt im inneren Scrollbereich unter „Unverbindlicher Termin…“, und nichts zeigt an, dass es weitergeht. Im iframe wird gleichzeitig die Homepage gescrollt. Auf iOS wechselt eine Wischgeste dann oft zwischen den Ebenen. Auf dem iPhone SE (Direktlink) liegt der Knopf bei y = 770 bei 667 px Höhe. → `04-formular-button-weg.png`

4. **Der Cookie-Hinweis klebt am Rand des iframes, nicht des Handys.** `.cookie-bar` ist `position: fixed` und landet damit am unteren Rand des 720-px-Rahmens (y ≈ 853 auf der Homepage, Bildschirm 664 px). Er überdeckt den Footer mit Impressum und Datenschutz. Playwright konnte „Verstanden“ nicht einmal selbst ins Bild scrollen. → `03-cookie-im-iframe.png`

5. **Das iframe ist höher als der Bildschirm und wächst nicht mit.** Feste 720 px: Nach Schritt 1 sieht der Gast oben den Titel und muss die Homepage scrollen, um „Weiter“ oder „Zurück“ zu erreichen. Umgekehrt bleibt bei kurzen Schritten (Uhrzeit) leerer Raum. Das iframe meldet seine Höhe nicht an die Homepage (kein `postMessage`).

**Mittel**

6. **Tap-Ziele unter 44 px:**
   - Tage im Kalender 39×72 px hochkant. Die Breite fehlt wegen der KW-Spalte (`1.45rem`).
   - „Zurück“ (`.book-back`) 71×36 px.
   - +/− `.choice-mark` 36×36 px.
   - Monatspfeile 44 px, in Ordnung.
   - Einwilligungs-Checkbox 17×17 px (`.book .agree input`, 1.05rem). Das Label lässt sich antippen, die Box selbst ist aber winzig.
   - Footer-Links 16 px hoch.
7. **Text unter 12 px im Kalender:** Wochentage 10,9 px, KW 10,1 px, „Heute“ 9,4 px. Das kommt von den `vh`-Clamps, die bei wenig Höhe weiter schrumpfen.
8. **Platz oben:** Logo, H1, Lead-Text, Fortschritt und Zusammenfassung brauchen auf jedem Schritt etwa 150–200 px, rund ein Viertel des Bildschirms. Der Lead-Text „Leistung, Zeit, dann die Bestätigung per Mail.“ wiederholt sich auf jedem Schritt.
9. **„Zurück“ wechselt die Stelle:** In den Schritten 2–4 steht es unten links unter dem Inhalt, in Schritt 5 neben „Termin buchen“. Kein fester Ort für den Daumen.

**In Ordnung, so lassen**

- Eingabefelder 16 px. iOS zoomt also nicht hinein. `type="tel"` / `inputMode` / `autoComplete` sind gesetzt.
- Name, Telefon und E-Mail stehen unter 36 rem untereinander (`styles.css:2089`).
- Personen-Schritt: volle Breite, Zeilen 69 px hoch.
- Uhrzeit-Raster: `auto-fill, minmax(6rem,1fr)`, Knöpfe groß genug.
- Kein horizontaler Überlauf in irgendeinem Schritt.
- `prefers-reduced-motion` wird respektiert.

### Nicht gemessen

Nur aus dem Code gelesen oder gar nicht geprüft, daher hier keine Aussage:
- Upsell-Schritt „Dazu“: Die Demo hat keine Cross-Sell-Leistungen. `.book-pick upsell` nutzt aber dasselbe zweispaltige Grid wie Schritt 1 und **dürfte denselben Fehler haben.**
- Fertig-Screen, Sperr-Modal („Online-Buchung nicht möglich“), „Weitere Infos“-Aufklapper, Fehlerzustände.
- Die Storno- und Verschiebe-Seite `/b/:slug/storno/:token` (kommt per Mail, wird also fast nur am Handy geöffnet).
- **Echtes iOS Safari und Android Chrome.** Gemessen wurde nur in Chromium-Emulation. Ungeprüft sind deshalb: Scroll-Verkettung im iframe, wie die Tastatur Felder verdeckt, wenn `body` gesperrt ist, und `dvh` in iframes unter iOS.
- Ein Hinweis zum Nachprüfen: Beim ersten Durchlauf meldete Playwright einen +/−-Knopf in der gequetschten Liste 30 s lang als „not stable“. Vermutlich eine Folge von Befund 1, nicht weiter untersucht.

## Plan

### Phase 1: Im bestehenden 720-px-iframe sauber, ohne neues Snippet

Alle Regeln gelten nur hinter `@media (max-width: 36rem)`, Punkt 1.3 zusätzlich hinter `(max-height: 32rem)`. Desktop bleibt pixelgleich.

**1.1 Schritt 1 und Upsell einspaltig** (behebt Befund 1, Aufwand S)
- `.book-pick { grid-template-columns: 1fr; }`
- Der Warenkorb steht **unter** der Liste, nicht klebend (siehe Randbedingung zu `fixed`).
- Ist noch nichts gewählt, wird der Warenkorb ganz ausgeblendet. Sobald etwas gewählt ist, zeigt er eine kompakte Zeile „1 Leistung · 90 Min. · 89 €“ und darunter „Weiter“ in voller Breite.
- Optional (Komponente): Nach dem Antippen einer Leistung den Warenkorb mit `scrollIntoView({block:"nearest"})` in den Blick holen. Im iframe scrollt das auch die Homepage mit. Vorher prüfen, ob das gewünscht ist.

**1.2 Seite fließen lassen statt auf 100dvh sperren** (behebt 2, 3, 5 teilweise, Aufwand M)
- Unter 36 rem `.book-fit`, `body` und `.step-pane` mit `height: auto; overflow: visible`. Die Seite scrollt als Ganzes, ohne inneren Scrollbereich.
  - Im iframe heißt das: Das Dokument wird höher als 720 px, und das iframe scrollt intern. Das sind zwei Ebenen statt drei, und der Knopf ist mit einer normalen Wischgeste erreichbar.
  - Erst Phase 2 macht daraus eine einzige Ebene.
- Kalender-Tage bekommen eine feste Höhe (`aspect-ratio: 1` oder `min-height: 2.75rem`) statt `1fr`. Die `vh`-Schriftgrößen werden durch feste rem-Werte ersetzt.

**1.3 Quer und kleine Höhe** (behebt 2, Aufwand S)
- `@media (max-height: 32rem)` greift wie 1.2, und zwar auch über 36 rem Breite. Ein quer gehaltenes Handy hat 667 px Breite.
- Kopfbereich verdichten: Lead-Text ausblenden, H1 kleiner.

**1.4 Cookie-Hinweis in den Fluss** (behebt 4, Aufwand S)
- Unter 36 rem `.cookie-bar { position: static; }` direkt über dem Footer oder unter dem Fortschrittsbalken. Kein `fixed` im iframe.
- Datenschutzrechtlich prüfen, ob für rein technisch nötige Daten überhaupt ein Hinweis-Dialog nötig ist. Ein Satz im Footer könnte reichen. **Das ist eine Entscheidung für euch.**

**1.5 Tap-Ziele und Schrift** (behebt 6, 7, Aufwand S)
- KW-Spalte unter 36 rem ausblenden, wie in `.storno-cal` (`styles.css:1979`). Die Tage werden dadurch ca. 46 px breit.
- `.book-back` und `.choice-mark` auf mindestens 44×44. Der Kreis darf optisch 36 px bleiben, wenn der Tap-Bereich per Padding wächst.
- Einwilligungs-Checkbox 1.375 rem (22 px) mit voller Label-Fläche als Tap-Ziel.
- Footer-Links mit `padding-block` auf 44 px Tap-Höhe.
- Wochentage, KW und „Heute“ mindestens 12 px.

**1.6 Kopf verdichten und „Zurück“ an einen festen Ort** (behebt 8, 9, Aufwand S–M)
- Ab Schritt 2 Lead-Text und Logo ausblenden oder klein in eine Zeile mit dem Salonnamen setzen.
- „Zurück“ immer an dieselbe Stelle: Entweder links in die Fortschrittszeile als Pfeil (44 px), oder unten in eine Aktionszeile „Zurück | Weiter“, die im Fluss bleibt und nicht klebt.

### Phase 2: Neues Snippet mit Auto-Höhe (optional, Angebot an die Salons)

Ziel: Das iframe ist immer so hoch wie sein Inhalt. Die Homepage scrollt allein, und es gibt keine verschachtelten Scrollbereiche mehr.

- Im Gast-Fenster: Ein `ResizeObserver` auf `.book` schickt `parent.postMessage({ type: "flh-book-height", h }, "*")`. Höhe nur senden, keine personenbezogenen Daten.
- Bei jedem Schrittwechsel zusätzlich `{ type: "flh-book-step" }`, damit die Homepage zum Anfang des iframes scrollen kann. Sonst bleibt der Gast nach „Weiter“ unten im leeren Raum.
- Neues Snippet: iframe plus ein kleines `<script>`, das die Nachricht nur von `PUBLIC_ORIGIN` annimmt (`event.origin` prüfen) und `iframe.style.height` setzt.
- Für bestehende Salons bleibt Phase 1 der Fallback. In Admin und Unternehmen das neue Snippet mit Hinweis „Neu: passt sich der Höhe an“ anbieten.
- Wenn das Skript da ist, darf das Gast-Fenster unter 36 rem `100dvh` komplett ignorieren.

### Phase 3: Nur bei Bedarf

- Die Storno- und Verschiebe-Seite mit derselben Messung prüfen.
- Upsell- und Fertig-Screen mit Testdaten nachmessen (eine Cross-Sell-Leistung im Seed anlegen).
- Echte Geräte: ein iPhone mit Safari und ein Android-Mittelklassegerät mit Chrome. Jeweils hochkant, quer, mit Tastatur und mit großer Systemschrift.

## Prüfung nach der Umsetzung

Dieselbe Messung wie oben, als wiederholbarer Check:

| Prüfung | Ziel |
|---|---|
| Breite der Leistungsliste in Schritt 1 bei 358 px | ≥ 320 px |
| Kalendertage hochkant / quer | ≥ 44×44 px |
| „Termin buchen“ erreichbar ohne inneren Scrollbereich | ja (Phase 1: höchstens 2 Ebenen; Phase 2: 1 Ebene) |
| Cookie-Hinweis sichtbar ohne Scrollen der Homepage, überdeckt nichts | ja |
| Interaktive Elemente unter 44 px (außer Fließtext-Links) | 0 |
| Text unter 12 px | 0 |
| Desktop 1280×800 im iframe | Screenshot identisch zu heute |

Danach auf einem echten iPhone die ganze Buchung einmal durchspielen, bevor es ausgerollt wird.

## Offene Entscheidungen

1. Cookie-Hinweis: als Zeile im Fluss behalten oder ganz streichen (nur technisch nötige Daten)?
2. Phase 2: Neues Snippet anbieten? Dann braucht die Homepage des Salons ein Skript, und manche Baukästen (Jimdo, Wix) erlauben das nur eingeschränkt.
3. „Zurück“: als Pfeil oben in der Fortschrittszeile oder als Knopf unten in einer Aktionszeile?
