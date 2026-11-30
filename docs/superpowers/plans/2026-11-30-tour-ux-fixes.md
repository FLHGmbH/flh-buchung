# Rundgang UX & Unterstep-Fixes (Ansatz A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the tenant onboarding tour discoverable, eliminate modal/target collisions, repair broken sub-steps and state desyncs, and keep the guided flow clear for both brand-new and already-populated salons.

**Architecture:** All tour flow logic stays in `client/src/Tour.tsx` with pure exported/internal helpers checked by `checkTour()` at module load via `npx tsx`. Entry affordance lives in `client/src/Shell.tsx`, two targeted `data-tour` anchors are adjusted in `client/src/Manage.tsx`, Escape layering is split between `client/src/ui.tsx` (`Modal`) and `Tour.tsx`, and layout/button tweaks stay in `client/src/styles.css`.

**Tech Stack:** React 19, TypeScript, React Router v7, GSAP, plain CSS, `tsx` self-check, `playwright-cli` live verification.

## Global Constraints

- **Ponytail:** Minimum code, reuse existing helpers and CSS tokens, zero new dependencies, no unsolicited abstractions.
- **No git commit / push / deploy** unless FLH explicitly asks.
- **German copy only**, affirmative phrasing, no `window.confirm`.
- **Do not run local PGlite** (broken on this machine) and **do not leave test data** in the live database during browser checks.
- **Pre-existing `tsc --noEmit` errors in `Book.tsx`** are out of scope; verify modified modules with `npx tsx -e "import(...)"` and Playwright walkthroughs without saving.
- **Keep existing tour scope:** Dashboard starts the full tour (starting with Willkommen, then Unternehmen → Mitarbeiter → Leistungen → Kalender → Dashboard); every other page starts its page-scoped tour; Termine and Abwesenheit keep their single-step explanation.

## Review Focus

1. **Empty calendar week on `drag` step:** Clicking Weiter from `booking` to `drag` when no `[data-tour="chip"]` exists must update `shown` to `drag` and center the card with a fallback hint, never freezing on `booking`'s title/counter with `drag`'s buttons.
2. **Cancel (`Abbrechen`/`Schließen`) inside a modal on a populated salon:** Opening `+ Mitarbeiter`/`+ Kategorie`/`+ Leistung`/`+ Neuer Termin`, typing, and cancelling must return the spotlight ring to the `+` button instead of locking on the closed modal's coordinates forever.
3. **Wide modal (`Mitarbeiter-Einstellungen`) on 1440×900:** `place()` must dock the card outside the modal's form controls (bottom-right or top-right viewport corner) with zero overlap on the active target, never landing on top of the checkbox.
4. **Pressing `Escape` while a modal is open during the tour:** First `Escape` closes the topmost modal only; the tour remains active. Second `Escape` (no modal open) closes the tour.
5. **Revisiting a page via `Zurück` or manual sidebar click:** Clicking `Zurück` from `contact` to `intro` and then `Los geht's` again (or navigating away manually and stepping in the tour) must reliably navigate back to `step.path`.

---

### Task 1: Visible Tour Trigger in Sidebar (`Shell.tsx`, `styles.css`)

**Files:**
- Modify: `client/src/Shell.tsx:171-205`
- Modify: `client/src/styles.css:107-152`

**Interfaces:**
- Consumes: existing `setTour`, `setNav`, `api.bootstrap()`, `api.bookings()`, `useLocation()` in `Shell.tsx`.
- Produces: visible sidebar button `button.tour-launch` for tenant users (`kd === true`), plus `title` attribute on `.who-pic`.

- [ ] **Step 1: Add a shared `startTour` handler and visible sidebar button in `client/src/Shell.tsx`**

Inside `Shell`:
- Define `const startTour = () => { api.bootstrap(); api.bookings(); setNav(false); setTour((n) => n + 1); };`.
- Compute `const onDash = loc.pathname === "/app/dashboard";` (check if `loc` is already read via `useLocation()` in `Shell.tsx`; reuse it if present, otherwise call `useLocation()`).
- On `.who-pic`: keep clickable, wire `onClick={startTour}`, add `title={onDash ? "Kompletten Rundgang starten" : "Hilfe für diese Seite"}`.
- Between `.who` and `<NavLink className="legal-side" ...>` (only when `kd`), render:
  - `<button type="button" className="tour-launch" onClick={startTour} title={onDash ? "Kompletten Rundgang starten" : "Hilfe für diese Seite"}>`
  - Small 16×16 circle-question SVG (`aria-hidden="true"`) + text `"Rundgang"`.

