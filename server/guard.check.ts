import { addCancelHash, bookWindow, cancelMatches, clientIp, clip, dbSsl, hashToken, hoursWithin, inIntRange, limited, logoKind, mailFromAddr, normalizeCancel, passwordOk, platformAdminEmail, priceCents, priceQuote, privacyChoice, resetLimits, sbConfigured, securityHeaders, seedAllowed, serviceMins, siteOrigin, withinBytes, LEN, LOGO_MAX } from "./guard.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

resetLimits();
assert(!limited("a", 2), "first");
assert(!limited("a", 2), "second");
assert(limited("a", 2), "third trips");
assert(!limited("b", 2), "other key independent");

assert(serviceMins(45, 0)?.durationMin === 45, "ok service");
assert(serviceMins(45, undefined)?.bufferMin === 0, "buffer default");
assert(serviceMins(4, 0) === null, "duration too small");
assert(serviceMins(481, 0) === null, "duration too big");
assert(serviceMins(45, -1) === null, "buffer neg");
assert(serviceMins(45, 121) === null, "buffer too big");
assert(serviceMins(45.5, 0) === null, "duration float");
assert(serviceMins(90, 0, 20, 30)?.processMin === 30, "process stored");
assert(serviceMins(90, 0, 20, 70) == null, "finish would be 0");
assert(serviceMins(90, 0, 0, 0)?.applyMin === 0, "off stays one block");
assert(priceCents(null) === null, "no price");
assert(priceCents(2500) === 2500, "ok cents");
assert(priceCents(0) === 0, "zero ok");
assert(priceCents(-1) === false, "neg price");
assert(priceCents(29.5) === false, "float cents");
assert(priceQuote(null, null, false).priceCents === null, "no quote");
assert(priceQuote(2500, null, true).priceFrom === true && priceQuote(2500, null, true).priceCents === 2500, "ab");
assert(priceQuote(2500, 4000, false).priceMaxCents === 4000, "span");
assert("error" in priceQuote(4000, 2500, false), "span order");
assert("error" in priceQuote(2500, 4000, true), "ab and span");
assert(logoKind("image/png", 12)?.ext === "png", "png ok");
assert(logoKind("image/jpeg", 12)?.ext === "jpg", "jpg ok");
assert(logoKind("image/svg+xml", 12) === null, "no svg");
assert(logoKind("image/png", 0) === null, "empty file");
assert(logoKind("image/png", 2_000_001)?.ext === "png", "5mb ok");
assert(logoKind("image/png", 5_000_001) === null, "too big");
assert(inIntRange(5, 5, 480) && !inIntRange(4, 5, 480), "range");

const w = bookWindow("Europe/Berlin", new Date("2026-09-17T10:00:00+02:00"));
assert(w.from.toISODate() === "2026-09-17" && w.to.toISODate() === "2027-03-17", "6 month horizon");

assert(clientIp({ get: (n) => (n === "x-forwarded-for" ? "203.0.113.5, 198.51.100.8" : undefined) }) === "198.51.100.8", "last forwarded hop");
assert(clientIp({ get: (n) => (n === "x-real-ip" ? "198.51.100.9" : undefined) }) === "198.51.100.9", "real ip fallback");
assert(hoursWithin([{ weekday: 1 }, { weekday: 1 }]) && !hoursWithin([{ weekday: 1 }, { weekday: 1 }, { weekday: 1 }]), "two shifts a day");
assert(withinBytes(0, LOGO_MAX) === LOGO_MAX && withinBytes(LOGO_MAX, 1) === null, "body cap");
const supa = dbSsl("postgres://user:pass@db.supabase.co:6543/postgres", {});
assert(!!supa && typeof supa === "object" && supa.rejectUnauthorized === true && "ca" in supa && supa.ca.includes("BEGIN CERTIFICATE"), "supabase ca pinned");
const other = dbSsl("postgres://user:pass@db.example:5432/postgres", {});
assert(!!other && typeof other === "object" && other.rejectUnauthorized === true && !("ca" in other), "other host verifies");
assert(dbSsl("postgres://user:pass@db.supabase.co/db?sslmode=disable", {}) === false, "sslmode disable");
const insecure = dbSsl("postgres://user:pass@db.supabase.co/db", { DATABASE_SSL: "insecure" });
assert(!!insecure && typeof insecure === "object" && insecure.rejectUnauthorized === false, "explicit insecure");
assert(clip("  ab  ", 80) === "ab", "clip trim");
assert(clip("x".repeat(90), 80).length === 80, "clip max");
assert(hashToken("a") === hashToken("a") && hashToken("a") !== hashToken("b"), "token hash");
assert(hashToken("a").length === 64, "sha256 hex");
assert(securityHeaders("/login")["Content-Security-Policy"] === "frame-ancestors 'self'", "csp app");
assert(securityHeaders("/b/salon")["Content-Security-Policy"] === "frame-ancestors *", "csp book");

