import { and, eq, isNotNull } from "drizzle-orm";
import { eventBody, openToken, sealToken, signState } from "./google.ts";
import { bookings, outlookLinks, services, staff } from "./schema.ts";

const SCOPES = "offline_access Calendars.ReadWrite User.Read";
const MS = 8_000;

type Cal = { id?: string; name?: string; canEdit?: boolean; isDefaultCalendar?: boolean };
type OEvent = {
  id?: string;
  subject?: string;
  bodyPreview?: string;
  body?: { content?: string };
  isAllDay?: boolean;
  isCancelled?: boolean;
  type?: string;
  start?: { dateTime?: string; timeZone?: string };
  end?: { dateTime?: string; timeZone?: string };
  "@removed"?: { reason?: string };
};

export function outlookConfigured() {
  return Boolean(process.env.OUTLOOK_CLIENT_ID?.trim() && process.env.OUTLOOK_CLIENT_SECRET?.trim());
}

function cfg() {
  const id = process.env.OUTLOOK_CLIENT_ID?.trim() ?? "";
  const secret = process.env.OUTLOOK_CLIENT_SECRET?.trim() ?? "";
  if (!id || !secret) throw new Error("Outlook fehlt");
  return { id, secret, tenant: process.env.OUTLOOK_TENANT_ID?.trim() || "common" };
}

function authBase() {
  return `https://login.microsoftonline.com/${encodeURIComponent(cfg().tenant)}/oauth2/v2.0`;
}

export function outlookRedirect(origin: string) {
  return `${origin.replace(/\/$/, "")}/api/app/outlook/callback`;
}

export function outlookAuthUrl(origin: string, tid: string, check = false) {
  const { id, secret } = cfg();
  const q = new URLSearchParams({
    client_id: id,
    response_type: "code",
    redirect_uri: outlookRedirect(origin),
    response_mode: "query",
    scope: SCOPES,
    state: signState(tid, secret),
  });
  // prompt=consent legt bei einer Firmenfreigabe jedes Mal eine neue Anfrage an.
  if (!check) q.set("prompt", "consent");
  return `${authBase()}/authorize?${q}`;
}

export function outlookReturn(error: string, subcode: string, description: string): "pending" | "fail" {
  // Die Freigabe-Seite von Microsoft kommt als access_denied + cancel + AADSTS65004 zurück,
  // derselbe Code wie ein echter Abbruch. Beides heißt hier: noch nicht verbunden.
  if (error === "consent_required" || error === "interaction_required" || error === "access_denied") return "pending";
  if (subcode === "cancel" || /AADSTS(65004|65001|90094|650052)/i.test(description)) return "pending";
  return "fail";
}

function utcStamp(iso: string) {
  return iso.replace(/\.\d{3}Z$/, "");
}

export function graphEvent(row: {
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  note: string;
  startsAt: Date;
  endsAt: Date;
  serviceName: string;
  staffName: string;
}) {
  const ev = eventBody(row);
  return {
    subject: ev.summary,
    body: { contentType: "Text", content: ev.description },
    start: { dateTime: utcStamp(ev.start.dateTime), timeZone: "UTC" },
    end: { dateTime: utcStamp(ev.end.dateTime), timeZone: "UTC" },
  };
}

function graphDate(part?: { dateTime?: string; timeZone?: string }) {
  const raw = part?.dateTime ?? "";
  if (!raw) return null;
  if (/[zZ]$/.test(raw) || /[+-]\d{2}:\d{2}$/.test(raw)) return new Date(raw);
  if ((part?.timeZone || "UTC").toUpperCase() === "UTC") return new Date(raw.replace(/(\.\d+)?$/, "Z"));
  return new Date(raw);
}

export function readOutlookEvent(ev: OEvent) {
  if (!ev.id || ev.type === "seriesMaster" || ev.type === "occurrence" || ev.type === "exception") return null;
  if (ev["@removed"] || ev.isCancelled) return { id: ev.id, gone: true as const };
  if (ev.isAllDay) return null;
  const start = graphDate(ev.start);
  const end = graphDate(ev.end);
  if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) return null;
  const summary = (ev.subject ?? "").trim();
  const cut = summary.split(" · ");
  const text = ev.bodyPreview || (ev.body?.content ?? "").replace(/<[^>]+>/g, " ");
  const staffLine = text.split("\n").find((line) => line.startsWith("Mitarbeiter:"));
  return {
    id: ev.id,
    gone: false as const,
    start,
    end,
    guestName: (cut[0] || "Outlook Termin").slice(0, 80),
    serviceName: (cut[1] ?? "").trim(),
    staffName: staffLine ? staffLine.slice("Mitarbeiter:".length).trim() : "",
  };
}

