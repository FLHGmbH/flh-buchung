import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { DateTime } from "luxon";
import { altchaOk, altchaReady, newChallenge } from "./altcha.ts";
import { actorFrom, actorFromEmail, actorFromUserId, createSession, destroySession, dropUserSessions, ensurePlatformAdmin, hashPassword, sbDeleteUser, sbEnsureUser, sbPassword, sbRecoveryLink, sbSetPassword, sbUser, verifyLogin, verifyPassword, type Actor } from "./auth.ts";
import { db } from "./db.ts";
import { cutoffs, eraseGuest, guestMatches, runRetention } from "./retention.ts";
import { brandHex } from "./brand.ts";
import { BOOK_MAX, LEN, LOGIN_MAX, PIN_MAX, WINDOW_MS, bookWindow, canonicalUrl, clip, clientIp, hashToken, hoursWithin, inIntRange, LIST_MAX, listKind, loginKept, logoKind, normalizeCancel, passwordOk, priceQuote, privacyChoice, readJson, sbConfigured, serviceMins, siteOrigin } from "./guard.ts";
import { SETUP_DAYS, isPlaceholder, newSetupToken, setupGate, setupState, type Created } from "./setup.ts";
import { chooseCalendar, connectGoogle, disconnectGoogle, googleAuthUrl, googleCalendars, googleConfigured, googleStatus, pullGoogle, readState, syncBooking, syncIds } from "./google.ts";
import { chooseOutlookCalendar, connectOutlook, disconnectOutlook, markOutlookPending, outlookAuthUrl, outlookCalendars, outlookConfigured, outlookReturn, outlookStatus, pullOutlook, syncOutlookBooking, syncOutlookIds } from "./outlook.ts";
import { blockedGuest, deZip, guestMail, guestPhone, houseNoOk, phoneKey } from "./guest.ts";
import { newCancelToken, PIN_MS, sendConfirmMail, sendGuestInfo, sendSalonMail, sendWelcomeMail } from "./mail.ts";
import { tooMany } from "./limit.ts";
import { runReminders } from "./remind.ts";
import { confirmSms, sendConfirmSms } from "./sms.ts";
import {
  bookings,
  memberships,
  openingHours,
  serviceCategories,
  serviceCross,
  serviceStaff,
  services,
  staff,
  setupLinks,
  staffHours,
  tenants,
  timeOff,
  users,
} from "./schema.ts";
import { busySpans, freeSlots, planChain, spansHit } from "./slots.ts";
import { buildDashboard, buildFleet } from "./stats.ts";

type Env = { Variables: { actor: Actor } };

export const api = new Hono<Env>();

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
}

// Snippet für die Homepage des Salons. Das Skript übernimmt die Höhe, die das Buchungsfenster per postMessage meldet,
// und scrollt bei einem Schrittwechsel zurück an den Anfang des Fensters. Ohne Skript bleiben 720 px wie bisher.
function embedSnippet(origin: string, slug: string) {
  const id = `flh-book-${slug}`;
  return [
    `<iframe id="${id}" src="${origin}/b/${slug}" title="Termin buchen" style="display:block;width:100%;height:720px;border:0"></iframe>`,
    `<script>(function(){var f=document.getElementById("${id}");if(!f)return;window.addEventListener("message",function(e){var d=e.data;if(e.origin!=="${origin}"||e.source!==f.contentWindow||!d)return;if(d.type==="flh-book-height"&&d.h>0)f.style.height=Math.ceil(d.h)+"px";if(d.type==="flh-book-step"){var t=f.getBoundingClientRect().top;if(t<0)window.scrollBy({top:t-16,behavior:"smooth"});}});})();</script>`,
  ].join("\n");
}

class SlotTaken extends Error {}

async function cancelMade(made: { id: string }[]) {
  if (made.length) await db.update(bookings).set({ status: "cancelled" }).where(inArray(bookings.id, made.map((row) => row.id)));
}

function overlapError(e: unknown) {
  return typeof e === "object" && e && "code" in e && (e as { code: string }).code === "23P01";
}

const bookingCols = {
  id: bookings.id,
  tenantId: bookings.tenantId,
  staffId: bookings.staffId,
  serviceId: bookings.serviceId,
  startsAt: bookings.startsAt,
  endsAt: bookings.endsAt,
  applyMin: bookings.applyMin,
  processMin: bookings.processMin,
  guestName: bookings.guestName,
  guestEmail: bookings.guestEmail,
  guestPhone: bookings.guestPhone,
  note: bookings.note,
  status: bookings.status,
  createdAt: bookings.createdAt,
};

async function staffInTenant(tenantId: string, staffId: string, activeOnly = false) {
  const [row] = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.id, staffId), eq(staff.tenantId, tenantId), ...(activeOnly ? [eq(staff.active, true)] : [])))
    .limit(1);
  return Boolean(row);
}

async function staffIdsInTenant(tenantId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return true;
  const rows = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.tenantId, tenantId), inArray(staff.id, unique)));
  return rows.length === unique.length;
}

async function bookableStaffIds(tenantId: string, serviceId: string, staffId: string | null, q: typeof db = db) {
  const links = await q.select().from(serviceStaff).where(eq(serviceStaff.serviceId, serviceId));
  let ids = links.map((l) => l.staffId);
  if (staffId) ids = ids.filter((id) => id === staffId);
  const active = await q
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.tenantId, tenantId), eq(staff.active, true)));
  const allow = new Set(active.map((s) => s.id));
  return ids.filter((id) => allow.has(id));
}

async function staffLinks(serviceIds: string[]) {
  if (!serviceIds.length) return [];
  return db.select().from(serviceStaff).where(inArray(serviceStaff.serviceId, serviceIds));
}

async function crossLinks(serviceIds: string[]) {
  if (!serviceIds.length) return [];
  return db.select().from(serviceCross).where(inArray(serviceCross.serviceId, serviceIds));
}

async function serviceIdsInTenant(tenantId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return true;
  const rows = await db
    .select({ id: services.id })
    .from(services)
    .where(and(eq(services.tenantId, tenantId), inArray(services.id, unique)));
  return rows.length === unique.length;
}

function linkedIds(serviceId: string, rows: { serviceId: string; otherId: string; sort: number }[]) {
  return rows
    .filter((row) => row.serviceId === serviceId && row.otherId && row.otherId !== serviceId)
    .sort((a, b) => a.sort - b.sort || a.otherId.localeCompare(b.otherId))
    .map((row) => row.otherId)
    .filter((id, i, all) => all.indexOf(id) === i)
    .slice(0, 3);
}

async function saveCross(tid: string, serviceId: string, ids: string[]) {
  const partners: string[] = [];
  for (const id of ids) {
    if (!id || id === serviceId || partners.includes(id)) continue;
    partners.push(id);
    if (partners.length === 3) break;
  }
  if (partners.length && !(await serviceIdsInTenant(tid, partners))) return false;
  const incoming = await db.select().from(serviceCross).where(eq(serviceCross.otherId, serviceId));
  const keepSort = new Map(incoming.filter((row) => row.serviceId !== serviceId).map((row) => [row.serviceId, row.sort]));
  await db.delete(serviceCross).where(or(eq(serviceCross.serviceId, serviceId), eq(serviceCross.otherId, serviceId)));
  if (partners.length) {
    await db.insert(serviceCross).values(partners.flatMap((otherId, sort) => [
      { serviceId, otherId, sort },
      { serviceId: otherId, otherId: serviceId, sort: keepSort.get(otherId) ?? 99 },
    ]));
  }
  return true;
}

async function categoryInTenant(tid: string, id: string | null | undefined) {
  if (!id) return true;
  const [row] = await db
    .select({ id: serviceCategories.id })
    .from(serviceCategories)
    .where(and(eq(serviceCategories.id, id), eq(serviceCategories.tenantId, tid)))
    .limit(1);
  return Boolean(row);
}

async function ensureTenantDefaults(tenantId: string) {
  const staffRows = await db.select().from(staff).where(eq(staff.tenantId, tenantId));
  const serviceRows = await db.select().from(services).where(eq(services.tenantId, tenantId));
  if (!serviceRows.length) {
    const [svc] = await db
      .insert(services)
      .values({ tenantId, name: "Termin", durationMin: 45, bufferMin: 0 })
      .returning();
    if (staffRows.length) await db.insert(serviceStaff).values(staffRows.map((s) => ({ serviceId: svc.id, staffId: s.id })));
  } else if (staffRows.length) {
    const linked = new Set(
      (await db.select({ serviceId: serviceStaff.serviceId }).from(serviceStaff).where(inArray(serviceStaff.serviceId, serviceRows.map((svc) => svc.id))))
        .map((row) => row.serviceId),
    );
    const missing = serviceRows.filter((svc) => !linked.has(svc.id));
    if (missing.length) {
      await db.insert(serviceStaff).values(missing.flatMap((svc) => staffRows.map((s) => ({ serviceId: svc.id, staffId: s.id }))));
    }
  }
  const hours = await db.select().from(openingHours).where(eq(openingHours.tenantId, tenantId));
  if (!hours.length) {
    await db.insert(openingHours).values([
      ...[1, 2, 3, 4, 5].map((weekday) => ({ tenantId, weekday, startHm: "09:00", endHm: "18:00" })),
      { tenantId, weekday: 6, startHm: "09:00", endHm: "14:00" },
    ]);
  }
}

async function expireHolds(tenantId: string, q: typeof db = db) {
  await q
    .update(bookings)
    .set({ status: "cancelled" })
    .where(and(eq(bookings.tenantId, tenantId), eq(bookings.status, "pending"), lt(bookings.pinExpiresAt, new Date())));
}

// Puffer ist auf 120 min begrenzt (serviceMins): was mehr als 3 h vor `since` endet, kann nicht kollidieren.
const BUSY_LOOKBACK_MS = 3 * 60 * 60_000;

async function loadShifts(tenantId: string) {
  const hours = await db.select().from(openingHours).where(eq(openingHours.tenantId, tenantId));
  const staffHourRows = await db.select().from(staffHours).where(eq(staffHours.tenantId, tenantId));
  return {
    hours,
    staffHours: staffHourRows.map((h) => ({ staffId: h.staffId, weekday: h.weekday, startHm: h.startHm, endHm: h.endHm })),
  };
}

async function busyFor(tenantId: string, staffIds: string[], bufferByService: Map<string, number>, since: Date, exceptId?: string | string[], q: typeof db = db) {
  await expireHolds(tenantId, q);
  if (!staffIds.length) return [];
  const after = new Date(since.getTime() - BUSY_LOOKBACK_MS);
  const off = await q
    .select()
    .from(timeOff)
    .where(and(eq(timeOff.tenantId, tenantId), inArray(timeOff.staffId, staffIds), gt(timeOff.endsAt, after)));
  const books = await q
    .select()
    .from(bookings)
    .where(
      and(
        eq(bookings.tenantId, tenantId),
        inArray(bookings.staffId, staffIds),
        gt(bookings.endsAt, after),
        or(eq(bookings.status, "confirmed"), eq(bookings.status, "pending")),
      ),
    );
  const skip = new Set(Array.isArray(exceptId) ? exceptId : exceptId ? [exceptId] : []);
  // ponytail: GiST is not used. claimSlot serializes writers per staff row; this read is the overlap rule.
  const busy = [
    ...off.map((o) => ({ staffId: o.staffId, start: o.startsAt, end: o.endsAt })),
    ...books
      .filter((b) => !skip.has(b.id) && b.staffId)
      .flatMap((b) =>
        busySpans(b.startsAt, b.endsAt, b.applyMin, b.processMin, bufferByService.get(b.serviceId ?? "") ?? 0).map((span) => ({
          staffId: b.staffId as string,
          start: span.start,
          end: span.end,
        })),
      ),
  ];
  return busy;
}

async function denyIfTaken(
  tid: string,
  fields: { staffId: string; serviceId: string; startsAt: Date; endsAt: Date; applyMin: number; processMin: number },
  exceptId?: string | string[],
  q: typeof db = db,
) {
  const [who] = await q
    .select({ id: staff.id, name: staff.name, active: staff.active })
    .from(staff)
    .where(and(eq(staff.id, fields.staffId), eq(staff.tenantId, tid)))
    .limit(1);
  if (!who?.active) return "Mitarbeiter ungültig.";
  const allowed = await bookableStaffIds(tid, fields.serviceId, fields.staffId, q);
  if (!allowed.includes(fields.staffId)) return "Dieser Mitarbeiter macht die Leistung nicht.";
  const rows = await q.select({ id: services.id, bufferMin: services.bufferMin }).from(services).where(eq(services.tenantId, tid));
  const buffers = new Map(rows.map((s) => [s.id, s.bufferMin]));
  const busy = await busyFor(tid, [fields.staffId], buffers, fields.startsAt, exceptId, q);
  if (spansHit(busySpans(fields.startsAt, fields.endsAt, fields.applyMin, fields.processMin, buffers.get(fields.serviceId) ?? 0), busy)) {
    return `${who.name} ist zu der Zeit nicht frei.`;
  }
  return null;
}

// Holds the staff rows until check and write both finish. Sorted ids avoid a deadlock.
async function claimSlot<T>(staffIds: string[], run: (q: typeof db) => Promise<T>): Promise<T> {
  const ids = [...new Set(staffIds.filter(Boolean))].sort();
  if (!ids.length) return run(db);
  return db.transaction(async (tx) => {
    const q = tx as unknown as typeof db;
    await q.execute(sql`SELECT id FROM staff WHERE id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) ORDER BY id FOR UPDATE`);
    return run(q);
  });
}