- [ ] **Step 2: Style `.tour-launch` in `client/src/styles.css`**

Match `.sidebar a` / `.sidebar .ghost` visual weight without adding a border divider:
- `display: flex; align-items: center; gap: 0.65rem; margin: 0 0.75rem 0.25rem; padding: 0.55rem 0.75rem; border: 0; border-radius: 0.5rem; background: rgba(255, 255, 255, 0.08); color: #e2e8f0; font: inherit; font-size: 0.875rem; font-weight: 500; cursor: pointer; text-align: left;`
- Hover/focus-visible: `background: rgba(255, 255, 255, 0.14); color: #fff;` and crisp focus outline matching `.who-pic:focus-visible`.
- Inside `@media (max-width: 52rem)` mobile block: include `body[data-app="tenant"] .sidebar .tour-launch { min-height: 2.75rem; }`.

- [ ] **Step 3: Verify `Shell.tsx` module loads cleanly**

Run: `npx tsx -e "import('./client/src/Shell.tsx').then(() => console.log('ok'))"`
Expected: `ok`

---

### Task 2: Accurate Tour Anchors in `Manage.tsx` (`edit-staff` & `svc-cat`)

**Files:**
- Modify: `client/src/Manage.tsx:520-532`
- Modify: `client/src/Manage.tsx:1250-1258`

**Interfaces:**
- Produces:
  - `[data-tour="edit-staff"]` on the gear button of the first **active** staff card (`boot.staff.find((x) => x.active)?.id ?? boot.staff[0]?.id`).
  - `[data-tour="svc-cat"]` on the category `<select>` inside `ServicesPage`'s slide 0 form.

- [ ] **Step 1: Point `edit-staff` to the first active staff member in `client/src/Manage.tsx`**

In `StaffPage` right before `boot.staff.map`:
- `const tourStaffId = boot.staff.find((x) => x.active)?.id ?? boot.staff[0]?.id;`
- Replace `data-tour={index === 0 ? "edit-staff" : undefined}` with `data-tour={s.id === tourStaffId ? "edit-staff" : undefined}`.

- [ ] **Step 2: Add `data-tour="svc-cat"` to the category `<select>` in `client/src/Manage.tsx`**

On the `<select value={form.categoryId} ...>` inside slide 0 of `ServicesPage`, add `data-tour="svc-cat"`.

- [ ] **Step 3: Verify `Manage.tsx` module loads cleanly**

Run: `npx tsx -e "import('./client/src/Manage.tsx').then(() => console.log('ok'))"`
Expected: `ok`

---

### Task 3: Escape Layering in `Modal` (`ui.tsx`) and Tour State Machine Fixes (`Tour.tsx`)

**Files:**
- Modify: `client/src/ui.tsx:132-167`
- Modify: `client/src/Tour.tsx:380-430`, `535-580`, `655-715`

**Interfaces:**
- Consumes: `Modal` component in `ui.tsx`; `did`, `known`, `step`, `steps`, `i`, `loc.pathname`, `goPage` in `Tour.tsx`.
- Produces:
  - `Modal` closes on `Escape` (only when it is the topmost `.modal-back` in the DOM).
  - `Tour` ignores `Escape` while `document.querySelector(".modal")` exists.
  - `ctx.current` carries `fresh: boolean` separately from `ready: boolean`.
  - Pure helper `shouldCommitMissing(elapsedMs: number, quick: boolean): boolean` (true when `quick || elapsedMs >= 250`) used when a non-free step has no target element on its page.

- [ ] **Step 1: Add `Escape` close handler to `Modal` in `client/src/ui.tsx`**

Inside `Modal`:
- Add a `useEffect` listening to `window` `"keydown"` for `e.key === "Escape"`.
- Check that `root.current` is the last `.modal-back` in `document.querySelectorAll(".modal-back")` so nested confirmation modals (like cancel-booking confirmation) close one layer at a time.
- Call `e.stopPropagation()` and `close()`.

