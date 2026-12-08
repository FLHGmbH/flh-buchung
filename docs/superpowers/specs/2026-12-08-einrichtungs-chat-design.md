# Einrichtungs-Chat für neue Salons

Stand: 2026-12-08 · Status: **Design, vollständig abgestimmt. Wartet auf Freigabe. Noch nichts gebaut.**

## Absicht und Warum

Salonbetreiber, die technisch nicht sicher sind, kommen heute schwer in das Tool. Sie müssen sich einloggen, Seiten in der Seitenleiste finden und Formulare ausfüllen. Der Rundgang (`client/src/Tour.tsx`) zeigt zwar, wo man klickt, aber eintragen müssen sie selbst. Das überfordert.

Der Einrichtungs-Chat soll sich anfühlen wie ein Gespräch, nicht wie Einrichtung. Am Ende ist der Salon online buchbar, ohne dass der Betreiber je das Gefühl hatte, ein System zu konfigurieren.

**Ablauf in einem Satz:** Ein FLH-Admin erzeugt für einen bestehenden Salon einen Einrichtungs-Link. Der Betreiber öffnet ihn ohne Login und beantwortet Schritt für Schritt Fragen in einem fest programmierten Chat mit Avatar. Jede Antwort steht sofort in der App. Am Ende kommt „Glückwunsch“ und der Link zum Login.

## Ziele

- Ein Betreiber ohne Technikwissen richtet seinen Salon allein ein, auf Handy oder Computer.
- Der Umfang entspricht dem Rundgang: Kontakt, Öffnungszeiten, E-Mail-Gruß, Datenschutz, Mitarbeiter mit Arbeitszeiten, Kategorien, Leistungen und „Zusammen buchbar“. Dazu kommen Logo und Farbe, beide freiwillig.
- So kurz wie möglich. Antworten sind meist ein Tipp auf einen Knopf, Vorschläge ersetzen Fragen, und was sich aus einer Antwort ergibt, wird nicht gefragt.
- Jede Antwort wird sofort gespeichert. Wer abbricht, macht beim nächsten Öffnen dort weiter, und das Gespeicherte ist schon in der App.

## Nicht-Ziele

- Keine KI und kein freies Gespräch. Das Drehbuch ist fest, es verzweigt nur nach Antworten.
- Kein Termin anlegen und kein Verschieben üben. Diese Teile des Rundgangs sind Bedienung, nicht Einrichtung.
- Keine Abwesenheiten, kein Google-Kalender, kein Mail-Bild und keine Mitarbeiterfotos. Das bleibt der App vorbehalten.
- Kein Anlegen des Salons und kein Konto im Chat. Der Salon existiert bereits (Admin → Neuer Mandant).
- Der Rundgang bleibt unverändert bestehen.

## Anti-Ziele (wäre ein Fehlschlag, auch wenn es technisch läuft)

- Der Chat fühlt sich wie ein langes Formular an: viele Textfelder, viele Pflichtfragen hintereinander.
- Der Betreiber sieht irgendwann Seitenleiste, Kalender oder Admin-Oberfläche.
- Nach einer Unterbrechung beginnt der Chat von vorne, oder Gespeichertes geht verloren.
- Der Link wird zu einem dauerhaften Zugang ohne Passwort.
- Der Chat speichert etwas anders, als es das Formular in der App tun würde, sodass die App danach Fehler zeigt.

## Rahmenbedingungen

- Stack wie bisher: React 19 + Vite im Client, Hono-Server, Drizzle mit Postgres/PGlite. Keine neue Laufzeit-Abhängigkeit außer `open-bot-avatar`.
- Speichern läuft über die **bestehenden `/app/*`-Endpunkte**, damit alle Prüfregeln dieselben sind (siehe Bauweise).
- Sprache: Deutsch, Anrede „du“, wie Rundgang und Buchungsfenster.
- Mobil zuerst. Viele Betreiber öffnen den Link aus WhatsApp. Es gelten die Regeln aus `docs/superpowers/plans/2026-12-07-gast-buchung-mobile.md`: Tap-Ziele ≥ 44 px, 16-px-Eingabefelder, kein verschachteltes Scrollen.
- `prefers-reduced-motion` wird respektiert, auch vom Avatar.

