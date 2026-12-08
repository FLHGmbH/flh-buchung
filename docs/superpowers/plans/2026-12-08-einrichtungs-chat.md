# Einrichtungs-Chat – Implementierungsplan

> **Für ausführende Agents:** Pflicht-Skill: superpowers:subagent-driven-development (empfohlen) oder superpowers:executing-plans. Schritte sind Checkboxen (`- [ ]`).

**Ziel:** Ein Plattform-Admin erzeugt pro Salon einen einmaligen Link. Unter `/einrichtung/:token` öffnet sich ein geführter, fest geskripteter Chat mit Kalli. Er richtet Salon, Team, Leistungen und Aussehen ohne Login ein und speichert jede Antwort sofort in der App.

**Architektur:** Ein Token-basierter „Setup-Actor“ nutzt die bestehenden `/app/*`-Endpunkte über eine Allow-List in der `/app/*`-Middleware (Ansatz A). Die Logik dafür liegt als reine Funktionen in `server/setup.ts`. Der Server führt die Tabelle `setup_links` mit Token-Hash, Status, `progress` (Client-Stand) und einer eigenen Spalte `created` (vom Server gepflegte IDs). **Abweichung von der Spec:** `created` liegt nicht in `progress`, sondern in einer eigenen Spalte. So kann ein `PUT progress` die IDs nie überschreiben. Der Chat ist Daten in `client/src/setupScript.ts`, gerendert von `client/src/Setup.tsx`. Reine Hilfslogik (Vorschläge, Zusammen-buchbar, Zeiten) liegt in `client/src/setupFlow.ts`.

**Tech-Stack:** React 19, Vite, react-router-dom 7, Hono, Drizzle (Postgres/PGlite), `open-bot-avatar` (MIT, neu), Tests als `tsx`-Check-Skripte.

**Spec:** [docs/superpowers/specs/2026-12-08-einrichtungs-chat-design.md](../specs/2026-12-08-einrichtungs-chat-design.md). Ausführende lesen beides.

## Globale Vorgaben

- Alle UI-Texte auf Deutsch, Anrede „du“, kurz und ohne Fachbegriffe (kein „Kategorie“, kein „Cross-Selling“ im Chat).
- Token: 32 Zufallsbytes hex. In der DB steht nur `hashToken(token)` (`server/guard.ts:125`). Klartext erscheint genau einmal in der Admin-Antwort.
- Gültigkeit 14 Tage. Pro Salon höchstens ein aktiver Link. Neu erzeugen widerruft den alten, Abschluss entwertet ihn.
- Mit Header `X-Setup-Token` entscheidet nur das Token, das `sid`-Cookie wird ignoriert. Setup-Requests erzeugen nie Cookie oder Session.
- Rate-Limit nur auf `GET /public/setup/:token` und `POST …/finish` (Schutz gegen Token-Raten): `limited("setup:" + clientIp(c.req), 30, WINDOW_MS)`. `PUT …/progress` und `/app/*` mit gültigem Token sind nicht IP-limitiert. Ungültiger Link: HTTP 410.
- Antworten von `/public/setup/*` und die Seite `/einrichtung/*`: `X-Robots-Tag: noindex` und `Referrer-Policy: no-referrer`. Zusätzlich `<meta name="robots" content="noindex">` und `<meta name="referrer" content="no-referrer">` in Setup.tsx per Effekt.
- Avatar-Farbe: Salon-Brand, sonst `#006478`. Form aus `client/src/kalli.json` (Kopie von `calendar.json`).
- Desktop: Chat-Spalte max. `40rem`. Mobil: Eingabeleiste sticky unten mit `env(safe-area-inset-bottom)`.
- `prefers-reduced-motion`: kein Tipp-Indikator-Delay über 0 ms, Avatar ohne Animation.
- Bestehendes wird im Chat nie geändert oder gelöscht. Ausnahme: der Platzhalter „Termin“ (siehe Task 1).
- Kein Commit ohne Auftrag des Nutzers. Die Commit-Schritte unten gelten nur, wenn der Nutzer die Umsetzung mit Commits freigibt. Dann immer `git add <genannte Pfade>`, **nie** `git add -A`/`.`: In `client/src/Book.tsx` und `client/src/styles.css` liegen fremde, nicht committete Änderungen.
- Schreibende Chat-Requests laufen nacheinander (`await` in Schleifen, kein `Promise.all`).
- Nie zwei Dev-Server gleichzeitig auf `data/pg` (PGlite geht kaputt). Vor dem Start prüfen, ob schon einer läuft.

## Review-Fokus

1. **Doppelklick/Retry beim Speichern** (Datenschutz-Hinweis: `bootstrap` enthält nur Salon-Konfiguration, keine Kunden- oder Termindaten; das ist für den Link-Inhaber akzeptiert): Ein zweites POST nach Timeout erzeugt doppelte Mitarbeiter oder Leistungen. Erwartet wird: Vor jedem POST prüft der Client gegen `boot` bzw. `progress.answers`, ob der Name schon angelegt ist, und der Button ist während `working` gesperrt. Der Test steht in Task 4 (`planStaff` dedupliziert).
2. **Link wird nach Abschluss oder Ablauf erneut geöffnet:** Erwartet wird eine freundliche Seite statt eines kaputten Chats. Mitten im Chat liefert jeder `/app`-Call 410/403, dann zeigt der Chat „Der Link ist nicht mehr gültig“. Der Test steht in Task 1 (`setupState`) und Task 8 (Playwright).
3. **Admin-Cookie im selben Browser:** Ein eingeloggter Plattform-Admin testet den Link. Erwartet wird: Das Token gewinnt und es entsteht keine Session. Der Test steht in Task 3 (Smoke-Skript mit Cookie + Header).
4. **Zusammen-buchbar-Limit:** Eine Hauptleistung hat schon 3 Partner. Erwartet wird, dass sie übersprungen wird, ohne 400 und ohne Abbruch. Der Test steht in Task 4 (`planCross`).
5. **Salonname = Adminname:** Der Name wird nicht als Mitarbeitername vorgeschlagen, die Begrüßung ist nur „Hallo!“. Der Test steht in Task 4 (`greetName`).

