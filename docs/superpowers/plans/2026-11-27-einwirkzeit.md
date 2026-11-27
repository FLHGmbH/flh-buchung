# Einwirkzeit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eine Leistung kann Auftragen, Einwirken und Auswaschen haben. Der Gast bleibt die ganze Zeit, der Friseur ist nur in den Arbeitsstücken und der Nachbearbeitung belegt.

**Architecture:** `applyMin` und `processMin` liegen auf der Leistung und werden beim Buchen auf den Termin kopiert. `busySpans` schneidet daraus die belegten Intervalle. Freie Zeiten, die Terminprüfung und der Kalender lesen nur diese Intervalle. Der GiST-Ausschluss über die ganze Gastspanne fällt weg.

**Tech Stack:** TypeScript, Hono, Drizzle, Postgres und PGlite, React 19, Vite. Tests sind `npx tsx server/slots.check.ts` und der Selbstcheck in `client/src/Calendar.tsx`.

**Spec:** `docs/superpowers/specs/2026-11-27-einwirkzeit-design.md`

## Global Constraints

- Einwirkzeit ist genau ein freies Stück zwischen zwei Arbeitsstücken.
- Jedes der drei Stücke mindestens 5 Minuten, Summe höchstens 480. Nachbearbeitung bleibt 0–120 und hängt hinten dran.
- `applyMin = 0` und `processMin = 0` heißt: ein Block, Verhalten wie heute.
- Der Gast, die Mail und Google sehen einen Termin von `startsAt` bis `endsAt`.
- Eine Zusatzleistung derselben Buchung beginnt nach `endsAt` plus Nachbearbeitung, nicht in der Lücke.
- Deutsche Beschriftung: Auftragen, Einwirken, Auswaschen, „Mit Einwirkzeit“.
- Keine neue Abhängigkeit. Kein zweiter Termin in der Datenbank.

## Review Focus

- Ein Schnitt, der nur in der Lücke liegt, muss frei sein. Test in Task 1.
- Ein Schnitt, der ins Auftragen oder Auswaschen ragt, muss belegt sein. Test in Task 1.
- Die Nachbearbeitung nach dem Auswaschen muss belegt bleiben. Test in Task 1.
- `applyMin + processMin >= durationMin` muss beim Speichern der Leistung abgelehnt werden. Test in Task 2.
- Eine spätere Änderung der Leistung darf die kopierten Zahlen am bestehenden Termin nicht ändern. Task 3 schreibt die Kopie nur beim Insert und beim Wechsel der Leistung.

---

### Task 1: Belegte Stücke

**Files:**
- Modify: `server/slots.ts`
- Test: `server/slots.check.ts`

**Interfaces:**
- Consumes: nichts
- Produces: `busySpans(start: Date, end: Date, applyMin: number, processMin: number, bufferMin: number): { start: Date; end: Date }[]`. Ohne Lücke ein Intervall `[start, end + buffer]`. Mit Lücke `[start, start + applyMin]` und `[start + applyMin + processMin, end + buffer]`. `spansHit(own: { start: Date; end: Date }[], busy: { start: Date; end: Date }[]): boolean`, wahr sobald sich zwei Intervalle schneiden. Berühren am Ende zählt nicht.

- [ ] **Step 1: Failing test**

In `server/slots.check.ts` nach den bestehenden `staffTaken`-Asserts:

```ts
const dyeStart = monday.set({ hour: 9 }).toJSDate();
const dyeEnd = monday.set({ hour: 10, minute: 30 }).toJSDate();
const spans = busySpans(dyeStart, dyeEnd, 20, 30, 10);
assert(spans.length === 2, "process splits the block");
assert(spans[0].end.getTime() - spans[0].start.getTime() === 20 * 60_000, "apply is 20");
assert(spans[1].start.getTime() - dyeStart.getTime() === 50 * 60_000, "finish starts at 50");
assert(spans[1].end.getTime() - dyeEnd.getTime() === 10 * 60_000, "buffer hangs off the finish");
const gap = [{ start: monday.set({ hour: 9, minute: 20 }).toJSDate(), end: monday.set({ hour: 9, minute: 50 }).toJSDate() }];
assert(!spansHit(gap, spans), "gap is free");
assert(spansHit([{ start: dyeStart, end: monday.set({ hour: 9, minute: 10 }).toJSDate() }], spans), "apply is taken");
assert(busySpans(dyeStart, dyeEnd, 0, 0, 10).length === 1, "no process stays one block");
```

