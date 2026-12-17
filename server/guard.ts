import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DateTime } from "luxon";

export const BOOK_MONTHS = 6;
export const LOGIN_MAX = 10;
export const BOOK_MAX = 8;
export const PIN_MAX = 5;
export const WINDOW_MS = 15 * 60_000;

// ponytail: process-local Map, Redis if multi-instance abuse
const hits = new Map<string, { n: number; reset: number }>();

export function resetLimits() {
  hits.clear();
}

export function limited(key: string, max: number, windowMs = WINDOW_MS, now = Date.now()) {
  const row = hits.get(key);
  if (!row || now > row.reset) {
    hits.set(key, { n: 1, reset: now + windowMs });
    return false;
  }
  row.n += 1;
  return row.n > max;
}

export function clientIp(headers: { get?: (n: string) => string | undefined; header?: (n: string) => string | undefined }) {
  const read = (n: string) => headers.header?.(n) ?? headers.get?.(n);
  const hop = read("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean).pop();
  return hop || read("x-real-ip") || "local";
}

export function serviceMins(durationMin: unknown, bufferMin: unknown, applyMin?: unknown, processMin?: unknown) {
  const d = typeof durationMin === "number" ? durationMin : Number(durationMin);
  const b = bufferMin == null || bufferMin === "" ? 0 : typeof bufferMin === "number" ? bufferMin : Number(bufferMin);
  if (!Number.isInteger(d) || d < 5 || d > 480) return null;
  if (!Number.isInteger(b) || b < 0 || b > 120) return null;
  const apply = applyMin == null || applyMin === "" ? 0 : typeof applyMin === "number" ? applyMin : Number(applyMin);
  const process = processMin == null || processMin === "" ? 0 : typeof processMin === "number" ? processMin : Number(processMin);
  if (!Number.isInteger(apply) || !Number.isInteger(process) || apply < 0 || process < 0) return null;
  if (apply === 0 && process === 0) return { durationMin: d, bufferMin: b, applyMin: 0, processMin: 0 };
  if (apply < 5 || process < 5 || d - apply - process < 5) return null;
  return { durationMin: d, bufferMin: b, applyMin: apply, processMin: process };
}

export function priceCents(v: unknown): number | null | false {
  if (v == null) return null;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > 9_999_900) return false;
  return v;
}

export function priceQuote(cents: unknown, max: unknown, from: unknown) {
  const low = priceCents(cents);
  if (low === false) return { error: "Preis ungültig." } as const;
  const high = priceCents(max ?? null);
  if (high === false) return { error: "Preis ungültig." } as const;
  if (low == null) return { priceCents: null, priceMaxCents: null, priceFrom: false };
  if (from === true || high != null) return { error: "Es gibt nur Festpreise oder keine Preisangabe." } as const;
  return { priceCents: low, priceMaxCents: null, priceFrom: false };
}

const LOGO_MIME: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const LOGO_MAX = 5_000_000;

export function logoKind(type: unknown, size: unknown) {
  if (typeof type !== "string" || typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > LOGO_MAX) return null;
  const ext = LOGO_MIME[type];
  return ext ? { ext, mime: type } : null;
}

// Preisliste: PDF oder Bild. 4 MB, weil Vercel Anfragen über 4,5 MB ablehnt.
export const LIST_MAX = 4_000_000;
const LIST_MIME: Record<string, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

// Typ und Dateianfang müssen zusammenpassen, sonst wird die Datei nicht gespeichert.
export function listKind(type: unknown, bytes: Uint8Array) {
  if (typeof type !== "string" || bytes.length < 1 || bytes.length > LIST_MAX) return null;
  const ext = LIST_MIME[type];
  if (!ext) return null;
  const at = (from: number, to: number) => Buffer.from(bytes.subarray(from, to)).toString("latin1");
  const fits =
    ext === "pdf" ? at(0, 5) === "%PDF-"
    : ext === "png" ? bytes[0] === 0x89 && at(1, 4) === "PNG"
    : ext === "jpg" ? bytes[0] === 0xff && bytes[1] === 0xd8
    : at(0, 4) === "RIFF" && at(8, 12) === "WEBP";
  return fits ? { ext, mime: type } : null;
}

export function inIntRange(n: unknown, min: number, max: number) {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}

export function bookWindow(zone: string, now = new Date()) {
  const from = DateTime.fromJSDate(now, { zone }).startOf("day");
  return { from, to: from.plus({ months: BOOK_MONTHS }).endOf("day") };
}

export const LEN = { name: 80, note: 500, email: 254, phone: 40, address: 300, website: 200, reason: 120, password: 200, sign: 800, privacy: 20000 };

export function privacyChoice(mode: unknown, text: unknown) {
  if (mode === "template") return { mode: "template" as const, text: "" };
  if (mode !== "custom" || typeof text !== "string") return null;
  const body = clip(text, LEN.privacy);
  return body ? { mode: "custom" as const, text: body } : null;
}

export function clip(s: string, max: number) {
  return s.trim().slice(0, max);
}

export function hoursWithin(hours: { weekday?: number }[], maxPerDay = 2) {
  const n = new Map<number, number>();
  for (const h of hours) {
    const day = h.weekday;
    if (typeof day !== "number") return false;
    const c = (n.get(day) ?? 0) + 1;
    if (c > maxPerDay) return false;
    n.set(day, c);
  }
  return true;
}