---

## Dateistruktur

| Datei | Verantwortung |
|---|---|
| `server/setup.ts` (neu) | reine Funktionen: Token, Status, Allow-List, Created-Tracking, Platzhalter-Erkennung |
| `server/setup.check.ts` (neu) | Checks für `setup.ts` |
| `server/schema.ts`, `schema.sql`, `schema.lite.sql`, `db.ts` | Tabelle `setup_links` |
| `server/routes.ts` | Admin-Endpunkte, öffentliche Setup-Endpunkte, Middleware-Erweiterung |
| `server/auth.ts` | `Actor` um optionales `setup?: { linkId: string }` erweitern |
| `client/src/Admin.tsx` | Karte „Einrichtungs-Chat“ in `AdminDetail` |
| `client/src/catalog.ts` | Felder `area` und `extra` |
| `client/src/setupFlow.ts` (neu) | reine Client-Logik (Vorschläge, Zeiten, Zusammen-buchbar, Namen) |
| `client/src/setupFlow.check.ts` (neu) | Checks für `setupFlow.ts` |
| `client/src/kalli.json` (neu) | Avatar-Form |
| `client/src/BotAvatar.tsx` (neu) | Wrapper um `mountAvatar` (Name `Avatar` ist in `ui.tsx` schon vergeben) |
| `client/src/setupScript.ts` (neu) | Knoten-Graph der Kapitel 1–4, Abschluss, Bestandskarten |
| `client/src/Setup.tsx` (neu) | Chat-UI, Laufzeit des Skripts, Resume, Ändern |
| `client/src/setup.css` (neu) | Styles nur für den Chat (Import in Setup.tsx) |
| `client/src/api.ts` | `setupApi(token)` |
| `client/src/App.tsx` | Route `/einrichtung/:token` außerhalb der Shell, lazy |

---

### Task 1: Server-Logik `server/setup.ts` mit Checks

**Files:**
- Create: `server/setup.ts`, `server/setup.check.ts`
- Modify: `package.json` (Script `"check:setup": "tsx server/setup.check.ts && tsx client/src/setupFlow.check.ts"`; der zweite Teil kommt in Task 4, bis dahin nur der erste)

**Interfaces:**
- Produces:
  - `newSetupToken(): string`, 64 Hex-Zeichen
  - `type SetupLinkRow = { expiresAt: Date; finishedAt: Date | null; revokedAt: Date | null }`
  - `setupState(row: SetupLinkRow | null, now: Date): "none" | "open" | "finished" | "expired" | "revoked"`. Reihenfolge: null → none, revoked → revoked, finished → finished, `expiresAt <= now` → expired, sonst open.
  - `type Created = { staff: string[]; services: string[]; categories: string[] }`
  - `type Gate = { ok: false } | { ok: true; track?: keyof Created; guardDelete?: { kind: keyof Created; id: string } }`
  - `setupGate(method: string, path: string): Gate`, wobei `path` ohne `/api`-Präfix übergeben wird, z. B. `/app/staff/abc`
  - `recordCreated(created: Created, kind: keyof Created, id: string): Created` (immutabel, ohne Duplikate)
  - `isPlaceholder(s: { name: string; categoryId: string | null; durationMin: number; priceCents: number | null }): boolean`, true genau bei `name === "Termin" && !categoryId && durationMin === 45 && priceCents == null`
  - `SETUP_DAYS = 14`

Allow-List (alles andere `{ ok: false }`):

| Methode | Pfad | Ergebnis |
|---|---|---|
| GET | `/app/bootstrap` | ok |
| PUT | `/app/contact`, `/app/hours`, `/app/mail-sign`, `/app/privacy`, `/app/brand` | ok |
| POST, DELETE | `/app/logo` | ok |
| POST | `/app/staff` | ok, `track: "staff"` |
| PATCH | `/app/staff/:id` | ok |
| PUT | `/app/staff/:id/hours` | ok |
| DELETE | `/app/staff/:id` | ok, `guardDelete: {kind:"staff", id}` |
| POST | `/app/categories`, `/app/services` | ok, `track` entsprechend |
| PATCH | `/app/categories/:id`, `/app/services/:id` | ok |
| DELETE | `/app/categories/:id`, `/app/services/:id` | ok, `guardDelete` entsprechend |

- [ ] **Step 1: Check-Datei schreiben** (Stil wie `server/guard.check.ts`: lokales `assert`, am Ende `console.log("setup.check ok")`)

