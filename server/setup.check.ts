import { isPlaceholder, newSetupToken, recordCreated, setupGate, setupState } from "./setup.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const now = new Date("2026-12-08T10:00:00Z");
const later = new Date("2026-12-22T10:00:00Z");
assert(/^[0-9a-f]{64}$/.test(newSetupToken()) && newSetupToken() !== newSetupToken(), "token");
assert(setupState(null, now) === "none", "none");
assert(setupState({ expiresAt: later, finishedAt: null, revokedAt: null }, now) === "open", "open");
assert(setupState({ expiresAt: now, finishedAt: null, revokedAt: null }, now) === "expired", "expired at boundary");
assert(setupState({ expiresAt: later, finishedAt: now, revokedAt: null }, now) === "finished", "finished");
assert(setupState({ expiresAt: later, finishedAt: now, revokedAt: now }, now) === "revoked", "revoked wins");
assert(setupGate("GET", "/app/bootstrap").ok, "bootstrap");
assert(!setupGate("GET", "/app/bookings").ok, "bookings denied");
assert(!setupGate("POST", "/app/bookings").ok, "booking create denied");
assert(!setupGate("GET", "/app/google/start").ok, "google denied");
assert(!setupGate("GET", "/app/outlook/start").ok, "outlook denied");
assert(setupGate("POST", "/app/staff/x/photo").ok, "staff photo");
assert(!setupGate("DELETE", "/app/staff/x/photo").ok, "photo delete denied");
assert(!setupGate("POST", "/app/time-off").ok, "time-off denied");
const g = setupGate("POST", "/app/staff");
assert(g.ok && g.track === "staff", "staff tracked");
const d = setupGate("DELETE", "/app/services/abc");
assert(d.ok && d.guardDelete?.kind === "services" && d.guardDelete.id === "abc", "delete guarded");
assert(setupGate("PUT", "/app/staff/abc/hours").ok && !setupGate("PUT", "/app/staff/abc/hours/x").ok, "exact match");
const c0 = { staff: [], services: [], categories: [] };
const c1 = recordCreated(recordCreated(c0, "staff", "a"), "staff", "a");
assert(c1.staff.length === 1 && c0.staff.length === 0, "dedupe + immutable");
assert(isPlaceholder({ name: "Termin", categoryId: null, durationMin: 45, priceCents: null }), "placeholder");
assert(!isPlaceholder({ name: "Termin", categoryId: "k", durationMin: 45, priceCents: null }), "real Termin");

console.log("setup.check ok");
