import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { api, useApi, useFresh, type Booking, type Bootstrap, type WeekPayload } from "./api";
import { useNarrow } from "./narrow";
import { BookingModal, ContactNotice, coverService, firstOpen, PageHead, Skel, staffColor, staffTone } from "./ui";

const START = 8;
const END = 20;
const DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

function unit(rem: number) {
  const root = typeof document === "undefined" ? 16 : parseFloat(getComputedStyle(document.documentElement).fontSize);
  return (Number.isFinite(root) ? root : 16) * rem;
}

function ymd(d: Date) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

function shift(date: string, days: number) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + days);
  return ymd(d);
}

function mondayOf(date: string) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
}

function weekDays(mon: string) {
  return Array.from({ length: 7 }, (_, i) => shift(mon, i));
}

function addMonth(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  const dim = new Date(y, m - 1 + n + 1, 0).getDate();
  return ymd(new Date(y, m - 1 + n, Math.min(d, dim)));
}

function monthGrid(anchor: string) {
  const first = anchor.slice(0, 8) + "01";
  const start = mondayOf(first);
  const dim = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0).getDate();
  const end = shift(mondayOf(shift(first, dim - 1)), 6);
  const days: string[] = [];
  for (let d = start; d <= end; d = shift(d, 1)) days.push(d);
  return days;
}

function weekdayIndex(date: string) {
  return (new Date(date + "T12:00:00").getDay() + 6) % 7;
}

function isoWeek(mon: string) {
  const d = new Date(mon + "T12:00:00");
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const week1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - week1.getTime()) / 86400000 - 3 + ((week1.getDay() + 6) % 7)) / 7);
}

function dm(date: string) {
  const [, m, d] = date.split("-");
  return `${d}.${m}.`;
}

function ymdTz(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function hourOf(iso: string, tz: string) {
  return Math.floor(clockMins(iso, tz) / 60);
}

function clockMins(iso: string, tz: string) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  let h = Number(parts.find((p) => p.type === "hour")?.value);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  if (h === 24) h = 0;
  return h * 60 + (Number.isFinite(m) ? m : 0);
}

function lanes<T extends { start: number; end: number; blocks?: Span[] }>(items: T[]) {
  const sorted = [...items].sort((a, b) => a.start - b.start || a.end - b.end);
  const pieces = (ev: T) => (ev.blocks?.length ? ev.blocks : [{ start: ev.start, end: ev.end }]);
  const hit = (a: T, b: T) => pieces(a).some((x) => pieces(b).some((y) => x.start < y.end && y.start < x.end));
  const cols: T[][] = [];
  const placed = sorted.map((ev) => {
    let col = cols.findIndex((list) => list.every((o) => !hit(o, ev)));
    if (col < 0) {
      col = cols.length;
      cols.push([ev]);
    } else cols[col].push(ev);
    return { ...ev, col, cols: 1 };
  });
  const groups: (typeof placed)[] = [];
  for (const ev of placed) {
    const hit = groups.find((g) => g.some((o) => o.start < ev.end && ev.start < o.end));
    if (hit) hit.push(ev);
    else groups.push([ev]);
  }
  for (const g of groups) {
    const n = Math.max(...g.map((e) => e.col)) + 1;
    for (const e of g) e.cols = n;
  }
  return placed;
}

function chipHeight(durationPx: number) {
  return durationPx;
}