```ts
const now = new Date("2026-12-08T10:00:00Z");
const later = new Date("2026-12-22T10:00:00Z");
assert(/^[0-9a-f]{64}$/.test(newSetupToken()) && newSetupToken() !== newSetupToken(), "token");
assert(setupState(null, now) === "none", "none");
assert(setupState({ expiresAt: later, finishedAt: null, revokedAt: null }, now) === "open", "open");
assert(setupState({ expiresAt: now, finishedAt: null, revokedAt: null }, now) === "expired", "expired at boundary");
assert(setupState({ expiresAt: later, finishedAt: now, revokedAt: null }, now) === "finished", "finished");
assert(setupState({ expiresAt: later, finishedAt: now, revokedAt: now }, now) === "revoked", "revoked wins");
assert(setupGate("GET", "/app/bootstrap").ok, "bootstrap");
assert(!setupGate("GET", "/app/bookings").ok, "bookings denied");
assert(!setupGate("POST", "/app/bookings").ok, "booking create denied");
assert(!setupGate("GET", "/app/google/start").ok, "google denied");
assert(!setupGate("POST", "/app/staff/x/photo").ok, "photo denied");
assert(!setupGate("POST", "/app/time-off").ok, "time-off denied");
const g = setupGate("POST", "/app/staff");
assert(g.ok && g.track === "staff", "staff tracked");
const d = setupGate("DELETE", "/app/services/abc");
assert(d.ok && d.guardDelete?.kind === "services" && d.guardDelete.id === "abc", "delete guarded");
assert(setupGate("PUT", "/app/staff/abc/hours").ok && !setupGate("PUT", "/app/staff/abc/hours/x").ok, "exact match");
const c0 = { staff: [], services: [], categories: [] };
const c1 = recordCreated(recordCreated(c0, "staff", "a"), "staff", "a");
assert(c1.staff.length === 1 && c0.staff.length === 0, "dedupe + immutable");
assert(isPlaceholder({ name: "Termin", categoryId: null, durationMin: 45, priceCents: null }), "placeholder");
assert(!isPlaceholder({ name: "Termin", categoryId: "k", durationMin: 45, priceCents: null }), "real Termin");
```

- [ ] **Step 2:** `npx tsx server/setup.check.ts` → schlägt fehl (Modul fehlt).
- [ ] **Step 3:** `server/setup.ts` implementieren. Die Pfade werden mit einer Liste von `[method, RegExp, extra]` gematcht, die Regexes sind mit `^…$` verankert.
- [ ] **Step 4:** `npm run check:setup` → `setup.check ok`.
- [ ] **Step 5: Commit** `feat(setup): Allow-List und Token-Logik für Einrichtungs-Chat` – `git add server/setup.ts server/setup.check.ts package.json`

---

### Task 2: Tabelle `setup_links`, Admin-Endpunkte, Admin-Karte

**Files:**
- Modify: `server/schema.ts` (neue Tabelle `setupLinks`), `server/schema.sql`, `server/schema.lite.sql`, `server/db.ts` (`migrate()`: `CREATE TABLE IF NOT EXISTS setup_links …` wie bei `google_links`, für bestehende DBs)
- Modify: `server/routes.ts` (Admin-Endpunkte nach `api.patch("/admin/tenants/:id"` ~610; `GET /admin/tenants/:id` ~520)
- Modify: `client/src/api.ts`, `client/src/Admin.tsx`

**Interfaces:**
- Consumes: `newSetupToken`, `setupState`, `SETUP_DAYS` (Task 1), `hashToken` (guard.ts)
- Produces:
  - Spalten `setup_links`:
    - `id uuid pk default gen_random_uuid()`
    - `tenant_id uuid not null references tenants on delete cascade`
    - `token_hash text not null unique`
    - `created_by uuid references users on delete set null`
    - `created_at timestamptz not null default now()`
    - `expires_at timestamptz not null`
    - `finished_at timestamptz`
    - `revoked_at timestamptz`
    - `progress jsonb not null default '{}'`
    - `created jsonb not null default '{"staff":[],"services":[],"categories":[]}'`
    - `last_seen_at timestamptz`
  - Drizzle-Export `setupLinks`
  - `activeSetupLink(tenantId: string): Promise<row | null>` in routes.ts: neuester Link des Salons ohne `revoked_at`
  - `POST /api/admin/tenants/:id/setup-link` → `201 { url: string, expiresAt: string }` mit `url = ${origin}/einrichtung/${token}`. Setzt vorher `revoked_at = now()` auf alle offenen Links des Salons. Ist der letzte Link `finished`, ist ein neuer trotzdem erlaubt (Bestätigungsrunde).
  - `DELETE /api/admin/tenants/:id/setup-link` → `{ ok: true }`, setzt `revoked_at` auf alle offenen Links.
  - `GET /api/admin/tenants/:id` liefert zusätzlich `setup: { state, chapter: number | null, expiresAt, finishedAt } | null`. `chapter` kommt aus `progress.chapter` und ist `null`, solange der Link noch nicht geöffnet wurde.
  - `api.ts`: `adminSetupLink(id): Promise<{url,expiresAt}>`, `adminRevokeSetup(id): Promise<{ok:true}>`, Typ `SetupStatus`

- [ ] **Step 1:** Tabelle in alle drei Schema-Dateien und in `migrate()` eintragen.
- [ ] **Step 2:** Dev-Server starten (`npm run dev:api`, nur einer!). Log ohne Fehler. In der DB per `psql` bzw. Log prüfen: `setup_links` existiert.
- [ ] **Step 3:** Endpunkte implementieren. Die UUID-Prüfung von `:id` wie in `GET /admin/tenants/:id`, sonst 404.
- [ ] **Step 4:** Admin-Karte „Einrichtungs-Chat“ in `AdminDetail`:
  - Status-Zeile:
    - „Noch kein Link“
    - „Offen · noch nicht geöffnet · gültig bis {Datum}“ (bei `chapter === null`)
    - „Offen · Kapitel {n} von 4 · gültig bis {Datum}“
    - „Abgeschlossen am {Datum}“
    - „Abgelaufen“
    - „Widerrufen“
  - Buttons: [Link erzeugen] bzw. [Neuen Link erzeugen] und, falls offen, [Link widerrufen].
  - Nach dem Erzeugen erscheint die URL einmalig in einem Readonly-Feld mit [Kopieren] und dem Hinweis „Nur jetzt sichtbar. Schick ihn direkt an den Salon.“
  - Beim Erzeugen über einen offenen Link vorher `confirm("Der alte Link wird ungültig. Weiter?")`.
- [ ] **Step 5: Verifikation.**
  - Im Browser als Plattform-Admin auf `/admin/:id`: Link erzeugen. Die URL erscheint und der Status ist „Offen · noch nicht geöffnet“.
  - Ein zweiter Link widerruft den ersten: In der DB hat der erste Eintrag `revoked_at`.
  - Widerrufen zeigt den Status „Widerrufen“.
