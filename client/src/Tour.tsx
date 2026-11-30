import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { useApi, type Booking, type Bootstrap } from "./api";
import { gsap, reduced } from "./motion";

type Step = { id: string; part: string; path: string; title: string; why: string; text: string; free?: boolean };
type Rect = { x: number; y: number; w: number; h: number };
type Base = { staff: number; cats: number; svcs: number; hours: number; ids: Set<string> };

const CHAPTER: Record<string, string> = {
  firm: "Unternehmen",
  staff: "Mitarbeiter",
  services: "Leistungen",
  calendar: "Kalender",
  dash: "Dashboard",
  termine: "Termine",
  off: "Abwesenheit",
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
    id: "staff", part: "staff", path: "/app/mitarbeiter",
    title: "Mitarbeiter",
    why: "Jeder Termin gehört einer Person. Ohne Mitarbeiter kann niemand gebucht werden.",
    text: "Klick auf + Mitarbeiter und lege dich oder dein Team an.",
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
    text: "Klick auf + Kategorie und lege deine erste an.",
  },
  {
    id: "service", part: "services", path: "/app/leistungen",
    title: "Leistung",
    why: "Eine Leistung bestimmt Dauer, Preis und wer sie machen darf.",
    text: "Klick auf + Leistung und lege deine erste an.",
  },
  {
    id: "cross", part: "services", path: "/app/leistungen",
    title: "Zusammen buchbar",
    why: "Passende Leistungen kann der Gast im Buchungsfenster dazubuchen.",
    text: "Im letzten Schritt einer Leistung wählst du bis zu drei dazu.",
  },
  {
    id: "booking", part: "calendar", path: "/app",
    title: "Termin",
    why: "So landet ein Termin im Kalender. Gäste buchen später genauso über deine Seite.",
    text: "Klick auf + Neuer Termin und lege einen Termin an.",
  },
  {
    id: "drag", part: "calendar", path: "/app",
    title: "Termin verschieben",
    why: "Einen Termin ziehst du auf eine andere Uhrzeit oder einen anderen Tag.",
    text: "Fass den Termin an und zieh ihn an die neue Stelle.",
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
    id: "abwesenheit", part: "off", path: "/app/abwesenheit", free: true,
    title: "Abwesenheit",
    why: "Urlaub und freie Tage sperren diese Person für neue Termine.",
    text: "Mit + Abwesenheit trägst du den Zeitraum ein.",
  },
];

function stepsFor(path: string) {
  if (path === "/app/dashboard") return STEPS;
  const page = STEPS.filter((s) => s.path === path);
  if (page.length) return page;
  return EXTRA.filter((s) => s.path === path);
}

function skipTo(list: Step[], index: number) {
  return index + 1 < list.length ? index + 1 : -1;
}

function checkTour() {
  const firm = stepsFor("/app/zeiten").map((s) => s.id).join(",");
  const full = stepsFor("/app/dashboard");
  const mail = full.findIndex((s) => s.id === "mail");
  if (firm !== "contact,hours,mail") throw new Error("page");
  if (full[0]?.id !== "contact" || full[skipTo(full, mail)]?.id !== "staff") throw new Error("order");
  if (full.some((s) => s.id.startsWith("go-")) || skipTo(full, full.length - 1) !== -1) throw new Error("skip");
  if (stepsFor("/app/termine")[0]?.id !== "termine" || stepsFor("/app/abwesenheit")[0]?.id !== "abwesenheit") throw new Error("extra");
  if (stepsFor("/app/datenschutz").length) throw new Error("empty");
}
checkTour();

function qs(name: string) {
  return document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
}

function formId() {
  return document.querySelector("[data-tour='booking-form']")?.getAttribute("data-id") ?? null;
}