export function withinBytes(size: number, next: number, max = LOGO_MAX) {
  const total = size + next;
  return total > max ? null : total;
}

const supabaseCa = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "supabase-ca.crt"), "utf8");

export function dbSsl(dbUrl: string, env: NodeJS.ProcessEnv = process.env) {
  if (/sslmode=disable/i.test(dbUrl)) return false as const;
  if (env.DATABASE_SSL === "insecure") return { rejectUnauthorized: false as const };
  if (/supabase\.co|supabase\.com/.test(dbUrl)) return { rejectUnauthorized: true as const, ca: supabaseCa };
  if (/localhost|127\.0\.0\.1/.test(dbUrl)) return undefined;
  if (/^postgres/.test(dbUrl)) return { rejectUnauthorized: true as const };
  return undefined;
}

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

const CANCEL_HASH = /^[a-f0-9]{64}$/;

// Der Link in Mail und SMS bleibt der Schlüssel. In der Datenbank liegt nur sein Prüfwert, bei einer Erinnerung zusätzlich der neue. Der erste Prüfwert bleibt, damit der erste Link weiter gilt.
export function normalizeCancel(stored: string) {
  const parts = stored.split(".").filter(Boolean);
  if (parts.length && parts.every((p) => CANCEL_HASH.test(p))) return parts.join(".");
  if (!stored) return "";
  return hashToken(stored);
}

export function addCancelHash(stored: string, raw: string) {
  const parts = normalizeCancel(stored).split(".").filter(Boolean);
  const next = hashToken(raw);
  if (!parts.includes(next)) parts.push(next);
  if (parts.length <= 4) return parts.join(".");
  return [parts[0], ...parts.slice(-3)].join(".");
}

export function cancelMatches(stored: string, raw: string) {
  if (!stored || !raw || CANCEL_HASH.test(raw)) return false;
  if (stored === raw) return true;
  return normalizeCancel(stored).split(".").includes(hashToken(raw));
}

export async function readJson<T>(c: { req: { json: () => Promise<unknown> } }) {
  try {
    return (await c.req.json()) as T;
  } catch {
    return null;
  }
}

const CANONICAL_ORIGIN = "https://buchungs-tool.flh-digital.de";

function vercelHost(value: string) {
  const host = value.includes("://") ? (() => { try { return new URL(value).hostname; } catch { return ""; } })() : value.split("/")[0];
  return host === "vercel.app" || host.endsWith(".vercel.app");
}

export function siteOrigin(reqUrl: string) {
  const o = process.env.PUBLIC_ORIGIN?.trim().replace(/\/$/, "");
  if (o && !vercelHost(o)) return o;
  if (process.env.VERCEL || vercelHost(process.env.VERCEL_URL?.trim() ?? "") || vercelHost(o ?? "")) return CANONICAL_ORIGIN;
  if (process.env.NODE_ENV === "production") return null;
  return new URL(reqUrl).origin;
}

// Der Reset-Link von Supabase trägt oft noch die alte Vercel-Adresse. Die Mail soll auf die aktuelle Domain zeigen.
export function canonicalUrl(url: string) {
  const swap = (value: string) => value.replace(/https?:\/\/(?:[a-z0-9-]+\.)*vercel\.app/gi, CANONICAL_ORIGIN);
  try {
    const u = new URL(url);
    const redirect = u.searchParams.get("redirect_to");
    if (redirect) u.searchParams.set("redirect_to", swap(redirect));
    if (vercelHost(u.hostname)) {
      const canon = new URL(CANONICAL_ORIGIN);
      u.protocol = canon.protocol;
      u.host = canon.host;
    }
    return u.toString();
  } catch {
    return swap(url);
  }
}

export function securityHeaders(path: string, https = false) {
  const book = path === "/b" || path.startsWith("/b/");
  const h: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": book ? "frame-ancestors *" : "frame-ancestors 'self'",
  };
  if (https) h["Strict-Transport-Security"] = "max-age=15552000; includeSubDomains";
  return h;
}

export function passwordOk(pw: string) {
  return pw.length >= 8 && pw.length <= LEN.password;
}

export function seedAllowed(env: NodeJS.ProcessEnv = process.env) {
  if (env.VERCEL || env.NODE_ENV === "production") return false;
  return !/supabase\.co|supabase\.com/.test(env.DATABASE_URL ?? "");
}

export function mailFromAddr(from: string | undefined) {
  const v = from?.trim() || "";
  if (!v || /@resend\.dev$/i.test(v)) return null;
  return v;
}

export function sbConfigured(env: NodeJS.ProcessEnv = process.env) {
  return Boolean(env.SUPABASE_URL?.trim() && env.SUPABASE_ANON_KEY?.trim());
}

export function platformAdminEmail(env: NodeJS.ProcessEnv = process.env) {
  return (env.AUTH_ADMIN_EMAIL ?? "mail@flh-mediadigital.de").trim().toLowerCase();
}

// true: Login bleibt, weil er noch einem bestehenden Betrieb oder dem FLH-Admin gehört.
export function loginKept(rows: { role: string; tenantId: string | null }[], living: ReadonlySet<string>) {
  return rows.some((row) => row.role === "platform_admin" || (row.tenantId != null && living.has(row.tenantId)));
}
