import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { api, useApi, useFresh, type Bootstrap, type Booking, type GoogleLink, type StaffShift, type TimeOff } from "./api";
import { matchTpl } from "./catalog";
import { gsap, reduced, useGSAP } from "./motion";
import { brandHex, brandOf } from "../../server/brand.ts";
import { phoneKey } from "../../server/guest.ts";
import { Avatar, BookingModal, centsFromEuro, euroInput, firstOpen, ImageDrop, Modal, PageHead, priceLabel, Skel, STAFF_COLORS, staffColor, svcTone } from "./ui";

function useBoot() {
  return useApi<Bootstrap>("/api/app/bootstrap");
}

function ColorPick({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <label className="field">
      <span>Farbe</span>
      <div className="swatches">
        {STAFF_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            className={value === c ? "on" : ""}
            style={{ background: c }}
            aria-label={`Farbe ${c}`}
            aria-pressed={value === c}
            onClick={() => onChange(c)}
          />
        ))}
        <input type="color" value={value} aria-label="Eigene Farbe" onChange={(e) => onChange(e.target.value)} />
      </div>
    </label>
  );
}

const CI_COLORS = ["#006478", "#1b5561", "#0f766e", "#1d4e89", "#3730a3", "#8359dd", "#be185d", "#b45309", "#9a3412", "#3f6212"];

function siteBits(raw: string) {
  const v = raw.trim();
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!u.hostname.includes(".")) return null;
    const path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    return { href: u.toString(), label: `${u.host.replace(/^www\./, "")}${path}` };
  } catch {
    return null;
  }
}

function MailSample({ name, logo, image, sign, site, ground, wash, link }: {
  name: string;
  logo?: string | null;
  image?: string | null;
  sign: string;
  site: string;
  ground: string;
  wash: string;
  link: string;
}) {
  const home = siteBits(site);
  const bye = sign.trim();
  return (
    <aside className="firm-side" aria-label="Beispielmail">
      <p className="mail-kicker">Beispielmail</p>
      <div className="mail-sheet" style={{ background: ground }}>
        <div className="mail-card">
          {logo ? <img className="mail-logo" src={logo} alt="" /> : null}
          <p className="mail-salon">{name}</p>
          <p className="mail-lead">Hallo Anna, dein Termin ist bestätigt.</p>
          <div className="mail-rows" style={{ background: wash }}>
            <div><span>Leistung</span><strong>Schnitt bei Anna</strong></div>
            <div><span>Zeit</span><strong>21.10.2026 14:00–14:45</strong></div>
          </div>
          <p className="mail-note">Mit einem Klick auf termin.ics im Anhang trägst du den Termin in deinen Kalender ein.</p>
          {home ? <p className="mail-home">Unsere Homepage<br /><a href={home.href} style={{ color: link }} target="_blank" rel="noreferrer">{home.label}</a></p> : null}
          <p className="mail-stop">Termin verschieben/stornieren</p>
          {bye ? <p className="mail-sign">{bye}</p> : null}
          {image ? <img className="mail-shot" src={image} alt="" /> : null}
        </div>
        <p className="mail-flh">
          <img src="/kalendaa.svg" alt="" width={28} height={31} />
          Powered by FLH - Kalender
        </p>
      </div>
    </aside>
  );
}