- [ ] **Step 2: Run**

Run: `npx tsx server/slots.check.ts`  
Expected: FAIL, `busySpans` ist nicht definiert.

- [ ] **Step 3: Implement**

`busySpans` und `spansHit` in `server/slots.ts` mit den Signaturen oben. `processMin <= 0` oder `applyMin <= 0` liefert den einen Block.

- [ ] **Step 4: Run**

Run: `npx tsx server/slots.check.ts`  
Expected: `slots.check ok`

### Task 2: Leistung speichern

**Files:**
- Modify: `server/schema.ts` (`services`, `bookings`: `applyMin` integer default 0, `processMin` integer default 0)
- Modify: `server/schema.sql`, `server/schema.lite.sql` (dieselben Spalten)
- Modify: `server/db.ts` (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, und `bookings_no_overlap` nicht mehr anlegen; `DROP CONSTRAINT IF EXISTS bookings_no_overlap`)
- Modify: `server/guard.ts`
- Modify: `server/routes.ts` (Anlegen und Ändern der Leistung)
- Test: `server/guard.check.ts` falls die Datei `serviceMins` schon prüft, sonst die Asserts in `server/slots.check.ts`

**Interfaces:**
- Consumes: nichts aus Task 1
- Produces: `serviceMins(durationMin, bufferMin, applyMin?, processMin?)` liefert `{ durationMin, bufferMin, applyMin, processMin }` oder `null`. Ohne Einwirkzeit sind die zwei neuen Zahlen 0. Mit Einwirkzeit müssen alle drei Stücke ganze Zahlen ≥ 5 sein und die Summe `durationMin` ergeben.

- [ ] **Step 1: Failing test**

```ts
assert(serviceMins(90, 0, 20, 30)?.processMin === 30, "process stored");
assert(serviceMins(90, 0, 20, 70) == null, "finish would be 0");
assert(serviceMins(90, 0, 0, 0)?.applyMin === 0, "off stays one block");
```

- [ ] **Step 2: Run, expect FAIL**

- [ ] **Step 3: Spalten und `serviceMins`**

Die Routen zum Anlegen und Ändern einer Leistung schreiben `applyMin` und `processMin` mit. Bestehende Aufrufe ohne die zwei Argumente bleiben gültig.

- [ ] **Step 4: Run, expect PASS**

### Task 3: Termine prüfen

**Files:**
- Modify: `server/routes.ts` (`busyFor`, `denyIfTaken`, Insert der Buchung, öffentliche Buchung)
- Modify: `server/slots.ts` (`freeSlots`, `planChain`, soweit sie Belegung nur als einen Block lesen)

**Interfaces:**
- Consumes: `busySpans`, `spansHit`, `serviceMins`
- Produces: `busyFor` hängt pro Termin die `busySpans` an, nicht mehr ein Intervall von `startsAt` bis `endsAt + Puffer`. Insert kopiert `applyMin` und `processMin` von der Leistung. `freeSlots` lehnt einen Start ab, wenn ein belegtes Stück des neuen Termins ein belegtes Stück schneidet. `planChain` beginnt die nächste Leistung nach dem vollen Ende plus Puffer.

- [ ] **Step 1: Failing test in `server/slots.check.ts`**

Ein Fenster 09:00–12:00, Anna hat einen Farbtermin 09:00–10:30 mit `applyMin` 20 und `processMin` 30. `freeSlots` für 30 Minuten enthält 09:20 und nicht 09:00 und nicht 09:50.

