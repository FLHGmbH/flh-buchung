import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { useLocation } from "react-router-dom";
import { busy, useApi, type Booking, type Bootstrap } from "./api";
import { gsap, reduced } from "./motion";
import { isNarrow } from "./narrow";

type Step = { id: string; part: string; path: string; title: string; why: string; text: string; free?: boolean; nav?: string };
type Rect = { x: number; y: number; w: number; h: number };
type Base = { staff: number; cats: number; svcs: number; hours: number; off: number; ids: Set<string> };

const CHAPTER: Record<string, string> = {
  firm: "Unternehmen",
  staff: "Mitarbeiter",
  services: "Leistungen",
  calendar: "Kalender",
  dash: "Dashboard",
  termine: "Termine",
  off: "Abwesenheit",
};

const INTRO: Step = {
  id: "intro", part: "start", path: "", free: true,
  title: "Hallo und herzlich willkommen",
  why: "Wir fangen beim Unternehmen an, danach Mitarbeiter, Leistungen und dein erster Termin.",
  text: "Die Seiten klickst du selbst in der Leiste an. Überspringen springt zum nächsten Kapitel.",
};

const STEPS: Step[] = [
  {
    id: "contact", part: "firm", path: "/app/zeiten",
    title: "Kontakt",
    why: "Adresse, Telefon und E-Mail sieht der Gast im Buchungsfenster und auf der Absagen-Seite.",
    text: "Trag die Daten ein und speichere.",
  },
  {
    id: "hours", part: "firm", path: "/app/zeiten",
    title: "Öffnungszeiten",
    why: "Gäste können nur buchen, solange der Salon offen ist. Ein Tag ohne Haken ist geschlossen.",
    text: "Haken setzen, Uhrzeit wählen, speichern.",
  },
  {
    id: "mail", part: "firm", path: "/app/zeiten",
    title: "E-Mail",
    why: "Dieser Text steht am Ende jeder Mail an deine Gäste.",
    text: "Klapp E-Mail auf, schreib den Text und speichere.",
  },
  {
    id: "notify", part: "firm", path: "/app/zeiten",
    title: "Meldung an dich",
    why: "Auf Wunsch bekommst du selbst eine Mail, wenn ein Gast online bucht, storniert oder verschiebt.",
    text: "Klapp E-Mail auf und setz den Haken, oder lass ihn weg.",
  },
  {
    id: "staff", part: "staff", path: "/app/mitarbeiter",
    title: "Mitarbeiter",
    why: "Jeder Termin gehört einer Person. Ohne Mitarbeiter kann niemand gebucht werden.",
    text: "Klick auf + Mitarbeiter und leg eine Person an.",
  },
  {
    id: "staff-hours", part: "staff", path: "/app/mitarbeiter",
    title: "Arbeitszeiten",
    why: "Eigene Arbeitszeiten legen fest, wann diese Person gebucht werden kann.",
    text: "Klick auf das Zahnrad, leg die Zeiten an und speichere.",
  },
  {
    id: "category", part: "services", path: "/app/leistungen",
    title: "Kategorie",
    why: "Gäste wählen auf der Buchungsseite zuerst die Kategorie, zum Beispiel Schnitt oder Farbe.",
    text: "Klick auf das Zahnrad neben Kategorien und leg eine Kategorie an.",
  },
  {
    id: "service", part: "services", path: "/app/leistungen",
    title: "Leistung",
    why: "Eine Leistung bestimmt Dauer, Preis und wer sie machen darf.",
    text: "Klick auf + Leistung und leg eine Leistung an.",
  },
  {
    id: "cross", part: "services", path: "/app/leistungen",
    title: "Zusammen buchbar",
    why: "Passende Leistungen kann der Gast im Buchungsfenster dazubuchen.",
    text: "Öffne eine Leistung oder + Leistung und geh bis Schritt 3: Zusammen buchbar.",
  },
  {
    id: "booking", part: "calendar", path: "/app",
    title: "Termin",
    why: "So landet ein Termin im Kalender. Gäste buchen später genauso über deine Seite.",
    text: "Klick auf + Neuer Termin und leg einen Termin an.",
  },
  {
    id: "drag", part: "calendar", path: "/app",
    title: "Termin verschieben",
    why: "Einen Termin ziehst du auf eine andere Uhrzeit oder einen anderen Tag.",
    text: "Sobald ein Termin in dieser Woche liegt, ziehst du ihn einfach auf eine andere Zeit.",
  },
  {
    id: "dashboard", part: "dash", path: "/app/dashboard",
    title: "Dashboard",
    why: "Umgesetzt, der mögliche Buchungswert, Termine, Kunden und woher die Buchungen kommen.",
    text: "",
  },
];

const EXTRA: Step[] = [
  {
    id: "termine", part: "termine", path: "/app/termine", free: true,
    title: "Termine",
    why: "Hier liegt die Liste aller Buchungen, kommende zuerst, vergangene darunter.",
    text: "Einen Termin öffnest du mit einem Klick auf die Zeile.",
  },
  {
    id: "off-add", part: "off", path: "/app/abwesenheit",
    title: "Abwesenheit anlegen",
    why: "Urlaub, Krankheit und freie Tage sperren eine Person für neue Termine.",
    text: "Klick auf + Abwesenheit.",
  },
  {
    id: "off-who", part: "off", path: "/app/abwesenheit",
    title: "Wer fehlt?",
    why: "Nur diese Person ist in der Zeit nicht buchbar. Alle anderen bleiben frei.",
    text: "Wähl die Person aus.",
  },
  {
    id: "off-range", part: "off", path: "/app/abwesenheit",
    title: "Zeitraum",
    why: "Von und Bis zählen beide mit. Der Grund steht später in der Liste.",
    text: "Wähl Von und Bis und klick auf Speichern.",
  },
  {
    id: "off-confirm", part: "off", path: "/app/abwesenheit",
    title: "Termine prüfen",
    why: "Liegen in der Zeit schon Termine, legst du hier fest, wer sie übernimmt oder wohin sie verschoben werden. Erst dann gilt die Abwesenheit.",
    text: "Prüf die Liste und klick auf Speichern.",
  },
];

const GO: Step[] = [
  { id: "go-firm", part: "firm", path: "/app/zeiten", nav: "nav-firm", title: "Zum Unternehmen", why: "Kontakt, Öffnungszeiten und der Text deiner Mails liegen hier.", text: "Klick in der Seitenleiste auf Unternehmen." },
  { id: "go-staff", part: "staff", path: "/app/mitarbeiter", nav: "nav-staff", title: "Zu den Mitarbeitern", why: "Jeder Termin gehört einer Person.", text: "Klick in der Seitenleiste auf Mitarbeiter." },
  { id: "go-services", part: "services", path: "/app/leistungen", nav: "nav-services", title: "Zu den Leistungen", why: "Kategorien und Leistungen liegen auf einer eigenen Seite.", text: "Klick in der Seitenleiste auf Leistungen." },
  { id: "go-calendar", part: "calendar", path: "/app", nav: "nav-calendar", title: "Zum Kalender", why: "Den Termin legst du im Kalender an.", text: "Klick in der Seitenleiste auf Kalender." },
  { id: "go-dashboard", part: "dash", path: "/app/dashboard", nav: "nav-dashboard", title: "Zum Dashboard", why: "Zum Schluss siehst du die Übersicht deines Salons.", text: "Klick in der Seitenleiste auf Dashboard." },
];