- [ ] **Step 2: Ignore `Escape` in `Tour.tsx` while a modal is open**

In `Tour.tsx`'s `Escape` `useEffect`:
- `if (e.key === "Escape" && !document.querySelector(".modal")) onClose();`

- [ ] **Step 3: Fix `drag` / missing-target freeze in `Tour.tsx` ticker**

In the ticker's `phase.current === "wait"` branch:
- Compute `const waited = since.current ? performance.now() - since.current : 0;`.
- If `(t || free) && since.current && waited > (quick ? 0 : 32)`: keep existing target-found / free-step commit.
- Else if `!t && !free && here && since.current && waited >= (quick ? 0 : 250)`:
  - Set `phase.current = "idle"`.
  - Hide ring if visible (`vis.current = false`, fade `ring` to `autoAlpha: 0`).
  - Call `commit(null)` and `textsIn(0)` so `shown` updates to `i` and the card centers cleanly instead of freezing on the previous step.

- [ ] **Step 4: Fix rewind-on-cancel and auto-advance on populated salons in `Tour.tsx`**

- Store `fresh: freshNow` on `ctx.current`.
- Change the `rewind` condition from `if (rewind && (c.ready || ...))` to `if (rewind && (c.fresh || performance.now() - cand.current.at < (quick ? 0 : 2000)))`. Now cancelling a modal returns the ring to `+ Mitarbeiter` / `+ Kategorie` / `+ Leistung` / `+ Neuer Termin` cleanly, while a real save still suppresses rewind during auto-advance.
- Change `if (!ready) unready.current = true;` to `if (!freshNow) unready.current = true;` so genuinely saving/creating on a salon that already has existing data still fires the green beat and auto-advances (pre-existing data has `freshNow === false`, so arrival never auto-advances).

- [ ] **Step 5: Fix self-navigation tracking in `Tour.tsx`**

Replace `sent.current === step.path` with step-keyed navigation:
- Track `const sentKey = useRef("");`.
- In the navigation `useEffect([i, step?.path, goPage])`:
  - If `!step?.path`, reset `sentKey.current = ""` and return.
  - Build `const key = `${i}:${step.path}`;`.
  - If `sentKey.current === key` return.
  - Set `sentKey.current = key`; if `step.path !== loc.pathname` call `goPage(step.path)`.
- Result: returning to `intro` and clicking `Los geht's`, or stepping after a manual route change, always navigates to `step.path` without creating a loop on `loc.pathname`.

- [ ] **Step 6: Verify `ui.tsx` and `Tour.tsx` load cleanly**

Run: `npx tsx -e "Promise.all([import('./client/src/ui.tsx'), import('./client/src/Tour.tsx')]).then(() => console.log('ok'))"`
Expected: `ok`

---

### Task 4: Guided Sub-Steps, Card Placement, Button Hierarchy, Copy & Self-Check (`Tour.tsx`, `styles.css`)

**Files:**
- Modify: `client/src/Tour.tsx:15-135`, `165-350`, `600-760`
- Modify: `client/src/styles.css:2235-2285`

**Interfaces:**
- Consumes: `[data-tour="edit-staff"]` (active-first) and `[data-tour="svc-cat"]` from Task 2; `modalOpen` DOM state from `document.querySelector(".modal")`.
- Produces:
  - Pure function `placeCard(r: Rect, w: number, h: number, vw: number, vh: number, modal: Rect | null): { x: number; y: number; docked: boolean }` (used by `place()` and tested in `checkTour()`).
  - Pure function `countLabel(step: Step, partNo: number, partLen: number): string` (returns `"Willkommen"` for `intro`, chapter name alone when `partLen <= 1`, else `"${chapter} · ${partNo} von ${partLen}"`).
  - Expanded `checkTour()` asserting all Review Focus items and copy invariants.

- [ ] **Step 1: Expand `checkTour()` with failing assertions first in `client/src/Tour.tsx`**