const prevOrigin = process.env.PUBLIC_ORIGIN;
const prevEnv = process.env.NODE_ENV;
const prevVercelUrl = process.env.VERCEL_URL;
delete process.env.PUBLIC_ORIGIN;
delete process.env.VERCEL_URL;
process.env.NODE_ENV = "production";
assert(siteOrigin("https://evil.example/") === null, "prod origin required");
process.env.VERCEL_URL = "flh-kalender.vercel.app";
assert(siteOrigin("https://evil.example/") === "https://buchungs-tool.flh-digital.de", "custom domain over vercel alias");
process.env.PUBLIC_ORIGIN = "https://flh-kalender.vercel.app";
assert(siteOrigin("https://evil.example/") === "https://buchungs-tool.flh-digital.de", "legacy public origin replaced");
delete process.env.PUBLIC_ORIGIN;
process.env.VERCEL_URL = "flh-kalender-git-preview.vercel.app";
assert(siteOrigin("https://evil.example/") === "https://flh-kalender-git-preview.vercel.app", "preview keeps its host");
delete process.env.VERCEL_URL;
process.env.NODE_ENV = prevEnv || "development";
if (prevVercelUrl) process.env.VERCEL_URL = prevVercelUrl;
else delete process.env.VERCEL_URL;
if (prevOrigin) process.env.PUBLIC_ORIGIN = prevOrigin;
else delete process.env.PUBLIC_ORIGIN;
process.env.PUBLIC_ORIGIN = "https://book.example";
assert(siteOrigin("https://evil.example/") === "https://book.example", "env origin wins");
if (prevOrigin) process.env.PUBLIC_ORIGIN = prevOrigin;
else delete process.env.PUBLIC_ORIGIN;

assert(passwordOk("Test1234!") && !passwordOk("short") && !passwordOk("x".repeat(201)), "password policy");
assert(seedAllowed({ NODE_ENV: "development" }), "seed local");
assert(!seedAllowed({ NODE_ENV: "production" }), "no seed prod");
assert(!seedAllowed({ NODE_ENV: "development", DATABASE_URL: "postgres://x.pooler.supabase.com/db" }), "no seed supabase");
assert(mailFromAddr("onboarding@resend.dev") === null, "no resend");
assert(mailFromAddr("") === null, "empty from");
assert(mailFromAddr("Buchung <mail@flh.digital>") === "Buchung <mail@flh.digital>", "mail from header");
assert(!sbConfigured({}), "sb off");
assert(sbConfigured({ SUPABASE_URL: "https://x.supabase.co", SUPABASE_ANON_KEY: "k" }), "sb on");
assert(platformAdminEmail({}) === "mail@flh-mediadigital.de", "admin default");
assert(platformAdminEmail({ AUTH_ADMIN_EMAIL: "A@B.de" }) === "a@b.de", "admin env");

const raw = "storno-link-secret-1";
const second = "storno-link-secret-2";
const stored = addCancelHash("", raw);
assert(stored === hashToken(raw) && stored !== raw, "cancel hash only");
assert(cancelMatches(stored, raw) && !cancelMatches(stored, second), "cancel match");
assert(!cancelMatches(stored, stored), "hash is not the link");
assert(cancelMatches(raw, raw) && normalizeCancel(raw) === hashToken(raw), "legacy cancel");
const both = addCancelHash(stored, second);
assert(cancelMatches(both, raw) && cancelMatches(both, second), "both cancel links");

assert(privacyChoice("template", "  ")?.mode === "template", "template needs no text");
assert(privacyChoice("custom", "  ") == null, "empty own text");
assert(privacyChoice("custom", " Nur wir. ")?.text === "Nur wir.", "own text trimmed");
assert(privacyChoice("nope", "x") == null, "unknown privacy mode");
assert(privacyChoice("custom", "x".repeat(LEN.privacy + 5))?.text.length === LEN.privacy, "privacy max");

console.log("guard.check ok");