Dafür braucht `freeSlots` die Belegung als Intervalle, nicht als einen Block pro Termin. Die bestehende `busy`-Form darf mehrere Einträge derselben `staffId` haben. Der Test baut diese zwei Einträge mit `busySpans`.

- [ ] **Step 2: Run, expect FAIL** (09:20 fehlt oder 09:00 ist noch frei)

- [ ] **Step 3: Implement**

`denyIfTaken` prüft die Spans des neuen Termins gegen `busyFor`. Der Insert schreibt die Kopie. Ein Patch, der die Leistung wechselt, kopiert neu. Ein Patch, der nur die Zeit schiebt, lässt die Kopie stehen.

- [ ] **Step 4: Run `npx tsx server/slots.check.ts`, expect `slots.check ok`**

### Task 4: Anlegen im Formular

**Files:**
- Modify: `client/src/api.ts` (`Service` und die Buchung um `applyMin` und `processMin`, beide Zahl, Default 0)
- Modify: `client/src/Manage.tsx` (Leistungsformular, neben Dauer und Nachbearbeitung)

**Interfaces:**
- Consumes: die API schreibt die vier Zahlen
- Produces: Schalter „Mit Einwirkzeit“. An: drei Zahlenfelder, Dauer ist die Summe und nicht tippbar, Satz „20 Min. arbeiten, 30 Min. frei, 40 Min. arbeiten.“ Aus: ein Dauerfeld wie heute, `applyMin` und `processMin` gehen als 0 raus. Speichern zeigt „Jedes Stück mindestens 5 Minuten.“ wenn ein Stück darunter liegt.

- [ ] **Step 1: Formular umbauen**

Kein eigener Test. Die Prüfung steckt in Task 2. Vor dem Request dieselbe Grenze im Formular, damit der Satz vor dem Server kommt.

- [ ] **Step 2: `npx tsx -e "import('./client/src/Manage.tsx').then(() => console.log('ok'))"`**

Expected: `ok`

### Task 5: Kalender

**Files:**
- Modify: `client/src/Calendar.tsx` (`lanes`, Block)
- Modify: `client/src/ui.tsx` (`staffBusy`)
- Modify: `client/src/styles.css` (Schraffur im Block, die Klasse `.shift-break` ist das Muster)

**Interfaces:**
- Consumes: Buchung hat `applyMin` und `processMin`
- Produces: `lanes` behandelt zwei Termine als überlappend nur, wenn sich ihre belegten Stücke schneiden. Der Block bleibt ein Knopf über die ganze Gastzeit. Liegt `processMin > 0`, liegt darin ein schraffiertes Band von `applyMin` bis `applyMin + processMin`, Beschriftung „Einwirken“ nur wenn die Höhe das hergibt. `staffBusy` nutzt dieselben Stücke wie `busySpans`.

- [ ] **Step 1: Failing Selbstcheck**

In `checkLanes`: ein Block 0–90 mit belegten Stücken 0–20 und 50–90 und ein Block 20–50 bekommen dieselbe `col`. Zwei Blöcke 0–60 ohne Lücke behalten verschiedene Spalten, der bestehende Check bleibt grün.

- [ ] **Step 2: `npx tsx -e "import('./client/src/Calendar.tsx')"` expect FAIL**

- [ ] **Step 3: Implement**

Die Spalte merkt sich die belegten Stücke, nicht ein einzelnes Ende. Der bestehende Check `lanes([{ start: 0, end: 60 }, { start: 0, end: 30 }])` bleibt, Termine ohne `blocks` gelten als ein Stück von `start` bis `end`.

- [ ] **Step 4: Import von `Calendar.tsx` und `Manage.tsx` läuft durch**

## Self-review

- Spec „eine Lücke“: Task 1 und 2.
- Anlegen: Task 4.
- Freie Zeiten und Prüfung: Task 3.
- Kalenderbild und dieselbe Spalte: Task 5.
- Kopie am Termin: Task 3.
- Zusatzleistung nicht in der Lücke: Task 3, `planChain`.
- GiST weg: Task 2.