Add assertions to `checkTour()` covering:
- `placeCard`:
  1. Wide modal (`x: 270, y: 120, w: 900, h: 660`) on `1440×900` with target in upper half (`r = { x: 320, y: 360, w: 720, h: 50 }`), card `340×240`: returns `docked: true`, `x === 1440 - 340 - 12`, `y === 900 - 240 - 12`, and zero overlap with `r`.
  2. Wide modal with target near the bottom (`r = { x: 320, y: 700, w: 720, h: 50 }`): returns `docked: true`, `y === 12` (top-right corner), zero overlap with `r`.
  3. Tall non-modal field near bottom (`r = { x: 280, y: 520, w: 600, h: 200 }`, `modal: null`) on `1440×900`, card `340×240`: places above (`y + 240 <= 520`) with zero overlap against `r`.
- `note`:
  - `cross` with `at === ""` returns non-empty string mentioning `"Schritt 3"`.
  - `termine` and `abwesenheit` return non-empty strings (their `step.text`).
  - `drag` with `at === ""` returns non-empty fallback text.
  - `staff-hours` with `at === "staff-shifts"` does NOT contain `"Doppelklick"`.
- `countLabel`:
  - `countLabel(dashboardStep, 1, 1) === "Dashboard"` (no `1 von 1`).
  - `countLabel(contactStep, 1, 3) === "Unternehmen · 1 von 3"`.
  - `countLabel(INTRO, 1, 1) === "Willkommen"`.

- [ ] **Step 2: Run `Tour.tsx` import to confirm the new assertions fail before implementation**

Run: `npx tsx -e "import('./client/src/Tour.tsx').then(() => console.log('ok'))"`
Expected: FAIL (throws from `checkTour` because `placeCard` / `countLabel` / updated `note` are not implemented yet).

- [ ] **Step 3: Implement `placeCard`, `countLabel`, sub-step `spot`/`note`/`cue`, and modal button hierarchy in `client/src/Tour.tsx`**

1. **`placeCard(r, w, h, vw, vh, modal)`** (using `Rect = { x, y, w, h }`):
   - `gap = 14`, `pad = 12`.
   - If `modal`:
     - `const mRight = modal.x + modal.w;`
     - If `mRight + gap + w <= vw - pad`: return `{ x: mRight + gap, y: clamp(r.y + r.h / 2 - h / 2, pad, vh - h - pad), docked: false }`.
     - If `modal.x - gap - w >= pad`: return `{ x: modal.x - gap - w, y: clamp(r.y + r.h / 2 - h / 2, pad, vh - h - pad), docked: false }`.
     - Otherwise (wide modal): pick bottom-right `{ x: vw - w - pad, y: vh - h - pad, docked: true }`; if that overlaps `r`, pick top-right `{ x: vw - w - pad, y: pad, docked: true }`.
   - If no `modal`:
     - Try candidates in order: below (`x: clamp(r.x, pad, vw - w - pad), y: r.y + r.h + gap`), above (`y: r.y - gap - h`), right (`x: r.x + r.w + gap, y: clamp(r.y, pad, vh - h - pad)`), left (`x: r.x - gap - w`).
     - Return the first candidate completely inside `[pad, vw - pad] × [pad, vh - pad]` that has zero overlap with `r`.
     - Fallback: clamped below/above as before (`docked: false`).
   - In the ticker, when `d.docked` is true (or `free` or `!vis.current`), hide `arrow` (`arrow.dataset.side = ""`).

2. **`val()` and `spot()` updates**:
   - Extend `val(name)` selector type to `HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement` so `val("svc-cat")` reads the selected category cleanly.
   - `service` slide 0:
     - If `!val("svc-name") || document.activeElement === qs("svc-name")` → `qs("svc-name")`.
     - Else if `!val("svc-cat")` → `qs("svc-cat")`.
     - Else → `qs("save-service")`.
   - `contact`: if all fields are non-empty, `qs("save-contact")`; else if a field is focused, `shownEl(hit)`; else first empty field. (Unchanged behavior when typing, now zero overlap thanks to `placeCard`.)