function hmLabel(mins: number) {
  const h = Math.floor(mins / 60) % 24;
  const m = ((mins % 60) + 60) % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function snapMins(topPx: number, firstHour: number, hours: number, row: number) {
  const raw = firstHour * 60 + (topPx / row) * 60;
  const last = (firstHour + hours) * 60 - 15;
  const n = Math.round(raw / 15) * 15;
  return Math.min(last, Math.max(firstHour * 60, n));
}

type Span = { start: number; end: number };

function hmMin(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

function mergeSpans(spans: Span[]) {
  const sorted = spans.filter((s) => s.end > s.start).sort((a, b) => a.start - b.start || a.end - b.end);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
    else out.push({ start: s.start, end: s.end });
  }
  return out;
}

function openWindows(
  day: string,
  hours: { weekday: number; startHm: string; endHm: string }[],
  shifts: { staffId: string; weekday: number; startHm: string; endHm: string }[],
  staffId: string,
) {
  const wd = weekdayIndex(day) + 1;
  const shop = hours.filter((h) => h.weekday === wd);
  const marked = shifts.some((h) => h.staffId === staffId);
  const own = shifts.filter((h) => h.staffId === staffId && h.weekday === wd);
  const windows = marked
    ? shop.flatMap((w) => own.flatMap((o) => {
        const start = Math.max(hmMin(w.startHm), hmMin(o.startHm));
        const end = Math.min(hmMin(w.endHm), hmMin(o.endHm));
        return end > start ? [{ start, end }] : [];
      }))
    : shop.map((w) => ({ start: hmMin(w.startHm), end: hmMin(w.endHm) }));
  return mergeSpans(windows);
}

function daySpan(startIso: string, endIso: string, day: string, tz: string): Span | null {
  const endAt = new Date(endIso).getTime();
  if (!(endAt > new Date(startIso).getTime())) return null;
  const a = ymdTz(startIso, tz);
  const b = ymdTz(new Date(endAt - 1).toISOString(), tz);
  if (a > day || b < day) return null;
  const start = a < day ? 0 : clockMins(startIso, tz);
  const endMins = clockMins(endIso, tz);
  const end = b > day || endMins === 0 ? 24 * 60 : endMins;
  if (end <= start) return null;
  return { start, end };
}

function closedSpans(day: string, hours: { weekday: number; startHm: string; endHm: string }[], from: number, to: number) {
  if (!hours.length || to <= from) return [];
  const wd = weekdayIndex(day) + 1;
  const open = mergeSpans(hours.filter((h) => h.weekday === wd).map((h) => ({ start: hmMin(h.startHm), end: hmMin(h.endHm) })));
  const out: Span[] = [];
  let cursor = from;
  for (const w of open) {
    const start = Math.max(w.start, from);
    const end = Math.min(w.end, to);
    if (start > cursor) out.push({ start: cursor, end: Math.min(start, to) });
    if (end > cursor) cursor = end;
  }
  if (cursor < to) out.push({ start: cursor, end: to });
  return out;
}

function fits(mins: number, dur: number, buf: number, open: Span[], busy: Span[], apply = 0, process = 0) {
  const end = mins + dur;
  if (!open.some((w) => mins >= w.start && end <= w.end)) return false;
  const pieces = apply > 0 && process > 0
    ? [{ start: mins, end: mins + apply }, { start: mins + apply + process, end: end + buf }]
    : [{ start: mins, end: end + buf }];
  return !pieces.some((p) => busy.some((b) => p.start < b.end && p.end > b.start));
}

function shadeBlocks(from: number, to: number, bad: (t: number) => boolean) {
  const out: Span[] = [];
  for (let t = from; t < to; t += 15) {
    if (!bad(t)) continue;
    const last = out.at(-1);
    if (last && last.end === t) last.end = t + 15;
    else out.push({ start: t, end: t + 15 });
  }
  return out;
}

function checkLanes() {
  const same = lanes([{ start: 0, end: 60 }, { start: 0, end: 30 }]);
  const touch = lanes([{ start: 0, end: 30 }, { start: 30, end: 60 }]);
  if (same[0].cols !== 2 || same[0].col === same[1].col || touch.some((e) => e.cols !== 1)) throw new Error("lanes");
  const gap = lanes([
    { start: 0, end: 90, blocks: [{ start: 0, end: 20 }, { start: 50, end: 90 }] },
    { start: 20, end: 50 },
  ]);
  if (gap[0].col !== gap[1].col || gap[0].cols !== 1) throw new Error("lanes");
  if (chipHeight(16) !== 16 || chipHeight(10) !== 10 || chipHeight(48) !== 48) throw new Error("chip");
  if (snapMins(0, 8, 12, 64) !== 480 || snapMins(8, 8, 12, 64) !== 495 || snapMins(64, 8, 12, 64) !== 540) throw new Error("snap");
  const closed = shadeBlocks(480, 1200, (t) => !fits(t, 45, 0, [{ start: 540, end: 1080 }], []));
  const hit = shadeBlocks(600, 780, (t) => !fits(t, 45, 0, [{ start: 0, end: 1440 }], [{ start: 660, end: 705 }]));
  if (closed.length !== 2 || closed[0].end !== 540 || closed[1].start !== 1050 || hit.length !== 1 || hit[0].start !== 630 || hit[0].end !== 705) throw new Error("shade");
  const shut = closedSpans("2026-10-05", [{ weekday: 1, startHm: "09:00", endHm: "18:00" }], 480, 1200);
  const off = closedSpans("2026-10-05", [{ weekday: 2, startHm: "09:00", endHm: "18:00" }], 480, 1200);
  if (shut.length !== 2 || shut[0].end !== 540 || shut[1].start !== 1080 || off.length !== 1 || off[0].start !== 480 || closedSpans("2026-10-05", [], 480, 1200).length) throw new Error("closed");
  const cut = daySpan("2026-10-07T09:00:00.000Z", "2026-10-07T09:45:00.000Z", "2026-10-07", "Europe/Berlin");
  const midn = daySpan("2026-10-07T21:00:00.000Z", "2026-10-07T22:00:00.000Z", "2026-10-07", "Europe/Berlin");
  if (!cut || cut.start !== 660 || cut.end !== 705 || !midn || midn.start !== 1380 || midn.end !== 1440) throw new Error("span");
}
checkLanes();

function shortName(name: string) {
  const p = name.trim().split(/\s+/);
  if (p.length === 1) return p[0];
  return `${p[0]} ${p[1][0]}.`;
}

function warm(mon: string) {
  for (const day of [mon, shift(mon, -7), shift(mon, 7)]) void api.week(day).catch(() => {});
}

type CalView = "day" | "week" | "month";

export function CalendarPage() {
  const narrow = useNarrow();
  const [pickedView, setView] = useState<CalView>(() => (window.matchMedia("(max-width: 52rem)").matches ? "day" : "week"));
  // Am Handy ersetzt die Wochenleiste das breite Wochenraster.
  const view: CalView = narrow && pickedView === "week" ? "day" : pickedView;
  const [anchor, setAnchor] = useState(() => ymd(new Date()));
  const mon = mondayOf(anchor);
  const monthDays = useMemo(() => monthGrid(anchor), [anchor]);
  const dates = view === "day" ? [anchor] : view === "month" ? monthDays : weekDays(mon);
  const from = view === "month" ? monthDays[0] : mon;
  const span = view === "month" ? monthDays.length : 7;
  const boot = useApi<Bootstrap>("/api/app/bootstrap");
  const weekPath = span === 7 ? `/api/app/week?from=${from}` : `/api/app/week?from=${from}&days=${span}`;
  const week = useApi<WeekPayload>(weekPath);
  useFresh(weekPath);
  const [pick, setPick] = useState<Booking | null>(null);
  const [drag, setDrag] = useState<{ id: string; day: string; mins: number; dx: number; dy: number } | null>(null);
  const [dragErr, setDragErr] = useState("");
  const gridRef = useRef<HTMLDivElement>(null);
  const [, setFit] = useState(0);
  useEffect(() => {
    const on = () => setFit((n) => n + 1);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  // Row height of the time grid. Desktop: as high as the window allows, so all hours fit on the screen without scrolling.
  // Phone: whatever the style sheet gives (the events must sit on the real rows).
  const [row, setRow] = useState(() => unit(4));
  const calRef = useRef<HTMLDivElement>(null);
  const chip = unit(2);
  const skipClick = useRef(false);
  const [draft, setDraft] = useState<{ staffId?: string; serviceId?: string; date?: string; time?: string } | null>(null);
  const [staffId, setStaffId] = useState("");
  const [focus, setFocus] = useState<{ day: string; hour: number } | null>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const startScrolled = useRef(false);

  useEffect(() => {
    warm(mon);
  }, [mon, week]);

  useLayoutEffect(() => {
    const fit = () => {
      const cal = calRef.current;
      if (!cal) return;
      const cells = cal.querySelectorAll(".week-time").length;
      if (!cells) return;
      let px: number;
      if (narrow) {
        px = cal.querySelector<HTMLElement>(".week-cell")?.getBoundingClientRect().height || unit(4);
      } else {
        const top = cal.getBoundingClientRect().top + window.scrollY;
        const page = cal.closest(".page");
        const pad = page ? parseFloat(getComputedStyle(page).paddingBottom) || 0 : 0;
        const head = cal.querySelector(".week-head")?.getBoundingClientRect().height ?? unit(2.6);
        const free = window.innerHeight - top - pad - head - 2;
        px = Math.min(unit(6), Math.max(unit(2.75), Math.floor(free / cells)));
      }
      setRow((prev) => (Math.abs(prev - px) < 0.5 ? prev : px));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  });

  const tz = week?.timezone ?? boot?.tenant.timezone ?? "Europe/Berlin";
  const today = ymd(new Date());
  const nowMark = useMemo(() => {
    if (!dates.includes(today)) return null;
    const parts = new Intl.DateTimeFormat("de-DE", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    const m = Number(parts.find((p) => p.type === "minute")?.value);
    if (h < START || h >= END) return null;
    return { h, m };
  }, [dates, today, tz]);
  const timeRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cell = timeRef.current;
    const line = lineRef.current;
    if (!cell || !line || !nowMark) return;
    line.style.top = `${cell.offsetTop + (nowMark.m / 60) * cell.offsetHeight}px`;
  }, [nowMark, week, anchor, view, row]);
  useEffect(() => {
    if (!focus) return;
    const cell = document.querySelector(`[data-slot="${focus.day}-${focus.hour}"]`);
    if (!cell) return;
    cell.scrollIntoView({ block: "center", inline: "nearest" });
    setFocus(null);
  }, [focus, anchor, week, view]);

  useEffect(() => {
    if (!narrow || startScrolled.current || !week || view !== "day" || anchor !== today) return;
    startScrolled.current = true;
    const parts = new Intl.DateTimeFormat("de-DE", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const h = Number(parts.find((p) => p.type === "hour")?.value);
    if (Number.isFinite(h) && h > START) setFocus({ day: today, hour: Math.min(END - 1, h) });
  }, [narrow, week, view, anchor, today, tz]);

  function showSaved(startsAt?: string) {
    setPick(null);
    setDraft(null);
    if (!startsAt) return;
    const day = ymdTz(startsAt, tz);
    setAnchor(day);
    if (view === "month") return;
    const hour = hourOf(startsAt, tz);
    if (Number.isFinite(hour)) setFocus({ day, hour });
  }

  function step(dir: number) {
    if (view === "day") setAnchor(shift(anchor, dir));
    else if (view === "week") setAnchor(shift(anchor, dir * 7));
    else setAnchor(addMonth(anchor, dir));
  }

  if (!boot) return <Skel kind="cal" />;

  const emptyStaff = boot.staff.length === 0;
  const monthKey = anchor.slice(0, 7);
  const period = view === "day"
    ? new Date(anchor + "T12:00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
    : view === "month"
      ? new Date(monthKey + "-01T12:00:00").toLocaleDateString("de-DE", { month: "long", year: "numeric" })
      : `KW ${isoWeek(mon)}: ${dm(mon)} – ${dm(dates[6])}${dates[6].slice(0, 4)}`;
  const prevLabel = view === "day" ? "Vorheriger Tag" : view === "month" ? "Vorheriger Monat" : "Vorherige Woche";
  const nextLabel = view === "day" ? "Nächster Tag" : view === "month" ? "Nächster Monat" : "Nächste Woche";
  const books = week?.bookings ?? [];
  const whoId = boot.staff.some((s) => s.id === staffId) ? staffId : "";
  const shown = whoId ? books.filter((b) => b.staffId === whoId) : books;
  const visible = shown.filter((b) => b.status !== "cancelled" && dates.includes(ymdTz(b.startsAt, tz)));
  const used = visible.flatMap((b) => {
    const start = clockMins(b.startsAt, tz);
    const dur = Math.max(1, (new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime()) / 60000);
    const end = start + dur;
    return [Math.floor(start / 60), end % 60 === 0 ? end / 60 - 1 : Math.floor(end / 60)];
  }).filter((h) => Number.isFinite(h));
  const first = Math.min(START, ...used);
  const lastH = Math.max(END - 1, ...used);
  const rows = Array.from({ length: lastH - first + 1 }, (_, i) => first + i);

  function blocked(b: Booking, day: string) {
    const dur = Math.max(15, Math.round((new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime()) / 60000));
    const buf = boot.services.find((s) => s.id === b.serviceId)?.bufferMin ?? 0;
    const open = b.staffId ? openWindows(day, boot.hours, boot.staffHours ?? [], b.staffId) : [];
    const busy: Span[] = [];
    if (b.staffId) {
      for (const o of books) {
        if (o.id === b.id || o.staffId !== b.staffId) continue;
        if (o.status !== "confirmed" && o.status !== "pending") continue;
        const extra = boot.services.find((s) => s.id === o.serviceId)?.bufferMin ?? 0;
        const span = daySpan(o.startsAt, o.endsAt, day, tz);
        if (!span) continue;
        const tail = extra ? daySpan(o.endsAt, new Date(new Date(o.endsAt).getTime() + extra * 60_000).toISOString(), day, tz) : null;
        const until = tail?.end ?? span.end;
        const apply = o.applyMin ?? 0;
        const process = o.processMin ?? 0;
        if (apply > 0 && process > 0) {
          busy.push({ start: span.start, end: span.start + apply });
          busy.push({ start: span.start + apply + process, end: until });
        } else busy.push({ start: span.start, end: until });
      }
      for (const o of week?.timeOff ?? []) {
        if (o.staffId !== b.staffId) continue;
        const span = daySpan(o.startsAt, o.endsAt, day, tz);
        if (span) busy.push(span);
      }
    }
    return (mins: number) => !fits(mins, dur, buf, open, busy, b.applyMin ?? 0, b.processMin ?? 0);
  }

  function grab(e: ReactPointerEvent<HTMLButtonElement>, b: Booking, start: number, day: string) {
    if (e.button !== 0 || !b.staffId || b.status === "noshow") return;
    const ox = e.clientX;
    const oy = e.clientY;
    const originTop = e.currentTarget.offsetTop;
    const spot = { day, mins: start, dx: 0, dy: 0 };
    let moved = false;
    const touch = e.pointerType === "touch";
    let armed = !touch;
    let timer = 0;
    const stop = () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("touchmove", lock);
    };
    const lock = (ev: TouchEvent) => { if (armed && ev.cancelable) ev.preventDefault(); };
    const onCancel = () => {
      stop();
      if (moved) setDrag(null);
    };
    if (touch) {
      timer = window.setTimeout(() => {
        armed = true;
        navigator.vibrate?.(12);
      }, 320);
    }
    const onMove = (ev: PointerEvent) => {
      if (!armed) {
        if (Math.hypot(ev.clientX - ox, ev.clientY - oy) > 8) stop();
        return;
      }
      if (!moved && Math.hypot(ev.clientX - ox, ev.clientY - oy) < 6) return;
      if (!moved) setDragErr("");
      moved = true;
      skipClick.current = true;
      const cols = [...(gridRef.current?.querySelectorAll<HTMLElement>(".day-col") ?? [])];
      const hit = cols.find((c) => {
        const r = c.getBoundingClientRect();
        return ev.clientX >= r.left && ev.clientX < r.right;
      }) ?? cols[0];
      if (!hit) return;
      const targetDay = hit.dataset.day ?? day;
      const mins = snapMins(originTop + (ev.clientY - oy), first, rows.length, row);
      const targetTop = ((mins - first * 60) / 60) * row;
      const originCol = cols.find((c) => c.dataset.day === day);
      const dx = originCol ? hit.getBoundingClientRect().left - originCol.getBoundingClientRect().left : 0;
      const next = { day: targetDay, mins, dx, dy: targetTop - originTop };
      if (next.day === spot.day && next.mins === spot.mins) return;
      spot.day = next.day;
      spot.mins = next.mins;
      spot.dx = next.dx;
      spot.dy = next.dy;
      setDrag({ id: b.id, ...next });
    };
    const onUp = () => {
      stop();
      if (!moved || (spot.day === day && spot.mins === start)) {
        setDrag(null);
        return;
      }
      if (blocked(b, spot.day)(spot.mins)) {
        setDrag(null);
        setDragErr("Da ist zu oder schon belegt.");
        return;
      }
      const hh = String(Math.floor(spot.mins / 60)).padStart(2, "0");
      const mm = String(spot.mins % 60).padStart(2, "0");
      const startsAt = new Date(`${spot.day}T${hh}:${mm}`);
      const dur = new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime();
      setDrag(null);
      setDragErr("");
      setPick({ ...b, startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + dur).toISOString() });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    if (touch) {
      window.addEventListener("pointercancel", onCancel);
      window.addEventListener("touchmove", lock, { passive: false });
    }
  }

  function newBooking() {
    const time = "09:00";
    const hit = firstOpen(boot!.staff, boot!.services, today, time, books, week?.timeOff ?? [], boot!.staffHours ?? []);
    const svc = coverService(boot!.services);
    const who = boot!.staff.find((s) => s.active && svc?.staffIds.includes(s.id)) ?? boot!.staff.find((s) => s.active);
    setDraft(hit ? { date: today, time, ...hit } : { date: today, time, staffId: who?.id, serviceId: svc?.id });
  }

  const strip = narrow && view === "day" ? weekDays(mon) : null;

  return (
    <div className="page wide">
      <PageHead
        title="Kalender"
        aside={
          narrow ? null : (
            <button
              className="btn"
              type="button"
              data-tour="add-booking"
              onClick={newBooking}
            >
              + Neuer Termin
            </button>
          )
        }
      />
      <ContactNotice />
      {emptyStaff ? (
        <div className="empty">Noch keine Mitarbeiter. Lege unter Mitarbeiter Personen an, sonst bleibt das Raster leer.</div>
      ) : (
        <>
        {dragErr ? <p className="err" role="alert">{dragErr}</p> : null}
        <div className="cal-wrap">
          <div className="cal-main">
          <div className="cal-bar">
            <div className="view-switch" role="group" aria-label="Ansicht">
              {([["day", "Tag"], ["week", "Woche"], ["month", "Monat"]] as const).filter(([id]) => !(narrow && id === "week")).map(([id, label]) => (
                <button key={id} type="button" className={view === id ? "on" : ""} aria-pressed={view === id} onClick={() => setView(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="week-switch">
              <button type="button" className="week-arrow" aria-label={prevLabel} onClick={() => step(-1)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><polyline points="15 18 9 12 15 6" /></svg>
              </button>
              <span>{period}</span>
              <button type="button" className="week-arrow" aria-label={nextLabel} onClick={() => step(1)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
              </button>
            </div>
            {narrow ? (
              boot.staff.length > 1 ? (
                <div className="who-chips" role="group" aria-label="Mitarbeiter">
                  <button type="button" className={whoId === "" ? "on" : ""} aria-pressed={whoId === ""} onClick={() => setStaffId("")}>Alle Mitarbeiter</button>
                  {boot.staff.map((s) => (
                    <button key={s.id} type="button" className={whoId === s.id ? "on" : ""} aria-pressed={whoId === s.id} onClick={() => setStaffId(s.id)}>
                      <i style={{ background: staffTone(staffColor(s)).edge }} />
                      {shortName(s.name)}
                    </button>
                  ))}
                </div>
              ) : null
            ) : (
            <select className="cal-who" aria-label="Mitarbeiter" value={whoId} onChange={(e) => setStaffId(e.target.value)}>
              <option value="">Alle Mitarbeiter</option>
              {boot.staff.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            )}
          </div>
          {strip ? (
            <div
              className="day-strip"
              role="group"
              aria-label="Tage der Woche"
              onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
              onTouchEnd={(e) => {
                const from = swipe.current;
                swipe.current = null;
                if (!from) return;
                const dx = e.changedTouches[0].clientX - from.x;
                const dy = e.changedTouches[0].clientY - from.y;
                if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
              }}
            >
              {strip.map((d) => {
                const n = shown.filter((b) => b.status !== "cancelled" && ymdTz(b.startsAt, tz) === d).length;
                return (
                  <button
                    key={d}
                    type="button"
                    className={(d === anchor ? "on" : "") + (d === today ? " today" : "")}
                    aria-pressed={d === anchor}
                    aria-label={`${new Date(d + "T12:00:00").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}${n ? `, ${n} Termin${n === 1 ? "" : "e"}` : ""}`}
                    onClick={() => setAnchor(d)}
                  >
                    <small>{DAYS[weekdayIndex(d)]}</small>
                    <strong>{Number(d.slice(8))}</strong>
                    <i className={n ? "has" : ""} />
                  </button>
                );
              })}
            </div>
          ) : null}
          <div className="week-cal" ref={calRef} style={!narrow && view !== "month" ? ({ "--row": `${row}px` } as CSSProperties) : undefined}>
            {view === "month" ? (
              <div className="month-grid">
                {DAYS.map((name) => <div className="week-head" key={name}>{name}</div>)}
                {dates.map((d) => {
                  const cellBooks = shown.filter((b) => b.status !== "cancelled" && ymdTz(b.startsAt, tz) === d);
                  return (
                    <div
                      key={d}
                      className={"month-cell" + (d.slice(0, 7) === monthKey ? "" : " off") + (d === today ? " today" : "")}
                      onClick={() => {
                        if (window.matchMedia("(max-width: 52rem)").matches) {
                          setAnchor(d);
                          setView("day");
                          return;
                        }
                        const time = "09:00";
                        const hit = firstOpen(boot.staff, boot.services, d, time, books, week?.timeOff ?? [], boot.staffHours ?? []);
                        const svc = coverService(boot.services);
                        const who = boot.staff.find((s) => s.active && svc?.staffIds.includes(s.id)) ?? boot.staff.find((s) => s.active);
                        setDraft(hit ? { date: d, time, ...hit } : { date: d, time, staffId: who?.id, serviceId: svc?.id });
                      }}
                    >
                      <span className="month-num">{Number(d.slice(8))}</span>
                      {cellBooks.map((b) => {
                        const member = boot.staff.find((s) => s.id === b.staffId);
                        const missed = b.status === "noshow";
                        const t = staffTone(member ? staffColor(member) : null);
                        const svc = boot.services.find((s) => s.id === b.serviceId)?.name ?? "Termin";
                        const who = member?.name;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            data-tour="chip"
                            data-id={b.id}
                            className={"ev" + (missed ? " is-miss" : "")}
                            style={missed ? undefined : { background: t.bg, borderLeftColor: t.edge, color: t.title }}
                            onClick={(e) => {
                              e.stopPropagation();
                              setPick(b);
                            }}
                          >
                            <strong style={missed ? undefined : { color: t.title }}>{svc}</strong>
                            <span style={missed ? undefined : { color: t.sub }}>{missed ? "Nicht erschienen · " : who ? `${shortName(who)} · ` : ""}{shortName(b.guestName)}</span>
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            ) : null}
            {view !== "month" ? nowMark ? <div className="now-line" ref={lineRef} /> : null : null}
            {view !== "month" ? (
            <div className={"week-grid" + (view === "day" ? " is-day" : "")} ref={gridRef}>
              <div className="week-head" />
              {dates.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={"week-head" + (d === today ? " today" : "")}
                  onClick={() => {
                    setAnchor(d);
                    setView("day");
                  }}
                  title={view === "day" ? undefined : `${DAYS[weekdayIndex(d)]} ${dm(d)} – Zur Tagesansicht`}
                >
                  {DAYS[weekdayIndex(d)]} {dm(d)}
                </button>
              ))}
              <div className="week-times">
                {rows.map((h) => (
                  <div className="week-time" key={h} ref={nowMark?.h === h ? timeRef : undefined}>{String(h).padStart(2, "0")}:00</div>
                ))}
              </div>
              {dates.map((d) => {
                const dayBooks = visible.filter((b) => ymdTz(b.startsAt, tz) === d);
                const placed = lanes(dayBooks.map((b) => {
                  const start = clockMins(b.startsAt, tz);
                  const dur = Math.max(1, (new Date(b.endsAt).getTime() - new Date(b.startsAt).getTime()) / 60000);
                  const apply = b.applyMin ?? 0;
                  const process = b.processMin ?? 0;
                  const blocks = apply > 0 && process > 0
                    ? [{ start, end: start + apply }, { start: start + apply + process, end: start + dur }]
                    : undefined;
                  return { b, start, end: start + dur, blocks };
                }));
                const moving = drag ? books.find((x) => x.id === drag.id) : undefined;
                const shades = moving ? shadeBlocks(first * 60, (first + rows.length) * 60, blocked(moving, d)) : [];
                return (
                  <div className="day-col" data-day={d} key={d}>
                    {closedSpans(d, boot.hours, first * 60, (first + rows.length) * 60).map((s) => (
                      <div key={`zu-${s.start}`} className="closed-shade" style={{ top: ((s.start - first * 60) / 60) * row, height: ((s.end - s.start) / 60) * row }} />
                    ))}
                    {shades.map((s) => (
                      <div key={s.start} className="drag-shade" style={{ top: ((s.start - first * 60) / 60) * row, height: ((s.end - s.start) / 60) * row }} />
                    ))}
                    {rows.map((h) => {
                      const time = `${String(h).padStart(2, "0")}:00`;
                      return (
                        <div
                          className="week-cell"
                          data-slot={`${d}-${h}`}
                          key={h}
                          onClick={() => {
                            const hit = firstOpen(boot.staff, boot.services, d, time, books, week?.timeOff ?? [], boot.staffHours ?? []);
                            const svc = coverService(boot.services);
                            const who = boot.staff.find((s) => s.active && svc?.staffIds.includes(s.id)) ?? boot.staff.find((s) => s.active);
                            setDraft(hit ? { date: d, time, ...hit } : { date: d, time, staffId: who?.id, serviceId: svc?.id });
                          }}
                        />
                      );
                    })}
                    {placed.map(({ b, start, end, col, cols }) => {
                      const member = boot.staff.find((s) => s.id === b.staffId);
                      const missed = b.status === "noshow";
                      const t = staffTone(member ? staffColor(member) : null);
                      const svc = boot.services.find((s) => s.id === b.serviceId)?.name ?? "Termin";
                      const who = member?.name;
                      const name = shortName(b.guestName);
                      const ma = who ? shortName(who) : "";
                      const top = ((start - first * 60) / 60) * row;
                      const height = chipHeight(((end - start) / 60) * row);
                      const tight = height < chip - unit(0.125);
                      const when = `${hmLabel(start)}–${hmLabel(end)}`;
                      const facts = [name, ma, svc].filter(Boolean).join(" · ");
                      const held = drag?.id === b.id && (drag.day !== d || drag.mins !== start);
                      const bad = held && drag ? blocked(b, drag.day)(drag.mins) : false;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          data-tour="chip"
                          data-id={b.id}
                          className={"ev" + (tight ? " is-tight" : "") + (held ? " is-drag" : "") + (bad ? " is-bad" : "") + (missed ? " is-miss" : "")}
                          style={{
                            background: missed ? undefined : t.bg,
                            borderLeftColor: missed ? undefined : t.edge,
                            color: missed ? undefined : t.title,
                            top,
                            height,
                            left: `calc(${(col / cols) * 100}% + 0.125rem)`,
                            width: `calc(${100 / cols}% - 0.25rem)`,
                            transform: held ? `translate(${drag.dx}px, ${drag.dy}px)` : undefined,
                          }}
                          onPointerDown={(e) => grab(e, b, start, d)}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (skipClick.current) {
                              skipClick.current = false;
                              return;
                            }
                            setPick(b);
                          }}
                        >
                          <strong style={missed ? undefined : { color: t.title }}>{when}</strong>
                          {(b.applyMin ?? 0) > 0 && (b.processMin ?? 0) > 0 ? (
                            <i
                              className="ev-gap"
                              style={{ top: `${((b.applyMin ?? 0) / (end - start)) * 100}%`, height: `${((b.processMin ?? 0) / (end - start)) * 100}%` }}
                            >
                              {height >= chip ? "Einwirken" : ""}
                            </i>
                          ) : null}
                          {tight ? null : (
                            <span style={missed ? undefined : { color: t.sub }}>{missed ? `Nicht erschienen · ${name}` : facts}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            ) : null}
          </div>
          </div>
          <aside className="hint">
            <p>
              <span className="hint-mouse">Zieh einen Termin auf eine freie Zeit.</span>
              <span className="hint-touch">Halte einen Termin gedrückt und zieh ihn auf eine freie Zeit.</span>{" "}
              Beim Loslassen prüfst du die neuen Daten und speicherst erst dann.
            </p>
          </aside>
        </div>
        </>
      )}
      {narrow && !emptyStaff ? (
        <button type="button" className="fab" data-tour="add-booking" aria-label="Neuer Termin" onClick={newBooking}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
        </button>
      ) : null}
      {pick ? (
        <BookingModal
          staff={boot.staff}
          services={boot.services}
          categories={boot.categories}
          booking={pick}
          timezone={tz}
          occupied={{ bookings: books, timeOff: week?.timeOff ?? [] }}
          shifts={boot.staffHours ?? []}
          onClose={() => setPick(null)}
          onSaved={showSaved}
        />
      ) : draft ? (
        <BookingModal
          staff={boot.staff}
          services={boot.services}
          categories={boot.categories}
          timezone={tz}
          initial={draft}
          occupied={{ bookings: books, timeOff: week?.timeOff ?? [] }}
          shifts={boot.staffHours ?? []}
          onClose={() => setDraft(null)}
          onSaved={showSaved}
        />
      ) : null}
    </div>
  );
}