const DAYS = ["", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const WD = ["", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

function shiftLine(rows: { weekday: number; startHm: string; endHm: string }[]) {
  if (!rows.length) return "Wie der Betrieb";
  const by = new Map<number, { startHm: string; endHm: string }[]>();
  for (const r of rows) {
    const list = by.get(r.weekday) ?? [];
    list.push(r);
    by.set(r.weekday, list);
  }
  return [...by.keys()].sort((a, b) => a - b).map((day) => {
    const list = by.get(day)!.sort((a, b) => a.startHm.localeCompare(b.startHm));
    if (list.length === 2 && list[0].endHm < list[1].startHm) {
      return `${WD[day]} ${list[0].startHm}–${list[1].endHm}, Pause ${list[0].endHm}–${list[1].startHm}`;
    }
    return list.map((r) => `${WD[day]} ${r.startHm}–${r.endHm}`).join(" · ");
  }).join(" · ");
}

const TRACK_FROM = 0;
const TRACK_TO = 24 * 60;

function hmMins(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function normHm(raw: string) {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${m[2]}`;
}

function shiftBlock(startHm: string, endHm: string) {
  const a = hmMins(startHm);
  const b = hmMins(endHm);
  if (b <= a) return null;
  const span = TRACK_TO - TRACK_FROM;
  const top = Math.max(0, Math.min(span, a - TRACK_FROM));
  const bot = Math.max(0, Math.min(span, b - TRACK_FROM));
  if (bot <= top) return null;
  return { top: `${(top / span) * 100}%`, height: `${((bot - top) / span) * 100}%` };
}

function hm(mins: number) {
  return `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
}

function hmOpts(fromMin: number, toMin: number, current: string) {
  const out: string[] = [];
  const start = Math.ceil(Math.max(0, fromMin) / 15) * 15;
  const end = Math.floor(Math.min(23 * 60 + 45, toMin) / 15) * 15;
  for (let m = start; m <= end; m += 15) out.push(hm(m));
  if (current && !out.includes(current)) {
    out.push(current);
    out.sort();
  }
  return out;
}

function HmPick({
  label,
  caption,
  value,
  empty,
  from = 0,
  to = 23 * 60 + 45,
  onChange,
}: {
  label: string;
  caption: string;
  value: string;
  empty?: string;
  from?: number;
  to?: number;
  onChange: (v: string) => void;
}) {
  const opts = hmOpts(from, to, value);
  return (
    <label className={"hm-field" + (value ? "" : " is-empty")}>
      <span aria-hidden="true">{caption}</span>
      <strong aria-hidden="true">
        {value || empty || "–"}
        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </strong>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {empty ? <option value="">{empty}</option> : null}
        {opts.map((t) => <option key={t} value={t}>{t}</option>)}
      </select>
    </label>
  );
}

function otherBlocks(
  staffId: string,
  staff: { id: string; active: boolean }[],
  shop: { weekday: number; startHm: string; endHm: string }[],
  shifts: StaffShift[],
) {
  const out: Record<number, { top: string; height: string }[]> = {};
  for (const weekday of [1, 2, 3, 4, 5, 6, 7]) {
    const windows: { start: number; end: number }[] = [];
    for (const s of staff) {
      if (s.id === staffId || !s.active) continue;
      const own = shifts.filter((h) => h.staffId === s.id);
      const rows = own.length ? own.filter((h) => h.weekday === weekday) : shop.filter((h) => h.weekday === weekday);
      for (const r of rows) {
        const start = hmMins(r.startHm);
        const end = hmMins(r.endHm);
        if (end > start) windows.push({ start, end });
      }
    }
    windows.sort((a, b) => a.start - b.start);
    const merged: { start: number; end: number }[] = [];
    for (const w of windows) {
      const last = merged.at(-1);
      if (last && w.start <= last.end) last.end = Math.max(last.end, w.end);
      else merged.push({ ...w });
    }
    out[weekday] = merged.flatMap((w) => {
      const block = shiftBlock(hm(w.start), hm(w.end));
      return block ? [block] : [];
    });
  }
  return out;
}

function shiftRows(saved: StaffShift[], shop: { weekday: number; startHm: string; endHm: string }[]) {
  return [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const rows = saved.filter((x) => x.weekday === weekday).sort((a, b) => a.startHm.localeCompare(b.startHm));
    const shopDay = shop.find((x) => x.weekday === weekday);
    const startHm = rows[0]?.startHm ?? shopDay?.startHm ?? "09:00";
    const endHm = rows.at(-1)?.endHm ?? shopDay?.endHm ?? "18:00";
    const gap = rows.length === 2 && rows[0].endHm < rows[1].startHm;
    return {
      weekday,
      open: rows.length > 0,
      startHm,
      endHm,
      pauseStart: gap ? rows[0].endHm : "",
      pauseEnd: gap ? rows[1].startHm : "",
    };
  });
}
const REASONS = ["Urlaub", "Krankheit", "Fortbildung", "Privat"];

function when(iso: string) {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit" }).format(d);
  return { day, time };
}

function offLast(iso: string) {
  const d = new Date(iso);
  if (d.getHours() === 0 && d.getMinutes() === 0 && d.getSeconds() === 0 && d.getMilliseconds() === 0) d.setDate(d.getDate() - 1);
  return d;
}

function offLabel(a: string, b: string) {
  const fmt = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  return `${fmt.format(new Date(a))} – ${fmt.format(offLast(b))}`;
}

function noShowPeople(rows: Booking[]) {
  const people: { id: string; name: string; email: string; phone: string; last: string; n: number }[] = [];
  for (const b of rows) {
    if (b.status !== "noshow") continue;
    const mail = b.guestEmail.trim().toLowerCase();
    const tel = phoneKey(b.guestPhone);
    const hit = people.find((p) => (mail && p.email.trim().toLowerCase() === mail) || (tel.length >= 8 && phoneKey(p.phone) === tel));
    if (!hit) {
      people.push({ id: b.id, name: b.guestName, email: b.guestEmail, phone: b.guestPhone, last: b.startsAt, n: 1 });
      continue;
    }
    hit.n += 1;
    if (!hit.email && b.guestEmail) hit.email = b.guestEmail;
    if (!hit.phone && b.guestPhone) hit.phone = b.guestPhone;
    if (b.startsAt > hit.last) {
      hit.last = b.startsAt;
      hit.id = b.id;
      if (b.guestName) hit.name = b.guestName;
    }
  }
  return people.sort((a, b) => b.last.localeCompare(a.last));
}

function timesOf(rows: Booking[], q: string, now = Date.now(), pick?: { staffId?: string; serviceId?: string; status?: string }) {
  const s = q.trim().toLowerCase();
  let base = s ? rows.filter((b) => `${b.guestName} ${b.guestEmail} ${b.guestPhone}`.toLowerCase().includes(s)) : rows;
  if (pick?.staffId) base = base.filter((b) => b.staffId === pick.staffId);
  if (pick?.serviceId) base = base.filter((b) => b.serviceId === pick.serviceId);
  if (pick?.status) base = base.filter((b) => b.status === pick.status);
  const at = (b: Booking) => new Date(b.startsAt).getTime();
  return {
    next: base.filter((b) => at(b) >= now).sort((a, b) => at(a) - at(b)),
    past: base.filter((b) => at(b) < now).sort((a, b) => at(b) - at(a)),
  };
}

function checkTimes() {
  const now = new Date("2026-11-26T12:00:00").getTime();
  const row = (startsAt: string) => ({ startsAt, guestName: "A", guestEmail: "", guestPhone: "" }) as Booking;
  const got = timesOf([row("2026-11-27T09:00:00"), row("2026-11-26T09:00:00"), row("2026-11-26T15:00:00")], "", now);
  const next = got.next.map((b) => b.startsAt).join(",");
  if (next !== "2026-11-26T15:00:00,2026-11-27T09:00:00" || got.past[0]?.startsAt !== "2026-11-26T09:00:00") throw new Error("times");
  const tagged = [
    { ...row("2026-11-27T09:00:00"), staffId: "a", serviceId: "cut", status: "confirmed" },
    { ...row("2026-11-26T09:00:00"), staffId: "b", serviceId: "color", status: "cancelled" },
  ] as Booking[];
  const onlyA = timesOf(tagged, "", now, { staffId: "a", serviceId: "cut", status: "confirmed" });
  if (onlyA.next.length !== 1 || onlyA.past.length) throw new Error("booking filter");
  const opts = hmOpts(555, 600, "09:20");
  if (opts.join(",") !== "09:15,09:20,09:30,09:45,10:00") throw new Error("hmOpts");
}
checkTimes();

function nextOff(staffId: string, rows: TimeOff[]) {
  const now = Date.now();
  return rows
    .filter((o) => o.staffId === staffId && new Date(o.endsAt).getTime() > now)
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime())[0];
}

export function BookingsPage() {
  const boot = useBoot();
  const list = useApi<{ bookings: Booking[] }>("/api/app/bookings");
  useFresh("/api/app/bookings");
  const off = useApi<{ timeOff: TimeOff[] }>("/api/app/time-off");
  const rows = list?.bookings ?? [];
  const [q, setQ] = useState("");
  const [tab, setTab] = useState<"all" | "noshow">("all");
  const [staffId, setStaffId] = useState("");
  const [serviceId, setServiceId] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<Booking | null>(null);
  const people = useMemo(() => noShowPeople(rows), [rows]);
  const times = useMemo(() => timesOf(rows, q, Date.now(), { staffId, serviceId, status }), [rows, q, staffId, serviceId, status]);
  const shownPeople = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return people;
    return people.filter((p) => `${p.name} ${p.email} ${p.phone}`.toLowerCase().includes(s));
  }, [people, q]);
  if (!boot) return <Skel kind="table" />;
  function bookingRow(b: Booking) {
    const w = when(b.startsAt);
    const svc = boot!.services.find((s) => s.id === b.serviceId);
    const who = boot!.staff.find((s) => s.id === b.staffId);
    const chip = svcTone(b.serviceId);
    const ok = b.status === "confirmed";
    const gone = b.status === "cancelled";
    const missed = b.status === "noshow";
    return (
      <tr key={b.id} onClick={() => setPick(b)}>
        <td>
          <div className="when-day">{w.day}</div>
          <div className="when-time">{w.time}</div>
        </td>
        <td>
          <div className="who-cell">
            <Avatar name={b.guestName} size={32} />
            <div>
              <strong>{b.guestName}</strong>
              {b.guestEmail ? <small>{b.guestEmail}</small> : null}
              {b.guestPhone ? <small>{b.guestPhone}</small> : null}
            </div>
          </div>
        </td>
        <td>
          <span className="pill" style={{ background: chip.bg, color: chip.fg, borderColor: chip.bd }}>{svc?.name ?? "—"}</span>
        </td>
        <td>
          {who ? (
            <div className="who-cell tight">
              <Avatar name={who.name} size={24} />
              <span>{who.name}</span>
            </div>
          ) : "—"}
        </td>
        <td>
          <span className={"status" + (missed ? " is-miss" : ok ? " is-ok" : gone ? " is-off" : "")}>
            <i />
            {missed ? "Nicht erschienen" : ok ? "Bestätigt" : gone ? "Storniert" : "PIN offen"}
          </span>
        </td>
      </tr>
    );
  }
  return (
    <div className="page">
      <header className="page-head">
        <div className="head-tools">
          <h1>Termine</h1>
          <div className="view-switch" role="tablist" aria-label="Termine">
            <button type="button" className={tab === "all" ? "on" : ""} aria-pressed={tab === "all"} onClick={() => setTab("all")}>Termine</button>
            <button type="button" className={tab === "noshow" ? "on" : ""} aria-pressed={tab === "noshow"} onClick={() => setTab("noshow")}>No Show</button>
          </div>
          <label className="search">
            <span aria-hidden="true">⌕</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name oder E-Mail suchen" />
          </label>
        </div>
        <button className="btn" type="button" onClick={() => setOpen(true)}>+ Neuer Termin</button>
      </header>
      {tab === "noshow" ? (
        <>
          <p className="hint-line">Erkannt an E-Mail oder Telefonnummer. Diese Gäste können online nicht mehr buchen.</p>
          {shownPeople.length ? (
            <div className="card-table">
              <table className="table quiet click">
                <thead>
                  <tr>
                    <th>Gast</th>
                    <th>E-Mail</th>
                    <th>Telefon</th>
                    <th>Zuletzt</th>
                  </tr>
                </thead>
                <tbody>
                  {shownPeople.map((p) => {
                    const w = when(p.last);
                    return (
                      <tr key={p.id} onClick={() => setPick(rows.find((b) => b.id === p.id) ?? null)}>
                        <td>
                          <div className="who-cell">
                            <Avatar name={p.name || "Gast"} size={32} />
                            <div>
                              <strong>{p.name || "Gast"}</strong>
                              {p.n > 1 ? <small>{p.n} Mal</small> : null}
                            </div>
                          </div>
                        </td>
                        <td>{p.email || "—"}</td>
                        <td>{p.phone || "—"}</td>
                        <td>
                          <div className="when-day">{w.day}</div>
                          <div className="when-time">{w.time}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="hint-line">Noch niemand als nicht erschienen markiert.</p>
          )}
        </>
      ) : (
        <div className="card-table">
          <table className="table quiet click book-table">
            <thead>
              <tr>
                <th>Wann</th>
                <th>Gast</th>
                <th data-label="Leistung">
                  <select className={"th-pick" + (serviceId ? " on" : "")} aria-label="Nach Leistung filtern" value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                    <option value="">Leistung</option>
                    {boot.services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </th>
                <th data-label="Wer">
                  <select className={"th-pick" + (staffId ? " on" : "")} aria-label="Nach Mitarbeiter filtern" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
                    <option value="">Wer</option>
                    {boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </th>
                <th data-label="Status">
                  <select className={"th-pick" + (status ? " on" : "")} aria-label="Nach Status filtern" value={status} onChange={(e) => setStatus(e.target.value)}>
                    <option value="">Status</option>
                    <option value="confirmed">Bestätigt</option>
                    <option value="pending">PIN offen</option>
                    <option value="noshow">Nicht erschienen</option>
                    <option value="cancelled">Storniert</option>
                  </select>
                </th>
              </tr>
            </thead>
            {([{ title: "Anstehend", list: times.next }, { title: "Vergangen", list: times.past }] as const).map(({ title, list }) => list.length ? (
              <tbody key={title}>
                <tr className="group"><td colSpan={5}>{title}</td></tr>
                {list.map(bookingRow)}
              </tbody>
            ) : null)}
            {!times.next.length && !times.past.length ? (
              <tbody>
                <tr className="group"><td colSpan={5}>{q.trim() || staffId || serviceId || status ? "Keine Treffer." : "Noch keine Termine."}</td></tr>
              </tbody>
            ) : null}
          </table>
        </div>
      )}
      {pick ? (
        <BookingModal
          staff={boot.staff}
          services={boot.services}
          categories={boot.categories}
          booking={pick}
          timezone={boot.tenant.timezone}
          occupied={{ bookings: rows, timeOff: off?.timeOff ?? [] }}
          shifts={boot.staffHours ?? []}
          onClose={() => setPick(null)}
          onSaved={() => setPick(null)}
        />
      ) : open ? (
        <BookingModal
          staff={boot.staff}
          services={boot.services}
          categories={boot.categories}
          timezone={boot.tenant.timezone}
          occupied={{ bookings: rows, timeOff: off?.timeOff ?? [] }}
          shifts={boot.staffHours ?? []}
          initial={(() => {
            const date = new Date().toISOString().slice(0, 10);
            const time = "09:00";
            const hit = firstOpen(boot.staff, boot.services, date, time, rows, off?.timeOff ?? [], boot.staffHours ?? []);
            return hit ? { date, time, ...hit } : { date, time, staffId: boot.staff[0]?.id, serviceId: boot.services[0]?.id };
          })()}
          onClose={() => setOpen(false)}
          onSaved={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

export function StaffPage() {
  const boot = useBoot();
  const off = useApi<{ timeOff: TimeOff[] }>("/api/app/time-off");
  const list = useApi<{ bookings: Booking[] }>("/api/app/bookings");
  const [name, setName] = useState("");
  const [color, setColor] = useState(STAFF_COLORS[0]);
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [pick, setPick] = useState<Booking | null>(null);
  const [edit, setEdit] = useState<{ id: string; name: string; active: boolean; photoUrl?: string | null; color: string; custom: boolean; rows: { weekday: number; open: boolean; startHm: string; endHm: string; pauseStart: string; pauseEnd: string }[] } | null>(null);
  const [hmDay, setHmDay] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  const [askDel, setAskDel] = useState(false);
  const [hoursSaved, setHoursSaved] = useState(false);
  const who = boot?.staff.find((s) => s.id === sel) ?? null;
  const upcoming = useMemo(() => {
    if (!who || !list) return [];
    const now = Date.now();
    return list.bookings
      .filter((b) => b.staffId === who.id && b.status !== "cancelled" && new Date(b.endsAt).getTime() > now)
      .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  }, [who, list]);
  if (!boot) return <Skel kind="staff" />;
  const cover = edit ? otherBlocks(edit.id, boot.staff, boot.hours, boot.staffHours ?? []) : null;
  const tourStaffId = boot.staff.find((x) => x.active)?.id ?? boot.staff[0]?.id;
  return (
    <div className="page" data-tour="staff-saved" data-saved={hoursSaved ? "1" : "0"}>
      <PageHead
        title="Mitarbeiter"
        aside={<button className="btn" type="button" data-tour="add-staff" onClick={() => { setColor(STAFF_COLORS[boot.staff.length % STAFF_COLORS.length]); setOpen(true); }}>+ Mitarbeiter</button>}
      />
      <div className="staff-grid">
        {boot.staff.map((s) => {
          const abs = nextOff(s.id, off?.timeOff ?? []);
          const sick = /krank/i.test(abs?.reason ?? "");
          return (
            <article className={"staff-card" + (sel === s.id ? " on" : "")} key={s.id}>
              <button className="gear" type="button" aria-label="Einstellungen" data-tour={s.id === tourStaffId ? "edit-staff" : undefined} onClick={() => { setErr(""); setHmDay(null); const saved = (boot.staffHours ?? []).filter((h) => h.staffId === s.id); setEdit({ id: s.id, name: s.name, active: s.active, photoUrl: s.photoUrl, color: staffColor(s), custom: saved.length > 0, rows: shiftRows(saved, boot.hours) }); }}>
                ⚙
              </button>
              <button
                type="button"
                className="staff-open"
                aria-pressed={sel === s.id}
                onClick={() => setSel(sel === s.id ? null : s.id)}
              >
                {s.photoUrl ? <img className="staff-photo" src={s.photoUrl} alt="" /> : <Avatar name={s.name} size={96} />}
                <strong className="staff-name"><i className="staff-dot" style={{ background: staffColor(s) }} />{s.name}</strong>
                <span className={"tag" + (s.active ? "" : " mute")}>{s.active ? "Aktiv" : "Inaktiv"}</span>
                <span className="shift-line">{shiftLine((boot.staffHours ?? []).filter((h) => h.staffId === s.id))}</span>
                <div className={"abs" + (sick ? " sick" : "")}>
                  {abs ? (
                    <>
                      <small>{abs.reason || "Abwesenheit"}</small>
                      <strong>{offLabel(abs.startsAt, abs.endsAt)}</strong>
                    </>
                  ) : (
                    <span>Keine Abwesenheit</span>
                  )}
                </div>
              </button>
            </article>
          );
        })}
      </div>
      {who ? (
        <section className="hours-card staff-appts">
          <div className="card-head">Termine von {who.name}</div>
          {!list ? (
            <Skel kind="lines" />
          ) : upcoming.length ? (
            <div className="card-table flat">
              <table className="table quiet click">
                <thead>
                  <tr>
                    <th>Wann</th>
                    <th>Gast</th>
                    <th>Leistung</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming.map((b) => {
                    const w = when(b.startsAt);
                    const svc = boot.services.find((s) => s.id === b.serviceId);
                    const chip = svcTone(b.serviceId);
                    const live = new Date(b.startsAt).getTime() <= Date.now();
                    const ok = b.status === "confirmed";
                    const missed = b.status === "noshow";
                    return (
                      <tr key={b.id} onClick={() => setPick(b)}>
                        <td>
                          <div className="when-day">{w.day}</div>
                          <div className="when-time">{w.time}</div>
                        </td>
                        <td>
                          <div className="who-cell">
                            <Avatar name={b.guestName} size={32} />
                            <div>
                              <strong>{b.guestName}</strong>
                              {b.guestEmail ? <small>{b.guestEmail}</small> : null}
                              {b.guestPhone ? <small>{b.guestPhone}</small> : null}
                            </div>
                          </div>
                        </td>
                        <td>
                          <span className="pill" style={{ background: chip.bg, color: chip.fg, borderColor: chip.bd }}>{svc?.name ?? "—"}</span>
                        </td>
                        <td>
                          <span className={"status" + (missed ? " is-miss" : live ? " is-look" : ok ? " is-ok" : "")}>
                            <i />
                            {missed ? "Nicht erschienen" : live ? "Jetzt" : ok ? "Bestätigt" : "PIN offen"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="hint-line card-body">Keine kommenden Termine.</p>
          )}
        </section>
      ) : null}
      {pick && who ? (
        <BookingModal
          staff={boot.staff}
          services={boot.services}
          categories={boot.categories}
          booking={pick}
          timezone={boot.tenant.timezone}
          occupied={{ bookings: list?.bookings ?? [], timeOff: off?.timeOff ?? [] }}
          shifts={boot.staffHours ?? []}
          onClose={() => setPick(null)}
          onSaved={() => setPick(null)}
        />
      ) : null}
      {open ? (
        <Modal title="Neuer Mitarbeiter" onClose={() => setOpen(false)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
              api.addStaff(name, color).then(() => { setName(""); setOpen(false); });
            }}
          >
            <label className="field">
              <span>Name</span>
              <input data-tour="staff-name" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Max Mustermann" />
            </label>
            <ColorPick value={color} onChange={setColor} />
            <div className="modal-foot">
              <button type="button" className="btn outline" onClick={() => setOpen(false)}>Abbrechen</button>
              <button className="btn" type="submit" data-tour="save-staff">Mitarbeiter hinzufügen</button>
            </div>
      </form>
        </Modal>
      ) : null}
      {edit ? (
        <Modal title="Mitarbeiter-Einstellungen" wide onClose={() => setEdit(null)}>
          <form
            className="staff-set"
            data-tour="staff-set"
            onSubmit={(e) => {
              e.preventDefault();
              setErr("");
              const openRows = edit.custom ? edit.rows.filter((r) => r.open) : [];
              if (edit.custom && !openRows.length) {
                setErr("Mindestens ein Tag, oder die eigenen Zeiten aus.");
                return;
              }
              if (openRows.some((r) => (r.pauseStart || r.pauseEnd) && !(r.startHm < r.pauseStart && r.pauseStart < r.pauseEnd && r.pauseEnd < r.endHm))) {
                setErr("Pause muss innerhalb der Arbeitszeit liegen.");
                return;
              }
              const hours = openRows.flatMap((r) => (
                r.pauseStart && r.pauseEnd
                  ? [{ weekday: r.weekday, startHm: r.startHm, endHm: r.pauseStart }, { weekday: r.weekday, startHm: r.pauseEnd, endHm: r.endHm }]
                  : [{ weekday: r.weekday, startHm: r.startHm, endHm: r.endHm }]
              ));
              setPending(true);
              Promise.all([
                api.patchStaff(edit.id, { name: edit.name, active: edit.active, color: edit.color }),
                api.putStaffHours(edit.id, hours),
              ]).then(() => {
                if (hours.length) setHoursSaved(true);
                setEdit(null);
              }).catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen.")).finally(() => setPending(false));
            }}
          >
            {err ? <p className="err" role="alert">{err}</p> : null}

            <div className="staff-head-bar">
              <div className="staff-avatar-box">
                {edit.photoUrl ? (
                  <img className="staff-photo" src={edit.photoUrl} alt="" />
                ) : (
                  <Avatar name={edit.name} size={76} />
                )}
                <label className="staff-photo-gear" title="Profilbild ändern" aria-label="Profilbild ändern">
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={pending}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file || pending) return;
                      const named = /\.(png|jpe?g|webp)$/i.test(file.name);
                      if (!((/^image\/(png|jpeg|webp)$/.test(file.type) || (!file.type && named)) && file.size <= 5_000_000)) {
                        setErr("PNG, JPG oder WebP, max. 5 MB.");
                        return;
                      }
                      setErr("");
                      setPending(true);
                      const body = new FormData();
                      body.append("file", file);
                      api.putStaffPhoto(edit.id, body)
                        .then((r) => setEdit((cur) => cur ? { ...cur, photoUrl: r.photoUrl } : cur))
                        .catch((ex) => setErr(ex instanceof Error ? ex.message : "Upload fehlgeschlagen."))
                        .finally(() => setPending(false));
                      e.target.value = "";
                    }}
                  />
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                </label>
              </div>
              <div className="staff-head-fields">
                <label className="field" style={{ margin: 0 }}>
                  <span>Name</span>
                  <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required />
                </label>
                {edit.photoUrl ? (
                  <button
                    className="linkish staff-photo-del"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setErr("");
                      setPending(true);
                      api.delStaffPhoto(edit.id)
                        .then(() => setEdit((cur) => cur ? { ...cur, photoUrl: null } : cur))
                        .catch((ex) => setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."))
                        .finally(() => setPending(false));
                    }}
                  >
                    Profilbild entfernen
                </button>
                ) : null}
              </div>
            </div>

            <details className="set-fold">
              <summary>Farbe & Status</summary>
              <div className="card-body">
                <ColorPick value={edit.color} onChange={(c) => setEdit({ ...edit, color: c })} />
                <label className="check" data-tour="staff-active">
                  <input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />
                  Aktiv (im Kalender und bei Online-Buchungen verfügbar)
                </label>
              </div>
            </details>

            <details className="set-fold" open>
              <summary>Arbeitszeiten</summary>
              <div className="card-body">
                <label className="check" data-tour="staff-custom">
                  <input type="checkbox" checked={edit.custom} onChange={(e) => setEdit({ ...edit, custom: e.target.checked })} />
                  Eigene Arbeitszeiten. Ohne Haken gelten die Öffnungszeiten.
                </label>
                {edit.custom ? (
                  <>
                    <p className="shift-hint">Tag oben anhaken. Zeiten im Balken per Doppelklick ändern. Eine Pause ist gesperrt. Grau: andere sind da.</p>
                    <p className="shift-hint shift-touch">Tag anhaken, Arbeitszeit und Pause einstellen. Die Pause ist gesperrt.</p>
                    <div className="shift-week" role="group" aria-label="Arbeitszeiten" data-tour="staff-shifts">
                      <div className="shift-scale" aria-hidden="true">
                        <ol>
                          {["0", "6", "12", "18", "24"].map((h) => <li key={h}>{h}</li>)}
                        </ol>
                      </div>
                      {edit.rows.map((r, i) => {
                        const pos = r.open ? shiftBlock(r.startHm, r.endHm) : null;
                        const pause = r.open && r.pauseStart && r.pauseEnd && r.startHm < r.pauseStart && r.pauseEnd < r.endHm ? shiftBlock(r.pauseStart, r.pauseEnd) : null;
                        const set = (patch: { open?: boolean; startHm?: string; endHm?: string; pauseStart?: string; pauseEnd?: string }) => setEdit({ ...edit, rows: edit.rows.map((x, j) => j === i ? { ...x, ...patch } : x) });
                        const label = `${r.startHm.slice(0, 5)}–${r.endHm.slice(0, 5)}`;
                        return (
                          <div className={"shift-day" + (r.open ? " on" : "")} key={r.weekday}>
                            <label className="shift-wd">
                              <input type="checkbox" checked={r.open} aria-label={`${DAYS[r.weekday]} aktiv`} onChange={(e) => set({ open: e.target.checked })} />
                              {WD[r.weekday]}
                            </label>
                            <div className="shift-track">
                              {(cover?.[r.weekday] ?? []).map((g, n) => (
                                <span className="shift-others" key={n} style={{ top: g.top, height: g.height }} title="Andere sind da" />
                              ))}
                              {pause ? <span className="shift-break" style={{ top: pause.top, height: pause.height }} title="Pause, gesperrt" /> : null}
                              {pos ? (
                                <i style={{ top: pos.top, height: pos.height, background: edit.color }} title="Doppelklick zum Ändern" onDoubleClick={() => setHmDay(r.weekday)}>
                                  {hmDay === r.weekday ? (
                                    <input
                                      className="shift-hm"
                                      autoFocus
                                      defaultValue={label}
                                      aria-label={`${DAYS[r.weekday]} von bis`}
                                      onFocus={(e) => e.target.select()}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
                                        if (e.key === "Escape") { e.currentTarget.dataset.skip = "1"; e.currentTarget.blur(); }
                                      }}
                                      onBlur={(e) => {
                                        if (!e.currentTarget.dataset.skip) {
                                          const m = e.target.value.match(/(\d{1,2}:\d{2})\s*[–-]\s*(\d{1,2}:\d{2})/);
                                          const startHm = m ? normHm(m[1]) : null;
                                          const endHm = m ? normHm(m[2]) : null;
                                          if (startHm && endHm && endHm > startHm) {
                                            const pauseOk = r.pauseStart && r.pauseEnd && startHm < r.pauseStart && r.pauseEnd < endHm;
                                            set(pauseOk ? { startHm, endHm } : { startHm, endHm, pauseStart: "", pauseEnd: "" });
                                          }
                                        }
                                        setHmDay(null);
                                      }}
                                    />
                                  ) : <span>{label}</span>}
                                </i>
                              ) : <span className="shift-free">frei</span>}
                            </div>
                            {r.open ? (() => {
                              const startMin = hmMins(r.startHm);
                              const endMin = hmMins(r.endHm);
                              const setWork = (startHm: string, endHm: string) => {
                                const pauseOk = r.pauseStart && r.pauseEnd && startHm < r.pauseStart && r.pauseStart < r.pauseEnd && r.pauseEnd < endHm;
                                set(pauseOk ? { startHm, endHm } : { startHm, endHm, pauseStart: "", pauseEnd: "" });
                              };
                              return (
                                <>
                                  <HmPick label={`${DAYS[r.weekday]} von`} caption="Von" value={r.startHm} to={endMin - 15} onChange={(startHm) => setWork(startHm, r.endHm)} />
                                  <HmPick label={`${DAYS[r.weekday]} bis`} caption="Bis" value={r.endHm} from={startMin + 15} onChange={(endHm) => setWork(r.startHm, endHm)} />
                                  <div className="shift-pause">
                                    <span>Pause</span>
                                    <HmPick
                                      label={`${DAYS[r.weekday]} Pause von`}
                                      caption="Von"
                                      value={r.pauseStart}
                                      empty="keine"
                                      from={startMin + 15}
                                      to={endMin - 30}
                                      onChange={(pauseStart) => {
                                        if (!pauseStart) return set({ pauseStart: "", pauseEnd: "" });
                                        const end = r.pauseEnd && r.pauseEnd > pauseStart && r.pauseEnd < r.endHm
                                          ? r.pauseEnd
                                          : hm(Math.min(hmMins(pauseStart) + 30, endMin - 15));
                                        set({ pauseStart, pauseEnd: end });
                                      }}
                                    />
                                    <HmPick
                                      label={`${DAYS[r.weekday]} Pause bis`}
                                      caption="Bis"
                                      value={r.pauseEnd}
                                      empty="keine"
                                      from={(r.pauseStart ? hmMins(r.pauseStart) : startMin + 15) + 15}
                                      to={endMin - 15}
                                      onChange={(pauseEnd) => {
                                        if (!pauseEnd) return set({ pauseStart: "", pauseEnd: "" });
                                        const start = r.pauseStart && r.pauseStart < pauseEnd && r.pauseStart > r.startHm
                                          ? r.pauseStart
                                          : hm(Math.max(hmMins(pauseEnd) - 30, startMin + 15));
                                        set({ pauseStart: start, pauseEnd });
                                      }}
                                    />
                                  </div>
                                </>
                              );
                            })() : null}
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="shift-hint" style={{ margin: "0.25rem 0 0" }}>Für diesen Mitarbeiter gelten die allgemeinen Öffnungszeiten des Betriebs.</p>
                )}
              </div>
            </details>

            <details className="set-fold">
              <summary>Mitarbeiter löschen</summary>
              <div className="card-body">
                <p className="shift-hint" style={{ margin: "0 0 0.85rem" }}>
                  Entfernt diesen Mitarbeiter dauerhaft. Bereits bestehende Termine bleiben im Kalender erhalten.
                </p>
                <button type="button" className="btn danger" style={{ width: "auto" }} disabled={pending} onClick={() => setAskDel(true)}>
                  Mitarbeiter löschen
                </button>
              </div>
            </details>

            <div className="modal-foot">
              <button type="button" className="btn outline" onClick={() => setEdit(null)}>Abbrechen</button>
              <button className="btn" type="submit" data-tour="save-staff-edit" disabled={pending}>Speichern</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {edit && askDel ? (
        <Modal title="Mitarbeiter löschen" onClose={() => setAskDel(false)}>
          <p className="shift-hint">{edit.name} wirklich löschen? Bestehende Termine bleiben im Kalender.</p>
          {err ? <p className="err" role="alert">{err}</p> : null}
          <div className="modal-foot is-split">
            <button type="button" className="btn outline" onClick={() => setAskDel(false)}>Abbrechen</button>
            <button
              type="button"
              className="btn danger"
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.delStaff(edit.id)
                  .then(() => { setAskDel(false); setEdit(null); })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Löschen
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

export function ServicesPage() {
  const boot = useBoot();
  const blank = { name: "", durationMin: 45, bufferMin: 0, processOn: false, applyMin: 0, processMin: 0, finishMin: 0, staffIds: [] as string[], crossIds: [] as string[], active: true, categoryId: "", price: "", priceTo: "", priceKind: "" as "" | "fixed" | "range", info: "" };
  const [form, setForm] = useState<(typeof blank & { id?: string }) | null>(null);
  const [slide, setSlide] = useState(0);
  const [nameLive, setNameLive] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const prevSlide = useRef(0);
  const open = form != null;
  useGSAP(() => {
    const root = stage.current;
    if (!root) {
      placed.current = false;
      return;
    }
    const panes = [...root.querySelectorAll<HTMLElement>(".svc-pane")];
    const pane = panes[slide];
    if (!pane) return;
    const bits = [...pane.children].flatMap((el) => {
      if (el.classList.contains("tpl-list")) return [...el.children];
      if (el.classList.contains("fields-2")) return [...el.children];
      if (el.classList.contains("field") && el.querySelector(".check")) return [...el.children];
      return [el];
    });
    if (!placed.current || reduced()) {
      placed.current = true;
      prevSlide.current = slide;
      gsap.set(panes, { autoAlpha: 0, y: 0 });
      gsap.set(pane, { autoAlpha: 1 });
      return;
    }
    const from = panes[prevSlide.current];
    const forward = slide >= prevSlide.current;
    prevSlide.current = slide;
    gsap.killTweensOf([...panes, ...bits]);
    gsap.set(pane, { autoAlpha: 1, y: 0, zIndex: 2 });
    if (from && from !== pane) gsap.set(from, { zIndex: 1 });
    const tl = gsap.timeline();
    if (from && from !== pane) tl.to(from, { autoAlpha: 0, duration: 0.16, ease: "power2.in" }, 0);
    tl.fromTo(bits, { opacity: 0, y: forward ? 12 : -12 }, {
      opacity: 1,
      y: 0,
      duration: 0.26,
      stagger: { each: 0.032, from: forward ? "start" : "end" },
      ease: "power3.out",
      clearProps: "opacity,transform",
    }, 0.04);
  }, { dependencies: [slide, open], scope: stage });
  const [askDel, setAskDel] = useState(false);
  const [catForm, setCatForm] = useState<{ id?: string; name: string } | null>(null);
  const [catOn, setCatOn] = useState<string[]>([]);
  const [catsOpen, setCatsOpen] = useState(false);
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  if (!boot) return <Skel kind="table" />;
  const cats = boot.categories ?? [];
  const picked = catOn.filter((id) => cats.some((c) => c.id === id));
  const shown = picked.length ? boot.services.filter((s) => s.categoryId && picked.includes(s.categoryId)) : boot.services;
  function toggle(id: string) {
    setForm((f) => f && ({ ...f, staffIds: f.staffIds.includes(id) ? f.staffIds.filter((x) => x !== id) : [...f.staffIds, id] }));
  }
  function go(next: number) {
    if (!form) return;
    setErr("");
    if (next > slide && slide === 0) {
      if (!form.name.trim()) { setErr("Name nötig."); return; }
      if (!(form.durationMin >= 5 && form.durationMin <= 480)) { setErr("Dauer muss 5–480 Minuten sein."); return; }
      if (form.processOn && (form.applyMin < 5 || form.processMin < 5 || form.finishMin < 5)) { setErr("Jedes Stück mindestens 5 Minuten."); return; }
      if (!(form.bufferMin >= 0 && form.bufferMin <= 120)) { setErr("Nachbearbeitung muss 0–120 Minuten sein."); return; }
      if (!form.categoryId) { setErr("Kategorie nötig."); return; }
    }
    if (next > slide && slide === 1 && !form.staffIds.length) { setErr("Mindestens eine Person wählen."); return; }
    setSlide(next);
  }
  function save() {
    if (!form) return;
    setErr("");
    const priced = form.priceKind !== "";
    const priceCents = priced ? centsFromEuro(form.price) : null;
    const priceMaxCents = form.priceKind === "range" ? centsFromEuro(form.priceTo) : null;
    if (priceCents === false || priceMaxCents === false) {
      setErr("Preis ungültig.");
      return;
    }
    if (form.priceKind === "fixed" && priceCents == null) {
      setErr("Preis fehlt.");
      return;
    }
    if (form.priceKind === "range" && (priceCents == null || priceMaxCents == null)) {
      setErr("Spanne braucht zwei Preise.");
      return;
    }
    if (form.priceKind === "range" && priceCents != null && priceMaxCents != null && priceMaxCents <= priceCents) {
      setErr("Der bis-Preis muss höher sein.");
      return;
    }
    if (form.info.trim().length > 512) {
      setErr("Info darf höchstens 512 Zeichen haben.");
      return;
    }
    if (!form.categoryId) {
      setErr("Kategorie nötig.");
      return;
    }
    setPending(true);
    const durationMin = form.processOn ? form.applyMin + form.processMin + form.finishMin : form.durationMin;
    const body = { name: form.name, durationMin, bufferMin: form.bufferMin, applyMin: form.processOn ? form.applyMin : 0, processMin: form.processOn ? form.processMin : 0, staffIds: form.staffIds, crossIds: form.crossIds.filter(Boolean).slice(0, 3), active: form.active, categoryId: form.categoryId, priceCents, priceMaxCents, priceFrom: false, info: form.info.trim() };
    const done = form.id ? api.patchService(form.id, body) : api.addService(body);
    done
      .then(() => setForm(null))
      .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
      .finally(() => setPending(false));
  }
  function catName(id: string | null | undefined) {
    return cats.find((c) => c.id === id)?.name ?? "—";
  }
  return (
    <div className="page">
      <PageHead
        title="Leistungen"
        aside={
          <div className="head-tools">
            <button className="btn" type="button" data-tour="add-service" onClick={() => { setErr(""); setNameLive(false); setSlide(0); setForm({ ...blank }); }}>+ Leistung</button>
          </div>
        }
      />
      <article className="hours-card cat-block">
        <div className="card-head cat-head">
          <span>Kategorien</span>
          <button className="gear" type="button" aria-label="Kategorien bearbeiten" data-tour="edit-cats" onClick={() => { setErr(""); setCatsOpen(true); }}>⚙</button>
        </div>
        <div className="card-body">
          {cats.length ? (
            <ul className="cat-list">
              {cats.map((c) => (
                <li key={c.id}>
                  <button
                    className={"cat-chip" + (picked.includes(c.id) ? " on" : "")}
                    type="button"
                    aria-pressed={picked.includes(c.id)}
                    onClick={() => setCatOn((ids) => ids.includes(c.id) ? ids.filter((id) => id !== c.id) : [...ids, c.id])}
                  >
                    {c.name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint-line">Noch keine Kategorie. Über das Zahnrad anlegen, dann an die Leistung hängen.</p>
          )}
        </div>
      </article>
      <div className="card-table">
        <table className="table quiet click">
          <thead>
            <tr>
              <th>Leistung</th>
              <th>Kategorie</th>
              <th>Dauer</th>
              <th>Preis</th>
              <th>Puffer</th>
              <th>Wer</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((s) => (
              <tr
                key={s.id}
                onClick={() => {
                  setErr("");
                  setNameLive(false);
                  setSlide(0);
                  setForm({ id: s.id, name: s.name, durationMin: s.durationMin, bufferMin: s.bufferMin, processOn: (s.processMin ?? 0) > 0, applyMin: s.applyMin ?? 0, processMin: s.processMin ?? 0, finishMin: Math.max(0, s.durationMin - (s.applyMin ?? 0) - (s.processMin ?? 0)), staffIds: [...s.staffIds], crossIds: [...(s.crossIds ?? [])], active: s.active, categoryId: s.categoryId ?? "", price: euroInput(s.priceCents), priceTo: euroInput(s.priceMaxCents), priceKind: s.priceMaxCents != null ? "range" : s.priceCents != null ? "fixed" : "", info: s.info ?? "" });
                }}
              >
                <td>{s.name}</td>
                <td>{catName(s.categoryId)}</td>
                <td>{s.durationMin} min{(s.processMin ?? 0) > 0 ? `, davon ${s.processMin} Einwirken` : ""}</td>
                <td>{priceLabel(s) || "—"}</td>
                <td>{s.bufferMin} min</td>
                <td>{s.staffIds.map((id) => boot.staff.find((x) => x.id === id)?.name).filter(Boolean).join(", ") || "—"}</td>
                <td>
                  <span className={"status" + (s.active ? " is-ok" : " is-off")}>
                    <i />
                    {s.active ? "Aktiv" : "Inaktiv"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length ? <p className="hint-line cat-empty">{picked.length ? "Keine Leistungen in dieser Auswahl." : "Noch keine Leistungen."}</p> : null}
      </div>
      {catsOpen && !catForm ? (
        <Modal title="Kategorien" onClose={() => setCatsOpen(false)}>
          {cats.length ? (
            <ul className="cat-edit">
              {cats.map((c) => (
                <li key={c.id}>
                  <span>{c.name}</span>
                  <button type="button" className="linkish" onClick={() => { setErr(""); setCatForm({ id: c.id, name: c.name }); }}>Bearbeiten</button>
                </li>
              ))}
            </ul>
          ) : <p className="hint-line">Noch keine Kategorie.</p>}
          <div className="modal-foot">
            <button className="btn" type="button" data-tour="add-category" onClick={() => { setErr(""); setCatForm({ name: "" }); }}>+ Kategorie</button>
          </div>
        </Modal>
      ) : null}
      {catForm ? (
        <Modal title={catForm.id ? "Kategorie" : "Neue Kategorie"} onClose={() => setCatForm(null)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
              setErr("");
              setPending(true);
              const done = catForm.id ? api.patchCategory(catForm.id, { name: catForm.name }) : api.addCategory(catForm.name);
              done
                .then(() => setCatForm(null))
                .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                .finally(() => setPending(false));
            }}
          >
            {err ? <p className="err" role="alert">{err}</p> : null}
            <label className="field">
              <span>Name</span>
              <input data-tour="cat-name" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} required placeholder="z. B. Frauenhaarschnitt" />
            </label>
            <div className="modal-foot is-split cat-foot">
              {catForm.id ? (
                <button
                  type="button"
                  className="btn danger-line"
                  disabled={pending}
                  onClick={() => {
                    setPending(true);
                    api.delCategory(catForm.id as string)
                      .then(() => setCatForm(null))
                      .catch((ex) => setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."))
                      .finally(() => setPending(false));
                  }}
                >
                  Löschen
                </button>
              ) : (
                <button type="button" className="btn outline" onClick={() => setCatForm(null)}>Abbrechen</button>
              )}
              <button className="btn" type="submit" data-tour="save-category" disabled={pending}>{pending ? "Speichern…" : "Speichern"}</button>
            </div>
          </form>
        </Modal>
      ) : null}
      {form ? (
        <Modal title={form.id ? "Leistung" : "Neue Leistung"} onClose={() => { setAskDel(false); setForm(null); }}>
          <form className="svc-form" data-tour="svc-form" data-slide={slide}
            onSubmit={(e) => {
              e.preventDefault();
              if (slide < 2) go(slide + 1);
              else save();
            }}
          >
            <div className="svc-body">
            {err ? <p className="err" role="alert">{err}</p> : null}
            <div className="svc-stage" ref={stage}>
            <div className="svc-track">
            <div className="svc-pane" inert={slide !== 0}>
            <p className="svc-step">Schritt 1 von 3 · Leistung</p>
                <label className="field">
                  <span>Name der Leistung</span>
                  <input
                    value={form.name}
                    onChange={(e) => { setNameLive(true); setForm({ ...form, name: e.target.value }); }}
                    onBlur={() => setNameLive(false)}
                    required
                    data-tour="svc-name"
                    placeholder="z. B. Waschen, Schneiden, Föhnen"
                  />
                </label>
                {nameLive && matchTpl(form.name).length ? (
                  <div className="tpl-list">
                    {matchTpl(form.name).map((t) => (
                      <button
                        key={`${t.group}-${t.name}`}
                        type="button"
                        className="tpl-hit"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          const on = t.process >= 5 && t.min - t.apply - t.process >= 5;
                          setNameLive(false);
                          setForm({ ...form, name: t.name, durationMin: t.min, bufferMin: t.buffer, processOn: on, applyMin: on ? t.apply : 0, processMin: on ? t.process : 0, finishMin: on ? t.min - t.apply - t.process : 0 });
                        }}
                      >
                        <span>
                          <strong>{t.name}</strong>
                          <small>{t.group}</small>
                        </span>
                        <b>{t.min} min<small>+ {t.buffer} Puffer{t.process >= 5 ? " · Einwirken" : ""}</small></b>
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="fields-2">
                  <label className="field">
                    <span>Dauer</span>
                    <input inputMode="numeric" readOnly={form.processOn} value={form.processOn ? String(form.applyMin + form.processMin + form.finishMin) : form.durationMin > 0 ? String(form.durationMin) : ""} onFocus={(e) => e.currentTarget.select()} onChange={(e) => { if (form.processOn) return; const raw = e.target.value.replace(/\D/g, "").slice(0, 3); setForm({ ...form, durationMin: raw ? Number(raw) : 0 }); }} required />
                  </label>
                  <label className="field">
                    <span>Nachbearbeitung</span>
                    <input type="number" min={0} max={120} value={form.bufferMin} onChange={(e) => setForm({ ...form, bufferMin: Number(e.target.value) })} required />
                  </label>
                </div>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={form.processOn}
                    onChange={(e) => {
                      if (!e.target.checked) {
                        const sum = form.applyMin + form.processMin + form.finishMin;
                        setForm({ ...form, processOn: false, applyMin: 0, processMin: 0, finishMin: 0, durationMin: sum || form.durationMin });
                        return;
                      }
                      const total = form.durationMin >= 15 ? form.durationMin : 45;
                      const applyMin = total >= 60 ? 20 : 5;
                      const processMin = total >= 60 ? 30 : 5;
                      const finishMin = Math.max(5, total - applyMin - processMin);
                      setForm({ ...form, processOn: true, applyMin, processMin, finishMin, durationMin: applyMin + processMin + finishMin });
                    }}
                  />
                  Mit Einwirkzeit
                </label>
                {form.processOn ? (
                  <div className="fields-3">
                    {([
                      ["applyMin", "Auftragen"],
                      ["processMin", "Einwirken"],
                      ["finishMin", "Auswaschen"],
                    ] as const).map(([key, label]) => (
                      <label className="field" key={key}>
                        <span>{label}</span>
                        <input
                          inputMode="numeric"
                          value={form[key] > 0 ? String(form[key]) : ""}
                          onFocus={(e) => e.currentTarget.select()}
                          onChange={(e) => {
                            const n = Number(e.target.value.replace(/\D/g, "").slice(0, 3)) || 0;
                            const next = { ...form, [key]: n };
                            next.durationMin = next.applyMin + next.processMin + next.finishMin;
                            setForm(next);
                          }}
                        />
                      </label>
                    ))}
                  </div>
                ) : null}
                <label className="field">
                  <span>Kategorie</span>
                  <select data-tour="svc-cat" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} required>
                    <option value="">Bitte wählen</option>
                    {cats.map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                {!cats.length ? <p className="hint-line">Zuerst oben eine Kategorie anlegen.</p> : null}
            </div>
            <div className="svc-pane" inert={slide !== 1}>
            <p className="svc-step">Schritt 2 von 3 · Mitarbeiter</p>
              <div className="field" data-tour="svc-staff">
                <span>Wer darf die Leistung machen?</span>
                {boot.staff.length ? (
                  <button
                    className="btn outline"
                    type="button"
                    onClick={() => setForm((f) => {
                      if (!f) return f;
                      const ids = boot.staff.map((s) => s.id);
                      const all = ids.every((id) => f.staffIds.includes(id));
                      return { ...f, staffIds: all ? [] : ids };
                    })}
                  >
                    {boot.staff.every((s) => form.staffIds.includes(s.id)) ? "Alle abwählen" : "Alle auswählen"}
                  </button>
                ) : null}
                {boot.staff.length ? boot.staff.map((s) => (
            <label className="check" key={s.id}>
              <input type="checkbox" checked={form.staffIds.includes(s.id)} onChange={() => toggle(s.id)} />
              {s.name}
            </label>
                )) : <p className="hint-line">Noch kein Mitarbeiter angelegt.</p>}
              </div>
            </div>
            <div className="svc-pane" inert={slide !== 2}>
            <p className="svc-step">Schritt 3 von 3 · Preis</p>
                <label className="field">
                  <span>Preis (optional)</span>
                  <select value={form.priceKind} onChange={(e) => setForm({ ...form, priceKind: e.target.value as typeof form.priceKind })}>
                    <option value="">Kein Preis</option>
                    <option value="fixed">Festpreis</option>
                    <option value="range">Spanne</option>
                  </select>
                </label>
                {form.priceKind ? (
                  <div className={form.priceKind === "range" ? "fields-2" : ""}>
                    <label className="field">
                      <span>{form.priceKind === "range" ? "Von" : "Preis"}</span>
                      <input inputMode="decimal" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="z. B. 29,50" />
                    </label>
                    {form.priceKind === "range" ? (
                      <label className="field">
                        <span>Bis</span>
                        <input inputMode="decimal" value={form.priceTo} onChange={(e) => setForm({ ...form, priceTo: e.target.value })} placeholder="z. B. 45" />
                      </label>
                    ) : null}
                  </div>
                ) : <p className="hint-line">Ohne Preisangabe bleibt die Leistung ohne Betrag auf der Buchungsseite.</p>}
                <label className="field">
                  <span>Weitere Infos (optional)</span>
                  <textarea maxLength={512} value={form.info} onChange={(e) => setForm({ ...form, info: e.target.value })} placeholder="z. B. Waschen und Föhnen inklusive" />
                  <small className="hint-line">{form.info.length}/512</small>
                </label>
                <div className="field" data-tour="svc-cross">
                  <span>Zusammen buchbar (optional)</span>
                  <div className="cross-picks">
                    {[0, 1, 2].filter((i) => i === 0 || form.crossIds[i - 1]).map((i) => (
                      <select
                        key={i}
                        value={form.crossIds[i] ?? ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          const next = form.crossIds.slice(0, i);
                          if (value && !next.includes(value)) next.push(value);
                          if (value) {
                            for (const id of form.crossIds.slice(i + 1)) {
                              if (id && !next.includes(id)) next.push(id);
                            }
                          }
                          setForm({ ...form, crossIds: next.slice(0, 3) });
                        }}
                      >
                        <option value="">{i === 0 ? "Keine" : "Keine weitere"}</option>
                        {boot.services.filter((s) => s.id !== form.id && (s.id === form.crossIds[i] || !form.crossIds.includes(s.id))).map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
          ))}
        </div>
                </div>
                <p className="hint-line">Höchstens drei. Im Buchungsfenster kann man sie dazubuchen.</p>
            </div>
            </div>
            </div>
            </div>
            {form.id && slide === 0 ? (
              <div className="svc-tools">
                <button type="button" className="btn danger" onClick={() => setAskDel(true)}>Leistung löschen</button>
                <label className="check">
                  <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                  Aktiv
                </label>
              </div>
            ) : null}
            <div className="modal-foot is-split">
              {slide === 0 ? (
                <button type="button" className="btn outline" onClick={() => setForm(null)}>Abbrechen</button>
              ) : (
                <button type="button" className="btn outline" onClick={() => { setErr(""); setSlide(slide - 1); }}>Zurück</button>
              )}
              <button type="button" className="btn" data-tour="save-service" disabled={pending} onClick={() => (slide < 2 ? go(slide + 1) : save())}>
                {pending ? "Speichern…" : slide < 2 ? "Weiter" : "Speichern"}
              </button>
            </div>
      </form>
        </Modal>
      ) : null}
      {form?.id && askDel ? (
        <Modal title="Leistung löschen" onClose={() => setAskDel(false)}>
          <p className="shift-hint">{form.name} wirklich löschen?</p>
          {err ? <p className="err" role="alert">{err}</p> : null}
          <div className="modal-foot is-split">
            <button type="button" className="btn outline" onClick={() => setAskDel(false)}>Abbrechen</button>
            <button
              type="button"
              className="btn danger"
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.delService(form.id as string)
                  .then(() => { setAskDel(false); setForm(null); })
                  .catch((ex) => { setAskDel(false); setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."); })
                  .finally(() => setPending(false));
              }}
            >
              Löschen
            </button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}

function OutlookSync() {
  const [params] = useSearchParams();
  const flag = params.get("outlook");
  const [row, setRow] = useState<GoogleLink | null>(null);
  const [cals, setCals] = useState<{ id: string; summary: string }[]>([]);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api.outlook()
      .then((r) => {
        setRow(r);
        setPick(r.calendarId);
        if (r.email || r.calendarId) {
          api.outlookCalendars().then((list) => setCals(list.calendars)).catch(() => setErr("Kalenderliste nicht geladen."));
        }
      })
      .catch(() => setErr("Outlook-Status nicht geladen."));
  }, []);
  if (!row) return err ? <p className="err" role="alert">{err}</p> : null;
  const note = flag === "verbunden"
    ? "Outlook ist verbunden. Bestehende bestätigte Termine werden nachgetragen."
    : flag === "abgebrochen"
      ? "Outlook-Anmeldung abgebrochen."
      : flag === "ausstehend"
        ? "Die Freigabe ist angefragt und bleibt offen. Es geht keine neue Anfrage raus."
        : flag === "fehler"
          ? "Outlook-Verbindung fehlgeschlagen."
          : "";
  const linked = Boolean(row.email || row.calendarId);
  const waiting = row.consent === "pending";
  return (
    <>
      {note ? <p className="hint-line">{note}</p> : null}
      {err ? <p className="err" role="alert">{err}</p> : null}
      {linked ? (
        <>
          <p className="hint-line">
            Verbunden{row.email ? ` als ${row.email}` : ""}{row.calendarName ? `, Kalender ${row.calendarName}` : ""}.
          </p>
          {cals.length > 1 || (!row.calendarId && cals.length > 0) ? (
            <label className="field">
              <span>Kalender</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                {cals.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
              </select>
            </label>
          ) : null}
          <div className="hours-foot">
            {pick && pick !== row.calendarId ? (
              <button
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => {
                  setPending(true);
                  setErr("");
                  api.putOutlookCalendar(pick)
                    .then((r) => { setRow(r); setPick(r.calendarId); })
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPending(false));
                }}
              >
                Kalender übernehmen
              </button>
            ) : null}
            <button
              type="button"
              className="btn outline"
              disabled={pending}
              onClick={() => {
                setPending(true);
                setErr("");
                api.dropOutlook()
                  .then((r) => { setRow(r); setCals([]); setPick(""); })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Trennen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Trennen
            </button>
          </div>
        </>
      ) : waiting ? (
        <>
          <p className="hint-line">Freigabe ist bei eurer IT angefragt. Sobald sie bestätigt ist, verbindet dieser Knopf den Kalender.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/outlook/start?check=1">Verbindung prüfen</a>
          </div>
        </>
      ) : row.configured ? (
        <>
          <p className="hint-line">Termine dieses Betriebs landen im Outlook-Kalender des Kontos, mit dem du dich anmeldest.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/outlook/start">Outlook Kalender synchronisieren</a>
          </div>
        </>
      ) : (
        <>
          <p className="hint-line">Der Server hat noch keine Outlook-Client-Daten.</p>
          <div className="hours-foot">
            <button type="button" className="btn" disabled>Outlook Kalender synchronisieren</button>
          </div>
        </>
      )}
    </>
  );
}

function GoogleSync() {
  const [params] = useSearchParams();
  const flag = params.get("google");
  const [row, setRow] = useState<GoogleLink | null>(null);
  const [cals, setCals] = useState<{ id: string; summary: string }[]>([]);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api.google()
      .then((r) => {
        setRow(r);
        setPick(r.calendarId);
        if (r.email || r.calendarId) {
          api.googleCalendars().then((list) => setCals(list.calendars)).catch(() => setErr("Kalenderliste nicht geladen."));
        }
      })
      .catch(() => setErr("Google-Status nicht geladen."));
  }, []);
  if (!row) return err ? <p className="err" role="alert">{err}</p> : null;
  const note = flag === "verbunden"
    ? "Google ist verbunden. Bestehende bestätigte Termine werden nachgetragen."
    : flag === "abgebrochen"
      ? "Google-Anmeldung abgebrochen."
      : flag === "fehler"
        ? "Google-Verbindung fehlgeschlagen."
        : "";
  const linked = Boolean(row.email || row.calendarId);
  return (
    <>
      {note ? <p className="hint-line">{note}</p> : null}
      {err ? <p className="err" role="alert">{err}</p> : null}
      {linked ? (
        <>
          <p className="hint-line">
            Verbunden{row.email ? ` als ${row.email}` : ""}{row.calendarName ? `, Kalender ${row.calendarName}` : ""}.
          </p>
          {cals.length > 1 || (!row.calendarId && cals.length > 0) ? (
            <label className="field">
              <span>Kalender</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                {cals.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
              </select>
            </label>
          ) : null}
          <div className="hours-foot">
            {pick && pick !== row.calendarId ? (
              <button
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => {
                  setPending(true);
                  setErr("");
                  api.putGoogleCalendar(pick)
                    .then((r) => { setRow(r); setPick(r.calendarId); })
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPending(false));
                }}
              >
                Kalender übernehmen
              </button>
            ) : null}
            <button
              type="button"
              className="btn outline"
              disabled={pending}
              onClick={() => {
                setPending(true);
                setErr("");
                api.dropGoogle()
                  .then((r) => { setRow(r); setCals([]); setPick(""); })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Trennen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Trennen
            </button>
          </div>
        </>
      ) : row.configured ? (
        <>
          <p className="hint-line">Termine dieses Betriebs landen im Google-Kalender des Kontos, mit dem du dich anmeldest.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/google/start">Google Kalender synchronisieren</a>
          </div>
        </>
      ) : (
        <>
          <p className="hint-line">Der Server hat noch keine Google-Client-Daten.</p>
          <div className="hours-foot">
            <button type="button" className="btn" disabled>Google Kalender synchronisieren</button>
          </div>
        </>
      )}
    </>
  );
}

export function HoursPage() {
  const boot = useBoot();
  const [rows, setRows] = useState<{ weekday: number; startHm: string; endHm: string; open: boolean }[]>([]);
  const [sign, setSign] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [mail, setMail] = useState("");
  const [website, setWebsite] = useState("");
  const [brand, setBrand] = useState("");
  const [hex, setHex] = useState("#006478");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState({ contact: false, hours: false, mail: false });
  const [privacyText, setPrivacyText] = useState("");
  const [privacyDirty, setPrivacyDirty] = useState(false);
  const [privacyOwn, setPrivacyOwn] = useState(false);
  useEffect(() => {
    if (!boot || rows.length) return;
    setSign(boot.tenant.mailSign ?? "");
    setAddress(boot.tenant.address ?? "");
    setPhone(boot.tenant.phone ?? "");
    setMail(boot.tenant.contactEmail ?? "");
    setWebsite(boot.tenant.website ?? "");
    setBrand(boot.tenant.brand ?? "");
    setHex(boot.tenant.brand || "#006478");
    setRows([1, 2, 3, 4, 5, 6, 7].map((weekday) => {
      const h = boot.hours.find((x) => x.weekday === weekday);
      return { weekday, startHm: h?.startHm ?? "09:00", endHm: h?.endHm ?? (weekday === 6 ? "14:00" : "18:00"), open: Boolean(h) };
    }));
  }, [boot, rows.length]);
  useEffect(() => {
    if (!boot || privacyDirty) return;
    setPrivacyText(boot.tenant.privacyText ?? "");
  }, [boot, privacyDirty]);
  if (!boot) return <Skel kind="hours" />;
  const privacyMode = boot.tenant.privacyMode === "template" || boot.tenant.privacyMode === "custom" ? boot.tenant.privacyMode : "";
  const look = brandOf(brand);
  const typed = brandHex(hex);
  const hexBad = typed == null;
  function pickHex(raw: string) {
    const t = raw.trim().toLowerCase().replace(/\s/g, "");
    const v = (t === "" || t.startsWith("#") ? t : `#${t}`).slice(0, 7);
    setHex(v);
    const next = brandHex(v);
    if (next != null) setBrand(next);
  }
  return (
    <div className="page firm">
      <PageHead title="Unternehmen" lead="Aufklappen, ändern, speichern." />
      {err ? <p className="err" role="alert">{err}</p> : null}
      <div className="firm-grid">
      <div>
      <details className="set-fold" open>
        <summary>Kontakt</summary>
        <div className="card-body">
          <label className="field">
            <span>Adresse</span>
            <textarea data-tour="contact-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder={"Musterstraße 1\n12345 Berlin"} />
          </label>
          <label className="field">
            <span>Telefon</span>
            <input data-tour="contact-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="030 12345678" />
          </label>
          <label className="field">
            <span>Kontakt-E-Mail</span>
            <input data-tour="contact-mail" type="email" value={mail} onChange={(e) => setMail(e.target.value)} placeholder="salon@example.de" />
          </label>
          <label className="field">
            <span>Homepage</span>
            <input data-tour="contact-site" type="url" value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="https://salon.de" />
          </label>
          <p className="hint-line">Die Telefonnummer steht im Buchungsfenster, wenn jemand online nicht mehr buchen darf.</p>
          <div className="hours-foot">
            <button
              className="btn"
              type="button"
              data-tour="save-contact"
              data-saved={saved.contact ? "1" : "0"}
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.putContact({ address, phone, email: mail, website })
                  .then(() => {
                    if ([address, phone, mail, website].some((v) => v.trim())) setSaved((s) => ({ ...s, contact: true }));
                  })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Speichern
            </button>
          </div>
        </div>
      </details>
      <details className="set-fold">
        <summary>Datenschutz für Gäste</summary>
        <div className="card-body">
          <p className="hint-line">Gäste öffnen sie im Buchungsfenster über Datenschutzerklärung. Die Vorlage gilt erst, wenn du sie übernimmst. Ein eigener Text ersetzt sie.</p>
          <p className="hint-line">{privacyMode === "template" ? "Aktiv: Vorlage." : privacyMode === "custom" ? "Aktiv: eigener Text." : "Noch keine Wahl."}</p>
          {privacyOwn || privacyMode === "custom" ? (
            <label className="field">
              <span>Eigener Text</span>
              <textarea className="privacy-text" value={privacyText} onChange={(e) => { setPrivacyDirty(true); setPrivacyText(e.target.value); }} />
            </label>
          ) : null}
          <div className="hours-foot">
            {privacyMode !== "template" ? (
              <button className="btn" type="button" disabled={pending} onClick={() => {
                setErr("");
                setPending(true);
                api.putPrivacy("template")
                  .then(() => setPrivacyOwn(false))
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}>Vorlage verwenden</button>
            ) : null}
            {privacyOwn || privacyMode === "custom" ? (
              <>
                {privacyOwn && privacyMode !== "custom" ? (
                  <button className="linkish" type="button" disabled={pending} onClick={() => setPrivacyOwn(false)}>Zurück</button>
                ) : null}
                <button className="btn" type="button" disabled={pending || !privacyText.trim()} onClick={() => {
                  setErr("");
                  setPending(true);
                  api.putPrivacy("custom", privacyText)
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPending(false));
                }}>Text speichern</button>
              </>
            ) : (
              <button className="btn" type="button" disabled={pending} onClick={() => setPrivacyOwn(true)}>Eigene erstellen</button>
            )}
          </div>
        </div>
      </details>
      <details className="set-fold" open>
        <summary>CI</summary>
        <div className="card-body">
          <div className="field">
            <span>Farbe</span>
            <div className="swatches" role="group" aria-label="Zehn Farben">
              {CI_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={(brand || "#006478") === c ? "on" : ""}
                  style={{ background: c }}
                  aria-label={c}
                  aria-pressed={(brand || "#006478") === c}
                  onClick={() => { setBrand(c); setHex(c); }}
                />
              ))}
            </div>
          </div>
          <div className="field">
            <span id="hex-label">Hexcode</span>
            <div className="hex-line">
              <input
                type="color"
                value={typed && typed.length === 7 ? typed : (brand || "#006478")}
                aria-label="Farbe im Farbkreis wählen"
                onChange={(e) => pickHex(e.target.value)}
              />
              <input
                id="brand-hex"
                aria-labelledby="hex-label"
                value={hex}
                spellCheck={false}
                maxLength={7}
                aria-invalid={hexBad}
                aria-describedby={hexBad ? "hex-err" : undefined}
                onChange={(e) => pickHex(e.target.value)}
              />
            </div>
          </div>
          {hexBad ? <p className="err" id="hex-err">Sechs Zeichen, zum Beispiel #006478.</p> : <p className="hint-line">Die Beispielmail zeigt Buchungsfenster, Absagen-Seite und Mails. Helle Farben werden für die Fläche etwas dunkler.</p>}
          <div className="hours-foot">
            {brand ? (
              <button className="linkish" type="button" disabled={pending} onClick={() => { setBrand(""); setHex("#006478"); }}>Standardfarbe</button>
            ) : null}
            <button
              className="btn"
              type="button"
              disabled={pending || hexBad}
              onClick={() => {
                setErr("");
                setPending(true);
                api.putBrand(brand)
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Speichern
            </button>
          </div>
        </div>
      </details>
      </div>
      <MailSample
        name={boot.tenant.name}
        logo={boot.tenant.logoUrl}
        image={boot.tenant.mailImageUrl}
        sign={sign}
        site={website}
        ground={look.base}
        wash={look.wash}
        link={look.base}
      />
      <div className="firm-rest">
      <details className="set-fold" open data-tour="hours">
        <summary>Öffnungszeiten</summary>
      {rows.map((r, i) => (
          <div className="hours-row" key={r.weekday}>
            <label className="check">
            <input type="checkbox" checked={r.open} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, open: e.target.checked } : x))} />
            {DAYS[r.weekday]}
          </label>
          <input type="time" value={r.startHm} disabled={!r.open} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, startHm: e.target.value } : x))} />
          <input type="time" value={r.endHm} disabled={!r.open} onChange={(e) => setRows(rows.map((x, j) => j === i ? { ...x, endHm: e.target.value } : x))} />
        </div>
      ))}
        <div className="hours-foot">
          <button
            className="btn"
            type="button"
            data-tour="save-hours"
            data-saved={saved.hours ? "1" : "0"}
            onClick={() => {
              api.putHours(rows.filter((r) => r.open).map(({ weekday, startHm, endHm }) => ({ weekday, startHm, endHm })))
                .then(() => setSaved((s) => ({ ...s, hours: true })))
                .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."));
            }}
          >
            Speichern
          </button>
        </div>
      </details>
      <details className="set-fold">
        <summary>Logo</summary>
        <div className="card-body">
          {boot.tenant.logoUrl ? <img className="logo-preview" src={boot.tenant.logoUrl} alt="" /> : <p className="hint-line">Noch kein Logo. Erscheint oben im Buchungs-iframe und unten in Mails, wenn dort kein eigenes Bild liegt.</p>}
          <ImageDrop
            label={boot.tenant.logoUrl ? "Logo ersetzen" : "Logo hochladen"}
            busy={pending}
            onFile={(file) => {
              setErr("");
              setPending(true);
              const body = new FormData();
              body.append("file", file);
              api.putLogo(body)
                .catch((ex) => setErr(ex instanceof Error ? ex.message : "Upload fehlgeschlagen."))
                .finally(() => setPending(false));
            }}
          />
          {boot.tenant.logoUrl ? (
            <button
              className="linkish"
              type="button"
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.delLogo()
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Logo löschen
            </button>
          ) : null}
        </div>
      </details>
      <details className="set-fold">
        <summary>E-Mail</summary>
        <div className="card-body">
          <label className="field">
            <span>Text am Ende jeder Mail</span>
            <textarea data-tour="mail-sign" value={sign} onChange={(e) => setSign(e.target.value)} placeholder={"Viele Grüße\nSalon Demo"} />
          </label>
          <p className="hint-line">Ohne eigenes Bild steht das Logo unten in der Mail.</p>
          {boot.tenant.mailImageUrl ? <img className="logo-preview" src={boot.tenant.mailImageUrl} alt="" /> : null}
          <ImageDrop
            label={boot.tenant.mailImageUrl ? "Bild ersetzen" : "Bild hochladen"}
            busy={pending}
            onFile={(file) => {
              setErr("");
              setPending(true);
              const body = new FormData();
              body.append("file", file);
              api.putMailImage(body)
                .catch((ex) => setErr(ex instanceof Error ? ex.message : "Upload fehlgeschlagen."))
                .finally(() => setPending(false));
            }}
          />
          {boot.tenant.mailImageUrl ? (
            <button
              className="linkish"
              type="button"
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.delMailImage()
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Löschen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Bild löschen
            </button>
          ) : null}
          <div className="hours-foot">
            <button
              className="btn"
              type="button"
              data-tour="save-mail"
              data-saved={saved.mail ? "1" : "0"}
              disabled={pending}
              onClick={() => {
                setErr("");
                setPending(true);
                api.putMailSign(sign)
                  .then(() => {
                    if (sign.trim()) setSaved((s) => ({ ...s, mail: true }));
                  })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Speichern
            </button>
          </div>
        </div>
      </details>
      <details className="set-fold" open>
        <summary>Google Kalender</summary>
        <div className="card-body">
          <GoogleSync />
        </div>
      </details>
      <details className="set-fold" open>
        <summary>Outlook Kalender</summary>
        <div className="card-body">
          <OutlookSync />
        </div>
      </details>
      </div>
      </div>
    </div>
  );
}

type Hit = { id: string; serviceId: string | null; startsAt: string; endsAt: string; guestName: string; guestEmail: string; guestPhone: string; note: string };
type Edit = { staffId: string; date: string; time: string; serviceId: string };

function parts(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` };
}

export function TimeOffPage() {
  const boot = useBoot();
  const off = useApi<{ timeOff: TimeOff[] }>("/api/app/time-off");
  const rows = off?.timeOff ?? [];
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ staffId: "", from: "", to: "", reason: "Urlaub" });
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [more, setMore] = useState<string[]>([]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  if (!boot) return <Skel kind="table" />;
  const blank = { staffId: "", from: "", to: "", reason: "Urlaub" };
  function close() {
    setOpen(false);
    setHits(null);
    setMore([]);
    setEdits({});
    setErr("");
    setForm(blank);
  }
  function inside(date: string, time: string, serviceId: string) {
    const dur = boot!.services.find((s) => s.id === serviceId)?.durationMin ?? 0;
    const startAt = new Date(`${date}T${time}`).getTime();
    if (Number.isNaN(startAt)) return true;
    const blockStart = new Date(`${form.from}T00:00:00`).getTime();
    const blockEnd = new Date(`${form.to}T00:00:00`).getTime() + 86_400_000;
    return startAt < blockEnd && startAt + dur * 60_000 > blockStart;
  }
  function candidates(serviceId: string | null, blocked: boolean) {
    const svc = boot!.services.find((s) => s.id === serviceId);
    return boot!.staff.filter((s) => s.active && svc?.staffIds.includes(s.id) && !(blocked && s.id === form.staffId));
  }
  function pick(serviceId: string | null, blocked: boolean, current: string) {
    const who = candidates(serviceId, blocked);
    if (who.some((s) => s.id === current)) return current;
    if (!blocked && who.some((s) => s.id === form.staffId)) return form.staffId;
    return who.length === 1 ? who[0].id : "";
  }
  function look(e: FormEvent) {
    e.preventDefault();
    setErr("");
    setPending(true);
    api.previewTimeOff(form)
      .then((r) => {
        const next: Record<string, Edit> = {};
        for (const hit of r.bookings) {
          const when = parts(hit.startsAt);
          next[hit.id] = { ...when, serviceId: hit.serviceId ?? "", staffId: pick(hit.serviceId, true, "") };
        }
        setEdits(next);
        setMore([]);
        setHits(r.bookings);
      })
      .catch((ex) => setErr(ex instanceof Error ? ex.message : "Termine nicht geladen."))
      .finally(() => setPending(false));
  }
  function setEdit(id: string, part: Partial<Edit>) {
    setEdits((prev) => {
      const cur = { ...prev[id], ...part };
      const was = inside(prev[id].date, prev[id].time, prev[id].serviceId);
      const now = inside(cur.date, cur.time, cur.serviceId);
      const staffId = was && !now ? pick(cur.serviceId, false, form.staffId) : pick(cur.serviceId, now, cur.staffId);
      return { ...prev, [id]: { ...cur, staffId } };
    });
  }
  function save(e: FormEvent) {
    e.preventDefault();
    if (hits?.some((h) => !edits[h.id]?.staffId || !edits[h.id]?.date || !edits[h.id]?.time || !edits[h.id]?.serviceId)) {
      setErr("Für jeden Termin Zeit, Leistung und eine Person wählen.");
      return;
    }
    setErr("");
    setPending(true);
    api.addTimeOff({
      ...form,
      moves: (hits ?? []).map((h) => {
        const edit = edits[h.id];
        return {
          bookingId: h.id,
          staffId: edit.staffId,
          serviceId: edit.serviceId,
          startsAt: new Date(`${edit.date}T${edit.time}`).toISOString(),
        };
      }),
    })
      .then(() => close())
      .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
      .finally(() => setPending(false));
  }
  const ready = !hits?.some((h) => !edits[h.id]?.staffId || !edits[h.id]?.serviceId);
  return (
    <div className="page">
      <PageHead
        title="Abwesenheit"
        aside={<button className="btn" type="button" data-tour="add-timeoff" onClick={() => { setErr(""); setHits(null); setOpen(true); }}>+ Abwesenheit</button>}
      />
      <div className="card-table">
        <table className="table quiet">
          <thead>
            <tr>
              <th>Mitarbeiter</th>
              <th>Zeitraum</th>
              <th>Grund</th>
              <th>Aktion</th>
            </tr>
          </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td>{boot.staff.find((s) => s.id === r.staffId)?.name}</td>
                <td>{offLabel(r.startsAt, r.endsAt)}</td>
              <td>{r.reason}</td>
                <td><button className="linkish" type="button" onClick={() => api.delTimeOff(r.id)}>Löschen</button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
      {open ? (
        <Modal title={hits ? "Termine übernehmen" : "Neue Abwesenheit"} wide={Boolean(hits?.length)} onClose={close}>
          {hits ? (
            <form onSubmit={save} data-tour="off-hits">
              <p className="lead">{form.from.split("-").reverse().join(".")} – {form.to.split("-").reverse().join(".")}. {hits.length ? "Verschieb den Termin oder wähle, wer ihn übernimmt." : "Keine Termine in diesem Zeitraum."}</p>
              {hits.length ? (
                <table className="table quiet" data-tour="off-moves">
                  <thead>
                    <tr>
                      <th>Gast</th>
                      <th>Wann</th>
                      <th>Leistung</th>
                      <th>Wer</th>
                    </tr>
                  </thead>
        <tbody>
                    {hits.map((h) => {
                      const edit = edits[h.id];
                      if (!edit) return null;
                      const blocked = inside(edit.date, edit.time, edit.serviceId);
                      const who = candidates(edit.serviceId, blocked);
                      const services = boot.services.filter((s) => s.active || s.id === edit.serviceId);
                      const booked = boot.services.find((s) => s.id === h.serviceId);
                      const open = more.includes(h.id);
                      return (
                        <Fragment key={h.id}>
                        <tr>
                          <td>
                            <button type="button" className={"hit-name" + (open ? " on" : "")} aria-expanded={open} onClick={() => setMore((cur) => open ? cur.filter((id) => id !== h.id) : [...cur, h.id])}>
                              <i aria-hidden="true" />
                              <strong>{h.guestName}</strong>
                            </button>
                          </td>
                          <td>
                            <div className="when-edit">
                              <input type="date" aria-label={`Tag für ${h.guestName}`} value={edit.date} onChange={(e) => setEdit(h.id, { date: e.target.value })} required />
                              <input type="time" aria-label={`Uhrzeit für ${h.guestName}`} value={edit.time} onChange={(e) => setEdit(h.id, { time: e.target.value })} required />
                            </div>
                          </td>
                          <td>
                            <select aria-label={`Leistung für ${h.guestName}`} value={edit.serviceId} onChange={(e) => setEdit(h.id, { serviceId: e.target.value })} required>
                              {services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select aria-label={`Mitarbeiter für ${h.guestName}`} value={edit.staffId} onChange={(e) => setEdit(h.id, { staffId: e.target.value })} required>
                              <option value="">{who.length ? "Bitte wählen" : "Niemand frei"}</option>
                              {who.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
              </td>
            </tr>
                        {open ? (
                          <tr className="hit-detail">
                            <td colSpan={4}>
                              <dl>
                                <div><dt>Gebucht</dt><dd>{booked ? `${booked.name} · ${booked.durationMin} Min.` : "—"}{booked?.info ? ` · ${booked.info}` : ""}</dd></div>
                                <div><dt>Telefon</dt><dd>{h.guestPhone || "—"}</dd></div>
                                <div><dt>E-Mail</dt><dd>{h.guestEmail || "—"}</dd></div>
                                {h.note ? <div><dt>Notiz</dt><dd>{h.note}</dd></div> : null}
                              </dl>
                            </td>
                          </tr>
                        ) : null}
                        </Fragment>
                      );
                    })}
        </tbody>
      </table>
              ) : null}
              {err ? <p className="err" role="alert">{err}</p> : null}
              <div className="modal-foot">
                <button type="button" className="btn outline" onClick={() => { setHits(null); setMore([]); setErr(""); }}>Zurück</button>
                <button className={ready ? "btn" : "btn is-hold"} type="submit" data-tour="off-save" disabled={pending || !ready}>Speichern</button>
              </div>
            </form>
          ) : (
            <form onSubmit={look} data-tour="off-form">
              <label className="field">
                <span>Mitarbeiter</span>
                <select data-tour="off-staff" value={form.staffId} onChange={(e) => setForm({ ...form, staffId: e.target.value })} required>
                  <option value="">Bitte wählen</option>
                  {boot.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <div className="fields-2">
                <label className="field">
                  <span>Von</span>
                  <input data-tour="off-from" type="date" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} required />
                </label>
                <label className="field">
                  <span>Bis</span>
                  <input data-tour="off-to" type="date" value={form.to} min={form.from || undefined} onChange={(e) => setForm({ ...form, to: e.target.value })} required />
                </label>
              </div>
              <label className="field">
                <span>Grund</span>
                <select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}>
                  {REASONS.map((r) => <option key={r}>{r}</option>)}
                </select>
              </label>
              {err ? <p className="err" role="alert">{err}</p> : null}
              <div className="modal-foot">
                <button type="button" className="btn outline" onClick={close}>Abbrechen</button>
                <button className="btn" type="submit" data-tour="off-look" disabled={pending}>{pending ? "Lädt…" : "Speichern"}</button>
              </div>
            </form>
          )}
        </Modal>
      ) : null}
    </div>
  );
}