- [ ] **Step 6: Commit** `feat(setup): setup_links-Tabelle und Admin-Karte` – `git add server/schema.ts server/schema.sql server/schema.lite.sql server/db.ts server/routes.ts client/src/api.ts client/src/Admin.tsx`

---

### Task 3: Öffentliche Setup-Endpunkte und Middleware

**Files:**
- Modify: `server/routes.ts` (Middleware `api.use("/app/*"` ~395; neue `/public/setup/*`-Routen in der Nähe der Storno-Routen ~2165), `server/auth.ts` (`Actor.setup?: { linkId: string }`)
- Create (Scratchpad, nicht im Repo): Smoke-Skript `setup-smoke.mjs`

**Interfaces:**
- Consumes: Task 1 komplett, `setupLinks` (Task 2)
- Produces:
  - `setupHit(token: string): Promise<{ link: row; tenant: row; state: ReturnType<typeof setupState> }>`
  - `GET /api/public/setup/:token`:
    - Bei `open`: `200 { tenant: { name, slug, logoUrl, brand, address, phone, contactEmail, website }, adminName: string, hours: {weekday,startHm,endHm}[], progress: SetupProgress, bookUrl }`
    - sonst `410 { error: "Link ungültig", state }`
    - setzt `last_seen_at`
  - `PUT /api/public/setup/:token/progress`:
    - Body `{ progress: SetupProgress }`, max. 64 KB
    - Schreibt nur die Spalte `progress`. Ein mitgeschicktes Feld `created` wird verworfen. Antwort `{ ok: true }`.
  - `POST /api/public/setup/:token/finish` → `{ loginUrl: origin + "/login", bookUrl }`. Setzt `finished_at`.
  - `GET /public/setup/:token` liefert zusätzlich `created: Created` aus der Spalte.
  - `type SetupProgress = { chapter: 1|2|3|4|5; node: string; answers: Record<string, unknown>; done: number[] }` (gleich in `client/src/api.ts` exportieren)
  - Middleware `/app/*`:
    1. Header `x-setup-token` vorhanden → `setupHit`. Bei Zustand ≠ `open`: 410.
    2. `setupGate(method, path ohne "/api")`; bei `!ok`: 403 `{ error: "Im Einrichtungs-Chat nicht erlaubt." }`.
    3. Bei `guardDelete`: erlaubt nur, wenn `id ∈ link.created[kind]`. Bei `kind === "services"` zusätzlich, wenn der Datensatz `isPlaceholder` erfüllt. Sonst 403.
    4. Actor setzen: `{ id: tenant_admin des Salons mit dem ältesten users.created_at (memberships hat kein created_at), email, name, role: "tenant_admin", tenantId, tenantName, setup: { linkId } }`. Gibt es keinen tenant_admin: 409 `{ error: "Salon hat noch keinen Zugang." }`.
    5. `await next()`. Danach, wenn `gate.track` gesetzt und `c.res.ok`: Die ID aus `await c.res.clone().json()` lesen (ohne `clone()` ist der Body für den Client verbraucht).
       - Schlüssel: `staff.id` (routes.ts:938), `service.id` (:1034), `category.id` (:1136); alle drei antworten mit 201.
       - Anhängen atomar per SQL, nicht Lesen-dann-Schreiben in JS: `UPDATE setup_links SET created = jsonb_set(created, '{<kind>}', (created->'<kind>') || to_jsonb($id::text)) WHERE id = $linkId AND NOT (created->'<kind>') ? $id`. `<kind>` kommt nur aus dem `Gate`-Typ, nie aus der Anfrage.
       - `recordCreated` bleibt die geprüfte Referenzlogik.
    6. Ohne Header: unverändertes bisheriges Verhalten.
  - Alle `/public/setup/*`-Antworten und Setup-Requests auf `/app/*` setzen `X-Robots-Tag: noindex` und `Referrer-Policy: no-referrer`.

- [ ] **Step 1: Smoke-Skript im Scratchpad schreiben.** Node `fetch` gegen `http://localhost:<api-port>`. Vorbedingungen:
  - ein Testsalon mit Admin-Zugang (über `/admin/neu` oder seed)
  - ein Link aus Task 2
  - das Platform-Admin-Cookie aus einem Login-Request

  Prüfungen, jede mit `assert` und klarer Meldung:
  - `GET /public/setup/<tok>` → 200, `tenant.slug` gesetzt
  - `GET /app/bootstrap` mit Header → 200, ohne `set-cookie` in der Antwort
  - `GET /app/bookings` mit Header → 403
  - `GET /app/bootstrap` mit Header **und** Platform-Admin-Cookie → 200 und Salon-Daten (Token gewinnt)
  - `POST /app/staff {name:"Smoke",color:"#1b5561"}` → 201; `DELETE` dieser ID → 200
  - `DELETE` auf eine vorher existierende Mitarbeiter-ID → 403
  - `PUT /public/setup/<tok>/progress` mit `created: {staff:["fake"]}` → danach zeigt `GET` in `created.staff` kein `"fake"`, aber weiterhin die echte ID aus dem Staff-POST
  - zwei `POST /app/staff` direkt nacheinander, dann `PUT progress` → `created.staff` enthält beide IDs
  - 40 aufeinanderfolgende `PUT progress` → nie 429
  - `POST …/finish` → 200; danach `GET /public/setup/<tok>` → 410 und `GET /app/bootstrap` mit Header → 410
  - abgelaufener Link (per SQL `expires_at` in die Vergangenheit) → 410