3. **`note()` and `cue()` copy updates**:
   - `note(step, at)`:
     - If `step.id === "dashboard"` return `""`.
     - If `step.free` return `step.text`.
     - Otherwise return `cue(step, at)`.
   - Neutral step `text` on `staff`, `category`, `service`, `booking` (works for both empty and populated salons without contradicting `Weiter`):
     - `staff`: `"Klick auf + Mitarbeiter und leg eine Person an."`
     - `category`: `"Klick auf + Kategorie und leg eine Kategorie an."`
     - `service`: `"Klick auf + Leistung und leg eine Leistung an."`
     - `booking`: `"Klick auf + Neuer Termin und leg einen Termin an."`
   - `abwesenheit` `why`: `"Urlaub und freie Tage sperren eine Person für neue Termine."`
   - `staff-hours` (`at === "staff-shifts"`): `"Tag anhaken und Uhrzeiten wählen. Darunter kannst du eine Pause sperren."`
   - `service` cues:
     - `at === "svc-name"`: `"Trag den Namen ein oder wähl eine Vorlage aus der Liste."`
     - `at === "svc-cat"`: `"Wähl eine Kategorie, prüf Dauer und optional Einwirkzeit."`
     - `at === "save-service"`: `"Klick im Formular auf Weiter zu den Mitarbeitern."`
     - `at === "svc-staff"`: `"Wähl, wer die Leistung machen darf. Danach im Formular auf Weiter."`
     - `at === "svc-cross"`: `"Hier steht Zusammen buchbar. Danach speichern."`
   - `cross` cues:
     - `at === "svc-cross"`: `"Wähl bis zu drei passende Leistungen aus. Speichern übernimmt die Leistung."`
     - `at === "save-service"`: `"Im Formular auf Weiter bis Schritt 3: Zusammen buchbar."`
     - default: `"Öffne eine Leistung oder + Leistung und geh bis Schritt 3: Zusammen buchbar."`
   - `drag` cues:
     - `at === "chip"`: `"Fass den Termin an und zieh ihn auf eine andere Uhrzeit oder einen anderen Tag."`
     - default (`at === ""`): `"Sobald ein Termin in dieser Woche liegt, ziehst du ihn einfach auf eine andere Zeit."`

4. **No double petrol `Weiter` while a modal is open**:
   - Compute `const modalOpen = Boolean(document.querySelector(".modal"));` (re-evaluated on `tick` from the `MutationObserver`).
   - When `modalOpen && !welcome && !last`:
     - Label forward button `"Überspringen"` and apply `is-skip` (outline) class, so the form modal's own petrol button (`Weiter` / `Speichern` / `Termin erstellen`) is the single primary CTA on screen.
   - Outside a modal, keep exact Approach A behavior (`Los geht's` on welcome, `Weiter`/`Fertig` petrol when `ready`, `Überspringen` outline when `!ready`).

5. **Header counter (`countLabel`)**:
   - Replace inline counter string with `countLabel(view, partNo, inPart.length)`.

- [ ] **Step 4: Run `Tour.tsx` self-check to confirm all assertions pass**

Run: `npx tsx -e "import('./client/src/Tour.tsx').then(() => console.log('ok'))"`
Expected: `ok`

- [ ] **Step 5: Run Vite production build to verify bundling across all modified client files**

Run: `npm run build`
Expected: `built in ...` with exit code `0`.

- [ ] **Step 6: Verify interactively in Desktop Playwright (optional post-deploy or when API is available)**

Checklist (without saving any test data):
1. Sidebar shows visible `Rundgang` button on all tenant pages; clicking on Dashboard opens Willkommen; clicking on Kalender/Termine/Abwesenheit opens page-scoped tour.
2. `Unternehmen` → `E-Mail`: focusing textarea produces zero overlap between card and field.
3. `Mitarbeiter` → `+ Mitarbeiter` → type name → `Abbrechen`: ring returns to `+ Mitarbeiter`.
4. `Mitarbeiter` → `Arbeitszeiten`: ring targets active staff member's gear; opening modal docks card outside the checkbox; copy mentions Uhrzeiten + Pause (no Doppelklick).
5. `Leistungen` → `+ Leistung`: ring moves Name → Kategorie → Weiter im Formular; while modal is open, tour button is outline `Überspringen` (only one petrol `Weiter` on screen); `cross` shows its hint text.
6. `Kalender` → `Termin` → `Weiter` on an empty week: card updates cleanly to `Termin verschieben` centered, with fallback text and `Fertig`.
7. Pressing `Escape` while a modal is open closes only the modal; pressing `Escape` again closes the tour.
