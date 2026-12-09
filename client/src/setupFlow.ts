import { CATALOG, type Area, type Tpl } from "./catalog";

// Dieselbe Palette wie STAFF_COLORS in ui.tsx. Hier dupliziert, weil der Check ohne DOM läuft.
export const STAFF_COLORS = ["#1b5561", "#348a8a", "#8359dd", "#b45309", "#0f766e", "#be185d"];

function same(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

function inAreas(t: Tpl, areas: Area[], existingNames: string[]) {
  return t.area.some((a) => areas.includes(a)) && !existingNames.some((n) => same(n, t.name));
}

export function suggest(areas: Area[], existingNames: string[]) {
  return CATALOG.filter((t) => !t.extra && inAreas(t, areas, existingNames));
}

export function extrasFor(areas: Area[], existingNames: string[]) {
  return CATALOG.filter((t) => t.extra && inAreas(t, areas, existingNames));
}

export function greetName(adminName: string, salonName: string) {
  return adminName.trim().toLowerCase() === salonName.trim().toLowerCase() ? "" : adminName.trim();
}

export function splitNames(raw: string) {
  const out: string[] = [];
  for (const part of raw.split(/[,;\n]|\s+und\s+/i)) {
    const name = part.trim();
    if (!name || out.some((n) => same(n, name))) continue;
    out.push(name);
  }
  return out;
}

export function planStaff(names: string[], existing: { name: string }[]) {
  const out: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name || out.some((n) => same(n, name)) || existing.some((e) => same(e.name, name))) continue;
    out.push(name);
  }
  return out;
}

export function planCross(extras: string[], mains: string[], cross: Record<string, string[]>) {
  const added: Record<string, string[]> = {};
  const count = new Map<string, number>();
  for (const id of new Set([...Object.keys(cross), ...mains, ...extras])) count.set(id, (cross[id] ?? []).length);
  for (const main of mains) {
    for (const extra of extras) {
      if ((count.get(main) ?? 0) >= 3) break;
      if ((count.get(extra) ?? 0) >= 3) continue;
      if ((cross[main] ?? []).includes(extra)) continue;
      added[main] = [...(added[main] ?? []), extra];
      count.set(main, (count.get(main) ?? 0) + 1);
      count.set(extra, (count.get(extra) ?? 0) + 1);
    }
  }
  return added;
}

export function staffColor(i: number) {
  return STAFF_COLORS[i % STAFF_COLORS.length]!;
}

export function hoursFrom(days: number[], start: string, end: string, lunch?: { start: string; end: string }) {
  const out: { weekday: number; startHm: string; endHm: string }[] = [];
  for (const weekday of days) {
    if (lunch) {
      out.push({ weekday, startHm: start, endHm: lunch.start }, { weekday, startHm: lunch.end, endHm: end });
    } else {
      out.push({ weekday, startHm: start, endHm: end });
    }
  }
  return out;
}

export function isSplit(hours: { weekday: number; startHm: string; endHm: string }[]) {
  const seen = new Set<number>();
  for (const h of hours) {
    if (seen.has(h.weekday)) return true;
    seen.add(h.weekday);
  }
  return false;
}

export function nudge(min: number, delta: 5 | -5) {
  return Math.min(480, Math.max(5, min + delta));
}