const fresh = new Map<string, { token: string; until: number }>();

async function database() {
  return import("./db.ts");
}

async function postForm(body: URLSearchParams) {
  const res = await fetch(`${authBase()}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    signal: AbortSignal.timeout(MS),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!res.ok || data.error) throw new Error(data.error || "Outlook");
  return data;
}

async function accessToken(tid: string, refresh: string) {
  const hit = fresh.get(tid);
  if (hit && hit.until > Date.now() + 60_000) return hit.token;
  const { id, secret } = cfg();
  const data = await postForm(new URLSearchParams({
    client_id: id,
    client_secret: secret,
    refresh_token: refresh,
    grant_type: "refresh_token",
    scope: SCOPES,
  }));
  if (!data.access_token) throw new Error("token");
  fresh.set(tid, { token: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000 });
  return data.access_token;
}

async function graph(token: string, path: string, init?: RequestInit) {
  const headers: Record<string, string> = { authorization: `Bearer ${token}`, prefer: 'outlook.timezone="UTC"' };
  if (init?.body) headers["content-type"] = "application/json";
  const url = path.startsWith("https://") ? path : `https://graph.microsoft.com/v1.0${path}`;
  return fetch(url, { ...init, headers, signal: AbortSignal.timeout(MS) });
}

async function linkOf(tid: string) {
  const { db } = await database();
  const [row] = await db.select().from(outlookLinks).where(eq(outlookLinks.tenantId, tid)).limit(1);
  return row ?? null;
}

async function calendars(token: string) {
  const res = await graph(token, "/me/calendars?$top=50&$select=id,name,canEdit,isDefaultCalendar");
  const data = (await res.json().catch(() => ({}))) as { value?: Cal[] };
  if (!res.ok) throw new Error("Kalenderliste");
  return (data.value ?? []).filter((i) => i.id && i.canEdit !== false);
}

function chosen(items: Cal[]) {
  return items.find((i) => i.isDefaultCalendar) ?? items[0] ?? null;
}

async function mailbox(token: string) {
  const res = await graph(token, "/me?$select=mail,userPrincipalName");
  const data = (await res.json().catch(() => ({}))) as { mail?: string; userPrincipalName?: string };
  if (!res.ok) return "";
  return data.mail || data.userPrincipalName || "";
}

export async function outlookStatus(tid: string) {
  const row = await linkOf(tid);
  return {
    configured: outlookConfigured(),
    email: row?.email ?? "",
    calendarId: row?.calendarId ?? "",
    calendarName: row?.calendarName ?? "",
    consent: row?.consent === "pending" && !row.refreshToken ? "pending" : "",
  };
}

export async function markOutlookPending(tid: string) {
  const prev = await linkOf(tid);
  if (prev?.refreshToken) return;
  const { db } = await database();
  const values = { refreshToken: "", email: "", calendarId: "", calendarName: "", syncToken: "", consent: "pending" };
  if (prev) await db.update(outlookLinks).set(values).where(eq(outlookLinks.tenantId, tid));
  else await db.insert(outlookLinks).values({ tenantId: tid, ...values });
}

export async function outlookCalendars(tid: string) {
  const row = await linkOf(tid);
  if (!row?.refreshToken) return [];
  const token = await accessToken(tid, openToken(row.refreshToken, cfg().secret));
  return (await calendars(token)).map((i) => ({ id: i.id as string, summary: i.name || (i.id as string) }));
}

export async function connectOutlook(tid: string, code: string, origin: string) {
  const { id, secret } = cfg();
  const data = await postForm(new URLSearchParams({
    code,
    client_id: id,
    client_secret: secret,
    redirect_uri: outlookRedirect(origin),
    grant_type: "authorization_code",
    scope: SCOPES,
  }));
  if (!data.refresh_token || !data.access_token) return false;
  const items = await calendars(data.access_token).catch(() => [] as Cal[]);
  const cal = chosen(items);
  const email = await mailbox(data.access_token).catch(() => "");
  const { db } = await database();
  const values = {
    tenantId: tid,
    refreshToken: sealToken(data.refresh_token, secret),
    email,
    calendarId: cal?.id ?? "",
    calendarName: cal?.name || cal?.id || "",
    syncToken: "",
    consent: "",
  };
  const prev = await linkOf(tid);
  if (prev?.calendarId) await forgetEvents(tid, prev.refreshToken);
  fresh.set(tid, { token: data.access_token, until: Date.now() + (data.expires_in ?? 3600) * 1000 });
  if (prev) await db.update(outlookLinks).set(values).where(eq(outlookLinks.tenantId, tid));
  else await db.insert(outlookLinks).values(values);
  if (cal) await backlog(tid, 20);
  return true;
}

export async function chooseOutlookCalendar(tid: string, calendarId: string) {
  const items = await outlookCalendars(tid);
  const hit = items.find((i) => i.id === calendarId);
  if (!hit) return false;
  const prev = await linkOf(tid);
  if (prev?.calendarId && prev.calendarId !== calendarId) await forgetEvents(tid, prev.refreshToken);
  const { db } = await database();
  await db.update(outlookLinks).set({
    calendarId: hit.id,
    calendarName: hit.summary,
    ...(prev?.calendarId === calendarId ? {} : { syncToken: "" }),
  }).where(eq(outlookLinks.tenantId, tid));
  if (prev?.calendarId === calendarId) return true;
  await backlog(tid, 20);
  return true;
}

async function tokenFromRefresh(sealed: string) {
  const { id, secret } = cfg();
  const data = await postForm(new URLSearchParams({
    client_id: id,
    client_secret: secret,
    refresh_token: openToken(sealed, secret),
    grant_type: "refresh_token",
    scope: SCOPES,
  }));
  if (!data.access_token) throw new Error("token");
  return data.access_token;
}

async function forgetEvents(tid: string, refresh: string) {
  const { db } = await database();
  const rows = await db
    .select({ outlookEventId: bookings.outlookEventId })
    .from(bookings)
    .where(and(eq(bookings.tenantId, tid), isNotNull(bookings.outlookEventId)));
  // Zugang widerrufen oder abgelaufen: die Termine sind nicht mehr erreichbar. Sonst hinge Trennen und Löschen für immer.
  const token = await tokenFromRefresh(refresh).catch((e: unknown) => {
    if (e instanceof Error && e.message === "invalid_grant") return "";
    throw e;
  });
  if (!token) return;
  const ids = rows.map((row) => row.outlookEventId).filter((id): id is string => Boolean(id));
  const deadline = Date.now() + 20_000;
  for (let i = 0; i < ids.length; i += 8) {
    if (Date.now() >= deadline) throw new Error("outlook events remain");
    const results = await Promise.all(ids.slice(i, i + 8).map((id) =>
      graph(token, `/me/events/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null),
    ));
    const bad = results.find((res) => !res || (res.status !== 204 && res.status !== 404 && res.status !== 410));
    if (bad !== undefined || results.some((res) => !res)) {
      throw new Error(`outlook events remain (${bad ? bad.status : "keine Antwort"})`);
    }
  }
}

export async function syncOutlookIds(ids: string[]) {
  if (!outlookConfigured() || !ids.length) return 0;
  const deadline = Date.now() + 20_000;
  let n = 0;
  for (const id of ids) {
    if (Date.now() >= deadline) break;
    await syncOutlookBooking(id);
    n++;
  }
  return n;
}

async function backlog(tid: string, limit: number) {
  const { db } = await database();
  await db.update(bookings).set({ outlookEventId: null, outlookDirty: true }).where(and(eq(bookings.tenantId, tid), eq(bookings.status, "confirmed")));
  await drainOutlook(tid, limit);
}

// best: Beim endgültigen Löschen eines Betriebs darf ein Outlook, das die Einträge nicht herausgibt, das Löschen nicht blockieren.
// Dann bleibt der Rest im Kalender des Salons stehen und der Rückgabewert ist false.
export async function disconnectOutlook(tid: string, best = false) {
  const row = await linkOf(tid);
  fresh.delete(tid);
  let clean = true;
  if (row?.refreshToken && outlookConfigured()) {
    try {
      await forgetEvents(tid, row.refreshToken);
    } catch (e) {
      if (!best) throw e;
      clean = false;
      console.error("outlook purge", tid, e instanceof Error ? e.message : e);
    }
  }
  const { db } = await database();
  if (row) await db.update(bookings).set({ outlookEventId: null, outlookDirty: false }).where(eq(bookings.tenantId, tid));
  await db.delete(outlookLinks).where(eq(outlookLinks.tenantId, tid));
  return clean;
}

const pulled = new Map<string, number>();
const flying = new Map<string, Promise<OutlookPull>>();

type OutlookPull = {
  cancelled: string[];
  moved: { id: string; startsAt: Date; endsAt: Date }[];
  changed: boolean;
};

function emptyPull(): OutlookPull {
  return { cancelled: [], moved: [], changed: false };
}

function overlap(e: unknown) {
  return typeof e === "object" && e !== null && "code" in e && (e as { code: string }).code === "23P01";
}

async function listChanges(token: string, calendarId: string, delta: string) {
  const items: OEvent[] = [];
  const start = new Date(Date.now() - 24 * 3600_000).toISOString();
  const far = new Date();
  far.setMonth(far.getMonth() + 6);
  const q = new URLSearchParams({ startDateTime: start, endDateTime: far.toISOString() });
  let url = delta || `/me/calendars/${encodeURIComponent(calendarId)}/calendarView/delta?${q}`;
  let sync = delta;
  for (let n = 0; n < 4; n++) {
    const res = await graph(token, url);
    if ((res.status === 410 || res.status === 400) && delta) return { reset: true, items: [], sync: "" };
    if (!res.ok) throw new Error("list");
    const data = (await res.json()) as { value?: OEvent[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
    items.push(...(data.value ?? []));
    if (data["@odata.deltaLink"]) sync = data["@odata.deltaLink"];
    if (!data["@odata.nextLink"]) return { reset: false, items, sync };
    url = data["@odata.nextLink"];
  }
  // ponytail: 4 pages per open. The delta link stays until a later open finishes the list.
  return { reset: false, items, sync: delta };
}

export function pullOutlook(tid: string) {
  const run = flying.get(tid);
  if (run) return run.then((hit) => ({ cancelled: [] as string[], moved: [] as OutlookPull["moved"], changed: hit.changed }));
  const p = pullOnce(tid).finally(() => {
    if (flying.get(tid) === p) flying.delete(tid);
  });
  flying.set(tid, p);
  return p;
}

async function pullOnce(tid: string) {
  if (!outlookConfigured()) return emptyPull();
  const last = pulled.get(tid) ?? 0;
  if (Date.now() - last < 20_000) return emptyPull();
  const mail = emptyPull();
  try {
    const link = await linkOf(tid);
    if (!link?.calendarId) return emptyPull();
    await drainOutlook(tid, 1);
    const access = await accessToken(tid, openToken(link.refreshToken, cfg().secret));
    let listed = await listChanges(access, link.calendarId, link.syncToken);
    if (listed.reset) listed = await listChanges(access, link.calendarId, "");
    const { db } = await database();
    const known = await db.select().from(bookings).where(eq(bookings.tenantId, tid));
    const byEvent = new Map(known.filter((row) => row.outlookEventId).map((row) => [row.outlookEventId as string, row]));
    const who = await db.select({ id: staff.id, name: staff.name }).from(staff).where(eq(staff.tenantId, tid));
    const svcs = await db.select({ id: services.id, name: services.name }).from(services).where(eq(services.tenantId, tid));
    for (const raw of listed.items) {
      const ev = readOutlookEvent(raw);
      if (!ev) continue;
      const cur = byEvent.get(ev.id);
      if (ev.gone) {
        if (cur && cur.status !== "cancelled") {
          await db.update(bookings).set({ status: "cancelled", outlookDirty: false }).where(eq(bookings.id, cur.id));
          mail.cancelled.push(cur.id);
          mail.changed = true;
        }
        continue;
      }
      if (cur) {
        if (cur.status !== "confirmed") continue;
        const sameTime = Math.abs(cur.startsAt.getTime() - ev.start.getTime()) < 1000 && Math.abs(cur.endsAt.getTime() - ev.end.getTime()) < 1000;
        if (sameTime && cur.guestName === ev.guestName) continue;
        try {
          await db.update(bookings).set({ startsAt: ev.start, endsAt: ev.end, guestName: ev.guestName }).where(eq(bookings.id, cur.id));
          mail.changed = true;
          if (!sameTime) mail.moved.push({ id: cur.id, startsAt: cur.startsAt, endsAt: cur.endsAt });
        } catch (e) {
          if (!overlap(e)) throw e;
          await db.update(bookings).set({ outlookDirty: true }).where(eq(bookings.id, cur.id));
        }
        continue;
      }
      const staffId = ev.staffName ? who.find((row) => row.name.toLowerCase() === ev.staffName.toLowerCase())?.id ?? null : null;
      const serviceId = ev.serviceName ? svcs.find((row) => row.name.toLowerCase() === ev.serviceName.toLowerCase())?.id ?? null : null;
      try {
        await db.insert(bookings).values({
          tenantId: tid,
          staffId,
          serviceId,
          startsAt: ev.start,
          endsAt: ev.end,
          guestName: ev.guestName,
          status: "confirmed",
          outlookEventId: ev.id,
          outlookDirty: false,
        });
        mail.changed = true;
      } catch (e) {
        if (!overlap(e)) throw e;
      }
    }
    if (listed.sync !== link.syncToken) {
      await db.update(outlookLinks).set({ syncToken: listed.sync }).where(eq(outlookLinks.tenantId, tid));
    }
    pulled.set(tid, Date.now());
    return mail;
  } catch (e) {
    console.error("outlook pull", e instanceof Error ? e.message : e);
    pulled.set(tid, Date.now());
    return mail;
  }
}

export async function drainOutlook(tid: string, limit: number) {
  const { db } = await database();
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.tenantId, tid), eq(bookings.outlookDirty, true)))
    .limit(limit);
  for (const row of rows) await syncOutlookBooking(row.id);
}

export async function syncOutlookBooking(id: string) {
  try {
    if (!outlookConfigured()) return;
    const { db } = await database();
    const [row] = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
    if (!row) return;
    const link = await linkOf(row.tenantId);
    if (!link?.calendarId) return;
    const token = await accessToken(row.tenantId, openToken(link.refreshToken, cfg().secret));
    const gone = row.status === "cancelled" || row.status === "noshow";
    if (gone) {
      if (row.outlookEventId) {
        const res = await graph(token, `/me/events/${encodeURIComponent(row.outlookEventId)}`, { method: "DELETE" });
        if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error("delete");
      }
      await db.update(bookings).set({ outlookEventId: null, outlookDirty: false }).where(eq(bookings.id, row.id));
      return;
    }
    if (row.status !== "confirmed") {
      await db.update(bookings).set({ outlookDirty: false }).where(eq(bookings.id, row.id));
      return;
    }
    const [svc] = row.serviceId
      ? await db.select({ name: services.name }).from(services).where(eq(services.id, row.serviceId)).limit(1)
      : [];
    const [who] = row.staffId
      ? await db.select({ name: staff.name }).from(staff).where(eq(staff.id, row.staffId)).limit(1)
      : [];
    const body = JSON.stringify(graphEvent({
      guestName: row.guestName,
      guestEmail: row.guestEmail,
      guestPhone: row.guestPhone,
      note: row.note,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      serviceName: svc?.name ?? "Termin",
      staffName: who?.name ?? "",
    }));
    let eventId = row.outlookEventId;
    if (eventId) {
      const res = await graph(token, `/me/events/${encodeURIComponent(eventId)}`, { method: "PATCH", body });
      if (res.status === 404) eventId = null;
      else if (!res.ok) throw new Error("patch");
    }
    if (!eventId) {
      const res = await graph(token, `/me/calendars/${encodeURIComponent(link.calendarId)}/events`, { method: "POST", body });
      const made = (await res.json().catch(() => ({}))) as { id?: string };
      if (!res.ok || !made.id) throw new Error("insert");
      eventId = made.id;
    }
    await db.update(bookings).set({ outlookEventId: eventId, outlookDirty: false }).where(eq(bookings.id, row.id));
  } catch (e) {
    console.error("outlook", e instanceof Error ? e.message : e);
    const { db } = await database();
    await db.update(bookings).set({ outlookDirty: true }).where(eq(bookings.id, id)).catch(() => {});
  }
}
