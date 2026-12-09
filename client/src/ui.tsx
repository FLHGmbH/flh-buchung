import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { api, useApi, type Bootstrap, type Booking, type Service, type ServiceCategory, type Staff, type StaffShift } from "./api";
import { busySpans, spansHit } from "../../server/slots.ts";
import { gsap, reduced, useGSAP } from "./motion";
import { useNarrow } from "./narrow";

const AV = ["#1b5561", "#348a8a", "#8359dd", "#b45309", "#0f766e", "#be185d"];
const EVENT = [
  { bg: "#dcfce7", edge: "#16a34a", title: "#166534", sub: "#15803d" },
  { bg: "#ffedd5", edge: "#ea580c", title: "#c2410c", sub: "#9a3412" },
  { bg: "#f3e8ff", edge: "#9333ea", title: "#7e22ce", sub: "#6b21a8" },
  { bg: "#def7f5", edge: "#128a8a", title: "#0f766e", sub: "#0d9488" },
  { bg: "#e0f2fe", edge: "#0284c7", title: "#075985", sub: "#0369a1" },
];
const SVC = [
  { bg: "#def7f5", fg: "#128a8a", bd: "#b2eee9" },
  { bg: "#eef0f3", fg: "#4b5563", bd: "transparent" },
  { bg: "#f3e8ff", fg: "#7e22ce", bd: "#e9d5ff" },
  { bg: "#ffedd5", fg: "#c2410c", bd: "#fed7aa" },
];

function hash(s: string, n: number) {
  const t = s ?? "";
  let x = 0;
  for (let i = 0; i < t.length; i++) x += t.charCodeAt(i);
  return x % n;
}

export function initial(name: string) {
  return ((name ?? "").trim()[0] || "?").toUpperCase();
}

function imageOk(file: File) {
  const named = /\.(png|jpe?g|webp)$/i.test(file.name);
  return (/^image\/(png|jpeg|webp)$/.test(file.type) || (!file.type && named)) && file.size <= 5_000_000;
}

// Preisliste: zusätzlich PDF, dafür 4 MB (Vercel lehnt größere Anfragen ab).
function listOk(file: File) {
  const named = /\.(pdf|png|jpe?g|webp)$/i.test(file.name);
  return (/^(application\/pdf|image\/(png|jpeg|webp))$/.test(file.type) || (!file.type && named)) && file.size <= 4_000_000;
}

export function ImageDrop({ label, busy, onFile, docs }: { label: string; busy?: boolean; onFile: (file: File) => void; docs?: boolean }) {
  const [over, setOver] = useState(false);
  const [note, setNote] = useState("");
  function take(file?: File) {
    if (!file || busy) return;
    if (!(docs ? listOk(file) : imageOk(file))) {
      setNote(docs ? "PDF, PNG, JPG oder WebP, max. 4 MB." : "PNG, JPG oder WebP, max. 5 MB.");
      return;
    }
    setNote("");
    onFile(file);
  }
  return (
    <label
      className={"drop" + (over ? " over" : "") + (busy ? " busy" : "")}
      onDragOver={(e) => { e.preventDefault(); if (!busy) setOver(true); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}
    >
      <input
        type="file"
        accept={docs ? "application/pdf,image/png,image/jpeg,image/webp" : "image/png,image/jpeg,image/webp"}
        disabled={!!busy}
        onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }}
      />
      <span className="drop-btn">{busy ? "Wird hochgeladen…" : over ? "Loslassen" : label}</span>
      <span className="drop-sub">{docs ? "oder hierher ziehen · PDF, PNG, JPG, WebP, max. 4 MB" : "oder hierher ziehen · PNG, JPG, WebP, max. 5 MB"}</span>
      {note ? <span className="drop-note" role="alert">{note}</span> : null}
    </label>
  );
}

export function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span className="avatar" style={{ width: `${size / 16}rem`, height: `${size / 16}rem`, fontSize: `${(size / 16) * 0.38}rem`, background: AV[hash(name, AV.length)] }}>
      {initial(name)}
    </span>
  );
}

export const STAFF_COLORS = ["#1b5561", "#348a8a", "#8359dd", "#b45309", "#0f766e", "#be185d"];