## Bauweisen (betrachtet, gewählt: A)

| | Bauweise | Vorteil | Nachteil |
|---|---|---|---|
| **A** ✅ | Eigene Seite `/einrichtung/:token`. Der Token öffnet eine eng begrenzte Einrichtungs-Sitzung, die nur eine Positivliste der bestehenden `/app/*`-Endpunkte nutzen darf. | Prüfregeln werden wiederverwendet, nichts doppelt. Was gespeichert wird, ist exakt das, was die App erwartet. Am wenigsten Code. | Die `/app/*`-Middleware muss eine zweite Art von Zugang kennen und auf eine Liste begrenzen. |
| B | Eigene Seite mit eigener `/setup/*`-Schnittstelle, die direkt in die DB schreibt | Klare Trennung | Prüfregeln doppelt oder aufwendig herauszulösen. Zwei Stellen, die auseinanderlaufen. |
| C | Chat als Fenster über der echten App, der Link loggt richtig ein | Man sieht die App „voll laufen“, kein Login am Ende | Die Zielgruppe sieht die ganze App, genau die Überforderung. Der Link wäre ein Login ohne Passwort. |

Verworfen ist außerdem „erst am Ende alles speichern“. Das widerspricht der Vorgabe, dass jede Antwort sofort in der App steht.

**Gewählt: A** (vom Auftraggeber bestätigt).

## Entscheidungen des Auftraggebers

