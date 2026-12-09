import { Hono } from "hono";
import { migrate } from "./db.ts";
import { securityHeaders } from "./guard.ts";
import { api } from "./routes.ts";
import { seedIfEmpty } from "./seed.ts";

export const app = new Hono();

const devUi = [...process.argv, ...process.execArgv].some((a) => a.includes("tsx")) || (process.env.npm_lifecycle_event ?? "").startsWith("dev");
const devPage = /^\/(?:app(?:\/(?:dashboard|termine|mitarbeiter|abwesenheit|sperren|leistungen|zeiten))?|admin(?:\/(?:dashboard|neu|[0-9a-f-]{36}))?|login|reset|datenschutz|datenschutz-betriebe|b\/[^/]+(?:\/datenschutz)?)\/?$/;

let boot: Promise<void> | null = null;
function ready() {
  boot ??= migrate()
    .then(() => seedIfEmpty())
    .catch((e) => {
      boot = null;
      throw e;
    });
  return boot;
}

function applySecurity(c: { req: { path: string; url: string }; header: (k: string, v: string) => void }) {
  const https = c.req.url.startsWith("https:") || !!process.env.VERCEL;
  for (const [k, v] of Object.entries(securityHeaders(c.req.path, https))) c.header(k, v);
}

app.use("*", async (c, next) => {
  if (devUi && c.req.method === "GET" && devPage.test(c.req.path)) {
    const url = new URL(c.req.url);
    return c.redirect(`http://localhost:5173${url.pathname}${url.search}`);
  }
  try {
    // Hängt die Migration (z. B. Tabellensperre), nicht 30 s bis zum Vercel-Timeout warten, sondern schnell 503 geben:
    // der Browser versucht es erneut, die Migration läuft im Hintergrund weiter.
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      ready(),
      new Promise<never>((_, no) => {
        timer = setTimeout(() => no(new Error("Der Server startet gerade. Bitte gleich erneut versuchen.")), 8_000);
      }),
    ]).finally(() => clearTimeout(timer));
  } catch (e) {
    console.error(e);
    applySecurity(c);
    const msg = e instanceof Error ? e.message : "Datenbank nicht erreichbar.";
    return c.json({ error: msg }, 503);
  }
  await next();
  applySecurity(c);
  if (c.req.path.includes("/public/setup") || c.req.path.startsWith("/einrichtung") || c.req.header("x-setup-token")) {
    c.header("X-Robots-Tag", "noindex");
    c.header("Referrer-Policy", "no-referrer");
  }
});

// Ungültige Eingaben, die erst Postgres bemerkt (z. B. eine leere oder kaputte UUID), sind kein Serverausfall.
const BAD_INPUT = new Set(["22P02", "22007", "22008", "22003"]);
function pgCode(err: unknown): string {
  for (let e: unknown = err, i = 0; e && typeof e === "object" && i < 4; e = (e as { cause?: unknown }).cause, i++) {
    const code = (e as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "";
}

app.onError((err, c) => {
  applySecurity(c);
  if (BAD_INPUT.has(pgCode(err))) return c.json({ error: "Ungültige Anfrage." }, 400);
  console.error(err);
  return c.json({ error: "Datenbank nicht erreichbar." }, 503);
});

app.get("/health", (c) => c.json({ ok: true }));
app.get("/api/health", (c) => c.json({ ok: true }));

app.route("/api", api);
app.route("/", api);