- [ ] **Step 2:** Skript laufen lassen → schlägt fehl (Routen fehlen).
- [ ] **Step 3:** Endpunkte und Middleware implementieren.
- [ ] **Step 4:** Skript laufen lassen → alle Prüfungen grün. Danach `npm run check:guard` und `npm run check:setup` → grün.
- [ ] **Step 5: Commit** `feat(setup): öffentliche Setup-Endpunkte und Token-Actor` – `git add server/routes.ts server/auth.ts`

---

### Task 4: Katalog-Felder und reine Chat-Logik `setupFlow.ts`

**Files:**
- Modify: `client/src/catalog.ts`
- Create: `client/src/setupFlow.ts`, `client/src/setupFlow.check.ts`
- Modify: `package.json` (`check:setup` um `&& tsx client/src/setupFlow.check.ts` ergänzen)

**Interfaces:**
- Produces:
  - `Tpl` bekommt `area: Area[]` und `extra?: true`.
  - `type Area = "Damen" | "Herren" | "Kinder" | "Farbe & Strähnen" | "Dauerwelle" | "Hochzeit & Anlass" | "Pflege & Bart"`
  - `export const AREAS: Area[]` in dieser Reihenfolge
  - Zuordnung je Katalogeintrag per Hand nach Namen. Mehrfach ist erlaubt, z. B. „Waschen & Föhnen“ gehört zu Damen.
  - `extra: true` genau für: Haarkur, Intensivpflege, Kopfhautbehandlung klein/mittel/groß, Bart schneiden/trimmen, Bart trimmen plus Konturen, Augenbrauen zupfen, Augenbrauen färben, Wimpern färben. Die exakten Namen stehen im Katalog; jeder Name muss existieren, das prüft der Check.
  - In `setupFlow.ts`:
    - `suggest(areas: Area[], existingNames: string[]): Tpl[]` liefert Katalogeinträge der Bereiche ohne Extras. Bestehende Namen werden case-insensitiv ausgeblendet.
    - `extrasFor(areas: Area[], existingNames: string[]): Tpl[]`
    - `greetName(adminName: string, salonName: string): string`: leer, wenn beide nach `trim().toLowerCase()` gleich sind
    - `planStaff(names: string[], existing: { name: string }[]): string[]` entfernt Leere, Duplikate und schon Vorhandenes (case-insensitiv, getrimmt)
    - `planCross(extras: string[], mains: string[], cross: Record<string, string[]>): Record<string, string[]>` liefert neue `crossIds` je Hauptleistung. Es werden nur Extras ergänzt, bis die Hauptleistung **und** das Extra je höchstens 3 Partner haben; vorhandene bleiben erhalten.
    - `staffColor(i: number): string` = `STAFF_COLORS[i % STAFF_COLORS.length]`. `STAFF_COLORS` wird nach `setupFlow.ts` verschoben oder dort dupliziert, weil `ui.tsx` JSX enthält und der Check ohne DOM läuft. Duplizieren mit Kommentar ist okay.
    - `hoursFrom(days: number[], start: string, end: string, lunch?: { start: string; end: string }): {weekday,startHm,endHm}[]` liefert mit Mittagspause 2 Bereiche pro Tag.
    - `isSplit(hours): boolean` ist true, wenn irgendein Tag 2 Bereiche hat.
    - `nudge(min: number, delta: 5 | -5): number` begrenzt auf 5–480.

- [ ] **Step 1: Check schreiben**

```ts
for (const n of EXTRA_NAMES) assert(CATALOG.some((t) => t.name === n && t.extra), `extra ${n}`);
assert(CATALOG.every((t) => t.area.length > 0), "jede Vorlage hat einen Bereich");
assert(suggest(["Herren"], []).every((t) => !t.extra && t.area.includes("Herren")), "suggest Herren");
assert(!suggest(["Damen"], ["pony schneiden"]).some((t) => t.name === "Pony schneiden"), "bestehende ausgeblendet");
assert(greetName("Silvia", "silvia ") === "" && greetName("Silvia", "Haarwerk") === "Silvia", "greet");
assert(planStaff(["Ana", " ana", "", "Ben"], [{ name: "Ben" }]).join() === "Ana", "planStaff");
const full = { m1: ["a", "b", "c"], m2: [], x: [] };
const out = planCross(["x"], ["m1", "m2"], full);
assert(!out.m1 && out.m2?.join() === "x", "Limit 3 respektiert");
const busyExtra = { m1: [], x: ["p", "q", "r"] };
assert(Object.keys(planCross(["x"], ["m1"], busyExtra)).length === 0, "Extra voll");
assert(hoursFrom([1, 2], "09:00", "18:00", { start: "12:00", end: "13:00" }).length === 4, "Mittagspause");
assert(isSplit([{ weekday: 1, startHm: "09:00", endHm: "12:00" }, { weekday: 1, startHm: "13:00", endHm: "18:00" }]), "split");
assert(nudge(5, -5) === 5 && nudge(480, 5) === 480, "nudge Grenzen");
```

  `EXTRA_NAMES` steht als Liste der echten Katalognamen im Check.
- [ ] **Step 2:** `npm run check:setup` → schlägt fehl.
- [ ] **Step 3:** Katalogfelder und `setupFlow.ts` implementieren.
- [ ] **Step 4:** `npm run check:setup` → `setup.check ok` und `setupFlow.check ok`. `npx tsc --noEmit -p .` zeigt keine **neuen** Fehler; die Baseline sind 14 bestehende.
- [ ] **Step 5: Commit** `feat(setup): Katalog-Bereiche und Chat-Hilfslogik` – `git add client/src/catalog.ts client/src/setupFlow.ts client/src/setupFlow.check.ts package.json`

---

### Task 5: Kalli-Avatar

**Files:**
- Modify: `package.json` (`npm i open-bot-avatar`)
- Create: `client/src/kalli.json` (Inhalt = `calendar.json` aus dem Repo-Root), `client/src/BotAvatar.tsx`

