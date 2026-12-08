import { DateTime } from "luxon";

export type Hours = { weekday: number; startHm: string; endHm: string };
export type StaffHours = { staffId: string; weekday: number; startHm: string; endHm: string };
export type Busy = { staffId: string; start: Date; end: Date };
export type Slot = { start: Date; end: Date; staffId: string };

function atHm(day: DateTime, hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return day.set({ hour: h, minute: m, second: 0, millisecond: 0 });
}

function hmMin(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m;
}

function clipHm(a0: string, a1: string, b0: string, b1: string) {
  const start = Math.max(hmMin(a0), hmMin(b0));
  const end = Math.min(hmMin(a1), hmMin(b1));
  if (end <= start) return null;
  const pad = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  return { startHm: pad(start), endHm: pad(end) };
}

export function staffTaken(start: Date, end: Date, ownBufferMin: number, busy: { start: Date; end: Date }[]) {
  return spansHit(busySpans(start, end, 0, 0, ownBufferMin), busy);
}

export function busySpans(start: Date, end: Date, applyMin: number, processMin: number, bufferMin: number) {
  const until = new Date(end.getTime() + Math.max(0, bufferMin) * 60_000);
  if (!(applyMin > 0) || !(processMin > 0)) return [{ start, end: until }];
  const applyEnd = new Date(start.getTime() + applyMin * 60_000);
  const finishStart = new Date(applyEnd.getTime() + processMin * 60_000);
  return [
    { start, end: applyEnd },
    { start: finishStart, end: until },
  ];
}

export function spansHit(own: { start: Date; end: Date }[], busy: { start: Date; end: Date }[]) {
  return own.some((a) => busy.some((b) => a.start < b.end && b.start < a.end));
}

export function shiftCovers(opts: {
  zone: string;
  hours: Hours[];
  staffHours?: StaffHours[];
  staffId: string;
  start: Date;
  end: Date;
}) {
  const start = DateTime.fromJSDate(opts.start, { zone: opts.zone });
  const end = DateTime.fromJSDate(opts.end, { zone: opts.zone });
  const last = end.minus({ milliseconds: 1 });
  if (!start.isValid || !end.isValid || end <= start || start.toISODate() !== last.toISODate()) return false;
  const day = start.startOf("day");
  const shop = opts.hours.filter((h) => h.weekday === day.weekday);
  const marked = (opts.staffHours ?? []).some((h) => h.staffId === opts.staffId);
  const own = (opts.staffHours ?? []).filter((h) => h.staffId === opts.staffId && h.weekday === day.weekday);
  const windows = marked
    ? shop.flatMap((w) => own.flatMap((o) => {
        const hit = clipHm(w.startHm, w.endHm, o.startHm, o.endHm);
        return hit ? [hit] : [];
      }))
    : shop;
  return windows.some((w) => start >= atHm(day, w.startHm) && end <= atHm(day, w.endHm));
}

export function planChain(opts: {
  zone: string;
  hours: Hours[];
  staffHours?: StaffHours[];
  busy?: Busy[];
  start: Date;
  primaryStaffId: string;
  chain: { id: string; durationMin: number; bufferMin: number; applyMin?: number; processMin?: number; staffIds: string[] }[];
}) {
  const steps: { serviceId: string; staffId: string; start: Date; end: Date; applyMin: number; processMin: number }[] = [];
  const phantom: Busy[] = [];
  let cursor = opts.start;
  let prefer = opts.primaryStaffId;
  for (let i = 0; i < opts.chain.length; i++) {
    const svc = opts.chain[i];
    if (!svc || svc.durationMin <= 0) return null;
    const applyMin = svc.applyMin ?? 0;
    const processMin = svc.processMin ?? 0;
    const end = new Date(cursor.getTime() + svc.durationMin * 60_000);
    const pool = i === 0 ? [opts.primaryStaffId] : [...new Set([prefer, ...svc.staffIds])];
    const who = pool.find((id) => {
      if (!svc.staffIds.includes(id)) return false;
      if (!shiftCovers({ zone: opts.zone, hours: opts.hours, staffHours: opts.staffHours, staffId: id, start: cursor, end })) return false;
      const mine = [...(opts.busy ?? []), ...phantom].filter((b) => b.staffId === id);
      return !spansHit(busySpans(cursor, end, applyMin, processMin, svc.bufferMin), mine);
    });
    if (!who) return null;
    steps.push({ serviceId: svc.id, staffId: who, start: cursor, end, applyMin, processMin });
    for (const span of busySpans(cursor, end, applyMin, processMin, svc.bufferMin)) {
      phantom.push({ staffId: who, start: span.start, end: span.end });
    }
    prefer = who;
    cursor = new Date(end.getTime() + svc.bufferMin * 60_000);
  }
  return steps;
}

