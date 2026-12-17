import { canonicalUrl, loginKept, siteOrigin } from "./guard.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const salon = "salon-1";
const other = "salon-2";
assert(!loginKept([{ role: "tenant_admin", tenantId: salon }], new Set()), "gone salon drops the login");
assert(loginKept([{ role: "tenant_admin", tenantId: other }], new Set([other])), "other salon keeps the login");
assert(loginKept([{ role: "platform_admin", tenantId: null }], new Set()), "flh admin stays");
assert(!loginKept([], new Set()), "orphan login goes");

const saved = { origin: process.env.PUBLIC_ORIGIN, vercel: process.env.VERCEL, url: process.env.VERCEL_URL };
process.env.PUBLIC_ORIGIN = "https://flh-kalender.vercel.app";
process.env.VERCEL = "1";
assert(siteOrigin("https://flh-kalender.vercel.app/api") === "https://buchungs-tool.flh-digital.de", "legacy origin");
process.env.PUBLIC_ORIGIN = "https://flh-kalender-abc.vercel.app";
assert(siteOrigin("https://x") === "https://buchungs-tool.flh-digital.de", "other vercel origin");
delete process.env.VERCEL;
process.env.PUBLIC_ORIGIN = "http://localhost:5173";
assert(siteOrigin("http://localhost:5173/api") === "http://localhost:5173", "local origin");
const mailed = canonicalUrl("https://abc.supabase.co/auth/v1/verify?type=recovery&redirect_to=https%3A%2F%2Fflh-kalender.vercel.app%2Freset");
assert(mailed.includes("redirect_to=https%3A%2F%2Fbuchungs-tool.flh-digital.de%2Freset") && !mailed.includes("vercel.app"), "reset link");
if (saved.origin === undefined) delete process.env.PUBLIC_ORIGIN;
else process.env.PUBLIC_ORIGIN = saved.origin;
if (saved.vercel === undefined) delete process.env.VERCEL;
else process.env.VERCEL = saved.vercel;
if (saved.url === undefined) delete process.env.VERCEL_URL;
else process.env.VERCEL_URL = saved.url;

console.log("auth.check ok");