**Interfaces:**
- Produces: `export default function BotAvatar(props: { state: AvatarState; color: string; size: number; mood?: "happy" }): JSX.Element` mit `type AvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done"`
  - Intern `mountAvatar` aus `open-bot-avatar/dom` mit der Form via `validateAvatar(kalli)` und flachem Material. Aufruf einmal in `useEffect`, Änderungen an `state`/`color`/`mood` gehen über die Update-API der Bibliothek, beim Unmount wird aufgeräumt.
  - Vor dem Schreiben die Bibliotheks-API im README bzw. in `node_modules/open-bot-avatar` nachlesen.
  - Wrapper-Element `aria-hidden="true"`.
  - Bei `prefers-reduced-motion` keine Animation, sofern die Bibliothek das nicht selbst tut.
  - Wird in Setup.tsx per `React.lazy` geladen. Fallback ist ein Kreis in `color`.

- [ ] **Step 1:** Paket installieren, `kalli.json` anlegen.
- [ ] **Step 2:** `BotAvatar.tsx` schreiben.
- [ ] **Step 3: Verifikation.** Temporär unter `/einrichtung/demo` (wird in Task 6 ersetzt) alle sechs Zustände nebeneinander rendern. Per playwright-cli Screenshot: Kalli ist sichtbar, hat die Kalenderform und eine andere Farbe bei `color="#be185d"`. Die Demo danach entfernen.
- [ ] **Step 4:** `npm run build` ist grün. Das Avatar-Paket liegt in einem eigenen Chunk, nicht im Haupt-Bundle; das zeigt die Vite-Ausgabe.
- [ ] **Step 5: Commit** `feat(setup): Kalli-Avatar` – `git add package.json package-lock.json client/src/kalli.json client/src/BotAvatar.tsx`

---

### Task 6: Chat-Gerüst `Setup.tsx`, API-Client, Route

**Files:**
- Modify: `client/src/api.ts`, `client/src/App.tsx` (Route vor dem `*`-Fallback, außerhalb der Shell, lazy)
- Create: `client/src/Setup.tsx`, `client/src/setup.css`, `client/src/setupScript.ts` (zunächst nur Gerüst-Typen plus Begrüßungsknoten)

**Interfaces:**
- Consumes: Endpunkte aus Task 3, `BotAvatar` (Task 5)
- Produces:
  - `api.ts`: `setupApi(token: string)` liefert `{ info(): Promise<SetupInfo>; progress(p: SetupProgress): Promise<void>; finish(): Promise<{loginUrl,bookUrl}>; app<T>(method, path, body?): Promise<T> }`.
    - `app` ruft `/api/app${path}` mit Header `X-Setup-Token` und `credentials: "omit"` auf. `FormData` (Logo) wird wie in `req()` behandelt.
    - Ein 410 wirft einen Fehler mit `gone: true`.
  - `setupScript.ts`:

```ts
export type Ask =
  | { kind: "choice"; options: { label: string; value: string }[] }
  | { kind: "multi"; options: { label: string; value: string }[]; min?: number }
  | { kind: "text"; placeholder: string; prefill?: (c: Ctx) => string; required?: boolean }
  | { kind: "card"; card: CardId };          // Formular-Karte im Chat
export type CardId = "contact" | "hours" | "privacyPreview" | "names" | "staffHours" | "services" | "prices" | "who" | "logo" | "color" | "summary" | "existingTeam" | "existingServices";
export type Ctx = { info: SetupInfo; boot: Bootstrap; answers: Record<string, unknown>; app: ReturnType<typeof setupApi>["app"] };
export type Node = {
  id: string;
  chapter: 1 | 2 | 3 | 4 | 5;               // 5 = Abschluss
  say: (c: Ctx) => string[];                // eine oder mehrere Bot-Blasen
  ask?: Ask;
  skip?: (c: Ctx) => boolean;
  save?: (c: Ctx, value: unknown) => Promise<void>;   // schreibt sofort in die App
  next: (c: Ctx, value: unknown) => string; // id des Folgeknotens
  echo?: (value: unknown, c: Ctx) => string; // Text der Nutzer-Blase
};
export const NODES: Record<string, Node>;
export const START = "hello";
export const CHAPTER_START: Record<1 | 2 | 3 | 4, string>;
export const CHAPTER_NODES: Record<1 | 2 | 3 | 4, string[]>; // für „Etwas ändern“
```

  - `Setup.tsx`, eine Laufzeit-Schleife:
    1. Knoten holen und bei `skip` weiterspringen.
    2. Tipp-Indikator zeigen (Avatar `thinking`, 400–700 ms, Zufall).
    3. `say` als Blasen ausgeben.
    4. Avatar `waiting`, Eingabe rendern.
    5. Beim Absenden: Nutzer-Blase (`echo`), Avatar `working`, `save`, dann kurz „Gespeichert ✓“.
    6. `progress` speichern (`node`, `answers`, `chapter`, `done`) und weiter mit `next`.
  - Fehler in `save` setzen den Avatar auf `blocked` und zeigen die Blase „Das hat nicht geklappt.“ mit [Nochmal]. `gone` zeigt die Endkarte „Dieser Link ist nicht mehr gültig. Melde dich bei uns, dann schicken wir dir einen neuen.“
  - Während `working` ist die Eingabe deaktiviert.
  - Layout:
    - Kopfzeile mit großem Avatar (56 px), Salonname und 4 Kapitel-Punkten; der aktive Punkt ist hervorgehoben, erledigte sind gefüllt.
    - Log mit `role="log" aria-live="polite"`.
    - Bot-Blasen links mit 24-px-Avatar, Nutzer-Blasen rechts.
    - Die Eingabeleiste ist sticky unten. Der Fokus springt nach jeder Bot-Runde auf das erste Eingabeelement.
    - Chips sind `button` mit `aria-pressed`.
    - Nach neuen Blasen wird zum Ende gescrollt (`scrollIntoView({block:"end"})`, bei reduced motion ohne `smooth`).
  - Laden: `GET info` und `app("GET","/bootstrap")` parallel. Ein 410 zeigt die Endkarte.
  - Resume: Ist `progress.node` gesetzt und ≠ `START`, erscheint zuerst eine Karte „Willkommen zurück! Du warst bei {Kapitelname}.“ mit [Weitermachen] und [Von vorn anschauen]. „Von vorn“ startet bei `START`; bereits Gespeichertes erscheint als Vorbelegung, nichts wird gelöscht.
  - Meta: `<meta name="robots" content="noindex">`, `<meta name="referrer" content="no-referrer">`, `document.title = "Einrichtung – {Salon}"`.