export function freeSlots(opts: {
  zone: string;
  hours: Hours[];
  busy?: Busy[];
  staffHours?: StaffHours[];
  staffIds: string[];
  durationMin: number;
  applyMin?: number;
  processMin?: number;
  bufferMin?: number;
  from: Date;
  to: Date;
  now: Date;
  minNoticeMin: number;
}): Slot[] {
  if (!Number.isFinite(opts.durationMin) || opts.durationMin <= 0) return [];
  const zone = opts.zone;
  // Innerhalb eines Tages wird in Epoch-Millisekunden gerechnet: luxon addiert
  // Minuten ohnehin als feste Dauer, das Ergebnis ist also identisch, nur ohne
  // teure DateTime-Objekte pro Slot. luxon bleibt fuer Tage und Uhrzeiten (Zeitzone/DST).
  const stepMs = opts.durationMin * 60_000;
  const applyMs = (opts.applyMin ?? 0) * 60_000;
  const processMs = (opts.processMin ?? 0) * 60_000;
  const bufferMs = Math.max(0, opts.bufferMin ?? 0) * 60_000;
  const split = (opts.applyMin ?? 0) > 0 && (opts.processMin ?? 0) > 0;
  const earliestMs = DateTime.fromJSDate(opts.now, { zone }).plus({ minutes: opts.minNoticeMin }).valueOf();
  const from = DateTime.fromJSDate(opts.from, { zone });
  const to = DateTime.fromJSDate(opts.to, { zone });
  const fromMs = from.valueOf();
  const toMs = to.valueOf();
  const startDay = from.startOf("day");
  const endDay = to.startOf("day");
  const out: Slot[] = [];

  const busyByStaff = new Map<string, { s: number; e: number }[]>();
  for (const staffId of opts.staffIds) busyByStaff.set(staffId, []);
  for (const b of opts.busy ?? []) {
    busyByStaff.get(b.staffId)?.push({ s: b.start.getTime(), e: b.end.getTime() });
  }
  const hits = (list: { s: number; e: number }[], s: number, e: number) => {
    for (const b of list) if (s < b.e && b.s < e) return true;
    return false;
  };

  for (let day = startDay; day <= endDay; day = day.plus({ days: 1 })) {
    const shop = opts.hours.filter((h) => h.weekday === day.weekday);
    for (const staffId of opts.staffIds) {
      const marked = (opts.staffHours ?? []).some((h) => h.staffId === staffId);
      const own = (opts.staffHours ?? []).filter((h) => h.staffId === staffId && h.weekday === day.weekday);
      const windows = marked
        ? shop.flatMap((w) => own.flatMap((o) => {
            const hit = clipHm(w.startHm, w.endHm, o.startHm, o.endHm);
            return hit ? [hit] : [];
          }))
        : shop;
      const occupied = busyByStaff.get(staffId) ?? [];
      for (const w of windows) {
        let t = atHm(day, w.startHm).valueOf();
        const close = atHm(day, w.endHm).valueOf();
        while (t + stepMs <= close) {
          const slotEnd = t + stepMs;
          if (t >= earliestMs && t >= fromMs && slotEnd <= toMs) {
            const until = slotEnd + bufferMs;
            const hit = split
              ? hits(occupied, t, t + applyMs) || hits(occupied, t + applyMs + processMs, until)
              : hits(occupied, t, until);
            if (!hit) out.push({ start: new Date(t), end: new Date(slotEnd), staffId });
          }
          t += stepMs;
        }
      }
    }
  }
  return out;
}
