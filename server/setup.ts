import { randomBytes } from "node:crypto";

export const SETUP_DAYS = 14;

export function newSetupToken() {
  return randomBytes(32).toString("hex");
}

export type SetupLinkRow = { expiresAt: Date; finishedAt: Date | null; revokedAt: Date | null };

export function setupState(row: SetupLinkRow | null, now: Date): "none" | "open" | "finished" | "expired" | "revoked" {
  if (!row) return "none";
  if (row.revokedAt) return "revoked";
  if (row.finishedAt) return "finished";
  if (row.expiresAt <= now) return "expired";
  return "open";
}

export type Created = { staff: string[]; services: string[]; categories: string[] };

export type Gate = { ok: false } | { ok: true; track?: keyof Created; guardDelete?: { kind: keyof Created; id: string } };

const rules: [string, RegExp, { track?: keyof Created; guard?: keyof Created }?][] = [
  ["GET", /^\/app\/bootstrap$/],
  ["PUT", /^\/app\/(contact|hours|mail-sign|notify|privacy|brand)$/],
  ["POST", /^\/app\/logo$/],
  ["DELETE", /^\/app\/logo$/],
  ["POST", /^\/app\/staff$/, { track: "staff" }],
  ["POST", /^\/app\/staff\/[^/]+\/photo$/],
  ["PATCH", /^\/app\/staff\/[^/]+$/],
  ["PUT", /^\/app\/staff\/[^/]+\/hours$/],
  ["DELETE", /^\/app\/staff\/([^/]+)$/, { guard: "staff" }],
  ["POST", /^\/app\/categories$/, { track: "categories" }],
  ["POST", /^\/app\/services$/, { track: "services" }],
  ["PATCH", /^\/app\/categories\/[^/]+$/],
  ["PATCH", /^\/app\/services\/[^/]+$/],
  ["DELETE", /^\/app\/categories\/([^/]+)$/, { guard: "categories" }],
  ["DELETE", /^\/app\/services\/([^/]+)$/, { guard: "services" }],
];

export function setupGate(method: string, path: string): Gate {
  for (const [m, re, extra] of rules) {
    const hit = m === method ? path.match(re) : null;
    if (!hit) continue;
    if (extra?.guard) return { ok: true, guardDelete: { kind: extra.guard, id: hit[1] } };
    if (extra?.track) return { ok: true, track: extra.track };
    return { ok: true };
  }
  return { ok: false };
}

export function recordCreated(created: Created, kind: keyof Created, id: string): Created {
  if (created[kind].includes(id)) return created;
  return { ...created, [kind]: [...created[kind], id] };
}

export function isPlaceholder(s: { name: string; categoryId: string | null; durationMin: number; priceCents: number | null }) {
  return s.name === "Termin" && !s.categoryId && s.durationMin === 45 && s.priceCents == null;
}