function val(name: string) {
  return document.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[data-tour="${name}"]`)?.value.trim() ?? "";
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

function sectionOf(name: string) {
  const el = qs(name);
  const box = el?.closest("details");
  if (box instanceof HTMLDetailsElement) return box.open ? box : box.querySelector<HTMLElement>("summary");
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
  if (step.id === "dashboard") return qs("dashboard");
  if (step.id === "booking") {
    if (formId() !== "") return qs("add-booking");
    return done("guest-name") ? qs("save-booking") : qs("guest-name") ?? qs("save-booking");
  }
  if (step.id === "category") {
    if (qs("cat-name")) return done("cat-name") ? qs("save-category") : qs("cat-name");
    return qs("add-category");
  }
  if (step.id === "service") {
    const slide = slideOf();
    if (slide === "0") return qs("svc-name");
    if (slide === "1") return qs("svc-staff");
    if (slide === "2") return qs("svc-cross");
    return qs("add-service");
  }
  if (step.id === "cross") {
    if (slideOf() === "2") return qs("svc-cross");
    if (slideOf() !== null) return qs("save-service");
    return qs("add-service");
  }
  if (step.id === "drag") return document.querySelector<HTMLElement>(".day-col [data-tour='chip']") ?? qs("chip");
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
    if (CONTACT.some((n) => val(n))) return sectionOf("contact-address");
    return shownEl("contact-address");
  }
  if (step.id === "hours") return shownEl("hours");
  if (step.id === "mail") {
    if (document.activeElement === qs("mail-sign")) return shownEl("mail-sign");
    if (val("mail-sign")) return sectionOf("mail-sign");
    return shownEl("mail-sign");
  }
  if (qs("staff-name")) return done("staff-name") ? qs("save-staff") : qs("staff-name");
  return qs("add-staff");
}

const ENTRY = new Set(["add-staff", "add-category", "add-service", "add-booking"]);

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
function note(step: Step, ahead: boolean, at: string) {
  if (step.free || step.id === "drag" || step.id === "dashboard" || step.id === "cross") return "";
  if (ahead) {
    if (step.id === "contact") return "Wenn du willst: Daten prüfen oder ändern und speichern.";
    if (step.id === "hours") return "Wenn du willst: Tage prüfen und speichern.";
    if (step.id === "mail") return "Wenn du willst: den Text anpassen und speichern.";
    if (step.id === "staff") return "Wenn du willst: eine weitere Person anlegen.";
    if (step.id === "staff-hours") return "Wenn du willst: Zeiten im Zahnrad prüfen.";
    if (step.id === "category") return "Wenn du willst: eine weitere Kategorie anlegen.";
    if (step.id === "service") return "Wenn du willst: eine weitere Leistung anlegen.";
    if (step.id === "booking") return "Wenn du willst: einen weiteren Termin anlegen.";
    return "";
  }
  return cue(step, at);
}

function cue(step: Step, at: string) {
  if (step.id === "staff") {
    if (at === "save-staff") return "Speichern legt die Person an.";
    if (at === "staff-name") return val("staff-name") ? "Passt der Name? Dann klick auf Speichern." : "Trag den Namen der Person ein.";
    return step.text;
  }
  if (step.id === "category") {
    if (at === "save-category") return "Speichern legt die Kategorie an.";
    if (at === "cat-name") return val("cat-name") ? "Passt der Name? Dann klick auf Speichern." : "Trag den Namen der Kategorie ein.";
    return step.text;
  }
  if (step.id === "service") {
    if (at === "svc-name") return "Name, Dauer und Kategorie trägst du selbst ein. Danach Weiter im Formular.";
    if (at === "svc-staff") return "Wähl selbst, wer die Leistung machen darf. Danach Weiter im Formular.";
    if (at === "svc-cross") return "Hier steht Zusammen buchbar. Gleich dazu mehr.";
    return step.text;
  }
  if (step.id === "cross") {
    if (at === "svc-cross") return "Sobald mehrere Leistungen da sind, wählst du hier bis zu drei aus. Das ist Cross-Selling. Speichern legt die Leistung an.";
    if (at === "save-service") return "Weiter bis zum letzten Schritt. Dort steht Zusammen buchbar.";
    return step.text;
  }
  if (step.id === "drag") {
    return at === "chip" ? "Zieh den Termin auf eine andere Uhrzeit oder einen anderen Tag." : step.text;
  }
  if (step.id === "staff-hours") {
    if (at === "edit-staff") return "Klick auf das Zahnrad, um den Mitarbeiter zu bearbeiten.";
    if (at === "staff-custom") return "Haken setzen: eigene Arbeitszeiten statt der Öffnungszeiten.";
    if (at === "staff-shifts") return "Tag anhaken. Die Uhrzeit im Balken per Doppelklick ändern. Eine Pause darunter ist gesperrt.";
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

function did(step: Step, boot: Bootstrap, rows: Booking[], base: Base) {
  if (step.free || step.id === "dashboard" || step.id === "drag" || step.id === "cross") return false;
  if (step.id === "staff") return boot.staff.length > base.staff;
  if (step.id === "staff-hours") return saved("staff-saved");
  if (step.id === "category") return boot.categories.length > base.cats;
  if (step.id === "service") return slideOf() === "2" || boot.services.length > base.svcs;
  if (step.id === "booking") return rows.some((b) => !base.ids.has(b.id) && b.status !== "cancelled");
  if (step.id === "contact") return saved("save-contact");
  if (step.id === "hours") return saved("save-hours");
  if (step.id === "mail") return saved("save-mail");
  return false;
}

function known(step: Step, boot: Bootstrap, base: Base) {
  if (step.free || step.id === "dashboard" || step.id === "drag" || step.id === "cross") return true;
  if (step.id === "staff") return base.staff > 0;
  if (step.id === "staff-hours") return base.hours > 0;
  if (step.id === "category") return base.cats > 0;
  if (step.id === "service") return base.svcs > 0;
  if (step.id === "booking") return base.ids.size > 0;
  if (step.id === "contact") return CONTACT.some((n) => val(n));
  if (step.id === "hours") return boot.hours.length > 0;
  if (step.id === "mail") return val("mail-sign") !== "";
  return false;
}

function place(r: Rect, w: number, h: number) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const gap = 14;
  const m = document.querySelector(".modal")?.getBoundingClientRect();
  const side = m && m.right + gap + w <= vw - 12 ? m.right + gap : m && m.left - gap - w >= 12 ? m.left - gap - w : null;
  if (side !== null && m) return { x: side, y: Math.min(Math.max(12, r.y + r.h / 2 - h / 2), vh - h - 12) };
  let y = r.y + r.h + gap;
  let x = Math.min(Math.max(12, r.x), vw - w - 12);
  if (y + h > vh - 12) y = Math.max(12, r.y - gap - h);
  const over = y < r.y + r.h && y + h > r.y && x < r.x + r.w && x + w > r.x;
  if (over && r.x + r.w + gap + w <= vw - 12) x = r.x + r.w + gap;
  else if (over && r.x - gap - w >= 12) x = r.x - gap - w;
  return { x, y };
}

export function Tour({ onClose }: { onClose: () => void }) {
  const loc = useLocation();
  const boot = useApi<Bootstrap>("/api/app/bootstrap");
  const list = useApi<{ bookings: Booking[] }>("/api/app/bookings");
  const [steps, setSteps] = useState<Step[] | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(0);
  const [at, setAt] = useState("");
  const [, setTick] = useState(0);
  const base = useRef<Base | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const holeRef = useRef<SVGRectElement>(null);
  const dimRef = useRef<SVGSVGElement>(null);
  const arrowRef = useRef<HTMLSpanElement>(null);
  const dotsRef = useRef<HTMLDivElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const pos = useRef({ x: 0, y: 0, w: 0, h: 0, on: false });
  const fly = useRef({ p: 1, from: { x: 0, y: 0, w: 0, h: 0 } });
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
  const goPage = useNavigate();

  const step = steps?.[i];
  const view = steps?.[shown];
  const rows = list?.bookings ?? [];
  const freshNow = Boolean(step && boot && base.current && did(step, boot, rows, base.current));
  const readyNow = freshNow || Boolean(step && boot && base.current && known(step, boot, base.current));
  const ctx = useRef({ step, boot, i, path: loc.pathname, ready: readyNow });
  ctx.current = { step, boot, i, path: loc.pathname, ready: readyNow };
  // New step waits at the old spot until its own target exists, then flies once.
  if (steps && stepMark.current !== i) {
    stepMark.current = i;
    phase.current = "wait";
    since.current = 0;
  }

  useEffect(() => {
    if (steps || !boot || !list) return;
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
      ids: new Set(list.bookings.filter((b) => b.status !== "cancelled").map((b) => b.id)),
    };
    setSteps(picked);
  }, [boot, list, steps, onClose]);

  const sent = useRef("");
  useEffect(() => {
    if (!step?.path || sent.current === step.path) return;
    sent.current = step.path;
    if (step.path !== loc.pathname) goPage(step.path);
  }, [step?.path, goPage, loc.pathname]);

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
    gsap.fromTo(texts(), { autoAlpha: 0, y: 8 }, { autoAlpha: 1, y: 0, duration: 0.38, stagger: 0.06, delay, ease: "power2.out", overwrite: true });
  };

  // One ticker moves ring, dim hole and card. No tween restarts when the target moves.
  useEffect(() => {
    const ease = gsap.parseEase("expo.inOut");
    const land = () => {
      const ring = ringRef.current;
      if (!ring || reduced()) return;
      gsap.fromTo(ring, { scale: 0.95 }, { scale: 1, duration: 0.5, ease: "back.out(2.2)", overwrite: "auto" });
      gsap.fromTo(ring.querySelectorAll("i"), { scale: 0.4, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 0.35, stagger: 0.04, ease: "back.out(2)" });
      gsap.fromTo(ring.querySelector(".tour-glint b"), { xPercent: -140, autoAlpha: 0.9 }, { xPercent: 260, autoAlpha: 0, duration: 0.8, ease: "power2.inOut" });
      if (ctx.current.step?.id === "dashboard" && document.querySelector(".stat-row .stat")) {
        gsap.fromTo(".stat-row .stat", { y: 0 }, { y: -6, duration: 0.25, yoyo: true, repeat: 1, stagger: 0.08, delay: 0.2, ease: "power2.out", clearProps: "transform" });
      }
    };
    const fn = (_t: number, dt: number) => {
      const c = ctx.current;
      const ring = ringRef.current;
      const card = cardRef.current;
      const hole = holeRef.current;
      const dim = dimRef.current;
      const arrow = arrowRef.current;
      if (!c.step || !c.boot || !ring || !card || !hole || !dim) return;
      const quick = reduced();
      const p = pos.current;
      const f = fly.current;
      const free = Boolean(c.step.free);
      const here = free || c.path === c.step.path;
      if (!here) since.current = 0;
      else if (!since.current) since.current = performance.now();
      const el = here ? spot(c.step) : null;
      const rectOf = (e: HTMLElement | null | undefined): Rect | null => {
        const b = e?.getBoundingClientRect();
        return b && b.width ? { x: b.left - 8, y: b.top - 8, w: b.width + 16, h: b.height + 16 } : null;
      };
      const t = rectOf(el);
      const modal = Boolean(document.querySelector(".modal"));
      if (modal !== lit.current) {
        lit.current = modal;
        ring.classList.toggle("is-lit", modal);
      }

      const begin = (to: Rect, delay: number, dur: number) => {
        gsap.killTweensOf(f);
        if (!p.on || quick) {
          Object.assign(p, to, { on: true });
          f.p = 1;
          land();
          return;
        }
        f.from = { x: p.x, y: p.y, w: p.w, h: p.h };
        f.p = 0;
        gsap.to(f, { p: 1, delay, duration: dur, ease: "none", onComplete: land });
      };
      const show = () => {
        if (vis.current) return;
        vis.current = true;
        gsap.to(ring, { autoAlpha: 1, duration: quick ? 0 : 0.25, overwrite: "auto" });
      };
      // Text swaps in the same breath as the flight, after the target is on screen.
      const commit = (node: HTMLElement | null) => {
        lastEl.current = node;
        const key = spotKey(node);
        const stepI = c.i;
        if (shownRef.current !== stepI) {
          shownRef.current = stepI;
          swapping.current = true;
          setShown(stepI);
        }
        if (atRef.current !== key) {
          atRef.current = key;
          setAt(key);
        }
      };
      const aim = (node: HTMLElement) => {
        node.scrollIntoView({ block: "nearest", inline: "nearest" });
        return rectOf(node);
      };

      if (phase.current === "wait" && (t || free) && since.current && performance.now() - since.current > (quick ? 0 : 32)) {
        phase.current = "idle";
        const aimed = el ? aim(el) : null;
        commit(el);
        if (aimed) {
          show();
          begin(aimed, 0, 0.55);
        } else textsIn(0);
      } else if (phase.current === "idle") {
        let to = t;
        if (t && el) {
          if (!vis.current) {
            show();
            const aimed = aim(el) ?? t;
            begin(aimed, 0, 0.45);
            to = aimed;
            commit(el);
          } else if (el !== lastEl.current) {
            const old = lastEl.current;
            if (cand.current.el !== el) cand.current = { el, at: performance.now() };
            // ponytail: 2s so a save refresh can advance the step before we accept the + button. Abbrechen still returns after that.
            const rewind = rewindToEntry(old, el);
            if (rewind && (c.ready || performance.now() - cand.current.at < (quick ? 0 : 2000))) {
              to = { x: p.x, y: p.y, w: p.w, h: p.h };
            } else if (rewind || !old?.isConnected || performance.now() - cand.current.at > (quick ? 0 : 450)) {
              const aimed = aim(el) ?? t;
              begin(aimed, 0, 0.5);
              to = aimed;
              commit(el);
            } else to = rectOf(old) ?? t;
          }
          if (f.p < 1 && to) {
            const e = ease(f.p);
            p.x = f.from.x + (to.x - f.from.x) * e;
            p.y = f.from.y + (to.y - f.from.y) * e;
            p.w = f.from.w + (to.w - f.from.w) * e;
            p.h = f.from.h + (to.h - f.from.h) * e;
          } else if (to) {
            const k = quick ? 1 : 1 - Math.exp(-dt / 40);
            p.x += (to.x - p.x) * k;
            p.y += (to.y - p.y) * k;
            p.w += (to.w - p.w) * k;
            p.h += (to.h - p.h) * k;
          }
        } else if (vis.current) {
          vis.current = false;
          gsap.to(ring, { autoAlpha: 0, duration: quick ? 0 : 0.2, overwrite: "auto" });
        }
      }

      if (p.on) {
        ring.style.translate = `${p.x}px ${p.y}px`;
        ring.style.width = `${p.w}px`;
        ring.style.height = `${p.h}px`;
        hole.setAttribute("x", String(p.x));
        hole.setAttribute("y", String(p.y));
        hole.setAttribute("width", String(free ? 0 : Math.max(0, p.w)));
        hole.setAttribute("height", String(free ? 0 : Math.max(0, p.h)));
      }
      const wantDim = (vis.current || (free && phase.current === "idle")) && !modal;
      if (wantDim !== dimOn.current) {
        dimOn.current = wantDim;
        gsap.to(dim, { opacity: wantDim ? 1 : 0, duration: quick ? 0 : 0.3, overwrite: "auto" });
      }

      const w = card.offsetWidth;
      const h = card.offsetHeight;
      const d = p.on && !free && vis.current ? place(p, w, h) : { x: (window.innerWidth - w) / 2, y: (window.innerHeight - h) / 2 };
      const a = cardAt.current;
      if (!a.set || quick) {
        a.x = d.x;
        a.y = d.y;
        a.set = true;
      } else {
        const k = 1 - Math.exp(-dt / (f.p < 1 ? 45 : 110));
        a.x += (d.x - a.x) * k;
        a.y += (d.y - a.y) * k;
      }
      card.style.translate = `${a.x}px ${a.y}px`;

      if (arrow) {
        const tcx = p.x + p.w / 2;
        const tcy = p.y + p.h / 2;
        let side = "";
        if (p.on && vis.current) {
          if (a.y >= p.y + p.h - 2) side = "top";
          else if (a.y + h <= p.y + 2) side = "bottom";
          else if (a.x >= p.x + p.w - 2) side = "left";
          else if (a.x + w <= p.x + 2) side = "right";
        }
        arrow.dataset.side = side;
        const half = arrow.offsetWidth / 2 || 7;
        const inset = half * (22 / 7);
        if (side === "top" || side === "bottom") {
          arrow.style.left = `${Math.min(Math.max(inset, tcx - a.x), w - inset) - half}px`;
          arrow.style.top = side === "top" ? `${-half}px` : `${h - half}px`;
        } else if (side) {
          arrow.style.top = `${Math.min(Math.max(inset, tcy - a.y), h - inset) - half}px`;
          arrow.style.left = side === "left" ? `${-half}px` : `${w - half}px`;
        }
      }
    };
    gsap.ticker.add(fn);
    return () => {
      gsap.ticker.remove(fn);
      gsap.killTweensOf([fly.current, ringRef.current, cardRef.current, dimRef.current]);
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
    unready.current = false;
  }, [i]);

  const ready = readyNow;
  if (!ready) unready.current = true;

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

  const ahead = Boolean(view && boot && base.current && known(view, boot, base.current) && !did(view, boot, rows, base.current));
  const hint = view ? note(view, ahead, at) : "";
  useEffect(() => {
    if (swapping.current) {
      swapping.current = false;
      return;
    }
    const el = cardRef.current?.querySelector(".tour-text");
    if (el && !reduced()) gsap.fromTo(el, { autoAlpha: 0.2 }, { autoAlpha: 1, duration: 0.25, overwrite: "auto" });
  }, [hint]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  if (!step || !view || !boot || !base.current) return null;
  const last = i === steps!.length - 1;
  const parts = [...new Set(steps!.map((s) => s.part))];
  const inPart = steps!.filter((s) => s.part === view.part);
  const partNo = inPart.findIndex((s) => s.id === view.id) + 1;
  const goOn = () => {
    if (jump.current) return;
    jump.current = true;
    if (last) onClose();
    else setI((n) => n + 1);
  };
  const forward = last ? (ready ? "Fertig" : "Überspringen") : ready ? "Weiter" : "Überspringen";
  return createPortal(
    <>
      <svg ref={dimRef} className="tour-dim" aria-hidden="true">
        <defs>
          <mask id="tour-hole">
            <rect width="100%" height="100%" fill="#fff" />
            <rect ref={holeRef} rx="14" fill="#000" />
          </mask>
        </defs>
        <rect width="100%" height="100%" fill="rgba(13, 59, 67, 0.55)" mask="url(#tour-hole)" />
      </svg>
      <div ref={ringRef} className="tour-ring" aria-hidden="true">
        <i /><i /><i /><i />
        <span className="tour-glint"><b /></span>
      </div>
      <div ref={cardRef} className="tour-card" role="dialog" aria-modal="false" aria-labelledby="tour-title">
        <span ref={arrowRef} className="tour-arrow" />
        <button type="button" className="tour-x" onClick={onClose}>Beenden</button>
        <div ref={dotsRef} className="tour-segs" aria-hidden="true">
          {(parts.length > 1 ? parts : inPart.map((s) => s.id)).map((key, n) => {
            const on = parts.length > 1 ? parts.indexOf(view.part) === n : n === partNo - 1;
            const doneBar = parts.length > 1 ? parts.indexOf(view.part) > n : n < partNo - 1;
            return <i key={key} className={on ? "is-on" : doneBar ? "is-done" : ""} />;
          })}
        </div>
        <p id="tour-count" className="tour-count tour-swap">{CHAPTER[view.part] ?? view.title} · {partNo} von {inPart.length}</p>
        <p id="tour-title" className="tour-title tour-swap">{view.title}</p>
        <p className="tour-why tour-swap">{view.why}</p>
        {hint ? <p className="tour-text tour-swap">{hint}</p> : null}
        <div className="tour-actions tour-swap">
          {i > 0 ? <button type="button" className="btn outline" onClick={() => setI((n) => Math.max(0, n - 1))}>Zurück</button> : <span />}
          <button ref={nextRef} type="button" className={"btn tour-next" + (ready ? "" : " is-skip")} onClick={goOn}>
            {forward}
          </button>
        </div>
      </div>
    </>,
    document.body,
  );
}