api.post("/auth/login", async (c) => {
  if (await tooMany(`login:${clientIp(c.req)}`, LOGIN_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) {
    return c.json({ error: "Ungültige Anfrage." }, 415);
  }
  let body: { email?: string; password?: string } | null = await readJson(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const email = clip(body.email?.toLowerCase() ?? "", LEN.email);
  const password = body.password ?? "";
  if (sbConfigured()) {
    let authed = false;
    try {
      authed = await sbPassword(email, password);
    } catch (e) {
      console.error(e);
      return c.json({ error: "Anmeldung gerade nicht möglich." }, 503);
    }
    if (!authed) return c.json({ error: "E-Mail oder Passwort stimmt nicht." }, 401);
    const actor = (await actorFromEmail(email)) ?? (await ensurePlatformAdmin(email));
    if (!actor) return c.json({ error: "Kein Zugang. Der Salon fehlt oder ist nicht aktiv." }, 403);
    await createSession(c, actor.id);
    return c.json({ actor });
  }
  if (process.env.VERCEL) return c.json({ error: "Auth nicht konfiguriert." }, 503);
  const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = await verifyLogin(password, user?.passwordHash);
  if (!user || !ok) return c.json({ error: "E-Mail oder Passwort stimmt nicht." }, 401);
  const actor = await actorFromUserId(user.id);
  if (!actor) return c.json({ error: "Kein Zugang. Der Salon ist nicht aktiv." }, 403);
  await createSession(c, user.id);
  return c.json({ actor });
});

api.post("/auth/logout", async (c) => {
  await destroySession(c);
  return c.json({ ok: true });
});

api.post("/auth/recover", async (c) => {
  if (await tooMany(`recover:${clientIp(c.req)}`, LOGIN_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  if (!sbConfigured()) return c.json({ error: "Auth nicht konfiguriert." }, 503);
  const body = await readJson<{ email?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const email = clip(body.email?.toLowerCase() ?? "", LEN.email);
  if (!email.includes("@")) return c.json({ error: "E-Mail fehlt." }, 400);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 503);
  try {
    const link = await sbRecoveryLink(email, `${origin}/reset`);
    if (!link.missing) {
      if (!link.url) return c.json({ error: "Mail gerade nicht möglich." }, 503);
      await sendWelcomeMail({ to: email, url: canonicalUrl(link.url) });
    }
  } catch (e) {
    console.error(e);
    return c.json({ error: "Mail gerade nicht möglich." }, 503);
  }
  return c.json({ ok: true });
});

api.post("/auth/reset-context", async (c) => {
  if (await tooMany(`resetctx:${clientIp(c.req)}`, LOGIN_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  if (!sbConfigured()) return c.json({ error: "Auth nicht konfiguriert." }, 503);
  const body = await readJson<{ accessToken?: string }>(c);
  const accessToken = body?.accessToken ?? "";
  if (!accessToken || accessToken.length > 4096) return c.json({ error: "Link ungültig oder abgelaufen." }, 400);
  try {
    const user = await sbUser(accessToken);
    if (!user) return c.json({ error: "Link ungültig oder abgelaufen." }, 401);
    const actor = await actorFromEmail(user.email);
    const name = actor?.name || user.name || "";
    const company = actor?.tenantName || (actor?.role === "platform_admin" ? "FLH DIGITAL" : "");
    return c.json({ name, company });
  } catch (e) {
    console.error(e);
    return c.json({ error: "Link ungültig oder abgelaufen." }, 401);
  }
});

api.post("/auth/reset", async (c) => {
  if (await tooMany(`reset:${clientIp(c.req)}`, LOGIN_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  if (!sbConfigured()) return c.json({ error: "Auth nicht konfiguriert." }, 503);
  const body = await readJson<{ accessToken?: string; password?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const accessToken = body.accessToken ?? "";
  if (!accessToken || accessToken.length > 4096) return c.json({ error: "Link ungültig oder abgelaufen." }, 400);
  if (!passwordOk(body.password ?? "")) return c.json({ error: "Passwort mindestens 8 Zeichen." }, 400);
  try {
    const who = await sbUser(accessToken);
    const ok = await sbSetPassword(accessToken, body.password as string);
    if (!ok) return c.json({ error: "Link ungültig oder abgelaufen." }, 401);
    if (who) {
      const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, who.email)).limit(1);
      if (user) await dropUserSessions(user.id);
    }
  } catch (e) {
    console.error(e);
    return c.json({ error: "Passwort konnte nicht gesetzt werden." }, 503);
  }
  return c.json({ ok: true });
});

api.get("/me", async (c) => {
  const actor = await actorFrom(c);
  if (!actor) return c.json({ actor: null });
  return c.json({ actor });
});

api.use("/admin/*", async (c, next) => {
  const actor = await actorFrom(c);
  if (!actor || actor.role !== "platform_admin") return c.json({ error: "Nicht erlaubt." }, 403);
  c.set("actor", actor);
  await next();
});

api.use("/app/*", async (c, next) => {
  const token = c.req.header("x-setup-token");
  if (token) {
    c.header("X-Robots-Tag", "noindex");
    c.header("Referrer-Policy", "no-referrer");
    const hit = await setupHit(token);
    if (!hit?.tenant || hit.state !== "open") return c.json({ error: "Link ungültig", state: hit?.state ?? "none" }, 410);
    const path = c.req.path.replace(/^\/api(?=\/)/, "");
    const gate = setupGate(c.req.method, path);
    if (!gate.ok) return c.json({ error: "Im Einrichtungs-Chat nicht erlaubt." }, 403);
    if (gate.guardDelete && !(await setupMayDelete(hit, gate.guardDelete))) {
      return c.json({ error: "Im Einrichtungs-Chat nicht erlaubt." }, 403);
    }
    const admin = await oldestTenantAdmin(hit.tenant.id);
    if (!admin) return c.json({ error: "Salon hat noch keinen Zugang." }, 409);
    c.set("actor", {
      id: admin.id,
      email: admin.email,
      name: admin.name,
      role: "tenant_admin",
      tenantId: hit.tenant.id,
      tenantName: hit.tenant.name,
      setup: { linkId: hit.link.id },
    });
    await next();
    if (gate.track && c.res.ok) await rememberCreated(hit.link.id, gate.track, c.res);
    return;
  }
  const actor = await actorFrom(c);
  if (!actor || actor.role !== "tenant_admin" || !actor.tenantId) {
    return c.json({ error: "Nicht erlaubt." }, 403);
  }
  c.set("actor", actor);
  await next();
});

api.get("/admin/dashboard", async (c) => {
  const zone = "Europe/Berlin";
  // ponytail: Vercel uses one pooled connection; parallel selects hang on the Supabase pooler. Sequence them.
  const tenantRows = await db.select({ id: tenants.id, name: tenants.name, active: tenants.active, createdAt: tenants.createdAt }).from(tenants).where(isNull(tenants.deletedAt));
  const staffRows = await db.select({ tenantId: staff.tenantId, active: staff.active }).from(staff);
  const serviceRows = await db.select({ id: services.id, tenantId: services.tenantId, priceCents: services.priceCents, active: services.active }).from(services);
  const bookingRows = await db.select({
    tenantId: bookings.tenantId,
    serviceId: bookings.serviceId,
    startsAt: bookings.startsAt,
    status: bookings.status,
  }).from(bookings);
  const live = new Set(tenantRows.map((t) => t.id));
  const staffN = new Map<string, number>();
  for (const row of staffRows) if (row.active) staffN.set(row.tenantId, (staffN.get(row.tenantId) ?? 0) + 1);
  const serviceN = new Map<string, number>();
  for (const row of serviceRows) if (row.active) serviceN.set(row.tenantId, (serviceN.get(row.tenantId) ?? 0) + 1);
  return c.json(
    buildFleet(
      DateTime.now().setZone(zone),
      zone,
      tenantRows.map((t) => ({
        ...t,
        staff: staffN.get(t.id) ?? 0,
        services: serviceN.get(t.id) ?? 0,
      })),
      bookingRows.filter((b) => live.has(b.tenantId)),
      new Map(serviceRows.map((s) => [s.id, s.priceCents ?? 0])),
    ),
  );
});

api.get("/admin/tenants", async (c) => {
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  const rows = await db.select().from(tenants).orderBy(desc(tenants.createdAt));
  return c.json({
    tenants: rows.map((t) => ({
      ...t,
      purgeAt: purgeAt(t.deletedAt),
      bookUrl: `${origin}/b/${t.slug}`,
      iframe: embedSnippet(origin, t.slug),
    })),
  });
});

type ContactIn = {
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  firstName?: string;
  lastName?: string;
  street?: string;
  houseNo?: string;
  zip?: string;
  city?: string;
};

function joinAddress(p: { street: string; houseNo: string; zip: string; city: string }) {
  const line1 = [p.street, p.houseNo].filter(Boolean).join(" ");
  const line2 = [p.zip, p.city].filter(Boolean).join(" ");
  return [line1, line2].filter(Boolean).join(", ");
}

// Anschrift und E-Mail des Betriebs gehören in die Datenschutzerklärung für Gäste (Art. 13 Abs. 1 lit. a DSGVO). `need` macht sie zur Pflicht.
function contactOf(body: ContactIn, need = false) {
  const firstName = clip(body.firstName ?? "", LEN.name);
  const lastName = clip(body.lastName ?? "", LEN.name);
  const street = clip(body.street ?? "", 120);
  const houseNo = clip(body.houseNo ?? "", 20);
  const zip = clip(body.zip ?? "", 10);
  const city = clip(body.city ?? "", 80);
  const structured = body.street !== undefined || body.zip !== undefined || body.city !== undefined;
  const address = clip(structured ? joinAddress({ street, houseNo, zip, city }) : (body.address ?? ""), LEN.address);
  const phone = clip(body.phone ?? "", LEN.phone);
  const email = clip((body.email ?? "").toLowerCase(), LEN.email);
  const website = websiteOf(clip(body.website ?? "", LEN.website));
  if (need && !address) return { error: "Bitte die Anschrift des Betriebs angeben." };
  if (need && !email) return { error: "Bitte die Kontakt-E-Mail des Betriebs angeben." };
  if ((need || zip) && structured && !deZip(zip)) return { error: "Die PLZ hat fünf Ziffern." };
  if (houseNo && !houseNoOk(houseNo)) return { error: "Die Hausnummer ist zum Beispiel 14 oder 14a." };
  if (phone && !guestPhone(phone)) return { error: "Die Telefonnummer braucht mindestens 8 Ziffern." };
  if (email && !guestMail(email)) return { error: "Bitte eine gültige E-Mail angeben." };
  if (website == null) return { error: "Bitte eine gültige Homepage angeben, zum Beispiel https://salon.de" };
  return { address, phone, email, website, structured, firstName, lastName, street, houseNo, zip, city };
}

function contactCols(contact: Exclude<ReturnType<typeof contactOf>, { error: string }>) {
  const base = { address: contact.address, phone: contact.phone, contactEmail: contact.email, website: contact.website };
  if (!contact.structured) return base;
  return { ...base, contactFirst: contact.firstName, contactLast: contact.lastName, street: contact.street, houseNo: contact.houseNo, zip: contact.zip, city: contact.city };
}

api.post("/admin/tenants", async (c) => {
  const body = await readJson<{
    name?: string;
    slug?: string;
    adminName?: string;
    adminEmail?: string;
    adminPassword?: string;
    address?: string;
    contactEmail?: string;
    phone?: string;
    website?: string;
    firstName?: string;
    lastName?: string;
    street?: string;
    houseNo?: string;
    zip?: string;
    city?: string;
  }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const contact = contactOf({ ...body, email: body.contactEmail }, true);
  if ("error" in contact) return c.json({ error: contact.error }, 400);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  const name = clip(body.name ?? "", LEN.name);
  const slug = slugify(body.slug?.trim() || name);
  const adminEmail = clip(body.adminEmail?.toLowerCase() ?? "", LEN.email);
  const adminPassword = body.adminPassword ?? "";
  const adminName = clip(body.adminName ?? "", LEN.name) || name;
  if (!name || !slug || !adminEmail.includes("@") || !passwordOk(adminPassword)) {
    return c.json({ error: "Name, Slug, E-Mail und Passwort (min. 8 Zeichen) nötig." }, 400);
  }
  const [dup] = await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (dup) return c.json({ error: "Slug schon vergeben." }, 409);
  const [mailTaken] = await db.select().from(users).where(eq(users.email, adminEmail)).limit(1);
  if (mailTaken && !(await releaseLogin(mailTaken.id, mailTaken.email))) {
    return c.json({ error: "Diese E-Mail hat schon einen Account." }, 409);
  }
  if (sbConfigured()) {
    const created = await sbEnsureUser(adminEmail, adminPassword, adminName);
    if (!created.ok) return c.json({ error: created.error }, created.status as ContentfulStatusCode);
  }

  const [tenant] = await db.insert(tenants).values({ name, slug, ...contactCols(contact) }).returning();
  const [user] = await db
    .insert(users)
    .values({
      email: adminEmail,
      name: adminName,
      passwordHash: sbConfigured() ? "" : await hashPassword(adminPassword),
    })
    .returning();
  await db.insert(memberships).values({ userId: user.id, tenantId: tenant.id, role: "tenant_admin" });
  const hours = [1, 2, 3, 4, 5].map((weekday) => ({
    tenantId: tenant.id,
    weekday,
    startHm: "09:00",
    endHm: "18:00",
  }));
  hours.push({ tenantId: tenant.id, weekday: 6, startHm: "09:00", endHm: "14:00" });
  await db.insert(openingHours).values(hours);
  await ensureTenantDefaults(tenant.id);
  return c.json({ tenant, bookUrl: `${origin}/b/${slug}` }, 201);
});

api.get("/admin/tenants/:id", async (c) => {
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  const id = c.req.param("id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return c.json({ error: "Nicht gefunden." }, 404);
  }
  try {
    const [tenant] = await db
      .select({ id: tenants.id, name: tenants.name, slug: tenants.slug, active: tenants.active, deletedAt: tenants.deletedAt, showRevenue: tenants.showRevenue, address: tenants.address, phone: tenants.phone, contactEmail: tenants.contactEmail, website: tenants.website, contactFirst: tenants.contactFirst, contactLast: tenants.contactLast, street: tenants.street, houseNo: tenants.houseNo, zip: tenants.zip, city: tenants.city })
      .from(tenants)
      .where(eq(tenants.id, id))
      .limit(1);
    if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
    const mems = await db.select().from(memberships).where(eq(memberships.tenantId, id));
    const admins = [];
    for (const m of mems) {
      const [u] = await db.select({ id: users.id, email: users.email, name: users.name }).from(users).where(eq(users.id, m.userId)).limit(1);
      if (u) admins.push(u);
    }
    const link = await latestSetupLink(id);
    return c.json({
      tenant: { ...tenant, purgeAt: purgeAt(tenant.deletedAt) },
      admins,
      bookUrl: `${origin}/b/${tenant.slug}`,
      iframe: embedSnippet(origin, tenant.slug),
      setup: link ? setupStatus(link, origin) : null,
    });
  } catch (e) {
    console.error(e);
    return c.json({ error: "Mandant konnte nicht geladen werden." }, 500);
  }
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Vertragsende, Schritt 1: alle Daten des Betriebs als Datei für den Betrieb (Art. 20 DSGVO, Art. 28 Abs. 3 lit. g).
api.get("/admin/tenants/:id/export", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  const of = <T extends { tenantId: unknown }>(t: T) => db.select().from(t as never).where(eq((t as unknown as { tenantId: never }).tenantId, id as never)) as unknown as Promise<unknown[]>;
  const [staffRows, cats, svcs, hours, sHours, off, books] = await Promise.all([
    of(staff), of(serviceCategories), of(services), of(openingHours), of(staffHours), of(timeOff), of(bookings),
  ]);
  const out = {
    erstelltAm: new Date().toISOString(),
    betrieb: { name: tenant.name, slug: tenant.slug, zeitzone: tenant.timezone, anschrift: tenant.address, telefon: tenant.phone, email: tenant.contactEmail, website: tenant.website },
    mitarbeiter: staffRows,
    kategorien: cats,
    leistungen: svcs,
    oeffnungszeiten: hours,
    arbeitszeiten: sHours,
    abwesenheiten: off,
    termine: (books as Record<string, unknown>[]).map(({ pinHash: _p, cancelToken: _t, googleEventId: _g, googleDirty: _d, outlookEventId: _o, outlookDirty: _od, ...rest }) => rest),
  };
  return new Response(JSON.stringify(out, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="export-${tenant.slug}.json"`, "cache-control": "no-store" },
  });
});

// Vertragsende, Schritt 2: inaktiv. Alles bleibt gespeichert, aber zu; nach PURGE_DAYS räumt der Cron endgültig weg.
const PURGE_DAYS = 14;

function purgeAt(deletedAt: Date | string | null) {
  const at = asDate(deletedAt);
  return at ? new Date(at.getTime() + PURGE_DAYS * 86400000).toISOString() : null;
}

api.post("/admin/tenants/:id/deactivate", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  // Zweiter Klick verschiebt die Frist nicht.
  await db.update(tenants).set({ deletedAt: new Date() }).where(and(eq(tenants.id, id), isNull(tenants.deletedAt)));
  const [tenant] = await db.select({ deletedAt: tenants.deletedAt }).from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  await db
    .update(setupLinks)
    .set({ revokedAt: new Date(), token: null })
    .where(and(eq(setupLinks.tenantId, id), isNull(setupLinks.revokedAt), isNull(setupLinks.finishedAt)));
  const mems = await db.select({ userId: memberships.userId }).from(memberships).where(and(eq(memberships.tenantId, id), eq(memberships.role, "tenant_admin")));
  for (const m of mems) await dropUserSessions(m.userId);
  return c.json({ ok: true, purgeAt: purgeAt(tenant.deletedAt) });
});

api.post("/admin/tenants/:id/reactivate", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  const [tenant] = await db.update(tenants).set({ deletedAt: null }).where(eq(tenants.id, id)).returning({ id: tenants.id });
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  return c.json({ ok: true });
});

// Endgültig: Termine, Mitarbeiter, Leistungen, Bilder, Kalender-Verknüpfungen, Logins. Von Hand oder per Cron.
async function purgeTenant(id: string): Promise<{ logins: number; left: string[] } | { error: string }> {
  const mems = await db.select({ userId: memberships.userId }).from(memberships).where(eq(memberships.tenantId, id));
  const people = mems.length ? await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, mems.map((m) => m.userId))) : [];
  const crew = await db.select({ id: staff.id }).from(staff).where(eq(staff.tenantId, id));
  // Ein Kalender, der die Einträge nicht herausgibt (Zugang entzogen, Konto weg), darf das Löschen nicht aufhalten.
  const left: string[] = [];
  try {
    if (!(await disconnectGoogle(id, true))) left.push("Google");
  } catch {
    left.push("Google");
  }
  try {
    if (!(await disconnectOutlook(id, true))) left.push("Outlook");
  } catch {
    left.push("Outlook");
  }
  await wipeStored(id, `${id}/logo`);
  await wipeStored(`mail-${id}`, `${id}/mail`);
  await wipePriceList(id);
  for (const p of crew) await wipeStored(`staff-${p.id}`, `${id}/staff/${p.id}`);
  await wipeTenantRows(id);
  let logins = 0;
  for (const u of people) {
    if (await releaseLogin(u.id, u.email)) logins++;
  }
  return { logins, left };
}

export async function purgeExpired(now = new Date(), deadline = Date.now() + 15000) {
  const due = await db
    .select({ id: tenants.id })
    .from(tenants)
    .where(lte(tenants.deletedAt, new Date(now.getTime() - PURGE_DAYS * 86400000)))
    // Zufällige Reihenfolge: ein Betrieb, der hängt, blockiert die anderen nicht.
    .orderBy(sql`random()`);
  let purged = 0;
  for (const t of due) {
    // Vercel bricht nach 30 s ab; der Rest kommt morgen dran.
    if (Date.now() > deadline) break;
    try {
      const out = await purgeTenant(t.id);
      if ("error" in out) console.error("purge", t.id, out.error);
      else purged++;
    } catch (e) {
      console.error("purge", t.id, e);
    }
  }
  return purged;
}

api.delete("/admin/tenants/:id", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  const body = await readJson<{ confirm?: string }>(c);
  const [tenant] = await db.select({ slug: tenants.slug, deletedAt: tenants.deletedAt }).from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  if (!tenant.deletedAt) return c.json({ error: "Betrieb erst inaktiv setzen." }, 409);
  if (!body || body.confirm !== tenant.slug) return c.json({ error: "Zur Bestätigung den Slug des Betriebs eintippen." }, 400);
  const out = await purgeTenant(id);
  if ("error" in out) return c.json({ error: out.error }, 502);
  return c.json({ ok: true, logins: out.logins, left: out.left });
});

async function wipeTenantRows(id: string) {
  const svcIds = (await db.select({ id: services.id }).from(services).where(eq(services.tenantId, id))).map((row) => row.id);
  if (svcIds.length) {
    await db.delete(serviceCross).where(or(inArray(serviceCross.serviceId, svcIds), inArray(serviceCross.otherId, svcIds)));
    await db.delete(serviceStaff).where(inArray(serviceStaff.serviceId, svcIds));
  }
  await db.delete(bookings).where(eq(bookings.tenantId, id));
  await db.delete(timeOff).where(eq(timeOff.tenantId, id));
  await db.delete(staffHours).where(eq(staffHours.tenantId, id));
  await db.delete(openingHours).where(eq(openingHours.tenantId, id));
  await db.delete(services).where(eq(services.tenantId, id));
  await db.delete(serviceCategories).where(eq(serviceCategories.tenantId, id));
  await db.delete(staff).where(eq(staff.tenantId, id));
  await db.delete(setupLinks).where(eq(setupLinks.tenantId, id));
  await db.delete(memberships).where(eq(memberships.tenantId, id));
  await db.delete(tenants).where(eq(tenants.id, id));
}

// Login nur löschen, wenn er keinem bestehenden Betrieb und nicht dem FLH-Admin gehört.
async function releaseLogin(userId: string, email: string) {
  const rows = await db.select({ tenantId: memberships.tenantId, role: memberships.role }).from(memberships).where(eq(memberships.userId, userId));
  const ids = rows.map((row) => row.tenantId).filter((tid): tid is string => Boolean(tid));
  const living = new Set<string>();
  if (ids.length) {
    const found = await db.select({ id: tenants.id }).from(tenants).where(inArray(tenants.id, ids));
    for (const row of found) living.add(row.id);
  }
  if (loginKept(rows, living)) return false;
  await db.delete(memberships).where(eq(memberships.userId, userId));
  await dropUserSessions(userId);
  await db.delete(users).where(eq(users.id, userId));
  await sbDeleteUser(email).catch(() => false);
  return true;
}

api.patch("/admin/tenants/:id", async (c) => {
  const id = c.req.param("id");
  const body = await readJson<ContactIn & { name?: string; active?: boolean; showRevenue?: boolean; contactEmail?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const patch: { name?: string; active?: boolean; showRevenue?: boolean; address?: string; contactEmail?: string; phone?: string; website?: string; contactFirst?: string; contactLast?: string; street?: string; houseNo?: string; zip?: string; city?: string } = {};
  if (typeof body.name === "string") patch.name = clip(body.name, LEN.name);
  if (typeof body.active === "boolean") patch.active = body.active;
  if (typeof body.showRevenue === "boolean") patch.showRevenue = body.showRevenue;
  if (body.address !== undefined || body.contactEmail !== undefined || body.phone !== undefined || body.website !== undefined || body.street !== undefined || body.zip !== undefined || body.city !== undefined) {
    const contact = contactOf({ ...body, email: body.email ?? body.contactEmail }, true);
    if ("error" in contact) return c.json({ error: contact.error }, 400);
    Object.assign(patch, contactCols(contact));
  }
  const [tenant] = await db.update(tenants).set(patch).where(eq(tenants.id, id)).returning();
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  return c.json({ tenant });
});

function chapterOf(progress: unknown): number | null {
  const raw = typeof progress === "string" ? JSON.parse(progress) : progress;
  if (!raw || typeof raw !== "object") return null;
  const chapter = (raw as { chapter?: unknown }).chapter;
  return typeof chapter === "number" ? chapter : null;
}

function asDate(v: Date | string | null): Date | null {
  if (!v) return null;
  return v instanceof Date ? v : new Date(v);
}

async function latestSetupLink(tenantId: string) {
  const [row] = await db.select().from(setupLinks).where(eq(setupLinks.tenantId, tenantId)).orderBy(desc(setupLinks.createdAt)).limit(1);
  return row ?? null;
}

async function activeSetupLink(tenantId: string) {
  const [row] = await db
    .select()
    .from(setupLinks)
    .where(and(eq(setupLinks.tenantId, tenantId), isNull(setupLinks.revokedAt)))
    .orderBy(desc(setupLinks.createdAt))
    .limit(1);
  return row ?? null;
}

function setupStatus(row: NonNullable<Awaited<ReturnType<typeof latestSetupLink>>>, origin: string | null) {
  const expiresAt = asDate(row.expiresAt)!;
  const finishedAt = asDate(row.finishedAt);
  const revokedAt = asDate(row.revokedAt);
  const state = setupState({ expiresAt, finishedAt, revokedAt }, new Date());
  return {
    state,
    url: state === "open" && row.token && origin ? `${origin}/einrichtung/${row.token}` : undefined,
    chapter: chapterOf(row.progress),
    expiresAt: expiresAt.toISOString(),
    finishedAt: finishedAt ? finishedAt.toISOString() : null,
  };
}

api.post("/admin/tenants/:id/setup-link", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  const [tenant] = await db.select({ id: tenants.id, deletedAt: tenants.deletedAt }).from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  if (tenant.deletedAt) return c.json({ error: "Salon ist inaktiv. Erst reaktivieren." }, 409);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  await db
    .update(setupLinks)
    .set({ revokedAt: new Date(), token: null })
    .where(and(eq(setupLinks.tenantId, id), isNull(setupLinks.revokedAt), isNull(setupLinks.finishedAt)));
  const token = newSetupToken();
  const expiresAt = new Date(Date.now() + SETUP_DAYS * 86400000);
  const actor = c.get("actor");
  await db.insert(setupLinks).values({
    tenantId: id,
    tokenHash: hashToken(token),
    token,
    createdBy: actor.id,
    expiresAt,
    progress: {},
    created: { staff: [], services: [], categories: [] },
  });
  return c.json({ url: `${origin}/einrichtung/${token}`, expiresAt: expiresAt.toISOString() }, 201);
});

api.delete("/admin/tenants/:id/setup-link", async (c) => {
  const id = c.req.param("id");
  if (!UUID.test(id)) return c.json({ error: "Nicht gefunden." }, 404);
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, id)).limit(1);
  if (!tenant) return c.json({ error: "Nicht gefunden." }, 404);
  await db
    .update(setupLinks)
    .set({ revokedAt: new Date(), token: null })
    .where(and(eq(setupLinks.tenantId, id), isNull(setupLinks.revokedAt), isNull(setupLinks.finishedAt)));
  return c.json({ ok: true });
});

function createdOf(raw: unknown): Created {
  const v = typeof raw === "string" ? JSON.parse(raw) : raw;
  const o = v && typeof v === "object" ? (v as Partial<Created>) : {};
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((id): id is string => typeof id === "string") : []);
  return { staff: list(o.staff), services: list(o.services), categories: list(o.categories) };
}

async function oldestTenantAdmin(tenantId: string) {
  const mems = await db
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.tenantId, tenantId), eq(memberships.role, "tenant_admin")));
  if (!mems.length) return null;
  const rows = await db.select().from(users).where(inArray(users.id, mems.map((m) => m.userId)));
  rows.sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  return rows[0] ?? null;
}

async function setupHit(token: string) {
  const [link] = await db.select().from(setupLinks).where(eq(setupLinks.tokenHash, hashToken(token))).limit(1);
  if (!link) return null;
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, link.tenantId)).limit(1);
  const state = setupState(
    { expiresAt: asDate(link.expiresAt)!, finishedAt: asDate(link.finishedAt), revokedAt: asDate(link.revokedAt) },
    new Date(),
  );
  return { link, tenant: tenant && !tenant.deletedAt ? tenant : null, state };
}

async function setupMayDelete(hit: NonNullable<Awaited<ReturnType<typeof setupHit>>>, guard: { kind: keyof Created; id: string }) {
  if (!hit.tenant) return false;
  if (createdOf(hit.link.created)[guard.kind].includes(guard.id)) return true;
  if (guard.kind !== "services") return false;
  const [svc] = await db
    .select({ name: services.name, categoryId: services.categoryId, durationMin: services.durationMin, priceCents: services.priceCents })
    .from(services)
    .where(and(eq(services.id, guard.id), eq(services.tenantId, hit.tenant.id)))
    .limit(1);
  return !!svc && isPlaceholder(svc);
}

async function rememberCreated(linkId: string, kind: keyof Created, res: Response) {
  try {
    const body = (await res.clone().json()) as { staff?: { id?: string }; service?: { id?: string }; category?: { id?: string } };
    const id = kind === "staff" ? body.staff?.id : kind === "services" ? body.service?.id : body.category?.id;
    if (!id) return;
    await db.execute(sql`
      UPDATE setup_links
      SET created = jsonb_set(
        created,
        ARRAY[${kind}]::text[],
        COALESCE(created -> ${kind}, '[]'::jsonb) || to_jsonb(${id}::text)
      )
      WHERE id = ${linkId}
        AND NOT (COALESCE(created -> ${kind}, '[]'::jsonb) ? ${id})
    `);
  } catch (e) {
    console.error(e);
  }
}

function progressBody(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { created: _drop, ...rest } = raw as Record<string, unknown>;
  return rest;
}

function tenantId(c: { get: (k: "actor") => Actor }) {
  return c.get("actor").tenantId as string;
}

const logoDir = join(dirname(fileURLToPath(import.meta.url)), "../data/logos");
const LOGO_EXTS = ["png", "jpg", "webp"] as const;
let logosBucket = false;

function sbStorage() {
  const base = process.env.SUPABASE_URL?.trim().replace(/\/$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!base || !key) return null;
  return { base, key };
}

async function wipeStored(localStem: string, objectStem: string, keep?: string) {
  const sb = sbStorage();
  if (sb) {
    await Promise.all(LOGO_EXTS.filter((e) => e !== keep).map((e) =>
      fetch(`${sb.base}/storage/v1/object/logos/${objectStem}.${e}`, {
        method: "DELETE",
        headers: { apikey: sb.key, authorization: `Bearer ${sb.key}` },
      }),
    ));
  }
  for (const e of LOGO_EXTS) {
    if (e === keep) continue;
    const p = join(logoDir, `${localStem}.${e}`);
    if (existsSync(p)) unlinkSync(p);
  }
}

async function storeImage(localStem: string, objectStem: string, localUrl: string, mime: string, bytes: Buffer) {
  const kind = logoKind(mime, bytes.length);
  if (!kind) return { ok: false as const, error: "PNG, JPG oder WebP, max. 5 MB." };
  const sb = sbStorage();
  if (sb) {
    if (!logosBucket) {
      const made = await fetch(`${sb.base}/storage/v1/bucket`, {
        method: "POST",
        headers: { apikey: sb.key, authorization: `Bearer ${sb.key}`, "content-type": "application/json" },
        body: JSON.stringify({
          id: "logos",
          name: "logos",
          public: true,
          file_size_limit: 5_000_000,
          allowed_mime_types: ["image/png", "image/jpeg", "image/webp"],
        }),
      });
      if (made.ok || made.status === 409 || (made.status === 400 && /duplicate|already exists/i.test(await made.text()))) logosBucket = true;
    }
    const object = `${objectStem}.${kind.ext}`;
    const up = await fetch(`${sb.base}/storage/v1/object/logos/${object}`, {
      method: "POST",
      headers: {
        apikey: sb.key,
        authorization: `Bearer ${sb.key}`,
        "content-type": kind.mime,
        "x-upsert": "true",
        "cache-control": "max-age=3600",
      },
      body: bytes,
    });
    if (!up.ok) {
      console.error("storeImage", up.status, await up.text());
      return { ok: false as const, error: "Bild konnte nicht gespeichert werden." };
    }
    await wipeStored(localStem, objectStem, kind.ext);
    return { ok: true as const, url: `${sb.base}/storage/v1/object/public/logos/${object}?v=${Date.now()}` };
  }
  // ponytail: local PGlite has no Storage keys; disk until SUPABASE_* is set
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    return { ok: false as const, error: "Supabase Storage nicht konfiguriert." };
  }
  mkdirSync(logoDir, { recursive: true });
  await wipeStored(localStem, objectStem, kind.ext);
  writeFileSync(join(logoDir, `${localStem}.${kind.ext}`), bytes);
  return { ok: true as const, url: `${localUrl}?v=${Date.now()}` };
}

function readLocalImage(localStem: string) {
  const types: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
  for (const ext of Object.keys(types)) {
    const file = join(logoDir, `${localStem}.${ext}`);
    if (!existsSync(file)) continue;
    return new Response(readFileSync(file), {
      headers: { "content-type": types[ext], "cache-control": "public, max-age=3600" },
    });
  }
  return null;
}

// Preisliste (PDF oder Bild): eigener öffentlicher Bucket, lokal eine Datei unter data/pricelists.
const LIST_EXTS = ["pdf", "png", "jpg", "webp"] as const;
const LIST_TYPES: Record<string, string> = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const listDir = join(dirname(fileURLToPath(import.meta.url)), "../data/pricelists");
let listBucket = false;

async function wipePriceList(tid: string, keep?: string) {
  const sb = sbStorage();
  if (sb) {
    await Promise.all(LIST_EXTS.filter((e) => e !== keep).map((e) =>
      fetch(`${sb.base}/storage/v1/object/pricelists/${tid}/preisliste.${e}`, {
        method: "DELETE",
        headers: { apikey: sb.key, authorization: `Bearer ${sb.key}` },
      }).catch(() => null),
    ));
  }
  for (const e of LIST_EXTS) {
    if (e === keep) continue;
    const p = join(listDir, `${tid}.${e}`);
    if (existsSync(p)) unlinkSync(p);
  }
}

async function storePriceList(tenant: { id: string; slug: string }, mime: string, bytes: Buffer) {
  const kind = listKind(mime, bytes);
  if (!kind) return { ok: false as const, error: "PDF, PNG, JPG oder WebP, max. 4 MB." };
  const sb = sbStorage();
  if (sb) {
    if (!listBucket) {
      const made = await fetch(`${sb.base}/storage/v1/bucket`, {
        method: "POST",
        headers: { apikey: sb.key, authorization: `Bearer ${sb.key}`, "content-type": "application/json" },
        body: JSON.stringify({
          id: "pricelists",
          name: "pricelists",
          public: true,
          file_size_limit: LIST_MAX,
          allowed_mime_types: Object.values(LIST_TYPES),
        }),
      });
      if (made.ok || made.status === 409 || (made.status === 400 && /duplicate|already exists/i.test(await made.text()))) listBucket = true;
    }
    const object = `${tenant.id}/preisliste.${kind.ext}`;
    const up = await fetch(`${sb.base}/storage/v1/object/pricelists/${object}`, {
      method: "POST",
      headers: {
        apikey: sb.key,
        authorization: `Bearer ${sb.key}`,
        "content-type": kind.mime,
        "x-upsert": "true",
        "cache-control": "max-age=300",
      },
      body: bytes,
    });
    if (!up.ok) {
      console.error("storePriceList", up.status, await up.text());
      return { ok: false as const, error: "Preisliste konnte nicht gespeichert werden." };
    }
    await wipePriceList(tenant.id, kind.ext);
    return { ok: true as const, url: `${sb.base}/storage/v1/object/public/pricelists/${object}?v=${Date.now()}` };
  }
  if (process.env.VERCEL || process.env.NODE_ENV === "production") {
    return { ok: false as const, error: "Supabase Storage nicht konfiguriert." };
  }
  mkdirSync(listDir, { recursive: true });
  await wipePriceList(tenant.id, kind.ext);
  writeFileSync(join(listDir, `${tenant.id}.${kind.ext}`), bytes);
  return { ok: true as const, url: `/api/public/${tenant.slug}/price-list/preisliste.${kind.ext}?v=${Date.now()}` };
}

function storeLogo(tenant: { id: string; slug: string }, mime: string, bytes: Buffer) {
  return storeImage(tenant.id, `${tenant.id}/logo`, `/api/public/${tenant.slug}/logo`, mime, bytes);
}

function wipeLogoFiles(tenantId: string, keep?: string) {
  return wipeStored(tenantId, `${tenantId}/logo`, keep);
}

function storeMailImage(tenant: { id: string; slug: string }, mime: string, bytes: Buffer) {
  return storeImage(`mail-${tenant.id}`, `${tenant.id}/mail`, `/api/public/${tenant.slug}/mail-image`, mime, bytes);
}

function mailFootOf(tenant: { mailSign: string; mailImageUrl: string | null; logoUrl: string | null; website: string; brand?: string | null }, reqUrl: string) {
  const origin = siteOrigin(reqUrl);
  const abs = (raw: string | null) => {
    const v = raw?.trim() ?? "";
    if (!v) return "";
    if (/^https?:\/\//.test(v)) return v;
    if (!origin) return "";
    return `${origin}${v.startsWith("/") ? v : `/${v}`}`;
  };
  return { sign: tenant.mailSign ?? "", logoUrl: abs(tenant.logoUrl), imageUrl: abs(tenant.mailImageUrl), site: tenant.website ?? "", brand: tenant.brand ?? "" };
}

function websiteOf(raw: string) {
  const v = raw.trim();
  if (!v) return "";
  try {
    const url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function whenLabel(start: Date, end: Date, zone: string) {
  const a = DateTime.fromJSDate(start).setZone(zone);
  const b = DateTime.fromJSDate(end).setZone(zone);
  return `${a.toFormat("dd.MM.yyyy HH:mm")}–${b.toFormat("HH:mm")}`;
}

async function tellGuest(reqUrl: string, tid: string, kind: "move" | "cancel", row: {
  guestEmail: string;
  guestName: string;
  serviceId: string | null;
  staffId: string | null;
  startsAt: Date;
  endsAt: Date;
}, before?: { startsAt: Date; endsAt: Date }, label?: { service: string; staff: string }) {
  if (!guestMail(row.guestEmail)) return;
  try {
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
    if (!tenant) return;
    const [svc] = row.serviceId && !label
      ? await db.select({ name: services.name }).from(services).where(eq(services.id, row.serviceId)).limit(1)
      : [];
    const [who] = row.staffId && !label
      ? await db.select({ name: staff.name }).from(staff).where(eq(staff.id, row.staffId)).limit(1)
      : [];
    const zone = tenant.timezone || "Europe/Berlin";
    await sendGuestInfo(kind, {
      to: row.guestEmail,
      guestName: row.guestName,
      tenantName: tenant.name,
      serviceName: label?.service || svc?.name || "Termin",
      staffName: label ? label.staff : who?.name || "",
      when: whenLabel(row.startsAt, row.endsAt, zone),
      before: before ? whenLabel(before.startsAt, before.endsAt, zone) : undefined,
      ...mailFootOf(tenant, reqUrl),
    });
  } catch (e) {
    console.error("guest mail", e instanceof Error ? e.message : e);
  }
}

// Meldung an den Salon, wenn ein Gast online etwas ändert. Nur wenn der Salon sie eingeschaltet hat; Fehler stören die Buchung nie.
async function tellSalon(reqUrl: string, tid: string, kind: "book" | "cancel" | "move", row: {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  note?: string;
  startsAt: Date;
  endsAt: Date;
}, label: { service: string; staff: string }, before?: { startsAt: Date; endsAt: Date }) {
  try {
    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
    if (!tenant?.notifySalon || !guestMail(tenant.contactEmail)) return;
    const zone = tenant.timezone || "Europe/Berlin";
    const foot = mailFootOf(tenant, reqUrl);
    const origin = siteOrigin(reqUrl);
    await sendSalonMail(kind, {
      to: tenant.contactEmail,
      tenantName: tenant.name,
      guestName: row.guestName,
      guestEmail: row.guestEmail,
      guestPhone: row.guestPhone,
      service: label.service,
      staff: label.staff,
      when: whenLabel(row.startsAt, row.endsAt, zone),
      before: before ? whenLabel(before.startsAt, before.endsAt, zone) : undefined,
      note: row.note,
      appUrl: origin ? `${origin}/app` : undefined,
      logoUrl: foot.logoUrl,
      brand: foot.brand,
    });
  } catch (e) {
    console.error("salon mail", e instanceof Error ? e.message : e);
  }
}

async function mirror(id: string, _tid: string) {
  if (googleConfigured()) await syncBooking(id);
  if (outlookConfigured()) await syncOutlookBooking(id);
}

async function absorbGoogle(reqUrl: string, tid: string) {
  const hit = await pullGoogle(tid);
  for (const id of hit.cancelled) {
    const [row] = await db.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.tenantId, tid))).limit(1);
    if (row) await tellGuest(reqUrl, tid, "cancel", row);
  }
  for (const move of hit.moved) {
    const [row] = await db.select().from(bookings).where(and(eq(bookings.id, move.id), eq(bookings.tenantId, tid))).limit(1);
    if (row) await tellGuest(reqUrl, tid, "move", row, { startsAt: move.startsAt, endsAt: move.endsAt });
  }
  return hit.changed;
}

api.get("/app/google", async (c) => {
  return c.json(await googleStatus(tenantId(c)));
});

api.get("/app/google/calendars", async (c) => {
  try {
    return c.json({ calendars: await googleCalendars(tenantId(c)) });
  } catch {
    return c.json({ error: "Kalenderliste nicht geladen." }, 502);
  }
});

api.post("/app/google/calendar", async (c) => {
  const body = await readJson<{ calendarId?: string }>(c);
  const calendarId = body?.calendarId?.trim() ?? "";
  if (!calendarId || calendarId.length > 200) return c.json({ error: "Kalender fehlt." }, 400);
  const ok = await chooseCalendar(tenantId(c), calendarId).catch(() => false);
  if (!ok) return c.json({ error: "Kalender nicht übernommen." }, 400);
  return c.json(await googleStatus(tenantId(c)));
});

api.delete("/app/google", async (c) => {
  try {
    await disconnectGoogle(tenantId(c));
  } catch {
    return c.json({ error: "Google-Termine konnten nicht gelöscht werden. Verbindung bleibt." }, 502);
  }
  return c.json(await googleStatus(tenantId(c)));
});

api.get("/app/google/start", (c) => {
  if (!googleConfigured()) return c.json({ error: "Google ist auf dem Server nicht eingerichtet." }, 503);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 503);
  return c.redirect(googleAuthUrl(origin, tenantId(c)));
});

api.get("/app/google/callback", async (c) => {
  const origin = siteOrigin(c.req.url);
  const back = (q: string) => c.redirect(`${origin}/app?google=${q}`);
  if (!origin || !googleConfigured()) return c.json({ error: "Google ist auf dem Server nicht eingerichtet." }, 503);
  if (c.req.query("error")) return back("abgebrochen");
  const code = c.req.query("code") ?? "";
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  const tid = readState(c.req.query("state") ?? "", secret);
  if (!code || tid !== tenantId(c)) return back("fehler");
  const ok = await connectGoogle(tid, code, origin).catch(() => false);
  return back(ok ? "verbunden" : "fehler");
});

api.get("/app/google/pull", async (c) => {
  const changed = await absorbGoogle(c.req.url, tenantId(c));
  return c.json({ changed });
});

async function absorbOutlook(reqUrl: string, tid: string) {
  const hit = await pullOutlook(tid);
  for (const id of hit.cancelled) {
    const [row] = await db.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.tenantId, tid))).limit(1);
    if (row) await tellGuest(reqUrl, tid, "cancel", row);
  }
  for (const move of hit.moved) {
    const [row] = await db.select().from(bookings).where(and(eq(bookings.id, move.id), eq(bookings.tenantId, tid))).limit(1);
    if (row) await tellGuest(reqUrl, tid, "move", row, { startsAt: move.startsAt, endsAt: move.endsAt });
  }
  return hit.changed;
}

api.get("/app/outlook", async (c) => {
  return c.json(await outlookStatus(tenantId(c)));
});

api.get("/app/outlook/calendars", async (c) => {
  try {
    return c.json({ calendars: await outlookCalendars(tenantId(c)) });
  } catch {
    return c.json({ error: "Kalenderliste nicht geladen." }, 502);
  }
});

api.post("/app/outlook/calendar", async (c) => {
  const body = await readJson<{ calendarId?: string }>(c);
  const calendarId = body?.calendarId?.trim() ?? "";
  if (!calendarId || calendarId.length > 2000) return c.json({ error: "Kalender fehlt." }, 400);
  const ok = await chooseOutlookCalendar(tenantId(c), calendarId).catch(() => false);
  if (!ok) return c.json({ error: "Kalender nicht übernommen." }, 400);
  return c.json(await outlookStatus(tenantId(c)));
});

api.delete("/app/outlook", async (c) => {
  try {
    await disconnectOutlook(tenantId(c));
  } catch {
    return c.json({ error: "Outlook-Termine konnten nicht gelöscht werden. Verbindung bleibt." }, 502);
  }
  return c.json(await outlookStatus(tenantId(c)));
});

api.get("/app/outlook/start", (c) => {
  if (!outlookConfigured()) return c.json({ error: "Outlook ist auf dem Server nicht eingerichtet." }, 503);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 503);
  return c.redirect(outlookAuthUrl(origin, tenantId(c), c.req.query("check") === "1"));
});

api.get("/app/outlook/callback", async (c) => {
  const origin = siteOrigin(c.req.url);
  const back = (q: string) => c.redirect(`${origin}/app?outlook=${q}`);
  if (!origin || !outlookConfigured()) return c.json({ error: "Outlook ist auf dem Server nicht eingerichtet." }, 503);
  const secret = process.env.OUTLOOK_CLIENT_SECRET?.trim() ?? "";
  const tid = readState(c.req.query("state") ?? "", secret);
  const error = c.req.query("error") ?? "";
  if (error) {
    if (!tid || tid !== tenantId(c)) return back("fehler");
    const kind = outlookReturn(error, c.req.query("error_subcode") ?? "", c.req.query("error_description") ?? "");
    if (kind === "pending") {
      await markOutlookPending(tid).catch(() => {});
      return back("ausstehend");
    }
    return back("fehler");
  }
  const code = c.req.query("code") ?? "";
  if (!code || tid !== tenantId(c)) return back("fehler");
  const ok = await connectOutlook(tid, code, origin).catch(() => false);
  return back(ok ? "verbunden" : "fehler");
});

api.get("/app/outlook/pull", async (c) => {
  const changed = await absorbOutlook(c.req.url, tenantId(c));
  return c.json({ changed });
});

api.get("/app/bootstrap", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
  const staffRows = await db.select().from(staff).where(eq(staff.tenantId, tid)).orderBy(staff.sort);
  const serviceRows = await db.select().from(services).where(eq(services.tenantId, tid)).orderBy(services.sort, services.name);
  const links = await staffLinks(serviceRows.map((s) => s.id));
  const hours = await db.select().from(openingHours).where(eq(openingHours.tenantId, tid));
  const shifts = await db.select().from(staffHours).where(eq(staffHours.tenantId, tid));
  const categories = await db.select().from(serviceCategories).where(eq(serviceCategories.tenantId, tid)).orderBy(serviceCategories.sort);
  const crosses = await crossLinks(serviceRows.map((s) => s.id));
  return c.json({
    tenant,
    staff: staffRows,
    staffHours: shifts.map((h) => ({ staffId: h.staffId, weekday: h.weekday, startHm: h.startHm, endHm: h.endHm })),
    categories: categories.map((c) => ({ id: c.id, name: c.name })),
    services: serviceRows.map((s) => ({
      ...s,
      staffIds: links.filter((l) => l.serviceId === s.id).map((l) => l.staffId),
      crossIds: linkedIds(s.id, crosses),
    })),
    hours,
  });
});

api.get("/app/week", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  const raw = c.req.query("from") || "";
  const day = DateTime.fromISO(raw, { zone: tenant.timezone });
  if (!day.isValid) return c.json({ error: "Woche ungültig." }, 400);
  const asked = Number(c.req.query("days") || 7);
  const span = Number.isInteger(asked) && asked >= 1 && asked <= 42 ? asked : 7;
  const from = day.startOf("day");
  const to = from.plus({ days: span - 1 }).endOf("day");
  const books = await db
    .select(bookingCols)
    .from(bookings)
    .where(and(eq(bookings.tenantId, tid), gte(bookings.startsAt, from.toJSDate()), lte(bookings.startsAt, to.toJSDate())));
  const off = await db.select().from(timeOff).where(eq(timeOff.tenantId, tid));
  const start = from.toJSDate();
  const end = to.toJSDate();
  return c.json({
    from: from.toISODate(),
    timezone: tenant.timezone,
    bookings: books,
    timeOff: off.filter((o) => o.startsAt < end && o.endsAt > start),
  });
});

function staffColor(raw: unknown) {
  if (typeof raw !== "string" || !/^#[0-9a-fA-F]{6}$/.test(raw)) return null;
  return raw.toLowerCase();
}

api.post("/app/staff", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ name?: string; color?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const name = clip(body.name ?? "", LEN.name);
  const color = staffColor(body.color);
  if (!name) return c.json({ error: "Name nötig." }, 400);
  if (!color) return c.json({ error: "Farbe nötig." }, 400);
  const existing = await db.select().from(staff).where(eq(staff.tenantId, tid));
  const [row] = await db
    .insert(staff)
    .values({ tenantId: tid, name, sort: existing.length, color })
    .returning();
  return c.json({ staff: row }, 201);
});

api.patch("/app/staff/:id", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ name?: string; active?: boolean; color?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const color = body.color == null ? undefined : staffColor(body.color);
  if (body.color != null && !color) return c.json({ error: "Farbe ungültig." }, 400);
  const [row] = await db
    .update(staff)
    .set({
      ...(typeof body.name === "string" ? { name: clip(body.name, LEN.name) } : {}),
      ...(typeof body.active === "boolean" ? { active: body.active } : {}),
      ...(color ? { color } : {}),
    })
    .where(and(eq(staff.id, c.req.param("id")), eq(staff.tenantId, tid)))
    .returning();
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  return c.json({ staff: row });
});

api.delete("/app/staff/:id", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const [row] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, id), eq(staff.tenantId, tid))).limit(1);
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  const [open] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(
      eq(bookings.staffId, id),
      eq(bookings.tenantId, tid),
      gt(bookings.endsAt, new Date()),
      or(eq(bookings.status, "confirmed"), eq(bookings.status, "pending")),
    ))
    .limit(1);
  if (open) return c.json({ error: "Mitarbeiter hat noch offene Termine. Bitte deaktivieren." }, 409);
  await db.update(bookings).set({ staffId: null }).where(and(eq(bookings.staffId, id), eq(bookings.tenantId, tid)));
  await wipeStored(`staff-${id}`, `${tid}/staff/${id}`);
  await db.delete(staff).where(eq(staff.id, id));
  return c.json({ ok: true });
});

api.post("/app/staff/:id/photo", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const [who] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, id), eq(staff.tenantId, tid))).limit(1);
  if (!who) return c.json({ error: "Nicht gefunden." }, 404);
  const [tenant] = await db.select({ slug: tenants.slug }).from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!file || typeof file === "string") return c.json({ error: "Datei fehlt." }, 400);
  const saved = await storeImage(`staff-${id}`, `${tid}/staff/${id}`, `/api/public/${tenant.slug}/staff/${id}/photo`, file.type, Buffer.from(await file.arrayBuffer()));
  if (!saved.ok) return c.json({ error: saved.error }, 400);
  await db.update(staff).set({ photoUrl: saved.url }).where(eq(staff.id, id));
  return c.json({ photoUrl: saved.url });
});

api.delete("/app/staff/:id/photo", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const [who] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, id), eq(staff.tenantId, tid))).limit(1);
  if (!who) return c.json({ error: "Nicht gefunden." }, 404);
  await wipeStored(`staff-${id}`, `${tid}/staff/${id}`);
  await db.update(staff).set({ photoUrl: null }).where(eq(staff.id, id));
  return c.json({ ok: true });
});

// Reihenfolge der Leistungen: alle IDs des Salons in der gewünschten Reihenfolge.
api.put("/app/services/order", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ ids?: unknown }>(c);
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
  if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length) return c.json({ error: "Ungültige Anfrage." }, 400);
  const mine = new Set((await db.select({ id: services.id }).from(services).where(eq(services.tenantId, tid))).map((s) => s.id));
  if (ids.some((id) => !mine.has(id))) return c.json({ error: "Leistung unbekannt." }, 400);
  await db.transaction(async (tx) => {
    for (let i = 0; i < ids.length; i++) await tx.update(services).set({ sort: i }).where(and(eq(services.id, ids[i]), eq(services.tenantId, tid)));
  });
  return c.json({ ok: true });
});

api.post("/app/services", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ name?: string; durationMin?: number; bufferMin?: number; applyMin?: number; processMin?: number; staffIds?: string[]; categoryId?: string | null; priceCents?: number | null; priceMaxCents?: number | null; priceFrom?: boolean; info?: string; crossIds?: string[] }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const name = clip(body.name ?? "", LEN.name);
  const mins = serviceMins(body.durationMin, body.bufferMin, body.applyMin, body.processMin);
  if (!name || !mins) return c.json({ error: "Name und Dauer (5–480 Min.) nötig." }, 400);
  const quote = priceQuote(body.priceCents, body.priceMaxCents, body.priceFrom);
  if ("error" in quote) return c.json({ error: quote.error }, 400);
  const info = (body.info ?? "").trim();
  if (info.length > 512) return c.json({ error: "Info darf höchstens 512 Zeichen haben." }, 400);
  const ids = body.staffIds ?? [];
  if (!(await staffIdsInTenant(tid, ids))) return c.json({ error: "Mitarbeiter ungültig." }, 400);
  const categoryId = body.categoryId || null;
  if (!categoryId) return c.json({ error: "Kategorie nötig." }, 400);
  if (!(await categoryInTenant(tid, categoryId))) return c.json({ error: "Kategorie ungültig." }, 400);
  const [last] = await db.select({ top: sql<number>`coalesce(max(${services.sort}), 0)` }).from(services).where(eq(services.tenantId, tid));
  const [row] = await db
    .insert(services)
    .values({ tenantId: tid, sort: Number(last?.top ?? 0) + 1, name, durationMin: mins.durationMin, bufferMin: mins.bufferMin, applyMin: mins.applyMin, processMin: mins.processMin, categoryId, priceCents: quote.priceCents, priceMaxCents: quote.priceMaxCents, priceFrom: quote.priceFrom, info })
    .returning();
  if (ids.length) await db.insert(serviceStaff).values(ids.map((staffId) => ({ serviceId: row.id, staffId })));
  const crossIds = body.crossIds ?? [];
  if (!(await saveCross(tid, row.id, crossIds))) {
    await db.delete(services).where(eq(services.id, row.id));
    return c.json({ error: "Kombination ungültig." }, 400);
  }
  return c.json({ service: { ...row, staffIds: ids, crossIds } }, 201);
});

api.patch("/app/services/:id", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const body = await readJson<{
    name?: string;
    durationMin?: number;
    bufferMin?: number;
    applyMin?: number;
    processMin?: number;
    active?: boolean;
    staffIds?: string[];
    categoryId?: string | null;
    priceCents?: number | null;
    priceMaxCents?: number | null;
    priceFrom?: boolean;
    info?: string;
    crossIds?: string[];
  }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  if ("applyMin" in body || "processMin" in body) {
    const mins = serviceMins(body.durationMin, body.bufferMin ?? 0, body.applyMin ?? 0, body.processMin ?? 0);
    if (!mins) return c.json({ error: "Jedes Stück mindestens 5 Minuten." }, 400);
    body.durationMin = mins.durationMin;
    body.bufferMin = mins.bufferMin;
    body.applyMin = mins.applyMin;
    body.processMin = mins.processMin;
  } else if (body.durationMin !== undefined && !inIntRange(body.durationMin, 5, 480)) {
    return c.json({ error: "Dauer muss 5–480 Minuten sein." }, 400);
  }
  if (body.bufferMin !== undefined && !inIntRange(body.bufferMin, 0, 120)) {
    return c.json({ error: "Puffer muss 0–120 Minuten sein." }, 400);
  }
  const quote = "priceCents" in body ? priceQuote(body.priceCents, body.priceMaxCents, body.priceFrom) : undefined;
  if (quote && "error" in quote) return c.json({ error: quote.error }, 400);
  if (typeof body.info === "string" && body.info.trim().length > 512) return c.json({ error: "Info darf höchstens 512 Zeichen haben." }, 400);
  if (body.staffIds && !(await staffIdsInTenant(tid, body.staffIds))) {
    return c.json({ error: "Mitarbeiter ungültig." }, 400);
  }
  if ("categoryId" in body && !body.categoryId) return c.json({ error: "Kategorie nötig." }, 400);
  if ("categoryId" in body && !(await categoryInTenant(tid, body.categoryId))) {
    return c.json({ error: "Kategorie ungültig." }, 400);
  }
  const patch = {
    ...(typeof body.name === "string" ? { name: clip(body.name, LEN.name) } : {}),
    ...(typeof body.durationMin === "number" ? { durationMin: body.durationMin } : {}),
    ...(typeof body.bufferMin === "number" ? { bufferMin: body.bufferMin } : {}),
    ...(typeof body.applyMin === "number" ? { applyMin: body.applyMin } : {}),
    ...(typeof body.processMin === "number" ? { processMin: body.processMin } : {}),
    ...(typeof body.active === "boolean" ? { active: body.active } : {}),
    ...("categoryId" in body ? { categoryId: body.categoryId || null } : {}),
    ...(quote && !("error" in quote) ? { priceCents: quote.priceCents, priceMaxCents: quote.priceMaxCents, priceFrom: quote.priceFrom } : {}),
    ...(typeof body.info === "string" ? { info: body.info.trim() } : {}),
  };
  const where = and(eq(services.id, id), eq(services.tenantId, tid));
  const [row] = Object.keys(patch).length
    ? await db.update(services).set(patch).where(where).returning()
    : await db.select().from(services).where(where).limit(1);
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  if (body.staffIds) {
    await db.delete(serviceStaff).where(eq(serviceStaff.serviceId, id));
    if (body.staffIds.length) {
      await db.insert(serviceStaff).values(body.staffIds.map((staffId) => ({ serviceId: id, staffId })));
    }
  }
  if (body.crossIds && !(await saveCross(tid, id, body.crossIds))) {
    return c.json({ error: "Kombination ungültig." }, 400);
  }
  return c.json({ service: { ...row, staffIds: body.staffIds, crossIds: body.crossIds } });
});

api.delete("/app/services/:id", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const [row] = await db.select({ id: services.id }).from(services).where(and(eq(services.id, id), eq(services.tenantId, tid))).limit(1);
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  const [open] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.serviceId, id), eq(bookings.tenantId, tid), gt(bookings.endsAt, new Date()), or(eq(bookings.status, "confirmed"), eq(bookings.status, "pending"))))
    .limit(1);
  if (open) return c.json({ error: "Leistung hat noch offene Termine. Bitte deaktivieren." }, 409);
  await db.delete(services).where(eq(services.id, id));
  return c.json({ ok: true });
});

api.post("/app/categories", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ name?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const name = clip(body.name ?? "", LEN.name);
  if (!name) return c.json({ error: "Name nötig." }, 400);
  const existing = await db.select().from(serviceCategories).where(eq(serviceCategories.tenantId, tid));
  if (existing.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
    return c.json({ error: "Kategorie gibt es schon." }, 409);
  }
  const [row] = await db
    .insert(serviceCategories)
    .values({ tenantId: tid, name, sort: existing.length })
    .returning();
  return c.json({ category: { id: row.id, name: row.name } }, 201);
});

api.patch("/app/categories/:id", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ name?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const name = clip(body.name ?? "", LEN.name);
  if (!name) return c.json({ error: "Name nötig." }, 400);
  const [row] = await db
    .update(serviceCategories)
    .set({ name })
    .where(and(eq(serviceCategories.id, c.req.param("id")), eq(serviceCategories.tenantId, tid)))
    .returning();
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  return c.json({ category: { id: row.id, name: row.name } });
});

api.delete("/app/categories/:id", async (c) => {
  const tid = tenantId(c);
  const [row] = await db
    .delete(serviceCategories)
    .where(and(eq(serviceCategories.id, c.req.param("id")), eq(serviceCategories.tenantId, tid)))
    .returning();
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  return c.json({ ok: true });
});

function shiftOk(h: { weekday?: number; startHm?: string; endHm?: string }) {
  return inIntRange(h.weekday, 1, 7) && !!h.startHm && !!h.endHm && /^\d{2}:\d{2}$/.test(h.startHm) && /^\d{2}:\d{2}$/.test(h.endHm) && h.startHm < h.endHm;
}

function hoursFit(hours: { weekday?: number; startHm?: string; endHm?: string }[]) {
  return hours.every((h) => shiftOk(h)) && hoursWithin(hours);
}

api.put("/app/staff/:id/hours", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const [who] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, id), eq(staff.tenantId, tid))).limit(1);
  if (!who) return c.json({ error: "Nicht gefunden." }, 404);
  const body = await readJson<{ hours?: { weekday: number; startHm: string; endHm: string }[] }>(c);
  if (!body || !hoursFit(body.hours ?? [])) return c.json({ error: "Arbeitszeit ungültig." }, 400);
  const hours = body.hours ?? [];
  await db.delete(staffHours).where(and(eq(staffHours.staffId, id), eq(staffHours.tenantId, tid)));
  if (hours.length) await db.insert(staffHours).values(hours.map((h) => ({ ...h, staffId: id, tenantId: tid })));
  return c.json({ hours });
});

api.put("/app/hours", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ hours?: { weekday: number; startHm: string; endHm: string }[] }>(c);
  if (!body || !hoursFit(body.hours ?? [])) return c.json({ error: "Öffnungszeiten ungültig." }, 400);
  await db.delete(openingHours).where(eq(openingHours.tenantId, tid));
  const hours = body.hours ?? [];
  if (hours.length) await db.insert(openingHours).values(hours.map((h) => ({ ...h, tenantId: tid })));
  return c.json({ hours });
});

api.post("/app/logo", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!file || typeof file === "string") return c.json({ error: "Datei fehlt." }, 400);
  const saved = await storeLogo(tenant, file.type, Buffer.from(await file.arrayBuffer()));
  if (!saved.ok) return c.json({ error: saved.error }, 400);
  await db.update(tenants).set({ logoUrl: saved.url }).where(eq(tenants.id, tid));
  return c.json({ logoUrl: saved.url });
});

api.delete("/app/logo", async (c) => {
  const tid = tenantId(c);
  await wipeLogoFiles(tid);
  await db.update(tenants).set({ logoUrl: null }).where(eq(tenants.id, tid));
  return c.json({ ok: true });
});

api.post("/app/price-list", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  if (Number(c.req.header("content-length") ?? 0) > LIST_MAX + 100_000) return c.json({ error: "PDF, PNG, JPG oder WebP, max. 4 MB." }, 413);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!file || typeof file === "string") return c.json({ error: "Datei fehlt." }, 400);
  const saved = await storePriceList(tenant, file.type, Buffer.from(await file.arrayBuffer()));
  if (!saved.ok) return c.json({ error: saved.error }, 400);
  await db.update(tenants).set({ priceListUrl: saved.url }).where(eq(tenants.id, tid));
  return c.json({ priceListUrl: saved.url });
});

api.delete("/app/price-list", async (c) => {
  const tid = tenantId(c);
  await wipePriceList(tid);
  await db.update(tenants).set({ priceListUrl: null }).where(eq(tenants.id, tid));
  return c.json({ ok: true });
});

api.put("/app/mail-sign", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ sign?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const mailSign = clip(body.sign ?? "", LEN.sign);
  await db.update(tenants).set({ mailSign }).where(eq(tenants.id, tid));
  return c.json({ mailSign });
});

api.put("/app/notify", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ on?: boolean }>(c);
  if (!body || typeof body.on !== "boolean") return c.json({ error: "Ungültige Anfrage." }, 400);
  await db.update(tenants).set({ notifySalon: body.on }).where(eq(tenants.id, tid));
  return c.json({ notifySalon: body.on });
});

api.put("/app/contact", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<ContactIn>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const contact = contactOf(body);
  if ("error" in contact) return c.json({ error: contact.error }, 400);
  await db.update(tenants).set(contactCols(contact)).where(eq(tenants.id, tid));
  return c.json({ address: contact.address, phone: contact.phone, email: contact.email, website: contact.website, firstName: contact.firstName, lastName: contact.lastName, street: contact.street, houseNo: contact.houseNo, zip: contact.zip, city: contact.city });
});

api.put("/app/privacy", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ mode?: string; text?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const choice = privacyChoice(body.mode, body.text);
  if (!choice) return c.json({ error: body.mode === "custom" ? "Bitte einen Text eintragen." : "Auswahl ungültig." }, 400);
  await db.update(tenants).set({
    privacyMode: choice.mode,
    privacyChosenAt: new Date(),
    ...(choice.mode === "custom" ? { privacyText: choice.text } : {}),
  }).where(eq(tenants.id, tid));
  return c.json({ privacyMode: choice.mode, privacyText: choice.text });
});

api.put("/app/brand", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ brand?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const brand = brandHex(clip(body.brand ?? "", 7));
  if (brand == null) return c.json({ error: "Bitte eine Farbe im Format #RRGGBB wählen." }, 400);
  await db.update(tenants).set({ brand }).where(eq(tenants.id, tid));
  return c.json({ brand });
});

api.post("/app/mail-image", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  const body = await c.req.parseBody();
  const file = body.file;
  if (!file || typeof file === "string") return c.json({ error: "Datei fehlt." }, 400);
  const saved = await storeMailImage(tenant, file.type, Buffer.from(await file.arrayBuffer()));
  if (!saved.ok) return c.json({ error: saved.error }, 400);
  await db.update(tenants).set({ mailImageUrl: saved.url }).where(eq(tenants.id, tid));
  return c.json({ mailImageUrl: saved.url });
});

api.delete("/app/mail-image", async (c) => {
  const tid = tenantId(c);
  await wipeStored(`mail-${tid}`, `${tid}/mail`);
  await db.update(tenants).set({ mailImageUrl: null }).where(eq(tenants.id, tid));
  return c.json({ ok: true });
});

api.get("/app/time-off", async (c) => {
  const tid = tenantId(c);
  const rows = await db.select().from(timeOff).where(eq(timeOff.tenantId, tid)).orderBy(desc(timeOff.startsAt));
  return c.json({ timeOff: rows });
});

api.post("/app/time-off", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{
    staffId?: string;
    from?: string;
    to?: string;
    reason?: string;
    preview?: boolean;
    moves?: { bookingId?: string; staffId?: string; serviceId?: string; startsAt?: string }[];
  }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  if (!body.staffId || !/^\d{4}-\d{2}-\d{2}$/.test(body.from ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(body.to ?? "")) {
    return c.json({ error: "Mitarbeiter und Zeitraum nötig." }, 400);
  }
  if (!(await staffInTenant(tid, body.staffId))) return c.json({ error: "Mitarbeiter ungültig." }, 400);
  const [tenant] = await db.select({ timezone: tenants.timezone }).from(tenants).where(eq(tenants.id, tid)).limit(1);
  const zone = tenant?.timezone || "Europe/Berlin";
  const start = DateTime.fromISO(body.from!, { zone }).startOf("day");
  const end = DateTime.fromISO(body.to!, { zone }).plus({ days: 1 }).startOf("day");
  if (!start.isValid || !end.isValid || end <= start) return c.json({ error: "Zeitraum ungültig." }, 400);
  const hits = await db
    .select({
      id: bookings.id,
      serviceId: bookings.serviceId,
      applyMin: bookings.applyMin,
      processMin: bookings.processMin,
      startsAt: bookings.startsAt,
      endsAt: bookings.endsAt,
      guestName: bookings.guestName,
      guestEmail: bookings.guestEmail,
      guestPhone: bookings.guestPhone,
      note: bookings.note,
      remindedAt: bookings.remindedAt,
    })
    .from(bookings)
    .where(and(
      eq(bookings.tenantId, tid),
      eq(bookings.staffId, body.staffId),
      or(eq(bookings.status, "confirmed"), eq(bookings.status, "pending")),
      lt(bookings.startsAt, end.toJSDate()),
      gt(bookings.endsAt, start.toJSDate()),
    ))
    .orderBy(bookings.startsAt);
  if (body.preview) return c.json({ bookings: hits });
  const moves = Array.isArray(body.moves) ? body.moves : [];
  if (moves.length !== hits.length || hits.some((h) => !moves.some((m) => m.bookingId === h.id && m.staffId))) {
    return c.json({ error: "Für jeden Termin eine Vertretung wählen." }, 400);
  }
  const svcs = await db.select({ id: services.id, durationMin: services.durationMin, applyMin: services.applyMin, processMin: services.processMin }).from(services).where(eq(services.tenantId, tid));
  const dur = new Map(svcs.map((s) => [s.id, s]));
  const plan: { id: string; staffId: string; serviceId: string; startsAt: Date; endsAt: Date; applyMin: number; processMin: number }[] = [];
  for (const hit of hits) {
    const move = moves.find((m) => m.bookingId === hit.id);
    const serviceId = move?.serviceId || hit.serviceId || "";
    const svc = dur.get(serviceId);
    const startsAt = move?.startsAt ? new Date(move.startsAt) : hit.startsAt;
    if (!svc || Number.isNaN(startsAt.getTime())) return c.json({ error: "Termin ungültig." }, 400);
    const endsAt = new Date(startsAt.getTime() + svc.durationMin * 60_000);
    const staffId = move?.staffId ?? "";
    const inside = startsAt < end.toJSDate() && endsAt > start.toJSDate();
    if (inside && staffId === body.staffId) {
      return c.json({ error: "Der Termin liegt in der Abwesenheit. Verschieb ihn oder wähle eine andere Person." }, 400);
    }
    const same = serviceId === hit.serviceId;
    plan.push({ id: hit.id, staffId, serviceId, startsAt, endsAt, applyMin: same ? hit.applyMin : svc.applyMin, processMin: same ? hit.processMin : svc.processMin });
  }
  const snaps = hits.map((h) => ({ id: h.id, staffId: body.staffId, serviceId: h.serviceId, startsAt: h.startsAt, endsAt: h.endsAt, remindedAt: h.remindedAt }));
  async function restore() {
    for (const row of snaps) {
      await db.update(bookings).set({
        staffId: row.staffId,
        serviceId: row.serviceId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        remindedAt: row.remindedAt,
      }).where(and(eq(bookings.id, row.id), eq(bookings.tenantId, tid)));
    }
  }
  const moved = await claimSlot(plan.map((row) => row.staffId), async (q) => {
    for (const row of plan) {
      const deny = await denyIfTaken(tid, row, row.id, q);
      if (deny) return deny;
    }
    for (const row of plan) {
      const prev = hits.find((h) => h.id === row.id);
      await q.update(bookings).set({
        staffId: row.staffId,
        serviceId: row.serviceId,
        startsAt: row.startsAt,
        endsAt: row.endsAt,
        applyMin: row.applyMin,
        processMin: row.processMin,
        ...(prev && prev.startsAt.getTime() !== row.startsAt.getTime() ? { remindedAt: null } : {}),
      }).where(and(eq(bookings.id, row.id), eq(bookings.tenantId, tid)));
    }
    return null;
  });
  if (moved) return c.json({ error: moved }, 409);
  try {
    const [row] = await db
      .insert(timeOff)
      .values({
        tenantId: tid,
        staffId: body.staffId,
        startsAt: start.toJSDate(),
        endsAt: end.toJSDate(),
        reason: clip(body.reason ?? "", LEN.reason),
      })
      .returning();
    for (const next of plan) {
      const hit = hits.find((h) => h.id === next.id);
      if (!hit || (hit.startsAt.getTime() === next.startsAt.getTime() && hit.serviceId === next.serviceId && body.staffId === next.staffId)) continue;
      await tellGuest(c.req.url, tid, "move", {
        guestEmail: hit.guestEmail,
        guestName: hit.guestName,
        serviceId: next.serviceId,
        staffId: next.staffId,
        startsAt: next.startsAt,
        endsAt: next.endsAt,
      }, { startsAt: hit.startsAt, endsAt: hit.endsAt });
      await mirror(next.id, tid);
    }
    return c.json({ timeOff: row }, 201);
  } catch (e) {
    await restore();
    throw e;
  }
});

api.delete("/app/time-off/:id", async (c) => {
  const tid = tenantId(c);
  await db.delete(timeOff).where(and(eq(timeOff.id, c.req.param("id")), eq(timeOff.tenantId, tid)));
  return c.json({ ok: true });
});

async function bookingFields(tid: string, body: {
  staffId?: string;
  serviceId?: string;
  startsAt?: string;
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
  note?: string;
} | null) {
  if (!body) return { error: "Ungültige Anfrage.", status: 400 as const };
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, body.serviceId ?? ""), eq(services.tenantId, tid)))
    .limit(1);
  const guestName = clip(body.guestName ?? "", LEN.name);
  if (!service || !body.staffId || !body.startsAt || !guestName) {
    return { error: "Mitarbeiter, Leistung, Start und Name nötig.", status: 400 as const };
  }
  if (!(await staffInTenant(tid, body.staffId))) return { error: "Mitarbeiter ungültig.", status: 400 as const };
  const start = new Date(body.startsAt);
  if (Number.isNaN(start.getTime())) return { error: "Start ungültig.", status: 400 as const };
  return {
    fields: {
      staffId: body.staffId,
      serviceId: service.id,
      startsAt: start,
      endsAt: new Date(start.getTime() + service.durationMin * 60_000),
      applyMin: service.applyMin,
      processMin: service.processMin,
      guestName,
      guestEmail: clip(body.guestEmail ?? "", LEN.email),
      guestPhone: clip(body.guestPhone ?? "", LEN.phone),
      note: clip(body.note ?? "", LEN.note),
    },
  };
}

api.get("/app/bookings", async (c) => {
  const tid = tenantId(c);
  const rows = await db
    .select(bookingCols)
    .from(bookings)
    .where(eq(bookings.tenantId, tid))
    .orderBy(desc(bookings.startsAt))
    .limit(200);
  return c.json({ bookings: rows });
});

api.get("/app/dashboard", async (c) => {
  const tid = tenantId(c);
  const [tenant] = await db.select({ timezone: tenants.timezone, showRevenue: tenants.showRevenue }).from(tenants).where(eq(tenants.id, tid)).limit(1);
  if (!tenant) return c.json({ error: "Mandant fehlt." }, 404);
  const zone = tenant.timezone || "Europe/Berlin";
  const rows = await db
    .select({
      serviceId: bookings.serviceId,
      startsAt: bookings.startsAt,
      guestName: bookings.guestName,
      guestEmail: bookings.guestEmail,
      status: bookings.status,
      pinHash: bookings.pinHash,
    })
    .from(bookings)
    .where(eq(bookings.tenantId, tid));
  const svcs = await db
    .select({ id: services.id, name: services.name, priceCents: services.priceCents })
    .from(services)
    .where(eq(services.tenantId, tid));
  const dash = buildDashboard(
    DateTime.now().setZone(zone),
    zone,
    rows.map((b) => ({ ...b, fromPage: b.pinHash !== "" })),
    svcs,
  );
  if (tenant.showRevenue) return c.json({ ...dash, showRevenue: true });
  return c.json({
    ...dash,
    showRevenue: false,
    revenueCents: undefined,
    openCents: undefined,
    revenueDeltaCents: undefined,
    months: dash.months.map(({ label, count }) => ({ label, count })),
  });
});

api.get("/app/pulse", async (c) => {
  const tid = tenantId(c);
  const rows = await db
    .select({
      id: bookings.id,
      guestName: bookings.guestName,
      startsAt: bookings.startsAt,
      serviceName: services.name,
      staffName: staff.name,
    })
    .from(bookings)
    .innerJoin(services, eq(services.id, bookings.serviceId))
    .innerJoin(staff, eq(staff.id, bookings.staffId))
    .where(and(eq(bookings.tenantId, tid), eq(bookings.status, "confirmed")))
    .orderBy(desc(bookings.createdAt))
    .limit(20);
  return c.json({ bookings: rows });
});

api.post("/app/bookings", async (c) => {
  const tid = tenantId(c);
  const parsed = await bookingFields(tid, await readJson(c));
  if ("error" in parsed) return c.json({ error: parsed.error }, parsed.status);
  try {
    const row = await claimSlot([parsed.fields.staffId], async (q) => {
      const deny = await denyIfTaken(tid, parsed.fields, undefined, q);
      if (deny) return deny;
      const [made] = await q.insert(bookings).values({ tenantId: tid, ...parsed.fields }).returning(bookingCols);
      return made;
    });
    if (typeof row === "string") return c.json({ error: row }, 409);
    await mirror(row.id, tid);
    return c.json({ booking: row }, 201);
  } catch (e) {
    if (overlapError(e)) return c.json({ error: "Dieser Slot ist gerade vergeben." }, 409);
    throw e;
  }
});

api.patch("/app/bookings/:id", async (c) => {
  const tid = tenantId(c);
  const [cur] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, c.req.param("id")), eq(bookings.tenantId, tid)))
    .limit(1);
  if (!cur) return c.json({ error: "Nicht gefunden." }, 404);
  if (cur.status === "cancelled") return c.json({ error: "Stornierter Termin." }, 400);
  if (cur.status === "noshow") return c.json({ error: "Nicht erschienen." }, 400);
  const parsed = await bookingFields(tid, await readJson(c));
  if ("error" in parsed) return c.json({ error: parsed.error }, parsed.status);
  try {
  const timeChanged = parsed.fields.startsAt.getTime() !== cur.startsAt.getTime();
  const fields = cur.serviceId === parsed.fields.serviceId
    ? { ...parsed.fields, applyMin: cur.applyMin, processMin: cur.processMin }
    : parsed.fields;
  const row = await claimSlot([fields.staffId, cur.staffId ?? ""], async (q) => {
    const deny = await denyIfTaken(tid, fields, cur.id, q);
    if (deny) return deny;
    const [next] = await q
      .update(bookings)
      .set(timeChanged ? { ...fields, remindedAt: null } : fields)
      .where(and(eq(bookings.id, cur.id), eq(bookings.tenantId, tid)))
      .returning(bookingCols);
    return next;
  });
  if (typeof row === "string") return c.json({ error: row }, 409);
    const moved = cur.startsAt.getTime() !== new Date(row.startsAt).getTime() || cur.staffId !== row.staffId || cur.serviceId !== row.serviceId;
    if (moved) {
      await tellGuest(c.req.url, tid, "move", row, { startsAt: cur.startsAt, endsAt: cur.endsAt });
    }
    await mirror(row.id, tid);
    return c.json({ booking: row });
  } catch (e) {
    if (overlapError(e)) return c.json({ error: "Dieser Slot ist gerade vergeben." }, 409);
    throw e;
  }
});

async function dropBooking(reqUrl: string, tid: string, id: string) {
  const [row] = await db
    .update(bookings)
    .set({ status: "cancelled" })
    .where(and(eq(bookings.id, id), eq(bookings.tenantId, tid), ne(bookings.status, "cancelled")))
    .returning(bookingCols);
  if (!row) return null;
  await tellGuest(reqUrl, tid, "cancel", row);
  await mirror(row.id, tid);
  return row;
}

api.post("/app/bookings/:id/cancel", async (c) => {
  const tid = tenantId(c);
  const [cur] = await db
    .select(bookingCols)
    .from(bookings)
    .where(and(eq(bookings.id, c.req.param("id")), eq(bookings.tenantId, tid)))
    .limit(1);
  if (!cur) return c.json({ error: "Nicht gefunden." }, 404);
  if (cur.status === "cancelled") return c.json({ booking: cur });
  const row = await dropBooking(c.req.url, tid, cur.id);
  return c.json({ booking: row ?? cur });
});

api.post("/app/bookings/:id/erase", async (c) => {
  const r = await eraseGuest(tenantId(c), c.req.param("id"));
  if (!r.ok) return c.json({ error: r.error }, r.status as 404 | 409);
  await syncIds(r.ids);
  await syncOutlookIds(r.ids);
  return c.json({ erased: r.erased });
});

const STATUS_DE: Record<string, string> = { confirmed: "bestätigt", cancelled: "storniert", noshow: "nicht erschienen", pending: "offen" };

api.get("/app/bookings/:id/export", async (c) => {
  const tid = tenantId(c);
  const id = c.req.param("id");
  const same = await guestMatches(tid, id);
  if (!same) return c.json({ error: "Termin nicht gefunden." }, 404);
  const own = same.find((r) => r.id === id) ?? same[0];
  const [tenant] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tid)).limit(1);
  const svcIds = [...new Set(same.map((r) => r.serviceId).filter((x): x is string => Boolean(x)))];
  const whoIds = [...new Set(same.map((r) => r.staffId).filter((x): x is string => Boolean(x)))];
  const svcRows = svcIds.length ? await db.select({ id: services.id, name: services.name }).from(services).where(inArray(services.id, svcIds)) : [];
  const whoRows = whoIds.length ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(inArray(staff.id, whoIds)) : [];
  const svcName = new Map(svcRows.map((s) => [s.id, s.name]));
  const whoName = new Map(whoRows.map((s) => [s.id, s.name]));
  const out = {
    erstelltAm: new Date().toISOString(),
    zweck: "Auskunft und Datenübertragbarkeit (Art. 15, Art. 20 DSGVO)",
    betrieb: tenant?.name ?? "",
    gast: { name: own.guestName, email: own.guestEmail, telefon: own.guestPhone },
    termine: same
      .slice()
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((r) => ({
        name: r.guestName,
        leistung: (r.serviceId && svcName.get(r.serviceId)) || "",
        person: (r.staffId && whoName.get(r.staffId)) || "",
        beginn: r.startsAt.toISOString(),
        ende: r.endsAt.toISOString(),
        status: STATUS_DE[r.status] ?? r.status,
        notiz: r.note,
        gebuchtAm: r.createdAt.toISOString(),
      })),
  };
  return new Response(JSON.stringify(out, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": "attachment; filename=\"auskunft.json\"",
      "cache-control": "no-store",
    },
  });
});

api.post("/app/bookings/:id/noshow", async (c) => {
  const tid = tenantId(c);
  const body = await readJson<{ missed?: boolean }>(c);
  if (!body || typeof body.missed !== "boolean") return c.json({ error: "Ungültige Anfrage." }, 400);
  const [cur] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, c.req.param("id")), eq(bookings.tenantId, tid)))
    .limit(1);
  if (!cur) return c.json({ error: "Nicht gefunden." }, 404);
  if (cur.status === "cancelled") return c.json({ error: "Stornierter Termin." }, 400);
  const next = body.missed ? "noshow" : "confirmed";
  if (!body.missed && cur.status !== "noshow") return c.json({ error: "Termin ist nicht als fehlend markiert." }, 400);
  const row = await claimSlot(body.missed || !cur.staffId ? [] : [cur.staffId], async (q) => {
    if (!body.missed) {
      if (!cur.staffId || !cur.serviceId) return "Termin unvollständig.";
      const deny = await denyIfTaken(tid, { staffId: cur.staffId, serviceId: cur.serviceId, startsAt: cur.startsAt, endsAt: cur.endsAt, applyMin: cur.applyMin, processMin: cur.processMin }, cur.id, q);
      if (deny) return deny;
    }
    const [updated] = await q
      .update(bookings)
      .set({ status: next })
      .where(and(eq(bookings.id, cur.id), eq(bookings.tenantId, tid), ne(bookings.status, "cancelled")))
      .returning(bookingCols);
    return updated ?? "Nicht gefunden.";
  });
  if (typeof row === "string") return c.json({ error: row }, row === "Nicht gefunden." ? 404 : 409);
  if (!row) return c.json({ error: "Nicht gefunden." }, 404);
  await mirror(row.id, tid);
  return c.json({ booking: row });
});

// Inaktiver Salon: jede öffentliche Route antwortet nur mit dem Hinweis. /public/setup/:token läuft über setupHit.
api.use("/public/:slug/*", async (c, next) => {
  const slug = c.req.param("slug");
  if (slug !== "setup") {
    const [gone] = await db.select({ id: tenants.id }).from(tenants).where(and(eq(tenants.slug, slug), isNotNull(tenants.deletedAt))).limit(1);
    if (gone) return c.json({ error: "Diese Buchungsseite ist derzeit nicht aktiv.", inactive: true }, 410);
  }
  await next();
});

api.get("/public/:slug/logo", async (c) => {
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant) return c.json({ error: "Unbekannt." }, 404);
  return readLocalImage(tenant.id) ?? c.json({ error: "Kein Logo." }, 404);
});

api.get("/public/:slug/price-list/:name", async (c) => {
  const [tenant] = await db.select({ id: tenants.id, url: tenants.priceListUrl }).from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant?.url) return c.json({ error: "Keine Preisliste." }, 404);
  for (const ext of LIST_EXTS) {
    const file = join(listDir, `${tenant.id}.${ext}`);
    if (!existsSync(file)) continue;
    return new Response(readFileSync(file), {
      headers: { "content-type": LIST_TYPES[ext], "content-disposition": "inline", "cache-control": "public, max-age=300" },
    });
  }
  return c.json({ error: "Keine Preisliste." }, 404);
});

api.get("/public/:slug/mail-image", async (c) => {
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant) return c.json({ error: "Unbekannt." }, 404);
  return readLocalImage(`mail-${tenant.id}`) ?? c.json({ error: "Kein Bild." }, 404);
});

api.get("/public/:slug/staff/:id/photo", async (c) => {
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant) return c.json({ error: "Unbekannt." }, 404);
  const id = c.req.param("id");
  const [who] = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.id, id), eq(staff.tenantId, tenant.id))).limit(1);
  if (!who) return c.json({ error: "Unbekannt." }, 404);
  return readLocalImage(`staff-${id}`) ?? c.json({ error: "Kein Bild." }, 404);
});

api.get("/public/:slug", async (c) => {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant || !tenant.active) return c.json({ error: "Unbekannt." }, 404);
  const staffRows = await db
    .select()
    .from(staff)
    .where(and(eq(staff.tenantId, tenant.id), eq(staff.active, true)))
    .orderBy(staff.sort);
  const serviceRows = await db
    .select()
    .from(services)
    .where(and(eq(services.tenantId, tenant.id), eq(services.active, true)))
    .orderBy(services.sort, services.name);
  const links = await staffLinks(serviceRows.map((s) => s.id));
  const crosses = await crossLinks(serviceRows.map((s) => s.id));
  const categories = await db
    .select({ id: serviceCategories.id, name: serviceCategories.name })
    .from(serviceCategories)
    .where(eq(serviceCategories.tenantId, tenant.id))
    .orderBy(serviceCategories.sort);
  return c.json({
    tenant: {
      name: tenant.name,
      slug: tenant.slug,
      timezone: tenant.timezone,
      logoUrl: tenant.logoUrl,
      priceListUrl: tenant.priceListUrl || "",
      phone: tenant.phone,
      brand: tenant.brand || "",
      address: tenant.address,
      contactEmail: tenant.contactEmail,
      website: tenant.website,
      privacyMode: tenant.privacyMode === "template" || tenant.privacyMode === "custom" ? tenant.privacyMode : "",
      privacyText: tenant.privacyMode === "custom" ? tenant.privacyText : "",
    },
    staff: staffRows.map((s) => ({ id: s.id, name: s.name, photoUrl: s.photoUrl })),
    categories,
    services: serviceRows.map((s) => ({
      id: s.id,
      name: s.name,
      durationMin: s.durationMin,
      bufferMin: s.bufferMin,
      applyMin: s.applyMin,
      processMin: s.processMin,
      categoryId: s.categoryId,
      priceCents: s.priceCents,
      priceMaxCents: s.priceMaxCents,
      priceFrom: s.priceFrom,
      info: s.info,
      staffIds: links.filter((l) => l.serviceId === s.id).map((l) => l.staffId),
      crossIds: linkedIds(s.id, crosses),
    })),
  });
});

async function publicChain(tenantId: string, serviceId: string, extraIds: string[]) {
  const ids = [serviceId, ...extraIds];
  if (ids.length > 9 || new Set(ids).size !== ids.length) return null;
  const rows = await db
    .select()
    .from(services)
    .where(and(eq(services.tenantId, tenantId), eq(services.active, true), inArray(services.id, ids)));
  if (rows.length !== ids.length) return null;
  const links = await staffLinks(ids);
  const byId = new Map(rows.map((s) => [s.id, s]));
  return ids.map((id) => {
    const s = byId.get(id)!;
    return {
      id: s.id,
      name: s.name,
      durationMin: s.durationMin,
      bufferMin: s.bufferMin,
      applyMin: s.applyMin,
      processMin: s.processMin,
      staffIds: links.filter((l) => l.serviceId === s.id).map((l) => l.staffId),
    };
  });
}

api.get("/public/:slug/slots", async (c) => {
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant || !tenant.active) return c.json({ error: "Unbekannt." }, 404);
  const serviceId = c.req.query("serviceId") ?? "";
  const staffId = c.req.query("staffId") || null;
  const extra = (c.req.query("extra") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const chain = await publicChain(tenant.id, serviceId, extra);
  if (!chain) return c.json({ error: "Leistung unbekannt." }, 400);
  const staffIds = await bookableStaffIds(tenant.id, chain[0].id, staffId);
  const { hours, staffHours: shifts } = await loadShifts(tenant.id);
  const { from, to } = bookWindow(tenant.timezone);
  const buffers = new Map((await db.select().from(services).where(eq(services.tenantId, tenant.id))).map((s) => [s.id, s.bufferMin]));
  const active = await db
    .select({ id: staff.id })
    .from(staff)
    .where(and(eq(staff.tenantId, tenant.id), eq(staff.active, true)));
  const allow = new Set(active.map((s) => s.id));
  const involved = [...new Set(chain.flatMap((s) => s.staffIds))].filter((id) => allow.has(id));
  const busy = await busyFor(tenant.id, involved, buffers, from.toJSDate());
  const openChain = chain.map((s) => ({ ...s, staffIds: s.staffIds.filter((id) => allow.has(id)) }));
  let slots = freeSlots({
    zone: tenant.timezone,
    hours,
    staffHours: shifts,
    busy,
    staffIds,
    durationMin: chain[0].durationMin,
    applyMin: chain[0].applyMin,
    processMin: chain[0].processMin,
    bufferMin: chain[0].bufferMin,
    from: from.toJSDate(),
    to: to.toJSDate(),
    now: new Date(),
    minNoticeMin: tenant.minNoticeMin,
  });
  if (openChain.length > 1) {
    slots = slots.filter((s) => planChain({
      zone: tenant.timezone,
      hours,
      staffHours: shifts,
      busy,
      start: s.start,
      primaryStaffId: s.staffId,
      chain: openChain,
    }));
  }
  return c.json({
    slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), staffId: s.staffId })),
  });
});

async function guestBlocked(tid: string, email: string, phone: string) {
  const rows = await db
    .select({ guestEmail: bookings.guestEmail, guestPhone: bookings.guestPhone })
    .from(bookings)
    .where(and(eq(bookings.tenantId, tid), eq(bookings.status, "noshow"), gt(bookings.endsAt, cutoffs(new Date()).noshow)));
  return blockedGuest(rows, email, phone);
}

function noshowBlock(phone: string) {
  return {
    error: "Online-Buchung ist für diese E-Mail oder Telefonnummer nicht möglich. Bitte den Salon anrufen.",
    blocked: true,
    phone,
  };
}

type SealRow = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  note?: string;
  serviceId: string | null;
  staffId: string | null;
};

async function sealBookings(reqUrl: string, tenant: { id: string; name: string; slug: string; timezone: string; mailSign: string; mailImageUrl: string | null; logoUrl: string | null; website: string; brand?: string | null }, mates: SealRow[]) {
  const ordered = [...mates].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const svcIds = [...new Set(ordered.map((m) => m.serviceId).filter((id): id is string => Boolean(id)))];
  const whoIds = [...new Set(ordered.map((m) => m.staffId).filter((id): id is string => Boolean(id)))];
  const svcRows = svcIds.length
    ? await db.select({ id: services.id, name: services.name }).from(services).where(inArray(services.id, svcIds))
    : [];
  const whoRows = whoIds.length
    ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(inArray(staff.id, whoIds))
    : [];
  const svcName = new Map(svcRows.map((s) => [s.id, s.name]));
  const whoName = new Map(whoRows.map((s) => [s.id, s.name]));
  const line = (m: SealRow) => {
    const a = DateTime.fromJSDate(m.startsAt).setZone(tenant.timezone);
    const b = DateTime.fromJSDate(m.endsAt).setZone(tenant.timezone);
    return {
      serviceName: (m.serviceId && svcName.get(m.serviceId)) || "Termin",
      staffName: (m.staffId && whoName.get(m.staffId)) || "",
      when: `${a.toFormat("dd.MM.yyyy HH:mm")}–${b.toFormat("HH:mm")}`,
      uid: `${m.id}@flh-kalender`,
      start: m.startsAt,
      end: m.endsAt,
    };
  };
  // Ein Link für die ganze Buchung: alle Termine tragen denselben Schlüssel, Verschieben und Absagen gelten für alle zusammen.
  const token = newCancelToken();
  const origin = siteOrigin(reqUrl);
  const linked = ordered.map((m) => ({
    ...line(m),
    cancelUrl: origin ? `${origin}/b/${tenant.slug}/storno/${token}` : "",
  }));
  const [head, ...rest] = linked;
  if (!head) throw new Error("leer");
  const guestEmail = ordered[0].guestEmail;
  if (guestMail(guestEmail)) {
    await sendConfirmMail({
      to: guestEmail,
      guestName: ordered[0].guestName,
      tenantName: tenant.name,
      ...head,
      also: rest,
      ...mailFootOf(tenant, reqUrl),
    });
  } else {
    const sent = await sendConfirmSms({
      to: ordered[0].guestPhone,
      fromName: tenant.name,
      text: confirmSms({ tenantName: tenant.name, ...head, also: rest }),
    });
    if (!sent) throw new Error("sms");
  }
  const updated = [];
  for (let i = 0; i < ordered.length; i++) {
    const [saved] = await db
      .update(bookings)
      .set({ status: "confirmed", pinHash: "", pinExpiresAt: null, cancelToken: hashToken(token) })
      .where(and(eq(bookings.id, ordered[i].id), eq(bookings.tenantId, tenant.id), eq(bookings.status, "pending")))
      .returning();
    if (saved) updated.push(saved);
  }
  if (!updated.length) throw new Error("weg");
  if (guestMail(ordered[0].guestEmail)) {
    await sendConfirmSms({
      to: ordered[0].guestPhone,
      fromName: tenant.name,
      text: confirmSms({ tenantName: tenant.name, ...head, also: rest }),
    });
  }
  if (googleConfigured() || outlookConfigured()) {
    try {
      for (const made of updated) await mirror(made.id, tenant.id);
    } catch (e) {
      console.error("calendar sync", e instanceof Error ? e.message : e);
    }
  }
  const row = ordered[0];
  const names = await groupNames(updated);
  await tellSalon(reqUrl, tenant.id, "book", { ...row, note: updated[0]?.note ?? row.note, endsAt: ordered[ordered.length - 1].endsAt }, { service: names.service, staff: names.staff });
  return { booking: { id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, guestName: row.guestName } };
}

api.get("/public/:slug/altcha", async (c) => {
  if (await tooMany(`altcha:${clientIp(c.req)}`, 30, WINDOW_MS)) {
    return c.json({ error: "Zu viele Anfragen. Bitte später erneut." }, 429);
  }
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant || !tenant.active) return c.json({ error: "Unbekannt." }, 404);
  const challenge = await newChallenge();
  if (!challenge) return c.json({ error: "Sicherheitsprüfung nicht konfiguriert." }, 503);
  c.header("Cache-Control", "no-store");
  return c.json(challenge);
});

api.post("/public/:slug/book", async (c) => {
  const ip = clientIp(c.req);
  if (await tooMany(`book:${ip}`, BOOK_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Buchungen. Bitte später erneut." }, 429);
  }
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant || !tenant.active) return c.json({ error: "Unbekannt." }, 404);
  let body: {
    serviceId?: string;
    staffId?: string;
    start?: string;
    guestName?: string;
    guestEmail?: string;
    guestPhone?: string;
    note?: string;
    extraIds?: string[];
    altcha?: string;
  } | null = await readJson(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const [service] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, body.serviceId ?? ""), eq(services.tenantId, tenant.id), eq(services.active, true)))
    .limit(1);
  const guestEmail = clip(body.guestEmail?.toLowerCase() ?? "", LEN.email);
  const guestName = clip(body.guestName ?? "", LEN.name);
  if (!service || !body.staffId || !body.start || !guestName) {
    return c.json({ error: "Bitte alle Pflichtfelder ausfüllen (inkl. Telefonnummer)." }, 400);
  }
  if (guestEmail && !guestMail(guestEmail)) return c.json({ error: "Bitte eine gültige E-Mail angeben." }, 400);
  const phone = clip(body.guestPhone ?? "", LEN.phone);
  if (!phone || !guestPhone(phone)) return c.json({ error: "Bitte eine gültige Telefonnummer angeben." }, 400);
  // Erst die Sicherheitsprüfung, dann die Sperre: Sonst ließe sich ohne Rechenaufgabe abfragen, ob eine fremde E-Mail oder Nummer als „nicht erschienen“ markiert ist.
  if (!altchaReady()) return c.json({ error: "Sicherheitsprüfung nicht konfiguriert." }, 503);
  if (!(await altchaOk(body.altcha))) {
    return c.json({ error: "Die Sicherheitsprüfung ist fehlgeschlagen. Bitte erneut versuchen." }, 403);
  }
  if (await guestBlocked(tenant.id, guestEmail, phone)) {
    return c.json(noshowBlock(tenant.phone), 403);
  }
  if ((guestEmail && await tooMany(`bookmail:${tenant.id}:${guestEmail}`, BOOK_MAX, WINDOW_MS)) || await tooMany(`booktel:${tenant.id}:${phoneKey(phone)}`, BOOK_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Buchungen. Bitte später erneut." }, 429);
  }
  const allowed = await bookableStaffIds(tenant.id, service.id, body.staffId);
  if (!allowed.length) return c.json({ error: "Dieser Termin ist nicht mehr frei." }, 409);
  const start = new Date(body.start);
  if (Number.isNaN(start.getTime())) return c.json({ error: "Start ungültig." }, 400);
  const { from, to } = bookWindow(tenant.timezone);
  if (start < from.toJSDate() || start > to.toJSDate()) {
    return c.json({ error: "Dieser Termin ist nicht mehr frei." }, 409);
  }
  const end = new Date(start.getTime() + service.durationMin * 60_000);
  const { hours, staffHours: shifts } = await loadShifts(tenant.id);
  const buffers = new Map((await db.select().from(services).where(eq(services.tenantId, tenant.id))).map((s) => [s.id, s.bufferMin]));
  const busy = await busyFor(tenant.id, allowed, buffers, start);
  const [openHold] = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.tenantId, tenant.id),
        eq(bookings.guestEmail, guestEmail),
        eq(bookings.status, "pending"),
        gte(bookings.pinExpiresAt, new Date()),
      ),
    )
    .limit(1);
  if (openHold) return c.json({ error: "Eine Buchung läuft noch. Bitte kurz warten und es dann erneut versuchen." }, 429);
  const ok = freeSlots({
    zone: tenant.timezone,
    hours,
    staffHours: shifts,
    busy,
    staffIds: allowed,
    durationMin: service.durationMin,
    applyMin: service.applyMin,
    processMin: service.processMin,
    bufferMin: service.bufferMin,
    from: from.toJSDate(),
    to: to.toJSDate(),
    now: new Date(),
    minNoticeMin: tenant.minNoticeMin,
  }).some((s) => s.start.getTime() === start.getTime() && s.staffId === body.staffId);
  if (!ok) return c.json({ error: "Dieser Termin ist nicht mehr frei." }, 409);
  const extraIds = Array.isArray(body.extraIds) ? body.extraIds.filter((id): id is string => typeof id === "string") : [];
  let planned = [{ serviceId: service.id, staffId: body.staffId, start, end, applyMin: service.applyMin, processMin: service.processMin, name: service.name }];
  if (extraIds.length) {
    const chain = await publicChain(tenant.id, service.id, extraIds);
    if (!chain) return c.json({ error: "Leistung unbekannt." }, 400);
    const active = await db
      .select({ id: staff.id })
      .from(staff)
      .where(and(eq(staff.tenantId, tenant.id), eq(staff.active, true)));
    const allow = new Set(active.map((s) => s.id));
    const involved = [...new Set(chain.flatMap((s) => s.staffIds))].filter((id) => allow.has(id));
    const wide = await busyFor(tenant.id, involved, buffers, start);
    const fit = planChain({
      zone: tenant.timezone,
      hours,
      staffHours: shifts,
      busy: wide,
      start,
      primaryStaffId: body.staffId,
      chain: chain.map((s) => ({ ...s, staffIds: s.staffIds.filter((id) => allow.has(id)) })),
    });
    if (!fit) return c.json({ error: "Die weiteren Leistungen passen zeitlich nicht." }, 409);
    const names = new Map(chain.map((s) => [s.id, s.name]));
    planned = fit.map((s) => ({ ...s, name: names.get(s.serviceId) ?? "Termin" }));
  }
  const note = clip(body.note ?? "", LEN.note);
  const made: SealRow[] = [];
  try {
    await claimSlot(planned.map((step) => step.staffId), async (q) => {
      for (const step of planned) {
        const deny = await denyIfTaken(tenant.id, {
          staffId: step.staffId,
          serviceId: step.serviceId,
          startsAt: step.start,
          endsAt: step.end,
          applyMin: step.applyMin,
          processMin: step.processMin,
        }, undefined, q);
        if (deny) throw new SlotTaken(deny);
        const [row] = await q
          .insert(bookings)
          .values({
            tenantId: tenant.id,
            staffId: step.staffId,
            serviceId: step.serviceId,
            startsAt: step.start,
            endsAt: step.end,
            applyMin: step.applyMin,
            processMin: step.processMin,
            guestName,
            guestEmail,
            guestPhone: phone,
            note,
            status: "pending",
            pinExpiresAt: new Date(Date.now() + PIN_MS),
          })
          .returning();
        made.push(row);
      }
    });
  } catch (e) {
    // Die Transaktion ist zurückgerollt; das Update ist nur Absicherung, falls ohne Transaktion gelaufen.
    await cancelMade(made);
    if (e instanceof SlotTaken) return c.json({ error: e.message }, 409);
    if (overlapError(e)) return c.json({ error: "Dieser Slot ist gerade vergeben. Bitte neu wählen." }, 409);
    throw e;
  }
  try {
    return c.json(await sealBookings(c.req.url, tenant, made), 201);
  } catch {
    await cancelMade(made);
    return c.json({ error: "Bestätigung konnte nicht gesendet werden. Bitte später erneut buchen." }, 502);
  }
});

api.post("/public/:slug/bookings/:id/confirm", async (c) => {
  if (await tooMany(`pin:${clientIp(c.req)}:${c.req.param("id")}`, PIN_MAX, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, c.req.param("slug"))).limit(1);
  if (!tenant || !tenant.active) return c.json({ error: "Unbekannt." }, 404);
  await expireHolds(tenant.id);
  const body = await readJson<{ pin?: string }>(c);
  if (!body) return c.json({ error: "Ungültige Anfrage." }, 400);
  const pin = (body.pin ?? "").replace(/\s/g, "");
  const [row] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, c.req.param("id")), eq(bookings.tenantId, tenant.id)))
    .limit(1);
  if (!row || row.status === "cancelled") return c.json({ error: "Buchung unbekannt oder abgelaufen." }, 404);
  if (row.status === "confirmed") {
    return c.json({ booking: { id: row.id, startsAt: row.startsAt, endsAt: row.endsAt, guestName: row.guestName } });
  }
  if (row.status !== "pending" || !row.pinHash) return c.json({ error: "Buchung unbekannt oder abgelaufen." }, 404);
  if (!(await verifyPassword(pin, row.pinHash))) return c.json({ error: "Code stimmt nicht." }, 400);
  if (await guestBlocked(tenant.id, row.guestEmail, row.guestPhone)) {
    return c.json(noshowBlock(tenant.phone), 403);
  }
  const mates = (await db
    .select()
    .from(bookings)
    .where(and(
      eq(bookings.tenantId, tenant.id),
      eq(bookings.guestEmail, row.guestEmail),
      eq(bookings.pinHash, row.pinHash),
      eq(bookings.status, "pending"),
    )))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  try {
    return c.json(await sealBookings(c.req.url, tenant, mates));
  } catch {
    return c.json({ error: "Bestätigung konnte nicht gesendet werden. Bitte den Code erneut eingeben." }, 502);
  }
});

const CANCEL_TOKEN = /^[A-Za-z0-9_-]{24}$/;

async function stornoHit(slug: string, token: string) {
  if (!CANCEL_TOKEN.test(token)) return null;
  const [tenant] = await db.select().from(tenants).where(eq(tenants.slug, slug)).limit(1);
  if (!tenant || !tenant.active) return null;
  const hash = hashToken(token);
  // Gruppe = alle Termine mit diesem Schlüssel (eine Buchung mit mehreren Leistungen teilt sich einen Link).
  const rows = (await db
    .select()
    .from(bookings)
    .where(and(
      eq(bookings.tenantId, tenant.id),
      or(eq(bookings.cancelToken, hash), eq(bookings.cancelToken, token), sql`strpos(${bookings.cancelToken}, ${hash}) > 0`),
    )))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (!rows.length) return null;
  for (const r of rows) {
    if (r.cancelToken === token) await db.update(bookings).set({ cancelToken: normalizeCancel(token) }).where(eq(bookings.id, r.id));
  }
  const live = rows.filter((r) => r.status === "confirmed");
  const cur = live[0] ?? rows[0];
  const shown = live.length ? live : rows;
  const label = await groupNames(shown);
  const zone = tenant.timezone || "Europe/Berlin";
  const a = DateTime.fromJSDate(shown[0].startsAt).setZone(zone).setLocale("de");
  const b = DateTime.fromJSDate(shown[shown.length - 1].endsAt).setZone(zone);
  const state = live.length ? "open" : cur.status === "cancelled" ? "gone" : "closed";
  const lines = shown.map((r, i) => ({
    service: label.each[i],
    when: `${DateTime.fromJSDate(r.startsAt).setZone(zone).toFormat("HH:mm")}–${DateTime.fromJSDate(r.endsAt).setZone(zone).toFormat("HH:mm")}`,
  }));
  return {
    tenant,
    cur,
    live,
    rows,
    view: {
      salon: tenant.name,
      logoUrl: tenant.logoUrl || null,
      service: label.each.join(" + "),
      when: `${a.toFormat("cccc, d. LLLL yyyy")}, ${a.toFormat("HH:mm")}–${b.toFormat("HH:mm")}`,
      ...(shown.length > 1 ? { lines } : {}),
      state,
      website: tenant.website || "",
      address: tenant.address || "",
      phone: tenant.phone || "",
      email: tenant.contactEmail || "",
      brand: tenant.brand || "",
    },
  };
}

type Stored = typeof bookings.$inferSelect;

// Namen der Leistungen und Personen einer Gruppe, je Termin („Schnitt bei Anna“) und für die Mail zusammengefasst.
async function groupNames(rows: { serviceId: string | null; staffId: string | null }[]) {
  const sIds = [...new Set(rows.map((r) => r.serviceId).filter((x): x is string => Boolean(x)))];
  const wIds = [...new Set(rows.map((r) => r.staffId).filter((x): x is string => Boolean(x)))];
  const svc = new Map((sIds.length ? await db.select({ id: services.id, name: services.name }).from(services).where(inArray(services.id, sIds)) : []).map((x) => [x.id, x.name]));
  const who = new Map((wIds.length ? await db.select({ id: staff.id, name: staff.name }).from(staff).where(inArray(staff.id, wIds)) : []).map((x) => [x.id, x.name]));
  const each = rows.map((r) => {
    const name = (r.serviceId && svc.get(r.serviceId)) || "Termin";
    const by = r.staffId ? who.get(r.staffId) : "";
    return by ? `${name} bei ${by}` : name;
  });
  return {
    each,
    service: rows.map((r) => (r.serviceId && svc.get(r.serviceId)) || "Termin").join(" + "),
    staff: [...new Set(rows.map((r) => (r.staffId && who.get(r.staffId)) || "").filter(Boolean))].join(", "),
  };
}

// Die Leistungen der Gruppe in Reihenfolge als Kette, mit den gespeicherten Dauern. null, wenn eine Leistung nicht mehr existiert.
async function groupChain(tenantId: string, live: Stored[]) {
  const ids = live.map((r) => r.serviceId);
  if (!live.length || ids.some((id) => !id)) return null;
  const uniq = [...new Set(ids as string[])];
  const rows = await db.select().from(services).where(and(eq(services.tenantId, tenantId), inArray(services.id, uniq)));
  const byId = new Map(rows.map((x) => [x.id, x]));
  const links = await staffLinks(uniq);
  const active = await db.select({ id: staff.id }).from(staff).where(and(eq(staff.tenantId, tenantId), eq(staff.active, true)));
  const allow = new Set(active.map((x) => x.id));
  const chain = live.map((r) => {
    const svc = byId.get(r.serviceId as string);
    if (!svc) return null;
    return {
      id: svc.id,
      durationMin: Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 60_000),
      bufferMin: svc.bufferMin,
      applyMin: r.applyMin,
      processMin: r.processMin,
      staffIds: links.filter((l) => l.serviceId === svc.id).map((l) => l.staffId).filter((id) => allow.has(id)),
    };
  });
  return chain.every((x) => x !== null) ? (chain as NonNullable<(typeof chain)[number]>[]) : null;
}

// Nur Zeiten, zu denen die ganze Gruppe passt: erste Leistung bei derselben Person, jede weitere bei einer passenden Person, alles ohne Lücke, in den Arbeitszeiten und ohne Überschneidung mit fremden Terminen. Die eigenen Termine zählen nicht als belegt.
async function groupSlots(tenant: { id: string; timezone: string; minNoticeMin: number }, live: Stored[]) {
  const chain = await groupChain(tenant.id, live);
  if (!chain) return null;
  const primary = live[0].staffId;
  const staffIds = await bookableStaffIds(tenant.id, chain[0].id, primary);
  if (!staffIds.length) return null;
  const { hours, staffHours: shifts } = await loadShifts(tenant.id);
  const { from, to } = bookWindow(tenant.timezone);
  const buffers = new Map((await db.select().from(services).where(eq(services.tenantId, tenant.id))).map((x) => [x.id, x.bufferMin]));
  const involved = [...new Set([...staffIds, ...chain.flatMap((x) => x.staffIds)])];
  const busy = await busyFor(tenant.id, involved, buffers, from.toJSDate(), live.map((r) => r.id));
  let slots = freeSlots({
    zone: tenant.timezone,
    hours,
    staffHours: shifts,
    busy,
    staffIds,
    durationMin: chain[0].durationMin,
    applyMin: chain[0].applyMin,
    processMin: chain[0].processMin,
    bufferMin: chain[0].bufferMin,
    from: from.toJSDate(),
    to: to.toJSDate(),
    now: new Date(),
    minNoticeMin: tenant.minNoticeMin,
  });
  const plan = (start: Date, staffId: string) => planChain({ zone: tenant.timezone, hours, staffHours: shifts, busy, start, primaryStaffId: staffId, chain });
  if (chain.length > 1) slots = slots.filter((x) => plan(x.start, x.staffId));
  return { slots, plan };
}

api.get("/public/setup/:token", async (c) => {
  c.header("X-Robots-Tag", "noindex");
  c.header("Referrer-Policy", "no-referrer");
  if (await tooMany(`setup:${clientIp(c.req)}`, 30, WINDOW_MS)) return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  const hit = await setupHit(c.req.param("token"));
  if (!hit?.tenant || hit.state !== "open") {
    const origin = siteOrigin(c.req.url);
    return c.json({
      error: "Link ungültig",
      state: hit?.state ?? "none",
      ...(hit?.tenant && origin ? { loginUrl: `${origin}/login`, bookUrl: `${origin}/b/${hit.tenant.slug}`, brand: hit.tenant.brand } : {}),
    }, 410);
  }
  await db.update(setupLinks).set({ lastSeenAt: new Date() }).where(eq(setupLinks.id, hit.link.id));
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  const admin = await oldestTenantAdmin(hit.tenant.id);
  const hours = await db
    .select({ weekday: openingHours.weekday, startHm: openingHours.startHm, endHm: openingHours.endHm })
    .from(openingHours)
    .where(eq(openingHours.tenantId, hit.tenant.id));
  const t = hit.tenant;
  const progress = typeof hit.link.progress === "string" ? JSON.parse(hit.link.progress) : (hit.link.progress ?? {});
  return c.json({
    tenant: {
      name: t.name,
      slug: t.slug,
      logoUrl: t.logoUrl,
      brand: t.brand,
      address: t.address,
      phone: t.phone,
      contactEmail: t.contactEmail,
      website: t.website,
      contactFirst: t.contactFirst,
      contactLast: t.contactLast,
      street: t.street,
      houseNo: t.houseNo,
      zip: t.zip,
      city: t.city,
    },
    adminName: admin?.name ?? "",
    hours,
    progress,
    created: createdOf(hit.link.created),
    bookUrl: `${origin}/b/${t.slug}`,
  });
});

api.put("/public/setup/:token/progress", async (c) => {
  c.header("X-Robots-Tag", "noindex");
  c.header("Referrer-Policy", "no-referrer");
  const hit = await setupHit(c.req.param("token"));
  if (!hit?.tenant || hit.state !== "open") return c.json({ error: "Link ungültig", state: hit?.state ?? "none" }, 410);
  const text = await c.req.text();
  if (text.length > 64 * 1024) return c.json({ error: "Zu groß." }, 413);
  let body: { progress?: unknown } | null = null;
  try {
    body = JSON.parse(text) as { progress?: unknown };
  } catch {
    body = null;
  }
  const progress = progressBody(body?.progress);
  if (!progress) return c.json({ error: "Ungültige Anfrage." }, 400);
  await db.update(setupLinks).set({ progress }).where(eq(setupLinks.id, hit.link.id));
  return c.json({ ok: true });
});

api.post("/public/setup/:token/finish", async (c) => {
  c.header("X-Robots-Tag", "noindex");
  c.header("Referrer-Policy", "no-referrer");
  if (await tooMany(`setup:${clientIp(c.req)}`, 30, WINDOW_MS)) return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  const hit = await setupHit(c.req.param("token"));
  if (!hit?.tenant || hit.state !== "open") return c.json({ error: "Link ungültig", state: hit?.state ?? "none" }, 410);
  const origin = siteOrigin(c.req.url);
  if (!origin) return c.json({ error: "PUBLIC_ORIGIN fehlt." }, 500);
  await db.update(setupLinks).set({ finishedAt: new Date(), token: null }).where(eq(setupLinks.id, hit.link.id));
  return c.json({ loginUrl: `${origin}/login`, bookUrl: `${origin}/b/${hit.tenant.slug}` });
});

api.get("/public/:slug/storno/:token/slots", async (c) => {
  const hit = await stornoHit(c.req.param("slug"), c.req.param("token"));
  if (!hit || !hit.live.length) return c.json({ slots: [] });
  const found = await groupSlots(hit.tenant, hit.live);
  if (!found) return c.json({ slots: [] });
  return c.json({ slots: found.slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), staffId: s.staffId })) });
});

api.post("/public/:slug/storno/:token/move", async (c) => {
  if (await tooMany(`move:${clientIp(c.req)}`, 20, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  const hit = await stornoHit(c.req.param("slug"), c.req.param("token"));
  if (!hit) return c.json({ error: "Dieser Link ist ungültig." }, 404);
  const live = hit.live;
  if (!live.length) return c.json(hit.view);
  const body = await readJson<{ start?: string }>(c);
  const start = new Date(body?.start ?? "");
  if (Number.isNaN(start.getTime())) return c.json({ error: "Uhrzeit ungültig." }, 400);
  if (start.getTime() === live[0].startsAt.getTime()) return c.json(hit.view);
  const found = await groupSlots(hit.tenant, live);
  const slot = found?.slots.find((s) => s.start.getTime() === start.getTime());
  const steps = found && slot ? found.plan(slot.start, slot.staffId) : null;
  if (!steps || steps.length !== live.length) return c.json({ error: "Dieser Termin ist nicht mehr frei." }, 409);
  const ids = live.map((r) => r.id);
  const prev = { startsAt: live[0].startsAt, endsAt: live[live.length - 1].endsAt };
  const deny = await claimSlot([...steps.map((x) => x.staffId), ...live.map((r) => r.staffId ?? "")], async (q) => {
    for (const step of steps) {
      const taken = await denyIfTaken(hit.tenant.id, { staffId: step.staffId, serviceId: step.serviceId, startsAt: step.start, endsAt: step.end, applyMin: step.applyMin, processMin: step.processMin }, ids, q);
      if (taken) return taken;
    }
    for (let i = 0; i < live.length; i++) {
      await q.update(bookings).set({ startsAt: steps[i].start, endsAt: steps[i].end, staffId: steps[i].staffId, remindedAt: null }).where(and(eq(bookings.id, live[i].id), eq(bookings.tenantId, hit.tenant.id), eq(bookings.status, "confirmed")));
    }
    return null;
  });
  if (deny) return c.json({ error: deny }, 409);
  const after = live.map((r, i) => ({ ...r, staffId: steps[i].staffId }));
  const names = await groupNames(after);
  await tellGuest(c.req.url, hit.tenant.id, "move", { ...live[0], startsAt: steps[0].start, endsAt: steps[steps.length - 1].end }, prev, { service: names.service, staff: names.staff });
  await tellSalon(c.req.url, hit.tenant.id, "move", { ...live[0], startsAt: steps[0].start, endsAt: steps[steps.length - 1].end }, { service: names.service, staff: names.staff }, prev);
  for (const r of live) await mirror(r.id, hit.tenant.id);
  const next = await stornoHit(c.req.param("slug"), c.req.param("token"));
  return c.json(next?.view ?? hit.view);
});

api.get("/public/:slug/storno/:token", async (c) => {
  const hit = await stornoHit(c.req.param("slug"), c.req.param("token"));
  if (!hit) return c.json({ error: "Dieser Link ist ungültig." }, 404);
  return c.json(hit.view);
});

api.post("/public/:slug/storno/:token", async (c) => {
  if (await tooMany(`storno:${clientIp(c.req)}`, 20, WINDOW_MS)) {
    return c.json({ error: "Zu viele Versuche. Bitte später erneut." }, 429);
  }
  const hit = await stornoHit(c.req.param("slug"), c.req.param("token"));
  if (!hit) return c.json({ error: "Dieser Link ist ungültig." }, 404);
  if (!hit.live.length) return c.json(hit.view);
  // Alle Termine der Buchung zusammen absagen, mit einer einzigen Mail.
  const dropped = (await db
    .update(bookings)
    .set({ status: "cancelled" })
    .where(and(inArray(bookings.id, hit.live.map((r) => r.id)), eq(bookings.tenantId, hit.tenant.id), eq(bookings.status, "confirmed")))
    .returning(bookingCols))
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  if (dropped.length) {
    const names = await groupNames(dropped);
    await tellGuest(c.req.url, hit.tenant.id, "cancel", { ...dropped[0], endsAt: dropped[dropped.length - 1].endsAt }, undefined, { service: names.service, staff: names.staff });
    await tellSalon(c.req.url, hit.tenant.id, "cancel", { ...dropped[0], endsAt: dropped[dropped.length - 1].endsAt }, { service: names.service, staff: names.staff });
    for (const r of dropped) await mirror(r.id, hit.tenant.id);
  }
  return c.json(dropped.length ? { ...hit.view, state: "gone" } : hit.view);
});

api.get("/cron/retention", async (c) => {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = c.req.header("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) return c.json({ error: "Nicht erlaubt." }, 401);
  const deadline = Date.now() + 15000;
  const retention = await runRetention();
  return c.json({ ok: true, ...retention, purged: await purgeExpired(new Date(), deadline) });
});

api.get("/cron/remind", async (c) => {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = c.req.header("authorization") ?? "";
  if (!secret || auth !== `Bearer ${secret}`) return c.json({ error: "Nicht erlaubt." }, 401);
  // Abgelaufene Reservierungen aller Betriebe aufräumen (pro Anfrage nur noch je Betrieb).
  await db.update(bookings).set({ status: "cancelled" }).where(and(eq(bookings.status, "pending"), lt(bookings.pinExpiresAt, new Date())));
  const sent = await runReminders(c.req.url);
  return c.json({ ok: true, sent });
});