- [ ] **Step 1:** API-Client, Route, Typen und Laufzeit mit nur dem Knoten `hello` bauen:
  - Text: „Hallo{ name? ` ${name}` : ''}! Ich bin Kalli. Ich helfe dir, {Salon} in etwa 10 Minuten startklar zu machen. Alles wird sofort gespeichert – du kannst jederzeit aufhören und später weitermachen.“
  - Auswahl: [Los geht's]
  - Danach der Abschluss-Platzhalter.
- [ ] **Step 2: Verifikation mit playwright-cli** auf 390×844 und 1280×800, Link aus Task 2:
  - Die Begrüßung erscheint nach dem Tipp-Indikator.
  - Die Eingabeleiste ist unten sichtbar.
  - Kein horizontaler Scroll (`document.documentElement.scrollWidth <= innerWidth`).
  - Ein ungültiger Token zeigt die Endkarte.
  - Im Network-Log hat kein Request ein Cookie gesetzt.
  - Screenshots ablegen unter `docs/superpowers/plans/assets/2026-12-08-einrichtung/`.
- [ ] **Step 3: Commit** `feat(setup): Chat-Gerüst und Route /einrichtung/:token` – `git add client/src/api.ts client/src/App.tsx client/src/Setup.tsx client/src/setup.css client/src/setupScript.ts docs/superpowers/plans/assets/2026-12-08-einrichtung`

---

### Task 7: Skript-Kapitel 1–4, Abschluss, Bestand, „Etwas ändern“

Die Inhalte jedes Knotens stehen in der Spec, Abschnitte Kapitel 1–4, Abschluss, 4.3a und 4.4. Hier stehen nur die Entscheidungen, die die Spec offen lässt, und die Prüfungen. Ein Knoten mit `save` speichert genau einmal pro Antwort.

**Files:**
- Modify: `client/src/setupScript.ts`, `client/src/Setup.tsx` (Karten-Komponenten), `client/src/setup.css`

**Interfaces:**
- Consumes: `setupFlow.ts` (Task 4), `GuestPrivacy` aus `client/src/privacy.tsx:124` für „Vorlage ansehen“, Endpunkt-Formate aus routes.ts:
  - `POST /staff {name,color}` → `{staff}`
  - `PUT /staff/:id/hours {hours}` und `PUT /hours {hours}`
  - `POST /categories {name}` → 409 bei Duplikat; dann die ID aus `boot.categories` nach Name nehmen
  - `POST /services {name,durationMin,bufferMin,applyMin,processMin,staffIds,categoryId,priceCents,priceMaxCents,priceFrom}`. `categoryId` ist **Pflicht**.
  - `PATCH /services/:id {crossIds}`
  - `PUT /privacy {mode:"template"}` bzw. `{mode:"custom",text}`
  - `PUT /mail-sign`, `PUT /contact`, `PUT /brand`, `POST /logo` (FormData)

  Vor dem Bauen die Felder von `/mail-sign`, `/contact` und `/brand` in routes.ts nachlesen.
- Produces: vollständige `NODES`, `CHAPTER_START` und `CHAPTER_NODES`

**Entscheidungen, die die Spec offen ließ:**
- Bereichsreihenfolge = `AREAS` aus Task 4.
- Nach jedem Kapitel kommt der Knoten `sum{n}` mit der Karte `summary` (Stichpunkte aus `answers`) und den Optionen [Weiter] [Etwas ändern].
  - „Etwas ändern“ zeigt die Fragen von `CHAPTER_NODES[n]` als Liste. Ein Klick springt in diesen Knoten mit Vorbelegung aus `answers` bzw. `boot`. Danach geht es zurück zu `sum{n}`.
- Leistungen werden erst nach Kapitel 2 angelegt, weil `staffIds` die IDs aus Kapitel 2 braucht.
  - Bei „Machen alle alles?“ = Ja gehen alle IDs in `staffIds`.
  - Sonst die Auswahl je Bereich. Eine Leistung in mehreren gewählten Bereichen wird nur einmal angelegt, unter dem ersten Bereich in `AREAS`-Reihenfolge; ihre Mitarbeiter sind die Vereinigung.
- Platzhalter: Nach dem ersten erfolgreichen `POST /services` werden alle Dienste aus `boot.services` gelöscht, für die `isPlaceholder`-Logik gilt (clientseitig nachgebaut). Ein 409 (offene Termine) wird still ignoriert.
- Bestandserkennung (Resume-Abgleich, Spec 4.3/4.3a):
  - `boot.staff.length > 0` und nicht nur in `progress.created` → statt 2.1 kommt die Karte `existingTeam`.
  - `boot.services` ohne Platzhalter > 0 → vor 3.1 kommt die Karte `existingServices`.
  - Hat Kapitel 1 schon Werte (Kontakt mit Adresse und E-Mail, `hours.length > 0`), zeigt jeder Knoten 1.x den Bestand als Vorschlag mit [Passt] [Ändern].
- Kapitel 4 ist optional: Der Einstieg fragt „Magst du noch Logo und Farbe festlegen?“ [Ja] [Später]. „Später“ springt zum Abschluss.
- Abschluss:
  - `finish()` wird erst nach dem Klick auf [Fertig] aufgerufen, nicht schon beim Erreichen des Knotens.
  - Danach Avatar `done` mit `mood="happy"` und der Text „Glückwunsch! {Salon} ist startklar. 🎉“.
  - Darunter: Zusammenfassung, Link „So sehen deine Kunden das“ → `bookUrl` (neuer Tab), Button [Zum Login] → `loginUrl`, Satz „Deine Zugangsdaten bekommst du von uns.“
- Markenfarbe: Nach dem Speichern bekommt der Avatar sofort die neue Farbe.

- [ ] **Step 1:** Kapitel 1 bauen (1.1–1.4 + `sum1`).
- [ ] **Step 2: Verifikation Kapitel 1** (playwright-cli, 390 px, frischer Testsalon):
  - Kontakt ohne E-Mail → der Knoten lässt nicht weiter.
  - Öffnungszeiten „Anders“ mit Mo–Fr 09–18 und Mittagspause 12–13 → `GET /app/bootstrap` (Header) liefert 10 Einträge.
  - Datenschutz „Vorlage ansehen“ → der Vorlagentext ist sichtbar.
  - Seite neu laden → Resume-Karte mit „Kapitel 1“.
- [ ] **Step 3:** Kapitel 2 bauen (2.1–2.3a + `existingTeam` + `sum2`).
- [ ] **Step 4: Verifikation Kapitel 2:**
  - „Nur ich“ legt genau 1 Mitarbeiter ohne `staff_hours` an. Ein Doppelklick auf Weiter legt keinen zweiten an.
  - Bei „Mehrere“ mit Ana, Ben und „Nicht alle zu Öffnungszeiten“, Ben nur Di–Do, hat nur Ben Schichten.
  - Bei Salonname = Adminname ist das Namensfeld leer und die Begrüßung „Hallo!“.
- [ ] **Step 5:** Kapitel 3 bauen (3.1–3.5b + `existingServices` + `sum3`).
- [ ] **Step 6: Verifikation Kapitel 3:**
  - Bereiche Damen und Herren werden zu 2 Kategorien; eine schon vorhandene Kategorie ist kein Fehler.
  - Ein Preis „ab 25“ wird zu `priceFrom: true, priceCents: 2500`.
  - Der Platzhalter „Termin“ ist danach weg.
  - Zusammen buchbar: Haarkur zu 2 Hauptleistungen, eine davon hat schon 3 Partner. Ergebnis: nur die freie Leistung ist verknüpft und es gibt keine Fehlermeldung.
- [ ] **Step 7:** Kapitel 4 und Abschluss bauen.
- [ ] **Step 8: Verifikation Kapitel 4 + Abschluss:**
  - Farbe wählen → `brand` ist gespeichert und Kalli umgefärbt.
  - Logo-Upload (PNG) funktioniert.
  - Nach [Fertig] führt erneutes Laden zur Endkarte „nicht mehr gültig“.
  - Die Admin-Karte zeigt „Abgeschlossen“.
  - `/b/{slug}` zeigt die angelegten Leistungen.
- [ ] **Step 9: Commit** `feat(setup): Chat-Skript Kapitel 1–4 und Abschluss` – `git add client/src/setupScript.ts client/src/Setup.tsx client/src/setup.css`

---

### Task 8: Gesamt-Durchlauf und Abschlussprüfung

**Files:** keine neuen. Screenshots unter `docs/superpowers/plans/assets/2026-12-08-einrichtung/`.

- [ ] **Step 1:** Alle Pfade mit playwright-cli auf 390×844 und 1280×800:
  1. Neuer Salon, kürzester Weg: Vorschläge annehmen, „Nur ich“, ein Bereich, Kapitel 4 „Später“.
  2. Langer Weg: „Anders“, Mittagspause, mehrere Personen mit eigenen Zeiten, 3 Bereiche, eigene Leistung, Zusammen buchbar, Logo und Farbe.
  3. Abbruch in Kapitel 3, neu laden, Resume → weiter ohne doppelte Datensätze.
  4. „Etwas ändern“ in Kapitel 1 und 3.
  5. Bestehender Salon (z. B. Silvia aus der lokalen DB, falls vorhanden; sonst ein Salon mit Seed-Daten): Bestandskarten erscheinen, nichts Bestehendes wird verändert. Dazu `boot` vorher und nachher vergleichen, IDs und Felder der Altdaten müssen identisch sein.
  6. Zweiter Link nach Abschluss → Bestätigungsrunde.
  7. Widerrufener Link mitten im Chat → beim nächsten Speichern erscheint die Endkarte.
- [ ] **Step 2:** Das IP-Limit (30 GETs je 15 Min., im Speicher) kann bei vielen Testläufen greifen. Dann den API-Dev-Server zwischen den Viewport-Runden neu starten (nur einen!); den Limit-Wert dafür nicht erhöhen. In jedem Pfad prüfen: kein horizontaler Scroll, Eingabeleiste sichtbar, Tap-Ziele ≥ 44 px (`getBoundingClientRect` der Chips), Konsole ohne Fehler.
- [ ] **Step 3:** Als Salon-Admin in `/app` einloggen: Kalender, Mitarbeiter, Leistungen und Zeiten zeigen die Chat-Daten. Die Tour startet nicht automatisch.
- [ ] **Step 4:** `npm run check:setup`, `npm run check:guard` und `npm run build` sind grün; `tsc` zeigt keine neuen Fehler gegenüber der Baseline 14.
- [ ] **Step 5: Commit** `test(setup): Durchlauf-Screenshots Einrichtungs-Chat` – `git add docs/superpowers/plans/assets/2026-12-08-einrichtung`