function withGo(steps: Step[]) {
  const out: Step[] = [];
  let part = "";
  for (const step of steps) {
    if (step.part !== part) {
      const go = GO.find((g) => g.part === step.part);
      if (go) out.push(go);
      part = step.part;
    }
    out.push(step);
  }
  return out;
}

function stepsFor(path: string) {
  if (path === "/app/dashboard") return [INTRO, ...withGo(STEPS)];
  const page = STEPS.filter((s) => s.path === path);
  if (page.length) return page;
  return EXTRA.filter((s) => s.path === path);
}

function skipTo(list: Step[], index: number) {
  return index + 1 < list.length ? index + 1 : -1;
}

function chapterAt(list: Step[], index: number) {
  const part = list[index]?.part;
  if (!part) return -1;
  return list.findIndex((s, n) => n > index && s.part !== part);
}

function countLabel(step: Step, partNo: number, partLen: number) {
  if (step.id === "intro") return "Willkommen";
  const name = CHAPTER[step.part] ?? step.title;
  return partLen <= 1 ? name : `${name} · ${partNo} von ${partLen}`;
}

// First element with that name that is really on screen (duplicates, hidden copies, closed folds are skipped).
function qs(name: string) {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`);
  if (all.length < 2) return all[0] ?? null;
  for (const e of all) {
    const b = e.getBoundingClientRect();
    if (b.width && b.height) return e;
  }
  return all[0];
}

// The chip the drag step points at: the top-left one on screen, not "whichever is first in the DOM after a refresh".
function firstChip() {
  const chips = [...document.querySelectorAll<HTMLElement>(".day-col [data-tour='chip']")].map((e) => ({ e, b: e.getBoundingClientRect() })).filter((x) => x.b.width);
  chips.sort((a, b) => a.b.top - b.b.top || a.b.left - b.b.left);
  return chips[0]?.e ?? qs("chip");
}

function formId() {
  return document.querySelector("[data-tour='booking-form']")?.getAttribute("data-id") ?? null;
}

function val(name: string) {
  return document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`[data-tour="${name}"]`)?.value.trim() ?? "";
}

const CONTACT = ["contact-address", "contact-phone", "contact-mail", "contact-site"];

function focused(names: string[]) {
  return names.find((n) => document.activeElement === qs(n)) ?? null;
}

function shownEl(name: string) {
  const el = qs(name);
  const box = el?.closest("details");
  if (box instanceof HTMLDetailsElement && !box.open) return box.querySelector<HTMLElement>("summary");
  return el;
}

function slideOf() {
  return document.querySelector("[data-tour='svc-form']")?.getAttribute("data-slide") ?? null;
}

// Filled and left: the spotlight moves on to Speichern. While the user types it stays on the field.
function done(name: string) {
  return val(name) !== "" && document.activeElement !== qs(name);
}

function spot(step: Step) {
  if (step.free) return null;
  if (step.nav) return qs(step.nav);
  if (step.id === "dashboard") return qs("dashboard");
  if (step.id === "booking") {
    if (formId() !== "") return qs("add-booking");
    return done("guest-name") ? qs("save-booking") : qs("guest-name") ?? qs("save-booking");
  }
  if (step.id === "category") {
    if (qs("cat-name")) return done("cat-name") ? qs("save-category") : qs("cat-name");
    return qs("add-category") ?? qs("edit-cats");
  }
  if (step.id === "service") {
    const slide = slideOf();
    if (slide === "0") {
      if (!val("svc-name") || document.activeElement === qs("svc-name")) return qs("svc-name");
      if (!val("svc-cat")) return qs("svc-cat");
      return qs("save-service");
    }
    if (slide === "1") return qs("svc-staff");
    if (slide === "2") return qs("svc-cross");
    return qs("add-service");
  }
  if (step.id === "cross") {
    if (slideOf() === "2") return qs("svc-cross");
    if (slideOf() !== null) return qs("save-service");
    return qs("add-service");
  }
  if (step.id === "off-add") return qs("add-timeoff");
  if (step.id === "off-who") return qs("off-staff") ?? qs("add-timeoff");
  if (step.id === "off-range") {
    if (!qs("off-form")) return qs("off-save") ?? qs("add-timeoff");
    if (!val("off-from")) return qs("off-from");
    if (!val("off-to")) return qs("off-to");
    return qs("off-look");
  }
  if (step.id === "off-confirm") {
    const save = qs("off-save") as HTMLButtonElement | null;
    if (save && !save.disabled && !save.classList.contains("is-hold")) return save;
    return qs("off-moves") ?? save ?? qs("add-timeoff");
  }
  if (step.id === "drag") return firstChip();
  if (step.id === "staff-hours") {
    if (!qs("staff-set")) return qs("edit-staff");
    const custom = qs("staff-custom")?.querySelector("input");
    if (!(custom instanceof HTMLInputElement && custom.checked)) return qs("staff-custom");
    if (!qs("staff-shifts")?.querySelector("input[type=checkbox]:checked")) return qs("staff-shifts");
    const active = qs("staff-active");
    const box = active?.closest("details");
    if (box instanceof HTMLDetailsElement && !box.open) return box.querySelector<HTMLElement>("summary");
    return qs("save-staff-edit");
  }
  if (step.id === "contact") {
    const hit = focused(CONTACT);
    if (hit) return shownEl(hit);
    const empty = CONTACT.find((n) => !val(n));
    return shownEl(empty ?? "save-contact");
  }
  if (step.id === "hours") return shownEl("hours");
  if (step.id === "notify") return shownEl("notify");
  if (step.id === "mail") {
    if (document.activeElement === qs("mail-sign") || !val("mail-sign")) return shownEl("mail-sign");
    return shownEl("save-mail");
  }
  if (qs("staff-name")) return done("staff-name") ? qs("save-staff") : qs("staff-name");
  return qs("add-staff");
}

const ENTRY = new Set(["add-staff", "add-category", "add-service", "add-booking", "add-timeoff"]);

function spotKey(el: HTMLElement | null) {
  if (!el) return "";
  const name = el.getAttribute("data-tour");
  if (name) return name;
  if (el.tagName === "SUMMARY") return `sum:${(el.textContent ?? "").trim()}`;
  return "";
}

// Closed form: the page only has the + button left. That is behind us, not the next step.
function rewindToEntry(old: HTMLElement | null, next: HTMLElement | null) {
  return Boolean(old && !old.isConnected && ENTRY.has(next?.getAttribute("data-tour") ?? ""));
}

// `at` is the target the ring has already committed to. Copy stays there until the ring moves.
function note(step: Step, at: string) {
  if (step.id === "dashboard") return "";
  if (step.free) return step.text;
  return cue(step, at);
}

const MORE_NAV = ["nav-staff", "nav-services", "nav-firm"];

// Am Handy gibt es keine Seitenleiste: Kalender und Dashboard sind Tabs, der Rest liegt unter „Mehr“.
function navText(step: Step) {
  if (!isNarrow() || !step.nav) return step.text;
  const name = step.text.match(/auf ([^.]+)\.?$/)?.[1];
  if (!name) return step.text;
  return MORE_NAV.includes(step.nav) ? `Tippe unten auf Mehr, dann auf ${name}.` : `Tippe unten auf ${name}.`;
}

function cue(step: Step, at: string) {
  if (step.nav) return navText(step);
  if (step.id === "staff") {
    if (at === "save-staff") return "Speichern legt die Person an.";
    if (at === "staff-name") return val("staff-name") ? "Passt der Name? Dann klick auf Speichern." : "Trag den Namen der Person ein.";
    return step.text;
  }
  if (step.id === "category") {
    if (at === "edit-cats") return "Klick auf das Zahnrad neben Kategorien.";
    if (at === "add-category") return "Klick auf + Kategorie.";
    if (at === "save-category") return "Speichern legt die Kategorie an.";
    if (at === "cat-name") return val("cat-name") ? "Passt der Name? Dann klick auf Speichern." : "Trag den Namen der Kategorie ein.";
    return step.text;
  }
  if (step.id === "service") {
    if (at === "svc-name") return "Trag den Namen ein oder wähl eine Vorlage aus der Liste.";
    if (at === "svc-cat") return "Wähl eine Kategorie, prüf Dauer und optional Warte-/Einwirkzeit.";
    if (at === "save-service") return "Klick im Formular auf Weiter zu den Mitarbeitern.";
    if (at === "svc-staff") return "Wähl, wer die Leistung machen darf. Danach im Formular auf Weiter.";
    if (at === "svc-cross") return "Hier steht Zusammen buchbar. Danach speichern.";
    return step.text;
  }
  if (step.id === "cross") {
    if (at === "svc-cross") return "Wähl bis zu drei passende Leistungen aus. Speichern übernimmt die Leistung.";
    if (at === "save-service") return "Im Formular auf Weiter bis Schritt 3: Zusammen buchbar.";
    return step.text;
  }
  if (step.id === "off-who") return at === "off-staff" ? "Wähl die Person aus der Liste." : step.text;
  if (step.id === "off-range") {
    if (at === "off-from") return "Wähl den ersten Tag der Abwesenheit.";
    if (at === "off-to") return "Wähl den letzten Tag der Abwesenheit.";
    if (at === "off-look") return "Speichern zeigt, ob in der Zeit schon Termine liegen.";
    return step.text;
  }
  if (step.id === "off-confirm") {
    if (at === "off-moves") return "Wähl für jeden Termin, wer ihn übernimmt oder wann er stattfindet.";
    if (at === "off-save") return "Speichern setzt die Abwesenheit.";
    return step.text;
  }
  if (step.id === "drag") {
    return at === "chip" ? "Fass den Termin an und zieh ihn auf eine andere Uhrzeit oder einen anderen Tag." : step.text;
  }
  if (step.id === "staff-hours") {
    if (at === "edit-staff") return "Klick auf das Zahnrad, um den Mitarbeiter zu bearbeiten.";
    if (at === "staff-custom") return "Haken setzen: eigene Arbeitszeiten statt der Öffnungszeiten.";
    if (at === "staff-shifts") return "Tag anhaken und Uhrzeiten wählen. Darunter kannst du eine Pause sperren.";
    if (at.startsWith("sum:")) return "Klick auf Farbe & Status. Dort schaltest du Aktiv ein.";
    if (at === "staff-active") return "Aktiv lässt die Person im Kalender und online buchen. Dann Speichern.";
    if (at === "save-staff-edit") return "Speichern übernimmt Zeiten und Status.";
    return step.text;
  }
  if (step.id === "booking") {
    if (at === "save-booking") return "Termin erstellen legt deinen Termin in den Kalender.";
    if (at === "guest-name") return val("guest-name") ? "Passt alles? Dann klick auf Termin erstellen." : "Wähle Datum und Leistung und trag den Gast ein.";
    return step.text;
  }
  if (step.id === "contact") {
    if (at.startsWith("sum:")) return "Klick auf Kontakt, um die Felder aufzuklappen.";
    if (at === "save-contact") return "Speichern übernimmt die Kontaktdaten.";
    if (at.startsWith("contact-")) return "Trag Adresse, Telefon, E-Mail oder Homepage ein.";
    return step.text;
  }
  if (step.id === "hours") {
    if (at.startsWith("sum:")) return "Klick auf Öffnungszeiten.";
    return "Haken auf, Uhrzeit setzen, dann Speichern. Ohne Haken ist der Tag geschlossen.";
  }
  if (step.id === "notify") {
    if (at.startsWith("sum:")) return "Klick auf E-Mail, um die Einstellung aufzuklappen.";
    return "Haken setzen für eine Mail bei jeder Online-Buchung, oder weglassen.";
  }
  if (step.id === "mail") {
    if (at.startsWith("sum:")) return "Klick auf E-Mail, um den Text aufzuklappen.";
    if (at === "mail-sign") return "Schreib den Text, der am Ende jeder Mail steht.";
    if (at === "save-mail") return "Speichern hängt den Text an jede Mail.";
    return step.text;
  }
  return step.text;
}

function saved(name: string) {
  return qs(name)?.getAttribute("data-saved") === "1";
}

function did(step: Step, boot: Bootstrap, rows: Booking[], base: Base, path: string, offCount = 0) {
  if (step.nav) return path === step.path;
  if (step.free || step.id === "dashboard" || step.id === "drag" || step.id === "cross") return false;
  if (step.id === "off-add") return Boolean(qs("off-form") || qs("off-hits"));
  if (step.id === "off-who") return val("off-staff") !== "";
  if (step.id === "off-range") return Boolean(qs("off-hits"));
  if (step.id === "off-confirm") return offCount > base.off;
  if (step.id === "staff") return boot.staff.length > base.staff;
  if (step.id === "staff-hours") return saved("staff-saved");
  if (step.id === "category") return boot.categories.length > base.cats;
  if (step.id === "service") return slideOf() === "2" || boot.services.length > base.svcs;
  if (step.id === "booking") return rows.some((b) => !base.ids.has(b.id) && b.status !== "cancelled");
  if (step.id === "contact") return saved("save-contact");
  if (step.id === "hours") return saved("save-hours");
  if (step.id === "mail") return saved("save-mail");
  if (step.id === "notify") return saved("notify");
  return false;
}

function known(step: Step, boot: Bootstrap, base: Base, path: string) {
  if (step.nav) return path === step.path;
  if (step.free || step.id === "dashboard" || step.id === "drag" || step.id === "cross") return true;
  if (step.id === "staff") return base.staff > 0;
  if (step.id === "staff-hours") return base.hours > 0;
  if (step.id === "category") return base.cats > 0;
  if (step.id === "service") return base.svcs > 0;
  if (step.id === "booking") return base.ids.size > 0;
  if (step.id === "contact") return CONTACT.some((n) => val(n));
  if (step.id === "hours") return boot.hours.length > 0;
  if (step.id === "mail") return val("mail-sign") !== "";
  if (step.id === "notify") return false;
  return false;
}

function clamp(n: number, lo: number, hi: number) {
  return Math.min(Math.max(lo, n), Math.max(lo, hi));
}

function hits(a: Rect, b: Rect) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function rectOf(e: HTMLElement | null | undefined): Rect | null {
  const b = e?.getBoundingClientRect();
  return b && b.width ? { x: b.left - 8, y: b.top - 8, w: b.width + 16, h: b.height + 16 } : null;
}

// What does the user have to do on the lit element? "" = nothing, just read.
function cueOf(step: Step, el: HTMLElement | null) {
  if (!el || step.free || step.id === "dashboard" || step.id === "drag") return "";
  if (el.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=time]):not([type=date]):not([type=file])")) return "type";
  return "tap";
}

// Nearest ancestor that really scrolls (modal, inner list). Otherwise the page.
function scrollerOf(el: HTMLElement) {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return (document.scrollingElement ?? document.documentElement) as HTMLElement;
}

// The part of the scroller that is really visible (sticky top bar and tab bar excluded).
function viewBox(sc: HTMLElement) {
  if (sc === document.scrollingElement || sc === document.documentElement) {
    let top = 0;
    let bottom = window.innerHeight;
    const bar = document.querySelector(".topbar")?.getBoundingClientRect();
    if (bar && bar.height) top = Math.max(top, bar.bottom);
    const tabs = document.querySelector(".tabbar")?.getBoundingClientRect();
    if (tabs && tabs.height) bottom = Math.min(bottom, tabs.top);
    return { top, bottom };
  }
  const b = sc.getBoundingClientRect();
  return { top: Math.max(0, b.top), bottom: Math.min(window.innerHeight, b.bottom) };
}

// Debug trace: run `window.__tourDebug = true` (or open with ?tourdebug) and read `window.__tourLog` afterwards.
function keyOf(e: HTMLElement | null | undefined) {
  if (!e) return "";
  return e.getAttribute("data-tour") || (e.tagName === "SUMMARY" ? `sum:${(e.textContent ?? "").trim().slice(0, 12)}` : e.tagName.toLowerCase());
}

// Critically damped spring (smooth damp): follows a moving goal and keeps its speed when the goal changes.
function damp(cur: number, goal: number, v: Record<string, number>, key: string, smooth: number, dt: number) {
  const omega = 2 / Math.max(0.0001, smooth);
  const x = omega * dt;
  const k = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur - goal;
  const temp = (v[key] + omega * change) * dt;
  v[key] = (v[key] - omega * temp) * k;
  return goal + (change + temp) * k;
}

// side = edge of the card the arrow sits on. `prefer` keeps the side of the last frame while it still fits.
// avoid = something the card must never cover (the action bar of a bottom sheet on the phone).
function placeCard(r: Rect, w: number, h: number, vw: number, vh: number, modal: Rect | null, prefer = "", avoid: Rect | null = null) {
  const gap = 14;
  const pad = 12;
  const fits = (x: number, y: number) => x >= pad && y >= pad && x + w <= vw - pad && y + h <= vh - pad && !hits({ x, y, w, h }, r) && !(avoid && hits({ x, y, w, h }, avoid));
  const cx = clamp(r.x, pad, vw - w - pad);
  const cy = clamp(r.y, pad, vh - h - pad);
  const options = [
    { x: cx, y: r.y + r.h + gap, side: "top" },
    { x: cx, y: r.y - gap - h, side: "bottom" },
    { x: r.x + r.w + gap, y: cy, side: "left" },
    { x: r.x - gap - w, y: cy, side: "right" },
  ];
  const keep = options.find((c) => c.side === prefer);
  const ordered = keep ? [keep, ...options.filter((o) => o !== keep)] : options;
  if (modal) {
    const mRight = modal.x + modal.w;
    if (mRight + gap + w <= vw - pad) return { x: mRight + gap, y: clamp(r.y + r.h / 2 - h / 2, pad, vh - h - pad), docked: false, side: "" };
    if (modal.x - gap - w >= pad) return { x: modal.x - gap - w, y: clamp(r.y + r.h / 2 - h / 2, pad, vh - h - pad), docked: false, side: "" };
    if (avoid) {
      for (const c of ordered) {
        if (fits(c.x, c.y)) return { x: c.x, y: c.y, docked: false, side: c.side };
      }
    }
    const botY = vh - h - pad;
    if (r.y + r.h <= botY - gap) return { x: vw - w - pad, y: botY, docked: true, side: "" };
    return { x: vw - w - pad, y: pad, docked: true, side: "" };
  }
  for (const c of ordered) {
    if (fits(c.x, c.y)) return { x: c.x, y: c.y, docked: false, side: c.side };
  }
  // Nothing fits (tall target, small screen): keep the last choice (above or below) instead of flipping with every pixel.
  const below = r.y + r.h + gap;
  const above = r.y - gap - h;
  const belowOk = below + h <= vh - pad;
  const aboveOk = above >= pad;
  const wantAbove = prefer === "bottom";
  let y: number;
  let memo: string;
  if (wantAbove && aboveOk) [y, memo] = [above, "bottom"];
  else if (!wantAbove && belowOk) [y, memo] = [below, "top"];
  else if (aboveOk) [y, memo] = [above, "bottom"];
  else if (belowOk) [y, memo] = [below, "top"];
  else [y, memo] = [Math.max(pad, above), "bottom"];
  return { x: cx, y, docked: false, side: "", memo };
}

function checkTour() {
  const firm = stepsFor("/app/zeiten").map((s) => s.id).join(",");
  const full = stepsFor("/app/dashboard");
  const mail = full.findIndex((s) => s.id === "notify");
  if (firm !== "contact,hours,mail,notify") throw new Error("page");
  if (full[0]?.id !== "intro" || full[1]?.id !== "go-firm" || full[skipTo(full, mail)]?.id !== "go-staff") throw new Error("order");
  if (!["go-firm", "go-staff", "go-services", "go-calendar", "go-dashboard"].every((id) => full.some((s) => s.id === id))) throw new Error("nav");
  if (chapterAt(full, full.findIndex((s) => s.id === "contact")) !== full.findIndex((s) => s.id === "go-staff")) throw new Error("chapter");
  if (chapterAt(full, full.length - 1) !== -1 || stepsFor("/app/zeiten").some((s) => s.nav)) throw new Error("chapter end");
  if (stepsFor("/app/termine")[0]?.id !== "termine" || stepsFor("/app/abwesenheit")[0]?.id !== "off-add" || stepsFor("/app/abwesenheit").length < 4) throw new Error("extra");
  if (stepsFor("/app/datenschutz").length) throw new Error("empty");
  const byId = (id: string) => [...STEPS, ...EXTRA].find((s) => s.id === id)!;
  if (!note(byId("cross"), "").includes("Schritt 3")) throw new Error("cross note");
  if (!note(byId("termine"), "") || !note(byId("off-add"), "")) throw new Error("extra note");
  if (!note(byId("drag"), "")) throw new Error("drag note");
  if (/doppelklick/i.test(note(byId("staff-hours"), "staff-shifts"))) throw new Error("stale shifts");
  if (countLabel(byId("dashboard"), 1, 1) !== "Dashboard") throw new Error("count single");
  if (countLabel(byId("contact"), 1, 4) !== "Unternehmen · 1 von 4") throw new Error("count multi");
  if (countLabel(INTRO, 1, 1) !== "Willkommen") throw new Error("count intro");
  const wide = { x: 270, y: 120, w: 900, h: 660 };
  const topR = { x: 320, y: 360, w: 720, h: 50 };
  const p1 = placeCard(topR, 340, 240, 1440, 900, wide);
  if (!p1.docked || p1.x !== 1440 - 340 - 12 || p1.y !== 900 - 240 - 12 || hits({ x: p1.x, y: p1.y, w: 340, h: 240 }, topR)) throw new Error("wide bot");
  const botR = { x: 320, y: 700, w: 720, h: 50 };
  const p2 = placeCard(botR, 340, 240, 1440, 900, wide);
  if (!p2.docked || p2.y !== 12 || hits({ x: p2.x, y: p2.y, w: 340, h: 240 }, botR)) throw new Error("wide top");
  const mailR = { x: 280, y: 520, w: 600, h: 200 };
  const p3 = placeCard(mailR, 340, 240, 1440, 900, null);
  if (p3.y + 240 > mailR.y || hits({ x: p3.x, y: p3.y, w: 340, h: 240 }, mailR)) throw new Error("mail clear");
}
checkTour();

export function Tour({ onClose }: { onClose: () => void }) {
  const loc = useLocation();
  const boot = useApi<Bootstrap>("/api/app/bootstrap");
  const list = useApi<{ bookings: Booking[] }>("/api/app/bookings");
  const off = useApi<{ timeOff: unknown[] }>("/api/app/time-off");
  const offCount = off?.timeOff.length ?? 0;
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const [at, setAt] = useState("");
  const [, setTick] = useState(0);
  const base = useRef<Base | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const holeRef = useRef<HTMLDivElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const pos = useRef({ x: 0, y: 0, w: 0, h: 0, on: false });
  const vel = useRef<Record<string, number>>({ x: 0, y: 0, w: 0, h: 0 });
  const cv = useRef<Record<string, number>>({ x: 0, y: 0 });
  const goal = useRef<Rect | null>(null);
  const flying = useRef(false);
  const arrived = useRef(true);
  const landed = useRef(true);
  const flyAt = useRef(0);
  const flySm = useRef(0.17);
  const cueRef = useRef<HTMLSpanElement>(null);
  const cueNow = useRef("");
  const hold = useRef<{ el: HTMLElement; sc: HTMLElement; to: number; until: number } | null>(null);
  const missingAt = useRef(0);
  const hiddenAt = useRef(0);
  const pressing = useRef(false);
  const scrollTw = useRef<gsap.core.Tween | null>(null);
  const side = useRef("");
  const still = useRef<{ r: Rect | null; n: number }>({ r: null, n: 0 });
  const phase = useRef<"wait" | "idle">("wait");
  const since = useRef(0);
  const vis = useRef(false);
  const dimOn = useRef(false);
  const lit = useRef(false);
  const lastEl = useRef<HTMLElement | null>(null);
  const cand = useRef<{ el: HTMLElement | null; at: number }>({ el: null, at: 0 });
  const cardAt = useRef({ x: 0, y: 0, set: false });
  const swapping = useRef(false);
  const shownRef = useRef(0);
  const atRef = useRef("");
  const stepMark = useRef<number | null>(null);
  const unready = useRef(false);
  const jump = useRef(false);
  const entered = useRef(false);
  const openedOn = useRef(loc.pathname);

  const step = steps?.[i];
  const view = steps?.[shown];
  const rows = list?.bookings ?? [];
  const freshNow = Boolean(step && boot && base.current && did(step, boot, rows, base.current, loc.pathname, offCount));
  const readyNow = freshNow || Boolean(step && boot && base.current && known(step, boot, base.current, loc.pathname));
  const ctx = useRef({ step, boot, i, path: loc.pathname, ready: readyNow, fresh: freshNow });
  ctx.current = { step, boot, i, path: loc.pathname, ready: readyNow, fresh: freshNow };
  // New step waits at the old spot until its own target exists, then flies once.
  if (steps && stepMark.current !== i) {
    stepMark.current = i;
    phase.current = "wait";
    since.current = 0;
    still.current = { r: null, n: 0 };
  }

  useEffect(() => {
    if (steps || !boot || !list) return;
    if (openedOn.current === "/app/abwesenheit" && !off) return;
    const picked = stepsFor(openedOn.current);
    if (!picked.length) {
      onClose();
      return;
    }
    base.current = {
      staff: boot.staff.length,
      cats: boot.categories.length,
      svcs: boot.services.length,
      hours: boot.staffHours.length,
      off: off?.timeOff.length ?? 0,
      ids: new Set(list.bookings.filter((b) => b.status !== "cancelled").map((b) => b.id)),
    };
    setSteps(picked);
  }, [boot, list, off, steps, onClose]);

  // DOM changes and typing re-render the card copy. Positions follow in the ticker below.
  useEffect(() => {
    let raf = 0;
    const bump = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setTick((n) => n + 1);
      });
    };
    const mo = new MutationObserver(bump);
    mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-slide", "data-id", "data-saved", "disabled", "open"] });
    document.addEventListener("input", bump, true);
    document.addEventListener("focusout", bump, true);
    window.addEventListener("resize", bump);
    return () => {
      mo.disconnect();
      document.removeEventListener("input", bump, true);
      document.removeEventListener("focusout", bump, true);
      window.removeEventListener("resize", bump);
      cancelAnimationFrame(raf);
    };
  }, []);

  const texts = () => cardRef.current?.querySelectorAll(".tour-swap") ?? [];
  const textsIn = (delay: number) => {
    if (!texts().length) return;
    if (reduced()) {
      gsap.set(texts(), { autoAlpha: 1, y: 0 });
      return;
    }
    gsap.fromTo(texts(), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.38, stagger: 0.06, delay, ease: "power2.out", overwrite: "auto" });
  };

  // One ticker moves ring, dim hole and card. Ring and card chase their goal with critically damped springs:
  // a new target keeps the current speed (nothing restarts), so there is no snap at the start or the end.
  // All DOM reads happen first, all writes last, so a frame costs one layout.
  useEffect(() => {
    const land = () => {
      const ring = ringRef.current;
      if (!ring || reduced()) return;
      gsap.fromTo(ring.querySelectorAll("i"), { scale: 0.4, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.35, stagger: 0.04, ease: "back.out(2)", overwrite: "auto" });
      gsap.fromTo(ring.querySelector(".tour-glint b"), { xPercent: -140, autoAlpha: 0.9 }, { xPercent: 260, autoAlpha: 0, duration: 0.8, ease: "power2.inOut", overwrite: "auto" });
      if (ctx.current.step?.id === "dashboard" && document.querySelector(".stat-row .stat")) {
        gsap.fromTo(".stat-row .stat", { y: 0 }, { y: -6, duration: 0.25, yoyo: true, repeat: 1, stagger: 0.08, delay: 0.2, ease: "power2.out", clearProps: "transform" });
      }
    };
    // Scrolls the target to eye level (smooth). Returns where it will stand in the viewport afterwards,
    // so ring and card can fly there at the same time the page moves.
    // soft = the target changed inside a step because the user is working (focus, typing). Then the page only moves
    // when the target is not fully visible, and never while a finger or the mouse is down (the tap would miss).
    const bring = (node: HTMLElement, quick: boolean, soft = false): Rect | null => {
      const now = rectOf(node);
      if (!now) return null;
      if (soft && pressing.current) return now;
      const sc = scrollerOf(node);
      const box = viewBox(sc);
      const bh = box.bottom - box.top;
      const raw = node.getBoundingClientRect();
      const tall = raw.height > bh * 0.6;
      const inside = soft
        ? raw.top >= box.top + 6 && (raw.bottom <= box.bottom - 6 || (tall && raw.top <= box.top + bh * 0.4))
        : tall
          ? raw.top >= box.top + bh * 0.02 && raw.top <= box.top + bh * 0.3
          : raw.top >= box.top + bh * 0.08 && raw.bottom <= box.top + bh * 0.78;
      if (inside) return now;
      const want = tall ? box.top + Math.max(72, bh * 0.1) : box.top + bh * 0.4 - raw.height / 2;
      const from = sc.scrollTop;
      const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
      const to = Math.min(Math.max(0, from + (raw.top - want)), max);
      const moved = to - from;
      if (Math.abs(moved) < 4) return now;
      scrollTw.current?.kill();
      if (quick) {
        sc.scrollTop = to;
        return rectOf(node) ?? now;
      }
      const final = { x: now.x, y: now.y - moved, w: now.w, h: now.h };
      const dur = Math.min(0.95, 0.5 + Math.abs(moved) / 2200);
      const proxy = { y: from };
      scrollTw.current = gsap.to(proxy, {
        y: to,
        duration: dur,
        ease: "power2.inOut",
        onUpdate: () => { sc.scrollTop = proxy.y; },
        onComplete: () => { hold.current = null; },
      });
      hold.current = { el: node, sc, to, until: performance.now() + dur * 1000 + 120 };
      return final;
    };
    const fn = (_t: number, dtMs: number) => {
      const c = ctx.current;
      const ring = ringRef.current;
      const card = cardRef.current;
      const hole = holeRef.current;
      const arrow = arrowRef.current;
      if (!c.step || !c.boot || !ring || !card || !hole) return;
      const dt = Math.min(dtMs, 50) / 1000;
      const quick = reduced();
      const p = pos.current;
      const v = vel.current;
      const free = Boolean(c.step.free);
      const here = free || Boolean(c.step.nav) || c.path === c.step.path;
      if (!here) since.current = 0;
      else if (!since.current) since.current = performance.now();

      // ── reads ──
      const el = here ? spot(c.step) : null;
      const t = rectOf(el);
      const modalEl = document.querySelector(".modal");
      const mb = modalEl?.getBoundingClientRect();
      const modalBox = mb ? { x: mb.left, y: mb.top, w: mb.width, h: mb.height } : null;
      const fb = modalEl?.querySelector(".modal-foot")?.getBoundingClientRect();
      const footBox = fb && fb.height ? { x: fb.left, y: fb.top - 8, w: fb.width, h: fb.height + 16 } : null;
      const modal = Boolean(modalEl);
      let cw = card.offsetWidth;
      let ch = card.offsetHeight;
      const half = (arrow?.offsetWidth ?? 0) / 2 || 7;
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (modal !== lit.current) {
        lit.current = modal;
        ring.classList.toggle("is-lit", modal);
      }

      const begin = (to: Rect, snap: boolean) => {
        goal.current = to;
        if (snap || !p.on || quick) {
          Object.assign(p, to, { on: true });
          v.x = v.y = v.w = v.h = 0;
          flying.current = false;
          arrived.current = true;
          landed.current = true;
          land();
          return;
        }
        flying.current = true;
        arrived.current = false;
        landed.current = false;
        flyAt.current = performance.now();
        // far flights take a little longer so the top speed stays calm
        flySm.current = 0.15 + Math.min(0.16, Math.hypot(to.x - p.x, to.y - p.y) / 6500);
      };
      const show = () => {
        if (vis.current) return;
        vis.current = true;
        gsap.to(ring, { autoAlpha: 1, duration: quick ? 0 : 0.25, overwrite: "auto" });
      };
      // Text swaps in the same breath as the flight, after the target is on screen.
      // flushSync: the card has its new height before this frame places it.
      const commit = (node: HTMLElement | null) => {
        lastEl.current = node;
        const key = spotKey(node);
        const stepI = c.i;
        const swap = shownRef.current !== stepI;
        const move = atRef.current !== key;
        if (!swap && !move) return;
        if (swap) {
          shownRef.current = stepI;
          swapping.current = true;
        }
        if (move) atRef.current = key;
        flushSync(() => {
          if (swap) setShown(stepI);
          if (move) setAt(key);
        });
        ch = card.offsetHeight;
        cw = card.offsetWidth;
      };
      const aim = (node: HTMLElement, soft = false) => bring(node, quick, soft);

      let held = false;
      const waited = since.current ? performance.now() - since.current : 0;
      if (phase.current === "wait") {
        // Pages fade and fold in. Take off once the target stands still for three frames (or 350 ms at most).
        const s = still.current;
        if (t && s.r && Math.abs(s.r.x - t.x) < 0.6 && Math.abs(s.r.y - t.y) < 0.6 && Math.abs(s.r.w - t.w) < 0.6 && Math.abs(s.r.h - t.h) < 0.6) s.n += 1;
        else s.n = 0;
        s.r = t;
      }
      const calm = free || still.current.n >= 3 || waited > 350;
      if (phase.current === "wait" && (t || free) && since.current && waited > (quick ? 0 : 32) && calm) {
        phase.current = "idle";
        const aimed = el ? aim(el) : null;
        commit(el);
        if (aimed) {
          const wasHidden = !vis.current;
          show();
          begin(aimed, wasHidden && performance.now() - hiddenAt.current > 700);
        } else textsIn(0);
      } else if (phase.current === "wait" && !t && !free && here && since.current && waited >= (quick ? 0 : 250)) {
        phase.current = "idle";
        if (vis.current) {
          vis.current = false;
          hiddenAt.current = performance.now();
          gsap.to(ring, { autoAlpha: 0, duration: quick ? 0 : 0.2, overwrite: "auto" });
        }
        commit(null);
        textsIn(0);
      } else if (phase.current === "idle") {
        let to = t;
        const now = performance.now();
        // While the page scrolls the target is read live and shifted by the scroll that is still to come, so the
        // ring stands where the element will be. Only valid for that element, and only while it is on screen.
        const sh = hold.current;
        if (sh && (sh.el !== el || !sh.el.isConnected || now > sh.until || !scrollTw.current?.isActive())) hold.current = null;
        else if (sh && t) {
          // The page may have grown or shrunk while scrolling: the scroll that is still to come is capped by what the page can scroll now.
          const room = Math.min(sh.to, Math.max(0, sh.sc.scrollHeight - sh.sc.clientHeight)) - sh.sc.scrollTop;
          const pred = { x: t.x, y: t.y - room, w: t.w, h: t.h };
          // The tour scrolls to bring the target INTO view. A prediction outside the screen is wrong (page changed under us): use the live rect.
          if (pred.y + pred.h / 2 > 0 && pred.y + pred.h / 2 < vh) to = pred;
        }
        if (t && el) {
          missingAt.current = 0;
          if (!vis.current) {
            // hidden only briefly: fly in from where the ring was. Hidden long ago: appear at the target.
            const long = now - hiddenAt.current > 700;
            show();
            const aimed = aim(el) ?? t;
            begin(aimed, long);
            to = aimed;
            commit(el);
          } else if (el === lastEl.current) {
            cand.current = { el: null, at: 0 };
          } else {
            const old = lastEl.current;
            if (cand.current.el !== el) cand.current = { el, at: now };
            // ponytail: 2s so a save refresh can advance the step before we accept the + button. Abbrechen still returns after that.
            const rewind = rewindToEntry(old, el);
            const age = now - cand.current.at;
            // The old target only counts while it is still on screen. If the page scrolled it away, the ring must not follow it out of view.
            const oldRect = old?.isConnected ? rectOf(old) : null;
            const oldUsable = Boolean(oldRect && oldRect.y + oldRect.h / 2 > 0 && oldRect.y + oldRect.h / 2 < vh && oldRect.x + oldRect.w / 2 > 0 && oldRect.x + oldRect.w / 2 < vw);
            // After a save the form closes before the new data is there. The ring waits for it (up to 12 s) instead of flying back to the + button.
            if (rewind && (c.fresh || age < (quick ? 0 : 2000) || (busy() && age < 12000))) {
              to = { x: p.x, y: p.y, w: p.w, h: p.h };
              held = true;
            } else if (rewind || (!oldUsable && age > (quick ? 0 : 120)) || age > (quick ? 0 : 450)) {
              const aimed = aim(el, shownRef.current === c.i && !rewind) ?? t;
              begin(aimed, false);
              to = aimed;
              commit(el);
            } else to = oldUsable && oldRect ? oldRect : { x: p.x, y: p.y, w: p.w, h: p.h };
          }
          if (to) {
            goal.current = to;
            if (quick) {
              Object.assign(p, to);
            } else {
              const sm = flying.current ? flySm.current : 0.09;
              p.x = damp(p.x, to.x, v, "x", sm, dt);
              p.y = damp(p.y, to.y, v, "y", sm, dt);
              p.w = damp(p.w, to.w, v, "w", sm, dt);
              p.h = damp(p.h, to.h, v, "h", sm, dt);
            }
            const gap = Math.abs(p.x - to.x) + Math.abs(p.y - to.y) + Math.abs(p.w - to.w) + Math.abs(p.h - to.h);
            const speed = Math.abs(v.x) + Math.abs(v.y);
            // "Arrived" is what the eye sees (a few pixels left, nearly still). The spring keeps its own stricter end, so it never changes pace.
            if (!arrived.current && (quick || (gap < 24 && speed < 300) || performance.now() - flyAt.current > 1300)) arrived.current = true;
            if (arrived.current && !landed.current) {
              landed.current = true;
              land();
            }
            if (flying.current && (gap < 2 && speed < 40 || quick || performance.now() - flyAt.current > 1800)) flying.current = false;
          }
        } else if (vis.current) {
          cand.current = { el: null, at: 0 };
          // Target gone for a moment (page re-renders, sheet closes, route changes): the ring waits where it is.
          if (!missingAt.current) missingAt.current = now;
          const arrivedPage = Boolean(c.step.nav) && c.path === c.step.path;
          const grace = quick ? 0 : here && !arrivedPage && !c.fresh ? 220 : 900;
          if (now - missingAt.current > grace) {
            vis.current = false;
            hiddenAt.current = now;
            flying.current = false;
            arrived.current = false;
            gsap.to(ring, { autoAlpha: 0, duration: quick ? 0 : 0.2, overwrite: "auto" });
          }
        }
      }

      // The card aims at where the ring is going, not at where it currently is. Side changes only when the old side no longer fits.
      const showTarget = p.on && !free && vis.current;
      const aimAt = goal.current ?? p;
      const d = showTarget ? placeCard(aimAt, cw, ch, vw, vh, modalBox, side.current, footBox) : { x: (vw - cw) / 2, y: (vh - ch) / 2, docked: true, side: "" };
      side.current = d.side || ("memo" in d ? (d as { memo?: string }).memo ?? "" : "");
      const a = cardAt.current;
      if (!a.set || quick) {
        a.x = d.x;
        a.y = d.y;
        a.set = true;
      } else {
        const sm = flying.current ? flySm.current + 0.05 : 0.14;
        a.x = damp(a.x, d.x, cv.current, "x", sm, dt);
        a.y = damp(a.y, d.y, cv.current, "y", sm, dt);
      }

      // ── writes ──
      if (p.on) {
        ring.style.translate = `${p.x}px ${p.y}px`;
        ring.style.width = `${p.w}px`;
        ring.style.height = `${p.h}px`;
        hole.style.translate = `${p.x}px ${p.y}px`;
        // While the old target is gone (form closed) and the next one is not accepted yet, nothing is lit.
        hole.style.width = free || !vis.current || held ? "0px" : `${Math.max(0, p.w)}px`;
        hole.style.height = free || !vis.current || held ? "0px" : `${Math.max(0, p.h)}px`;
      }
      ring.classList.toggle("is-held", held);
      const wantDim = phase.current === "idle" && !modal;
      if (wantDim !== dimOn.current) {
        dimOn.current = wantDim;
        gsap.to(hole, { opacity: wantDim ? 1 : 0, duration: quick ? 0 : 0.3, overwrite: "auto" });
      }
      card.style.translate = `${a.x}px ${a.y}px`;

      // The user is up: the ring turns amber and asks for every click or input the step names, until it is done (also when the data already exists).
      const litEl = lastEl.current;
      const wantCue = phase.current === "idle" && showTarget && arrived.current && !c.fresh && litEl?.isConnected ? cueOf(c.step, litEl) : "";
      if (wantCue !== cueNow.current) {
        cueNow.current = wantCue;
        ring.classList.toggle("is-act", wantCue !== "");
        card.classList.toggle("is-act", wantCue !== "");
        if (wantCue && cueRef.current) cueRef.current.textContent = wantCue === "type" ? "Schreib hier" : isNarrow() ? "Tippe hier" : "Klick hier";
      }
      cueRef.current?.classList.toggle("is-low", d.side === "bottom");

      const dbg = window as unknown as { __tourDebug?: boolean; __tourLog?: unknown[] };
      if (dbg.__tourDebug || location.search.includes("tourdebug")) {
        const log = (dbg.__tourLog ??= []);
        if (log.length < 8000) {
          log.push({
            t: Math.round(performance.now()), i: c.i, ph: phase.current, el: keyOf(el), last: keyOf(lastEl.current), cand: keyOf(cand.current.el),
            vis: vis.current, hold: Boolean(hold.current), held, fly: flying.current,
            p: [Math.round(p.x), Math.round(p.y), Math.round(p.w), Math.round(p.h)],
            g: goal.current ? [Math.round(goal.current.x), Math.round(goal.current.y)] : null,
            card: [Math.round(a.x), Math.round(a.y)], side: d.side,
          });
        }
      }

      if (arrow) {
        const sideName = showTarget && !d.docked ? d.side : "";
        arrow.dataset.side = sideName;
        arrow.style.opacity = arrived.current ? "1" : "0";
        const tcx = p.x + p.w / 2;
        const tcy = p.y + p.h / 2;
        const inset = half * (22 / 7);
        if (sideName === "top" || sideName === "bottom") {
          arrow.style.left = `${Math.min(Math.max(inset, tcx - a.x), cw - inset) - half}px`;
          arrow.style.top = sideName === "top" ? `${-half}px` : `${ch - half}px`;
        } else if (sideName) {
          arrow.style.top = `${Math.min(Math.max(inset, tcy - a.y), ch - inset) - half}px`;
          arrow.style.left = sideName === "left" ? `${-half}px` : `${cw - half}px`;
        }
      }
    };
    gsap.ticker.add(fn);
    return () => {
      gsap.ticker.remove(fn);
      gsap.killTweensOf([ringRef.current, cardRef.current, holeRef.current]);
      scrollTw.current?.kill();
    };
  }, []);

  // The user is in charge: touching, pressing or wheeling stops the tour's own scrolling immediately.
  useEffect(() => {
    let release = 0;
    const stop = () => {
      scrollTw.current?.kill();
      hold.current = null;
    };
    const down = () => {
      window.clearTimeout(release);
      pressing.current = true;
      stop();
    };
    const up = () => {
      window.clearTimeout(release);
      release = window.setTimeout(() => { pressing.current = false; }, 350);
    };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.addEventListener("wheel", stop, { capture: true, passive: true });
    window.addEventListener("touchmove", stop, { capture: true, passive: true });
    return () => {
      window.clearTimeout(release);
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      window.removeEventListener("wheel", stop, true);
      window.removeEventListener("touchmove", stop, true);
    };
  }, []);

  const sawText = useRef(false);
  useLayoutEffect(() => {
    if (!sawText.current) {
      sawText.current = true;
      return;
    }
    textsIn(0);
  }, [shown]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || entered.current) return;
    entered.current = true;
    if (reduced()) gsap.set(card, { autoAlpha: 1 });
    else gsap.fromTo(card, { autoAlpha: 0, scale: 0.94, y: 12 }, { autoAlpha: 1, scale: 1, y: 0, duration: 0.45, ease: "back.out(1.6)" });
  });

  useEffect(() => {
    const dot = dotsRef.current?.children[i];
    if (dot && !reduced()) gsap.fromTo(dot, { scaleX: 0.5 }, { scaleX: 1, duration: 0.7, ease: "elastic.out(1, 0.45)" });
    jump.current = false;
    unready.current = Boolean(step?.nav && step.path !== loc.pathname);
  }, [i]);

  useEffect(() => {
    if (!isNarrow()) return;
    window.dispatchEvent(new CustomEvent("flh-more", { detail: Boolean(step?.nav && MORE_NAV.includes(step.nav) && step.path !== loc.pathname) }));
  }, [step?.nav, step?.path, loc.pathname]);
  useEffect(() => () => { window.dispatchEvent(new CustomEvent("flh-more", { detail: false })); }, []);

  const ready = readyNow;
  if (!freshNow) unready.current = true;

  // Done: a short green beat, then the tour moves on by itself.
  useEffect(() => {
    if (!freshNow || !step || !steps || i >= steps.length - 1 || step.free || !unready.current || jump.current) return;
    const ring = ringRef.current;
    jump.current = true;
    ring?.classList.add("is-ok");
    const call = gsap.delayedCall(reduced() ? 0 : 0.55, () => {
      ring?.classList.remove("is-ok");
      setI((n) => n + 1);
    });
    return () => {
      call.kill();
      ring?.classList.remove("is-ok");
    };
  }, [freshNow, step, i, steps]);

  useEffect(() => {
    if (ready && nextRef.current && !reduced() && step?.id !== "dashboard") {
      gsap.fromTo(nextRef.current, { scale: 0.92 }, { scale: 1, duration: 0.5, ease: "back.out(3)" });
    }
  }, [ready, step?.id]);

  const hint = view ? note(view, at) : "";
  useEffect(() => {
    if (swapping.current) {
      swapping.current = false;
      return;
    }
    const el = cardRef.current?.querySelector(".tour-text");
    if (el && !reduced() && !gsap.isTweening(el)) gsap.fromTo(el, { autoAlpha: 0.2 }, { autoAlpha: 1, duration: 0.25, overwrite: "auto" });
  }, [hint]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector(".modal")) onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  if (!step || !view || !boot || !base.current) return null;
  const last = i === steps!.length - 1;
  const welcome = view.id === "intro";
  const chapters = [...new Set(steps!.map((s) => s.part))].filter((p) => p !== "start");
  const inPart = steps!.filter((s) => s.part === view.part);
  const partNo = inPart.findIndex((s) => s.id === view.id) + 1;
  const goOn = () => {
    if (jump.current) return;
    jump.current = true;
    if (last) onClose();
    else setI((n) => n + 1);
  };
  const chapter = chapterAt(steps!, i);
  const goChapter = () => {
    if (jump.current || chapter < 0) return;
    jump.current = true;
    setI(chapter);
  };
  const modalOpen = Boolean(document.querySelector(".modal"));
  const forward = welcome ? "Los geht's" : last ? "Fertig" : "Weiter";
  return createPortal(
    <>
      <div ref={holeRef} className="tour-hole" aria-hidden="true" />
      <div ref={ringRef} className="tour-ring" aria-hidden="true">
        <i /><i /><i /><i />
        <span className="tour-glint"><b /></span>
        <span ref={cueRef} className="tour-cue" />
      </div>
      <div ref={cardRef} className="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title">
        <span ref={arrowRef} className="tour-arrow" />
        <button type="button" className="tour-x" onClick={onClose}>Beenden</button>
        {welcome ? null : (
          <div ref={dotsRef} className="tour-segs" aria-hidden="true">
            {(chapters.length > 1 ? chapters : inPart.map((s) => s.id)).map((key, n) => {
              const on = chapters.length > 1 ? chapters.indexOf(view.part) === n : n === partNo - 1;
              const doneBar = chapters.length > 1 ? chapters.indexOf(view.part) > n : n < partNo - 1;
              return <i key={key} className={on ? "is-on" : doneBar ? "is-done" : ""} />;
            })}
          </div>
        )}
        <p id="tour-count" className="tour-count tour-swap">{countLabel(view, partNo, inPart.length)}</p>
        <p id="tour-title" className="tour-title tour-swap">{view.title}</p>
        <p className="tour-why tour-swap">{view.why}</p>
        {hint ? <p className="tour-text tour-swap">{hint}</p> : null}
        <div className="tour-actions tour-swap">
          {i > 0 ? <button type="button" className="btn outline" onClick={() => setI((n) => Math.max(0, n - 1))}>Zurück</button> : <span />}
          {chapter < 0 ? null : (
            <button type="button" className="btn outline tour-chapter" onClick={goChapter}>Überspringen</button>
          )}
          <button ref={nextRef} type="button" className={"btn tour-next" + (ready && !modalOpen ? "" : " is-skip")} disabled={Boolean(step.nav) && !ready} onClick={goOn}>
            {forward}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