- Der Salon existiert schon. Der Link ist ohne Login nutzbar und einmalig.
- Ein Admin erzeugt den Link.
- Der Umfang umfasst auch E-Mail-Gruß, „Zusammen buchbar“ (freiwillig) und Datenschutz. Beim Datenschutz wird nur gefragt: „Unsere Vorlage übernehmen (empfohlen)“ oder „Eigenen Text“.
- Jede Antwort wird sofort umgesetzt und steht in der App.
- Ende: Glückwunsch und Link zum Login.
- Avatar: [open-bot-avatar](https://github.com/DominikScholz/open-bot-avatar) (MIT), Form aus `calendar.json`, Name **Kalli**.
- Bauweise A.
- Der Link kann **für jeden Salon** erzeugt werden, auch für einen, der schon läuft, und auch nach „Fertig“ erneut.
- Das **Passwort** regelt der Admin selbst. Der Chat verschickt keine Passwort-Mail, er zeigt am Ende nur den Weg zum Login.
- **Zusammen buchbar:** höchstens 3 Extras, jeweils zu höchstens 3 Leistungen (siehe 3.5).

## Design

### 1. Der Link (Admin-Seite)

Neue Karte **„Einrichtungs-Chat“** in `AdminDetail` (`client/src/Admin.tsx`), direkt unter der iframe-Karte:

```
┌ Einrichtungs-Chat ─────────────────────────────────────┐
│ Status: Offen · zuletzt bei „Leistungen“ · gültig bis 22.12. │
│ https://…/einrichtung/8f3c…               [Link kopieren] │
│ [Neuen Link erzeugen]   [Link sperren]                    │
└──────────────────────────────────────────────────────────┘
```

- **Status:** „Noch kein Link“, „Offen · zuletzt bei <Kapitel>“, „Fertig am <Datum>“, „Abgelaufen“ oder „Gesperrt“.
- **Link erzeugen:** 32 Zufallsbytes, in der DB nur als Hash gespeichert, wie `sessions.token`. Der Klartext-Link wird **nur direkt nach dem Erzeugen** angezeigt. Später zeigt die Karte nur den Status. Wer den Link verloren hat, erzeugt einen neuen.
- **Neuen Link erzeugen** sperrt den alten. Pro Salon ist höchstens ein Link aktiv.
- **Gültigkeit:** 14 Tage ab Erzeugen. Nach „Fertig“ ist der Link sofort ungültig.
- Versand macht der Admin selbst (WhatsApp, Mail). Der Server verschickt keine Mail mit dem Link.

**Neue Tabelle `setup_links`** (in `schema.ts`, `schema.sql` und `schema.lite.sql`):

| Spalte | Typ | Zweck |
|---|---|---|
| `id` | uuid pk | |
| `tenant_id` | uuid → tenants, on delete cascade | |
| `token_hash` | text unique | Hash des Klartext-Tokens |
| `created_by` | uuid → users | Admin |
| `created_at`, `expires_at` | timestamptz | |
| `finished_at`, `revoked_at` | timestamptz null | |
| `progress` | jsonb, default `{}` | Stand des Chats (siehe 4.3) |
| `last_seen_at` | timestamptz null | für den Status „zuletzt bei“ |

**Neue Endpunkte (Admin):**
- `POST /admin/tenants/:id/setup-link` sperrt einen aktiven Link, erzeugt einen neuen und gibt `{ url, expiresAt }` zurück.
- `DELETE /admin/tenants/:id/setup-link` sperrt den aktiven Link.
- `GET /admin/tenants/:id` liefert zusätzlich `setup: { state, chapter, expiresAt, finishedAt } | null`.

### 2. Zugang über den Token

**Öffentliche Endpunkte** (ohne Login, mit Rate-Limit wie `storno`):
- `GET /public/setup/:token` liefert Salonname, Slug, Logo, Marke, Kontakt aus dem Admin, Name des Admin-Nutzers (Vorschlag für „Nur ich“), Öffnungszeiten und den gespeicherten `progress`. Ungültig, abgelaufen, gesperrt oder fertig ergibt 410 mit freundlicher Seite: „Dieser Link gilt nicht mehr. Melde dich bei FLH oder log dich ein.“
- `PUT /public/setup/:token/progress` speichert den Chatstand.
- `POST /public/setup/:token/finish` setzt `finished_at` und gibt `{ loginUrl, bookUrl }` zurück (siehe 4.6).

**Speichern über `/app/*`:** Der Client schickt den Token im Header `X-Setup-Token`. Die `/app/*`-Middleware (`server/routes.ts:395`) prüft so:
1. **Ist `X-Setup-Token` gesetzt, entscheidet allein der Token.** Ein Login-Cookie wird dann ignoriert. Sonst würden Schreibzugriffe eines eingeloggten Betreibers in *seinem* Salon landen, und ein eingeloggter FLH-Admin bekäme beim Testen des Links 403 (`req()` schickt Cookies immer mit, `credentials: "include"`). *(Entscheidung nach Prüfung)*
2. Den Token prüft sie so: Hash nachschlagen, nicht abgelaufen, nicht gesperrt, nicht fertig. Dann setzt sie einen **Einrichtungs-Actor** `{ id: <Admin-Nutzer des Salons>, role: "tenant_admin", tenantId, setup: true }`. Admin-Nutzer ist die **älteste `tenant_admin`-Mitgliedschaft** des Salons. *(Entscheidung nach Prüfung)*
3. Ohne Header gilt die heutige Login-Prüfung unverändert.
4. Ein Einrichtungs-Actor darf **nur** diese Methoden und Pfade nutzen, alles andere ergibt 403:

| Zweck | Endpunkte |
|---|---|
| Lesen | `GET /app/bootstrap` |
| Unternehmen | `PUT /app/contact`, `PUT /app/hours`, `PUT /app/mail-sign`, `PUT /app/privacy`, `PUT /app/brand`, `POST /app/logo`, `DELETE /app/logo` |
| Team | `POST /app/staff`, `PATCH /app/staff/:id`, `DELETE /app/staff/:id`, `PUT /app/staff/:id/hours` |
| Leistungen | `POST/PATCH/DELETE /app/categories[/:id]`, `POST/PATCH/DELETE /app/services[/:id]` |

Termine, Gäste, Export, Löschen von Gästedaten und Google sind ausgeschlossen. Der Token setzt **kein Cookie** und erzeugt **keine Sitzung**. Er bleibt in der URL und im Header.

**Löschen ist begrenzt.** `DELETE` auf Mitarbeiter, Leistungen **und Kategorien** ist nur erlaubt, wenn das Objekt **während dieses Links angelegt** wurde. So kann der Chat eigene Fehler korrigieren („Ändern“), aber nichts löschen, was es vorher schon gab. Bei Kategorien ist das wichtig: Ihr Löschen setzt `category_id` aller Leistungen darin auf `null`, auch bei älteren Leistungen.

Die IDs führt **der Server selbst** in `setup_links.progress.created`: Nach jedem erfolgreichen `POST` auf Mitarbeiter, Kategorie oder Leistung trägt die Middleware die ID aus der Antwort ein. `PUT …/progress` vom Client darf `created` **nicht** überschreiben, das Feld wird dort ignoriert. *(Entscheidung nach Prüfung)*

Einzige weitere Ausnahme: die **Platzhalter-Leistung** aus `ensureTenantDefaults` (`routes.ts:170–180`). Der Server erkennt sie selbst: Name „Termin“, keine Kategorie, Dauer 45, kein Preis. Sie darf gelöscht werden; die bestehende Prüfung auf offene Termine (`routes.ts:1107–1119`) gilt weiter.

### 3. Die Seite

Route `/einrichtung/:token` in `client/src/App.tsx`, außerhalb von Shell und Login-Prüfung. Neue Dateien:

- `client/src/Setup.tsx`: Seite, Chatverlauf und Eingabeleiste
- `client/src/setupScript.ts`: das Drehbuch als Daten (siehe 4)
- `client/src/Avatar.tsx`: dünne React-Hülle um `mountAvatar` aus `open-bot-avatar/dom`

```
┌──────────────────────────────┐
│  (Avatar 56px)  Kalli         │  Kopf: Avatar, Name, Fortschritt
│  ● Salon ● Team ○ Leistungen ○│  4 Kapitel als Punkte
├──────────────────────────────┤
│ (a) Hallo Silvia! Ich richte  │
│     mit dir deinen Online-    │  Bot-Blasen links, kleiner Avatar
│     Kalender ein. ~10 Minuten.│
│                  ┌──────────┐ │
│                  │ Los geht's│ │  Antwort als Blase rechts
│                  └──────────┘ │
│ (a) Wann hast du geöffnet?    │
├──────────────────────────────┤
│ [Mo–Fr 9–18, Sa 9–14] [Anders]│  Eingabeleiste: Knöpfe/Felder
└──────────────────────────────┘     der aktuellen Frage, unten
```

- **Eingabeleiste unten**, im Daumenbereich. Sie zeigt nur die Eingabe der aktuellen Frage: Knöpfe, Chips, ein kleines Formular oder eine Zeitwahl. Es gibt kein freies Textfeld ohne Anlass.
- Gegebene Antworten erscheinen als Blase rechts. Bei Formularen ist das eine kurze Zusammenfassung, z. B. „Mo–Fr 9–18 · Sa 9–14“.
- **Tipp-Indikator:** Vor jeder Bot-Nachricht 400–700 ms Punkte (Avatar `thinking`), danach `waiting`. Bei reduzierter Bewegung kommt der Text sofort.
- **Speichern sichtbar machen:** Während des Speicherns steht der Avatar auf `working`, und die Blase zeigt „Gespeichert ✓“ klein darunter. Bei einem Fehler steht er auf `blocked` und zeigt die Fehlermeldung des Servers in Klartext mit „Nochmal versuchen“.
- **Avatar „Kalli“:** Die Form ist vorgegeben, `calendar.json` im Projektwurzelordner (Kalender-Sechseck mit zwei Ringen, angelehnt an das Kalendaa-Logo). Sie kommt beim Bau nach `client/src/kalli.json` und wird mit `validateAvatar` geladen, Material `flat`. Farbe = Marke des Salons, sonst FLH-Petrol `#006478`. Groß im Kopf, klein (24 px) neben Bot-Blasen.
- Desktop: Chat zentriert, maximal 40 rem breit, gleiche Bedienung.
- Neue Nachricht: Der Verlauf scrollt automatisch nach unten. Ein einziger Scrollbereich, die Eingabeleiste ist `position: sticky; bottom: 0` mit `env(safe-area-inset-bottom)`.

### 4. Das Drehbuch

Das Drehbuch ist eine Liste von **Knoten**. Jeder Knoten hat:
- `say`: Text, darf Platzhalter wie `{salon}` und `{name}` enthalten
- `ask`: Eingabeart
- `skip`: Bedingung, wann der Knoten wegfällt
- `save`: welcher `/app/*`-Aufruf
- `next`: welcher Knoten folgt

Kapitel und Knoten:

#### Kapitel 1 · Salon

| # | Bot sagt | Eingabe | Klug, weil |
|---|---|---|---|
| 1.0 | „Hallo {vorname}! Ich bin Kalli und richte mit dir den Online-Kalender für **{salon}** ein. Dauert etwa 10 Minuten, alles wird sofort gespeichert. Du kannst jederzeit Pause machen.“ | [Los geht's] | nimmt die Angst vor Länge und Verlust |
| 1.1 | „Stimmen deine Kontaktdaten? Die sehen deine Kunden beim Buchen.“ + Karte mit den Daten aus dem Admin | [Stimmt so] [Ändern] → 4 Felder, vorausgefüllt. **Anschrift und E-Mail bleiben im Chat Pflicht** (die Datenschutz-Vorlage braucht beide). `PUT /app/contact` selbst erzwingt das nicht, deshalb prüft es der Client. | im Normalfall ein Tipp |
| 1.2 | „Wann hast du geöffnet?“ | [Vorschlag: aktuelle Öffnungszeiten als Text] [Anders] | Standard ist vorbelegt (`ensureTenantDefaults`) |
| 1.2a | nur bei „Anders“: „An welchen Tagen?“ | Wochentag-Chips Mo–So, vorbelegt | |
| 1.2b | „Überall die gleiche Zeit?“ | [Ja] → eine Von–Bis-Wahl · [Nein] → je Tag eine Zeile. Jede Zeitwahl hat einen kleinen Zusatz **[+ Mittagspause]** für den zweiten Zeitraum, den der Server erlaubt (`hoursWithin`, `guard.ts:97`, max. 2 je Tag). Bestehende geteilte Zeiten werden vorbelegt und nie stillschweigend verworfen. | die häufigste Antwort braucht eine Zeitwahl statt sieben |
| 1.3 | „Unter jede Bestätigung an deine Kunden setze ich einen Gruß. Passt der?“ + Vorschlag „Viele Grüße, dein Team von {salon}“ | [Passt] [Selbst schreiben] → Textfeld | Vorschlag statt leeres Feld |
| 1.4 | „Für dein Buchungsfenster brauchst du eine Datenschutzerklärung. Wir haben eine fertige Vorlage, die zu diesem Tool passt.“ | [Vorlage übernehmen (empfohlen)] [Eigenen Text] → Textfeld · „Vorlage ansehen“ klappt den Vorlagentext **im Chat** auf, gerendert mit derselben Funktion wie in `privacy.tsx`. `/b/{slug}/datenschutz` geht hier nicht, weil es vor der Wahl nur „noch keine Datenschutzerklärung“ zeigt. | eine Entscheidung, kein Fachtext |
| 1.✓ | Zusammenfassung des Kapitels | [Weiter] [Etwas ändern] | |

Speichert über `PUT /app/contact`, `/app/hours`, `/app/mail-sign` und `/app/privacy`.

#### Kapitel 2 · Team

| # | Bot sagt | Eingabe | Klug, weil |
|---|---|---|---|
| 2.1 | „Wer kann bei dir gebucht werden?“ | [Nur ich] [Wir sind mehrere] | |
| 2.2a | nur bei „Nur ich“: „Wie sollen Kunden dich sehen?“ | Name, vorausgefüllt mit dem Admin-Namen. Ist der gleich dem Salonnamen (Rückfall in `routes.ts:485`), bleibt das Feld leer, und der Gruß in 1.0 lautet nur „Hallo!“. | |
| 2.2b | nur bei „Mehrere“: „Wie heißt die erste Person?“ | Name → [Noch jemand] / [Das war's] (Schleife) | eine Person nach der anderen, ohne Tabelle |
| 2.3 | nur bei „Mehrere“: „Arbeiten alle zu den Öffnungszeiten?“ | [Ja, alle] [Nein] | häufigster Fall ein Tipp |
| 2.3a | nur bei „Nein“, je Person: „An welchen Tagen arbeitet {person}?“ | Wochentag-Chips (vorbelegt: Öffnungstage) + [Ganze Öffnungszeit] / [Andere Uhrzeit] | |
| 2.✓ | Zusammenfassung | [Weiter] [Etwas ändern] | |

- Bei „Nur ich“ und bei „Ja, alle“ bekommt die Person **keine eigenen Arbeitszeiten**. So macht es die App heute auch (`Manage.tsx:667`): Ohne `staff_hours` gilt automatisch die Öffnungszeit, auch wenn die sich später ändert (`slots.ts:59–66`). Eigene Zeiten (`PUT /app/staff/:id/hours`) gibt es nur bei 2.3a. *(Entscheidung nach Prüfung)*
- Farben vergibt der **Client** reihum aus der Palette, die auch das Mitarbeiter-Formular nutzt. `POST /app/staff` verlangt eine Farbe, und `staffColor` prüft sie nur.

Speichert über `POST /app/staff` und `PUT /app/staff/:id/hours`.

#### Kapitel 3 · Leistungen

| # | Bot sagt | Eingabe | Klug, weil |
|---|---|---|---|
| 3.1 | „Was bietest du an? Tipp alles an, was passt.“ | Mehrfach-Chips: Damen · Herren · Kinder · Farbe & Strähnen · Dauerwelle · Hochzeit & Anlass · Pflege & Bart | grenzt den Katalog von ~60 auf ~10–20 ein |
| 3.2 | je gewähltem Bereich: „Was davon machst du bei **{bereich}**?“ | Liste aus `catalog.ts` mit Dauer, antippen zum Wählen + [Eigene Leistung] (Name + Dauer-Chips 15/30/45/60/90/120) | Vorschläge statt Tippen |
| 3.3 | „Jetzt noch die Preise. Kannst du auch weglassen.“ | je gewählter Leistung eine Zeile: Preis + Art [fest] [ab] [von–bis] [ohne]. Die Dauer steht daneben und ist per ±5 änderbar. | alle Preise auf einer Karte statt einzeln |
| 3.4 | nur bei mehreren Personen: „Machen alle alles?“ | [Ja] [Nein] → je Bereich: „Wer macht {bereich}?“ Personen-Chips | pro **Bereich** statt pro Leistung: 3–5 Fragen statt 20 |
| 3.5 | nur wenn mindestens ein Extra und eine Hauptleistung gewählt sind: „Sollen Kunden Extras wie {beispiel} direkt dazubuchen können?“ | [Ja, gern] [Nein, danke] | freiwillig, mit einem Tipp erledigt |
| 3.5a | nur bei „Ja“: „Welche Extras? (bis zu 3)“ | Chips der gewählten Extras, höchstens 3 | |
| 3.5b | „Zu welchen Leistungen? (bis zu 3)“ | Chips der gewählten Hauptleistungen, höchstens 3 | Grenze der App: 3 Partner je Leistung, in beide Richtungen (`saveCross`, `linkedIds`) |
| 3.✓ | Zusammenfassung: „{n} Leistungen in {k} Bereichen“ | [Weiter] [Etwas ändern] | |

- **Bereiche werden Kategorien** (`POST /app/categories`), mit dem gezeigten Namen.
- Die Zuordnung Katalog-Eintrag → Bereich kommt als neues Feld `area` in `catalog.ts`. Der bestehende `group` bleibt für die App.
- **Platzhalter-Leistung:** `ensureTenantDefaults` legt eine Leistung „Termin“ an, wenn keine existiert. Der Chat löscht sie, sobald die erste echte Leistung gespeichert ist. Erkennung und Regel stehen unter „Zugang über den Token“.
- **Doppelte Kategorienamen:** `POST /app/categories` antwortet bei vorhandenem Namen mit 409 (`routes.ts:1129–1131`). Der Chat nutzt dann die vorhandene Kategorie, statt abzubrechen.
- **Zusammen buchbar (3.5):** Jedes gewählte Extra wird mit jeder gewählten Hauptleistung verknüpft. Bei 3 × 3 hat jede Seite höchstens 3 Partner, die Grenze der App wird also nie überschritten. Gespeichert wird über `crossIds` mit `PATCH /app/services/:id` auf den Hauptleistungen. Hat eine Hauptleistung schon Partner, werden die neuen nur bis zur Grenze von 3 ergänzt, vorhandene bleiben.
- **Was als Extra zählt:** neues Feld `extra: true` in `catalog.ts` für Haarkur, Intensivpflege, Kopfhautbehandlung (klein, mittel, groß), Bart schneiden/trimmen, Bart trimmen plus Konturen, Augenbrauen zupfen/Fadentechnik, Augenbrauen färben und Wimpern färben. Nicht dazu gehören Make-up, „Haarschnitt mit Waschen, Bart & Styling“ und die Beratung für Extensions. Eigene Leistungen aus dem Chat sind keine Extras.
- Einwirkzeit (`applyMin`/`processMin`) kommt aus dem Katalog mit, ohne Frage.

Speichert über `POST /app/categories`, `POST /app/services` und `PATCH /app/services/:id`.

#### Kapitel 4 · Aussehen (freiwillig)

| # | Bot sagt | Eingabe |
|---|---|---|
| 4.0 | „Fast fertig! Magst du dein Buchungsfenster noch an deinen Salon anpassen?“ | [Ja] [Überspringen] |
| 4.1 | „Hast du ein Logo?“ | [Bild auswählen] (Kamera und Galerie) · [Habe keins] |
| 4.2 | „Welche Farbe passt zu dir?“ + Vorschau eines Buchen-Knopfes | 6 Farbchips + [Eigene Farbe] + [So lassen] |

Speichert über `POST /app/logo` und `PUT /app/brand`. Die Farbe färbt sofort auch den Avatar um.

#### Abschluss

```
(Avatar: done + happy, einmalige kleine Freude-Animation)
🎉 Glückwunsch, {salon} ist startklar!
   2 Mitarbeiter · 14 Leistungen · Mo–Sa geöffnet
   [So sehen deine Kunden das ↗]      → /b/{slug}, neuer Tab
   [Zum Login]                         → /login
   „Ab jetzt findest du alles in deinem Kalender.“
```

`POST /public/setup/:token/finish` beendet den Link. Der Chat verschickt keine Passwort-Mail. Die Zugangsdaten gibt der Admin dem Salon selbst. Der Text unter „Zum Login“ lautet: „Deine Zugangsdaten bekommst du von uns.“ Den Wortlaut legt die Entwicklung fest.

### 4.3 Zwischenstand und Weitermachen

`progress` (jsonb) enthält:
- `at`: aktueller Knoten
- `answers`: Antworten nach Knoten-ID, für Vorbelegung und „Ändern“
- `created`: IDs, die während dieses Links angelegt wurden

Der Client schreibt `progress` nach jedem abgeschlossenen Knoten, **nach** dem erfolgreichen Speichern in der App.

Beim erneuten Öffnen ersetzt eine Karte den alten Verlauf. Die fertigen Kapitel stehen darauf als eingeklappte Zusammenfassungen, dazu: „Willkommen zurück! Wir waren bei den Leistungen.“ → [Weiter]

Kapitel 2 und 3 entscheiden mit dem aktuellen App-Stand aus `GET /app/bootstrap`, nicht nur mit `progress`. Hat der Betreiber zwischendurch selbst etwas angelegt, wird nichts doppelt angelegt. Abgleich über den Namen; die genaue Regel ist Sache der Entwicklung.

### 4.3a Salons, die schon Daten haben *(meine Entscheidung, aus „Link immer möglich“)*

Der Chat geht immer vom aktuellen Stand aus `GET /app/bootstrap` aus. Er legt nie etwas doppelt an und löscht nichts, was es vorher gab. Je Kapitel:

- **Salon:** Kontakt, Öffnungszeiten, Gruß und Datenschutz sind mit dem aktuellen Stand vorbelegt. Der Betreiber bestätigt mit einem Tipp. Ist der Datenschutz schon gewählt, zeigt 1.4 nur „Du nutzt: Vorlage / eigenen Text“ mit [Passt] [Ändern].
- **Team:** Gibt es schon Mitarbeiter, ersetzt eine Karte die Fragen 2.1–2.2: „Dein Team: Anna, Ben.“ → [Passt] [Jemand kommt dazu]. „Jemand kommt dazu“ startet die Namensschleife 2.2b nur für neue Personen. 2.3 fragt dann nur für die neuen Personen.
- **Leistungen:** Gibt es schon echte Leistungen (mehr als den Platzhalter), steht vor 3.1 eine Karte: „Du hast schon {n} Leistungen in {k} Kategorien.“ → [Passt] [Weitere hinzufügen]. Bei „Weitere hinzufügen“ läuft 3.1–3.4 wie gewohnt. Katalog-Einträge, deren Name schon existiert, werden ausgeblendet. Bereiche, deren Kategorie es schon gibt, nutzen diese Kategorie. Preise fragt 3.3 nur für neu hinzugefügte Leistungen.
- **Aussehen:** Logo und Farbe sind vorbelegt, [So lassen] ist der erste Knopf.
- **Ändern und Löschen** bleiben auf das begrenzt, was in diesem Link angelegt wurde (siehe „Zugang über den Token“). Änderungen an Älterem macht der Betreiber in der App.
- Ein neuer Link nach „Fertig“ startet mit leerem `progress`. Weil alles vom App-Stand ausgeht, wird der Chat dann zur kurzen Bestätigungsrunde.

### 4.4 „Etwas ändern“

In jeder Kapitel-Zusammenfassung springt [Etwas ändern] auf eine Liste der Fragen dieses Kapitels. Ein Tipp öffnet die Frage noch einmal, vorbelegt mit dem aktuellen Wert. Speichern überschreibt. Danach geht es zurück zur Zusammenfassung. In späteren Kapiteln wird nicht zurückgesprungen.

### 4.5 Barrierefreiheit

- Der Verlauf ist `role="log"` mit `aria-live="polite"`. Der Fokus springt nach jeder Bot-Nachricht auf das erste Element der Eingabeleiste.
- Chips sind Buttons mit `aria-pressed`. Wochentage haben ausgeschriebene Namen als `aria-label`.
- Der Avatar ist dekorativ (`aria-hidden`).

### 4.6 Ende und Login

- `finish` gibt `loginUrl` (`/login`) und `bookUrl` zurück.
- Der Link ist danach ungültig. Ein erneutes Öffnen zeigt: „Deine Einrichtung ist fertig. Hier geht's zum Login.“
- Der Rundgang wird nach dem Chat beim ersten Login **nicht** automatisch gestartet. Er bleibt über den Knopf „Rundgang“ in der App erreichbar.

## Sicherheit

- Token: 32 Bytes Zufall, nur als Hash gespeichert, 14 Tage gültig, einmal pro Salon aktiv, mit „Fertig“ verbraucht.
- Positivliste statt Sperrliste. Neue `/app/*`-Endpunkte sind für den Token automatisch gesperrt.
- Kein Cookie, keine Sitzung. Der Token gilt nur für Anfragen mit `X-Setup-Token`.
- Rate-Limit auf `/public/setup/*` wie bei `storno`.
- `<meta name="robots" content="noindex">` auf der Einrichtungsseite und `Referrer-Policy: no-referrer`, damit der Token nicht über externe Links wie die Datenschutz-Vorschau abfließt.
- Personenbezogene Daten von Gästen sind über den Token nicht erreichbar.

## Prüfungen

- Ein Server-Check `server/setup.check.ts` im Stil der bestehenden `*.check.ts` prüft:
  - Token gültig, abgelaufen, gesperrt und fertig
  - Positivliste: Termine und Export ergeben 403
  - Löschen nur für selbst angelegte Objekte
  - `finish` macht den Link ungültig
- Durchklicken mit Playwright auf 390 px und 1280 px Breite: alle Pfade („Nur ich“ / „Mehrere“, „Alle gleich“ / „Nein“), Abbruch mitten in Kapitel 3 und Weitermachen, „Etwas ändern“.
- Danach in der App prüfen: Leistungen, Mitarbeiter, Zeiten und Datenschutz stehen dort exakt so, wie im Chat gewählt, und das Buchungsfenster `/b/{slug}` ist buchbar.

## Der Entwicklung überlassen

- Texte im Detail. Der Ton steht oben: kurz, du, ermutigend, ohne Fachwörter.
- Genaue Animationsdauern, Reihenfolge der Bereiche in 3.1 und welche Katalog-Einträge je Bereich zuerst stehen.
- Die Abgleichregel beim Weitermachen (4.3).
- Wie `open-bot-avatar` gebündelt wird. Am besten lazy geladen, nur auf `/einrichtung`.