export function staffColor(s: { id: string; color?: string | null }) {
  return s.color && /^#[0-9a-f]{6}$/i.test(s.color) ? s.color.toLowerCase() : STAFF_COLORS[hash(s.id, STAFF_COLORS.length)];
}

function lum(hex: string) {
  const n = (i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return 0.2126 * n(0) + 0.7152 * n(1) + 0.0722 * n(2);
}

export function staffTone(hex?: string | null) {
  const edge = hex && /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : "#64748b";
  return { bg: `${edge}22`, edge, title: lum(edge) > 0.62 ? "#0f172a" : edge, sub: "#475569" };
}

export function eventTone(id: string) {
  return EVENT[hash(id, EVENT.length)];
}

export function svcTone(id: string) {
  return SVC[hash(id, SVC.length)];
}

export function euro(cents?: number | null) {
  if (cents == null) return "";
  return new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function euroInput(cents?: number | null) {
  if (cents == null) return "";
  return (cents / 100).toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

export function centsFromEuro(raw: string): number | null | false {
  const t = raw.trim().replace(/\s/g, "").replace("€", "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0 || n > 99_999) return false;
  return Math.round(n * 100);
}

export function priceLabel(s: { priceCents?: number | null; priceMaxCents?: number | null; priceFrom?: boolean }) {
  if (s.priceCents == null) return "";
  if (s.priceMaxCents != null) return `${euro(s.priceCents)}–${euro(s.priceMaxCents)}`;
  if (s.priceFrom) return `ab ${euro(s.priceCents)}`;
  return euro(s.priceCents);
}

export function serviceLine(s: { name: string; durationMin: number; priceCents?: number | null; priceMaxCents?: number | null; priceFrom?: boolean }) {
  const price = priceLabel(s);
  return price ? `${s.name} · ${s.durationMin} Min. · ${price}` : `${s.name} · ${s.durationMin} Min.`;
}

export function Modal({ title, onClose, wide, locked, children }: { title: string; onClose: () => void; wide?: boolean; locked?: boolean; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const { contextSafe } = useGSAP(() => {
    const back = root.current;
    const box = back?.querySelector(".modal");
    if (!back || !box || reduced()) return;
    gsap.fromTo(back, { opacity: 0 }, { opacity: 1, duration: 0.22, ease: "power2.out" });
    gsap.fromTo(box, { y: 18, opacity: 0, scale: 0.96 }, { y: 0, opacity: 1, scale: 1, duration: 0.34, ease: "back.out(0.7)", clearProps: "transform" });
  }, { scope: root });
  const close = contextSafe(() => {
    const back = root.current;
    const box = back?.querySelector(".modal");
    if (!back || !box || reduced()) {
      onClose();
      return;
    }
    gsap.timeline({ onComplete: onClose })
      .to(box, { y: 10, opacity: 0, scale: 0.98, duration: 0.18, ease: "power2.in" })
      .to(back, { opacity: 0, duration: 0.16, ease: "power2.in" }, "<");
  });
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (locked) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      const all = document.querySelectorAll(".modal-back");
      if (!root.current || all[all.length - 1] !== root.current) return;
      e.stopPropagation();
      closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [locked]);
  return createPortal(
    <div className="modal-back" ref={root} role="presentation">
      <div className={"modal" + (wide ? " is-wide" : "")} role="dialog" aria-modal={locked ? true : undefined} aria-labelledby={titleId}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          {locked ? null : (
            <button type="button" className="modal-x" onClick={close} aria-label="Schließen">
              <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
                <path d="M3 3l8 8M11 3L3 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PageHead({ title, aside, lead }: { title: string; aside?: ReactNode; lead?: string }) {
  const narrow = useNarrow();
  return (
    <header className="page-head">
      <div className="page-head-copy">
        <h1>{title}</h1>
        {lead && narrow && lead.length > 90 ? (
          <details className="lead-fold">
            <summary>Info zur Auswertung</summary>
            <p>{lead}</p>
          </details>
        ) : lead ? <p className="lead">{lead}</p> : null}
      </div>
      {aside}
    </header>
  );
}

type Off = { staffId: string; startsAt: string; endsAt: string };

export function staffBusy(
  staffId: string,
  start: Date,
  durationMin: number,
  ownBufferMin: number,
  bookings: Booking[],
  services: { id: string; bufferMin: number }[],
  timeOff: Off[],
  exceptId?: string,
  applyMin = 0,
  processMin = 0,
) {
  if (Number.isNaN(start.getTime())) return false;
  const end = new Date(start.getTime() + durationMin * 60_000);
  const own = busySpans(start, end, applyMin, processMin, ownBufferMin);
  for (const b of bookings) {
    if (b.staffId !== staffId || b.id === exceptId) continue;
    if (b.status !== "confirmed" && b.status !== "pending") continue;
    const buf = services.find((s) => s.id === b.serviceId)?.bufferMin ?? 0;
    const theirs = busySpans(new Date(b.startsAt), new Date(b.endsAt), b.applyMin ?? 0, b.processMin ?? 0, buf);
    if (spansHit(own, theirs)) return true;
  }
  for (const o of timeOff) {
    if (o.staffId !== staffId) continue;
    if (spansHit(own, [{ start: new Date(o.startsAt), end: new Date(o.endsAt) }])) return true;
  }
  return false;
}

export function onShift(shifts: StaffShift[] | undefined, staffId: string, date: string, time: string, durationMin: number) {
  const own = (shifts ?? []).filter((h) => h.staffId === staffId);
  if (!own.length || !date || !time) return true;
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return true;
  const js = new Date(y, m - 1, d).getDay();
  const weekday = js === 0 ? 7 : js;
  const [hh, mm] = time.split(":").map(Number);
  if (!Number.isInteger(hh) || !Number.isInteger(mm)) return true;
  const start = hh * 60 + mm;
  const end = start + durationMin;
  const mins = (hm: string) => {
    const [h, min] = hm.split(":").map(Number);
    return h * 60 + min;
  };
  return own.some((h) => h.weekday === weekday && mins(h.startHm) <= start && end <= mins(h.endHm));
}

export function firstOpen(
  staff: Staff[],
  services: Service[],
  date: string,
  time: string,
  bookings: Booking[],
  timeOff: Off[],
  shifts: StaffShift[] = [],
) {
  const start = new Date(`${date}T${time}`);
  const raw = services.filter((s) => s.active);
  const list = (raw.length ? raw : services)
    .map((s, i) => ({ s, i }))
    .sort((a, b) => b.s.staffIds.length - a.s.staffIds.length || a.i - b.i)
    .map((x) => x.s);
  for (const svc of list) {
    const who = staff.find(
      (s) =>
        s.active &&
        svc.staffIds.includes(s.id) &&
        onShift(shifts, s.id, date, time, svc.durationMin) &&
        !staffBusy(s.id, start, svc.durationMin, svc.bufferMin, bookings, services, timeOff, undefined, svc.applyMin, svc.processMin),
    );
    if (who) return { staffId: who.id, serviceId: svc.id };
  }
  return null;
}

export function coverService(services: Service[]) {
  const list = services.filter((s) => s.active);
  return [...(list.length ? list : services)].sort((a, b) => b.staffIds.length - a.staffIds.length)[0];
}

function localParts(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

function ghost(id: string, staffId: string, serviceId: string, start: Date, durationMin: number): Booking {
  return {
    id,
    staffId,
    serviceId,
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + durationMin * 60_000).toISOString(),
    guestName: "",
    guestEmail: "",
    guestPhone: "",
    note: "",
    status: "confirmed",
  };
}
function clock(iso: string, tz: string) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const parts = new Intl.DateTimeFormat("de-DE", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const hh = (parts.find((p) => p.type === "hour")?.value ?? "00").padStart(2, "0");
  const mm = (parts.find((p) => p.type === "minute")?.value ?? "00").padStart(2, "0");
  return { date, time: `${hh}:${mm}` };
}

export function isErasedGuest(b: { guestName: string; guestEmail: string; guestPhone: string; note: string }) {
  return b.guestName === "Gelöscht" && !b.guestEmail && !b.guestPhone && !b.note;
}

// Die Datenschutzerklärung für Gäste nennt den Betrieb als Verantwortlichen. Ohne Anschrift und E-Mail fehlt diese Angabe (Art. 13 Abs. 1 lit. a DSGVO).
export function ContactNotice() {
  const boot = useApi<Bootstrap>("/api/app/bootstrap");
  if (!boot || boot.tenant.privacyMode === "custom") return null;
  const { address, contactEmail } = boot.tenant;
  if ((address ?? "").trim() && (contactEmail ?? "").trim()) return null;
  return (
    <div className="hint contact-notice" role="note">
      <p>
        Für die Datenschutzerklärung deiner Gäste fehlen Anschrift und E-Mail-Adresse. Ohne sie steht dort nicht, wer verantwortlich ist.
        Trag sie unter <Link to="/app/zeiten">Unternehmen › Kontakt</Link> ein.
      </p>
    </div>
  );
}

export function BookingModal({
  staff,
  services,
  categories = [],
  booking,
  timezone = "Europe/Berlin",
  initial,
  occupied,
  shifts = [],
  onClose,
  onSaved,
}: {
  staff: Staff[];
  services: Service[];
  categories?: ServiceCategory[];
  booking?: Booking;
  timezone?: string;
  initial?: { staffId?: string; serviceId?: string; date?: string; time?: string };
  occupied?: { bookings: Booking[]; timeOff: Off[] };
  shifts?: StaffShift[];
  onClose: () => void;
  onSaved: (startsAt?: string) => void;
}) {
  const narrow = useNarrow();
  const start = booking ? clock(booking.startsAt, timezone) : null;
  const gone = booking?.status === "cancelled";
  const missed = booking?.status === "noshow";
  const [form, setForm] = useState({
    date: start?.date ?? initial?.date ?? "",
    time: start?.time ?? initial?.time ?? "09:00",
    staffId: booking?.staffId ?? initial?.staffId ?? staff[0]?.id ?? "",
    serviceId: booking?.serviceId ?? initial?.serviceId ?? services[0]?.id ?? "",
    guestName: booking?.guestName ?? "",
    guestEmail: booking?.guestEmail ?? "",
    guestPhone: booking?.guestPhone ?? "",
    note: booking?.note ?? "",
  });
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  const [askMiss, setAskMiss] = useState(false);
  const [askDrop, setAskDrop] = useState(false);
  const [askErase, setAskErase] = useState(false);
  const [extras, setExtras] = useState<{ key: number; serviceId: string; staffId: string }[]>([]);
  const svc = services.find((s) => s.id === form.serviceId);
  const linked = staff.filter((s) => s.active && svc?.staffIds.includes(s.id));
  const fits = (id: string, date = form.date, time = form.time, dur = svc?.durationMin ?? 0) => onShift(shifts, id, date, time, dur);
  const choices = staff.filter((s) => s.id === booking?.staffId || (linked.some((x) => x.id === s.id) && fits(s.id)));
  const startAt = new Date(`${form.date}T${form.time}`);
  const busyId = (id: string) =>
    Boolean(
      svc &&
        occupied &&
        staffBusy(id, startAt, svc.durationMin, svc.bufferMin, occupied.bookings, services, occupied.timeOff, booking?.id, svc.applyMin, svc.processMin),
    );
  const mineBusy = busyId(form.staffId);
  const mineOff = Boolean(svc && !fits(form.staffId));
  const who = staff.find((s) => s.id === form.staffId);
  const steps = !booking && svc && !Number.isNaN(startAt.getTime()) ? (() => {
    const drafts: Booking[] = [ghost("draft-0", form.staffId, svc.id, startAt, svc.durationMin)];
    let cursor = new Date(startAt.getTime() + (svc.durationMin + svc.bufferMin) * 60_000);
    return extras.flatMap((ex) => {
      const next = services.find((s) => s.id === ex.serviceId);
      if (!next) return [];
      const parts = localParts(cursor);
      const pool = staff.filter((s) => s.active && next.staffIds.includes(s.id));
      const books = [...(occupied?.bookings ?? []), ...drafts];
      const offOf = (id: string) => !onShift(shifts, id, parts.date, parts.time, next.durationMin);
      const busyOf = (id: string) => staffBusy(id, cursor, next.durationMin, next.bufferMin, books, services, occupied?.timeOff ?? [], undefined, next.applyMin, next.processMin);
      const free = pool.find((s) => s.id === (ex.staffId || form.staffId) && !offOf(s.id) && !busyOf(s.id)) ?? pool.find((s) => !offOf(s.id) && !busyOf(s.id));
      const staffId = ex.staffId && pool.some((s) => s.id === ex.staffId) ? ex.staffId : (free?.id ?? pool[0]?.id ?? "");
      const end = new Date(cursor.getTime() + next.durationMin * 60_000);
      if (staffId) drafts.push(ghost(`draft-${ex.key}`, staffId, next.id, cursor, next.durationMin));
      const row = { key: ex.key, serviceId: next.id, staffId, start: cursor, end, off: !staffId || offOf(staffId), busy: Boolean(staffId) && busyOf(staffId), choices: pool };
      cursor = new Date(end.getTime() + next.bufferMin * 60_000);
      return [row];
    });
  })() : [];
  const extraBad = steps.some((s) => s.off || s.busy);
  function pickWho(date: string, time: string, serviceId: string) {
    const next = services.find((s) => s.id === serviceId);
    if (!next) return form.staffId;
    const pool = staff.filter((s) => s.active && next.staffIds.includes(s.id));
    const ok = (s: Staff) =>
      onShift(shifts, s.id, date, time, next.durationMin) &&
      !staffBusy(s.id, new Date(`${date}T${time}`), next.durationMin, next.bufferMin, occupied?.bookings ?? [], services, occupied?.timeOff ?? [], booking?.id, next.applyMin, next.processMin);
    return (pool.find((s) => s.id === form.staffId && ok(s)) ?? pool.find(ok) ?? pool[0])?.id ?? form.staffId;
  }
  const payload = () => ({
    staffId: form.staffId,
    serviceId: form.serviceId,
    startsAt: new Date(`${form.date}T${form.time}`).toISOString(),
    guestName: form.guestName,
    guestEmail: form.guestEmail,
    guestPhone: form.guestPhone,
    note: form.note,
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (gone || missed) return;
    if (!booking && (mineOff || extraBad)) {
      setErr(mineOff ? `${who?.name ?? "Mitarbeiter"} arbeitet zu der Zeit nicht.` : "Eine weitere Leistung passt zeitlich nicht.");
      return;
    }
    setErr("");
    setPending(true);
    const made: string[] = [];
    try {
      const saved = booking ? await api.patchBooking(booking.id, payload()) : await api.addBooking(payload());
      if (!booking) {
        made.push(saved.booking.id);
        for (const step of steps) {
          const row = await api.addBooking({
            staffId: step.staffId,
            serviceId: step.serviceId,
            startsAt: step.start.toISOString(),
            guestName: form.guestName,
            guestEmail: form.guestEmail,
            guestPhone: form.guestPhone,
            note: form.note,
          });
          made.push(row.booking.id);
        }
      }
      onSaved(saved.booking.startsAt);
    } catch (ex) {
      await Promise.all(made.map((id) => api.cancelBooking(id).catch(() => undefined)));
      setErr(ex instanceof Error ? ex.message : "Termin konnte nicht gespeichert werden.");
    } finally {
      setPending(false);
    }
  }

  async function drop() {
    if (!booking || gone || missed) return;
    setErr("");
    setPending(true);
    try {
      await api.cancelBooking(booking.id);
      setAskDrop(false);
      onSaved();
    } catch (ex) {
      setAskDrop(false);
      setErr(ex instanceof Error ? ex.message : "Termin konnte nicht storniert werden.");
      setPending(false);
    }
  }

  async function exportGuestData() {
    if (!booking) return;
    setErr("");
    setPending(true);
    try {
      await api.exportGuest(booking.id);
    } catch (ex) {
      setErr(ex instanceof Error ? ex.message : "Die Datei konnte nicht erstellt werden.");
    } finally {
      setPending(false);
    }
  }

  async function eraseGuestData() {
    if (!booking) return;
    setErr("");
    setPending(true);
    try {
      await api.eraseGuest(booking.id);
      setAskErase(false);
      onSaved();
    } catch (ex) {
      setAskErase(false);
      setErr(ex instanceof Error ? ex.message : "Daten konnten nicht gelöscht werden.");
      setPending(false);
    }
  }

  async function markMissed(on: boolean) {
    if (!booking || gone) return;
    setErr("");
    setPending(true);
    try {
      await api.noshowBooking(booking.id, on);
      setAskMiss(false);
      onSaved(booking.startsAt);
    } catch (ex) {
      setAskMiss(false);
      setErr(ex instanceof Error ? ex.message : "Status konnte nicht gespeichert werden.");
      setPending(false);
    }
  }

  const guest = (booking?.guestName || "Dieser Gast").trim();
  return (
    <>
    <Modal title={booking ? "Termin" : "Neuer Termin"} onClose={onClose}>
      <form onSubmit={submit} data-tour="booking-form" data-id={booking?.id ?? ""}>
        {err ? <p className="err">{err}</p> : null}
        {!err && mineOff && who ? <p className="err">{who.name} arbeitet zu der Zeit nicht.</p> : null}
        {!err && !mineOff && mineBusy && who ? <p className="err">{who.name} ist zu der Zeit nicht frei.</p> : null}
        {!choices.length ? <p className="err">{linked.length ? "Zu der Zeit arbeitet niemand." : "Kein Mitarbeiter für diese Leistung."}</p> : null}
        {narrow && booking?.guestPhone?.trim() && !gone ? (
          <a className="btn outline call-btn" href={`tel:${booking.guestPhone.replace(/[^\d+]/g, "")}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z" /></svg>
            {booking.guestPhone.trim()} anrufen
          </a>
        ) : null}
        {gone ? <p className="err">Dieser Termin ist storniert.</p> : null}
        {missed ? <p className="err">Dieser Kunde ist nicht erschienen.</p> : null}
        <fieldset disabled={gone || missed || pending}>
          <div className="fields-2 fields-pair">
            <label className="field">
              <span>Datum</span>
              <input type="date" required value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value, staffId: pickWho(e.target.value, form.time, form.serviceId) })} />
            </label>
            <label className="field">
              <span>Uhrzeit</span>
              <input type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value, staffId: pickWho(form.date, e.target.value, form.serviceId) })} />
            </label>
          </div>
          <div className="fields-2">
            <label className="field">
              <span>Mitarbeiter</span>
              <select value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} required>
                {choices.map((s) => (
                  <option key={s.id} value={s.id} disabled={busyId(s.id) || !fits(s.id)}>
                    {s.name}{!fits(s.id) ? " · arbeitet nicht" : busyId(s.id) ? " · belegt" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Leistung</span>
              <select
                value={form.serviceId}
                onChange={(e) => {
                  const serviceId = e.target.value;
                  setForm({ ...form, serviceId, staffId: pickWho(form.date, form.time, serviceId) });
                }}
                required
              >
                {categories.length ? (
                  <>
                    {categories.map((c) => {
                      const rows = services.filter((s) => s.categoryId === c.id);
                      if (!rows.length) return null;
                      return (
                        <optgroup key={c.id} label={c.name}>
                          {rows.map((s) => (
                            <option key={s.id} value={s.id}>{serviceLine(s)}</option>
                          ))}
                        </optgroup>
                      );
                    })}
                    {services.some((s) => !s.categoryId) ? (
                      <optgroup label="Weitere">
                        {services.filter((s) => !s.categoryId).map((s) => (
                          <option key={s.id} value={s.id}>{serviceLine(s)}</option>
                        ))}
                      </optgroup>
                    ) : null}
                  </>
                ) : services.map((s) => (
                  <option key={s.id} value={s.id}>{serviceLine(s)}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="field term-gast">
            <span>Gast</span>
            <input required data-tour="guest-name" value={form.guestName} onChange={(e) => setForm({ ...form, guestName: e.target.value })} placeholder="Max Mustermann" />
          </label>
          <div className="fields-2">
            <label className="field">
              <span>E-Mail</span>
              <input type="email" value={form.guestEmail} onChange={(e) => setForm({ ...form, guestEmail: e.target.value })} placeholder="max@mustermann.de" />
            </label>
            <label className="field">
              <span>Telefon</span>
              <input type="tel" value={form.guestPhone} onChange={(e) => setForm({ ...form, guestPhone: e.target.value })} placeholder="0151 12345678" />
            </label>
          </div>
          <label className="field">
            <span>Notizen</span>
            <textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} placeholder="Zum Beispiel: kommt zehn Minuten später" />
            <small>Bitte keine Gesundheitsangaben, zum Beispiel Allergie, Schwangerschaft oder Haut.</small>
          </label>
          {!booking ? (
            <>
              {steps.map((step, i) => (
                <div className="more-svc" key={step.key}>
                  <p className="when">danach ab {step.start.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</p>
                  {step.off ? <p className="err">Zu der Zeit arbeitet niemand für diese Leistung.</p> : null}
                  {!step.off && step.busy ? <p className="err">Zu der Zeit ist niemand frei.</p> : null}
                  <div className="fields-2">
                    <label className="field">
                      <span>Weitere Leistung</span>
                      <select
                        value={step.serviceId}
                        onChange={(e) => setExtras(extras.map((x, j) => j === i ? { ...x, serviceId: e.target.value, staffId: "" } : x))}
                      >
                        {categories.length ? (
                          <>
                            {categories.map((c) => {
                              const rows = services.filter((s) => s.categoryId === c.id);
                              if (!rows.length) return null;
                              return (
                                <optgroup key={c.id} label={c.name}>
                                  {rows.map((s) => <option key={s.id} value={s.id}>{serviceLine(s)}</option>)}
                                </optgroup>
                              );
                            })}
                            {services.some((s) => !s.categoryId) ? (
                              <optgroup label="Weitere">
                                {services.filter((s) => !s.categoryId).map((s) => <option key={s.id} value={s.id}>{serviceLine(s)}</option>)}
                              </optgroup>
                            ) : null}
                          </>
                        ) : services.map((s) => <option key={s.id} value={s.id}>{serviceLine(s)}</option>)}
                      </select>
                    </label>
                    <label className="field">
                      <span>Mitarbeiter</span>
                      <select
                        value={step.staffId}
                        onChange={(e) => setExtras(extras.map((x, j) => j === i ? { ...x, staffId: e.target.value } : x))}
                      >
                        {step.choices.map((s) => {
                          const next = services.find((x) => x.id === step.serviceId);
                          const parts = localParts(step.start);
                          const off = !next || !onShift(shifts, s.id, parts.date, parts.time, next.durationMin);
                          const busy = Boolean(next) && staffBusy(s.id, step.start, next?.durationMin ?? 0, next?.bufferMin ?? 0, [...(occupied?.bookings ?? []), ...steps.slice(0, i).map((prev) => ghost(`draft-${prev.key}`, prev.staffId, prev.serviceId, prev.start, services.find((x) => x.id === prev.serviceId)?.durationMin ?? 0)), ghost("draft-0", form.staffId, form.serviceId, startAt, svc?.durationMin ?? 0)], services, occupied?.timeOff ?? [], undefined, next?.applyMin ?? 0, next?.processMin ?? 0);
                          return <option key={s.id} value={s.id} disabled={off || busy}>{s.name}{off ? " · arbeitet nicht" : busy ? " · belegt" : ""}</option>;
                        })}
                      </select>
                    </label>
                  </div>
                  <button type="button" className="btn quiet" onClick={() => setExtras(extras.filter((x) => x.key !== step.key))}>Entfernen</button>
                </div>
              ))}
              <button
                type="button"
                className="btn outline more-add"
                onClick={() => setExtras([...extras, { key: Date.now(), serviceId: services.find((s) => s.active)?.id ?? services[0]?.id ?? "", staffId: "" }])}
              >
                + weitere Leistung
              </button>
            </>
          ) : null}
        </fieldset>
        {booking && !isErasedGuest(booking) ? (
          <p className="guest-actions">
            <button type="button" className="linkish export-link" disabled={pending} onClick={exportGuestData}>Daten dieses Gastes exportieren</button>
            <button type="button" className="linkish erase-link" disabled={pending} onClick={() => setAskErase(true)}>Daten dieses Gastes löschen …</button>
          </p>
        ) : null}
        <div className={"modal-foot term-foot" + (gone ? "" : " is-split") + (booking && !gone && !missed ? " is-trio" : "")}>
          {booking && missed ? (
            <button type="button" className="btn outline" disabled={pending} onClick={() => markMissed(false)}>Doch gekommen</button>
          ) : null}
          {booking && !gone && !missed ? (
            <>
              <button type="button" className="btn amber" disabled={pending} onClick={() => setAskMiss(true)}>Nicht erschienen</button>
              <button type="button" className="btn danger-line" data-tour="cancel-booking" disabled={pending} onClick={() => setAskDrop(true)}>Stornieren</button>
            </>
          ) : (
            <button type="button" className="btn outline" onClick={onClose}>Schließen</button>
          )}
          {gone || missed ? null : (
            <button className="btn" data-tour="save-booking" disabled={pending || mineBusy || extraBad || !choices.length}>{pending ? "Speichern…" : booking ? "Speichern" : "Termin erstellen"}</button>
          )}
        </div>
      </form>
    </Modal>
    {askMiss && booking ? (
      <Modal title="Nicht erschienen" onClose={() => { if (!pending) setAskMiss(false); }}>
        <p className="ask-copy">{guest} als „nicht erschienen“ markieren?</p>
        <p className="ask-note">Der Termin bleibt sichtbar, die Uhrzeit wird frei.</p>
        <div className="modal-foot is-split">
          <button type="button" className="btn outline" disabled={pending} onClick={() => setAskMiss(false)}>Abbrechen</button>
          <button type="button" className="btn amber" disabled={pending} onClick={() => markMissed(true)}>{pending ? "Speichern…" : "Nicht erschienen"}</button>
        </div>
      </Modal>
    ) : null}
    {askErase && booking ? (
      <Modal title="Daten des Gastes löschen" onClose={() => { if (!pending) setAskErase(false); }}>
        <p className="ask-copy">Alle Daten von {guest} bei diesem Betrieb löschen?</p>
        <p className="ask-note">
          Name, E-Mail, Telefonnummer und Notiz aller Termine dieses Gastes (gleiche E-Mail-Adresse oder Telefonnummer) werden unwiderruflich entfernt.
          Die Termine bleiben ohne Namen in der Auswertung. Kommende Termine müssen vorher storniert sein.
        </p>
        <div className="modal-foot is-split">
          <button type="button" className="btn outline" disabled={pending} onClick={() => setAskErase(false)}>Abbrechen</button>
          <button type="button" className="btn danger" disabled={pending} onClick={eraseGuestData}>{pending ? "Löschen…" : "Endgültig löschen"}</button>
        </div>
      </Modal>
    ) : null}
    {askDrop && booking ? (
      <Modal title="Termin stornieren" onClose={() => { if (!pending) setAskDrop(false); }}>
        <p className="ask-copy">{guest} stornieren?</p>
        <p className="ask-note">Der Termin wird abgesagt und verschwindet aus dem Kalender.{booking.guestEmail.trim() ? " Der Gast bekommt eine Info-Mail." : ""}</p>
        <div className="modal-foot is-split">
          <button type="button" className="btn outline" disabled={pending} onClick={() => setAskDrop(false)}>Abbrechen</button>
          <button type="button" className="btn danger" data-tour="confirm-cancel" disabled={pending} onClick={drop}>{pending ? "Stornieren…" : "Stornieren"}</button>
        </div>
      </Modal>
    ) : null}
    </>
  );
}

export function Skel({ kind }: { kind: "cal" | "dash" | "table" | "staff" | "hours" | "lines" }) {
  const n = (count: number, className: string) => Array.from({ length: count }, (_, i) => <span key={i} className={"bone " + className} />);
  const body = kind === "dash" ? (
    <>
      <div className="page-head">
        <div className="page-head-copy">
          <span className="bone bone-h" />
          <span className="bone bone-lead" />
        </div>
      </div>
      <div className="stat-row four">{n(4, "bone-stat")}</div>
      <div className="dash-grid">{n(4, "bone-panel")}</div>
    </>
  ) : kind === "cal" ? (
    <>
      <div className="page-head"><span className="bone bone-h" /></div>
      <div className="skel-week">{n(7, "bone-col")}</div>
    </>
  ) : kind === "staff" ? (
    <>
      <div className="page-head"><span className="bone bone-h" /></div>
      <div className="staff-grid">{n(3, "bone-card")}</div>
    </>
  ) : kind === "hours" ? (
    <>
      <div className="page-head"><span className="bone bone-h" /></div>
      <div className="skel-stack">{n(7, "bone-hour")}</div>
    </>
  ) : kind === "lines" ? (
    <div className="skel-stack">{n(4, "bone-line")}</div>
  ) : (
    <>
      <div className="page-head"><span className="bone bone-h" /></div>
      <div className="card-table">{n(6, "bone-row")}</div>
    </>
  );
  if (kind === "lines") return <div role="status" aria-label="Laden">{body}</div>;
  return <div className={"page" + (kind === "dash" ? " wide" : "")} role="status" aria-label="Laden">{body}</div>;
}
