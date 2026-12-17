import { useEffect, useState } from "react";
import { tickSaved } from "./motion";

export type ApiErr = Error & { blocked?: boolean; phone?: string; gone?: boolean; state?: string; bookUrl?: string; loginUrl?: string; brand?: string; inactive?: boolean };

export type StornoView = {
  salon: string;
  logoUrl: string | null;
  service: string;
  when: string;
  lines?: { service: string; when: string }[];
  state: "open" | "gone" | "closed";
  website?: string;
  address?: string;
  phone?: string;
  email?: string;
  brand?: string;
};

export type Actor = {
  id: string;
  email: string;
  name: string;
  role: "platform_admin" | "tenant_admin";
  tenantId: string | null;
  tenantName: string | null;
};

const mem = new Map<string, unknown>();
const wait = new Map<string, Promise<unknown>>();
const gen = new Map<string, number>();
const subs = new Set<() => void>();
const ACTOR_KEY = "flh-actor";

function bump() {
  for (const fn of subs) fn();
}

function persistActor(actor: Actor | null) {
  mem.set("/api/me", { actor });
  try {
    sessionStorage.setItem(ACTOR_KEY, JSON.stringify(actor));
  } catch {
    /* private mode */
  }
}

export function rememberedActor(): Actor | null {
  const hit = peek<{ actor: Actor | null }>("/api/me");
  if (hit) return hit.actor;
  try {
    const raw = sessionStorage.getItem(ACTOR_KEY);
    if (raw == null) return null;
    return JSON.parse(raw) as Actor | null;
  } catch {
    return null;
  }
}

export function peek<T>(path: string): T | null {
  return (mem.get(path) as T) ?? null;
}

function inflight<T>(path: string): Promise<T> {
  if (mem.has(path)) return Promise.resolve(mem.get(path) as T);
  const w = wait.get(path);
  if (w) return w as Promise<T>;
  const n = gen.get(path) ?? 0;
  const early = path === "/api/me" ? (window as unknown as { __FLH_ME?: Promise<T> }).__FLH_ME : undefined;
  const p = (early ? early.catch(() => req<T>(path)) : req<T>(path)).then(
    (d) => {
      if ((gen.get(path) ?? 0) !== n) return d;
      mem.set(path, d);
      wait.delete(path);
      if (path === "/api/me") persistActor((d as { actor: Actor | null }).actor);
      return d;
    },
    (e) => {
      if ((gen.get(path) ?? 0) === n) wait.delete(path);
      throw e;
    },
  );
  if (early) (window as unknown as { __FLH_ME?: Promise<T> }).__FLH_ME = undefined;
  wait.set(path, p);
  return p;
}

// True while an /api/app request (first load or the refresh after a save) is still running.
export function busy() {
  for (const k of wait.keys()) if (k.startsWith("/api/app")) return true;
  return false;
}

function refresh(path: string) {
  const n = (gen.get(path) ?? 0) + 1;
  gen.set(path, n);
  const p = req(path).then(
    (d) => {
      if ((gen.get(path) ?? 0) !== n) return d;
      mem.set(path, d);
      wait.delete(path);
      bump();
      return d;
    },
    () => {
      if ((gen.get(path) ?? 0) === n) wait.delete(path);
    },
  );
  wait.set(path, p);
}

export function useFresh(path: string | null) {
  useEffect(() => {
    if (!path) return;
    const kick = () => {
      if (document.visibilityState !== "visible") return;
      refresh(path);
    };
    const timer = window.setInterval(kick, 45_000);
    document.addEventListener("visibilitychange", kick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", kick);
    };
  }, [path]);
}

export function useApi<T>(path: string | null) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((n) => n + 1);
    subs.add(fn);
    return () => {
      subs.delete(fn);
    };
  }, []);
  useEffect(() => {
    if (!path || mem.has(path)) return;
    let on = true;
    inflight<T>(path).then(
      () => {
        if (on) setTick((n) => n + 1);
      },
      () => {},
    );
    return () => {
      on = false;
    };
  }, [path, tick]);
  return path ? peek<T>(path) : null;
}

function bust(prefix: string) {
  // ponytail: drop responses that started before this bust. A still-running prefetch must not repaint the old week.
  const keys = new Set([...mem.keys(), ...wait.keys()].filter((k) => k.startsWith(prefix)));
  for (const k of keys) refresh(k);
}

function dayKey(iso: string, tz: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function shiftDay(date: string, days: number) {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + days);
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return z.toISOString().slice(0, 10);
}

function placeBooking(row: Booking) {
  const list = mem.get("/api/app/bookings") as { bookings: Booking[] } | undefined;
  if (list) {
    const has = list.bookings.some((b) => b.id === row.id);
    mem.set("/api/app/bookings", {
      bookings: has ? list.bookings.map((b) => (b.id === row.id ? { ...b, ...row } : b)) : [row, ...list.bookings],
    });
  }
  for (const [k, v] of mem) {
    if (!k.startsWith("/api/app/week?")) continue;
    const week = v as WeekPayload;
    const end = shiftDay(week.from, 6);
    const day = dayKey(row.startsAt, week.timezone);
    const bookings = week.bookings.filter((b) => b.id !== row.id);
    if (day >= week.from && day <= end) bookings.push(row);
    mem.set(k, { ...week, bookings });
  }
  bump();
}

// Lesende Anfragen warten höchstens 9 s und versuchen es bei Ausfall zweimal neu. Auf Serverless kann die erste
// Anfrage an eine frische Instanz hängen oder mit 502/503/504 enden; eine neue landet meist schon auf einer warmen.
// Schreibende Anfragen werden nie automatisch wiederholt.
const READ_TIMEOUT_MS = 9_000;
const READ_RETRIES = 2;

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const read = (init?.method ?? "GET").toUpperCase() === "GET" && !init?.signal;
  for (let attempt = 0; ; attempt++) {
    const ctl = read ? new AbortController() : null;
    const timer = ctl ? window.setTimeout(() => ctl.abort(), READ_TIMEOUT_MS) : 0;
    const again = read && attempt < READ_RETRIES;
    let res: Response;
    try {
      res = await fetch(path, {
        credentials: "include",
        ...init,
        cache: "no-store",
        signal: ctl?.signal ?? init?.signal,
        headers: init?.body instanceof FormData ? init.headers : { "content-type": "application/json", ...(init?.headers ?? {}) },
      });
    } catch (e) {
      window.clearTimeout(timer);
      if (again) {
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
        continue;
      }
      if (e instanceof DOMException && e.name === "AbortError") throw new Error("Der Server antwortet gerade nicht. Bitte erneut versuchen.");
      throw new Error("Keine Verbindung zum Server. Bitte erneut versuchen.");
    }
    window.clearTimeout(timer);
    if (again && (res.status === 502 || res.status === 503 || res.status === 504)) {
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const body = data as { error?: string; blocked?: boolean; phone?: string; inactive?: boolean };
      const err = new Error(body.error || res.statusText) as ApiErr;
      if (body.inactive) err.inactive = true;
      if (body.blocked) {
        err.blocked = true;
        err.phone = body.phone ?? "";
      }
      throw err;
    }
    return data as T;
  }
}

async function mutate<T>(path: string, init: RequestInit, prefix = "/api/app"): Promise<T> {
  const r = await req<T>(path, init);
  bust(prefix);
  tickSaved();
  return r;
}

export type SetupInfo = {
  tenant: { name: string; slug: string; logoUrl: string | null; brand: string; address: string; phone: string; contactEmail: string; website: string; contactFirst?: string; contactLast?: string; street?: string; houseNo?: string; zip?: string; city?: string };
  adminName: string;
  hours: { weekday: number; startHm: string; endHm: string }[];
  progress: Partial<SetupProgress>;
  created: { staff: string[]; services: string[]; categories: string[] };
  bookUrl: string;
};

export function setupApi(token: string) {
  async function call<T>(path: string, method = "GET", body?: unknown): Promise<T> {
    const res = await fetch(path, {
      method,
      credentials: "omit",
      cache: "no-store",
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
      headers: body instanceof FormData ? { "x-setup-token": token } : { "content-type": "application/json", "x-setup-token": token },
    });
    const data = await res.json().catch(() => ({})) as { error?: string; state?: string; bookUrl?: string; loginUrl?: string; brand?: string };
    if (!res.ok) {
      const err = new Error(data.error || res.statusText) as ApiErr;
      if (res.status === 410) err.gone = true;
      err.state = data.state;
      err.bookUrl = data.bookUrl;
      err.loginUrl = data.loginUrl;
      err.brand = data.brand;
      throw err;
    }
    return data as T;
  }
  return {
    info: () => call<SetupInfo>(`/api/public/setup/${encodeURIComponent(token)}`),
    progress: (p: SetupProgress) => call<void>(`/api/public/setup/${encodeURIComponent(token)}/progress`, "PUT", { progress: p }),
    finish: () => call<{ loginUrl: string; bookUrl: string }>(`/api/public/setup/${encodeURIComponent(token)}/finish`, "POST", {}),
    app: <T,>(method: string, path: string, body?: unknown) => call<T>(`/api/app${path}`, method, body),
  };
}

export const api = {
  me: () => inflight<{ actor: Actor | null }>("/api/me"),
  login: async (email: string, password: string) => {
    const r = await req<{ actor: Actor }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
    mem.set("/api/me", { actor: r.actor });
    persistActor(r.actor);
    return r;
  },
  recover: (email: string) => req("/api/auth/recover", { method: "POST", body: JSON.stringify({ email }) }),
  resetContext: (accessToken: string) =>
    req<{ name: string; company: string }>("/api/auth/reset-context", { method: "POST", body: JSON.stringify({ accessToken }) }),
  resetPassword: (accessToken: string, password: string) =>
    req("/api/auth/reset", { method: "POST", body: JSON.stringify({ accessToken, password }) }),
  logout: async () => {
    await req("/api/auth/logout", { method: "POST" });
    for (const k of new Set([...mem.keys(), ...wait.keys()])) gen.set(k, (gen.get(k) ?? 0) + 1);
    mem.clear();
    wait.clear();
    try {
      sessionStorage.removeItem(ACTOR_KEY);
      sessionStorage.removeItem("flh-recovery");
    } catch {
      /* */
    }
    bump();
  },
  tenants: () => inflight<{ tenants: TenantRow[] }>("/api/admin/tenants"),
  tenant: (id: string) =>
    inflight<{ tenant: TenantRow; admins: { id: string; email: string; name: string }[]; bookUrl: string; iframe: string; setup: SetupStatus | null }>(
      `/api/admin/tenants/${id}`,
    ),
  // Nach Löschen/Reaktivieren: nicht den alten Stand aus dem Zwischenspeicher zeigen.
  tenantAgain: (id: string) => {
    mem.delete(`/api/admin/tenants/${id}`);
    return api.tenant(id);
  },
  adminSetupLink: (id: string) =>
    mutate<{ url: string; expiresAt: string }>(`/api/admin/tenants/${id}/setup-link`, { method: "POST", body: "{}" }, "/api/admin"),
  adminRevokeSetup: (id: string) =>
    mutate<{ ok: true }>(`/api/admin/tenants/${id}/setup-link`, { method: "DELETE" }, "/api/admin"),
  createTenant: (body: object) => mutate("/api/admin/tenants", { method: "POST", body: JSON.stringify(body) }, "/api/admin"),
  patchTenant: (id: string, body: object) =>
    mutate(`/api/admin/tenants/${id}`, { method: "PATCH", body: JSON.stringify(body) }, "/api/admin"),
  bootstrap: () => inflight<Bootstrap>("/api/app/bootstrap"),
  week: (from: string) => inflight<WeekPayload>(`/api/app/week?from=${from}`),
  addStaff: (name: string, color: string) => mutate("/api/app/staff", { method: "POST", body: JSON.stringify({ name, color }) }),
  patchStaff: (id: string, body: object) => mutate(`/api/app/staff/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  delStaff: (id: string) => mutate(`/api/app/staff/${id}`, { method: "DELETE" }),
  putStaffPhoto: (id: string, body: FormData) => mutate<{ photoUrl: string }>(`/api/app/staff/${id}/photo`, { method: "POST", body }),
  delStaffPhoto: (id: string) => mutate(`/api/app/staff/${id}/photo`, { method: "DELETE" }),
  addService: (body: object) => mutate("/api/app/services", { method: "POST", body: JSON.stringify(body) }),
  reorderServices: (ids: string[]) => mutate("/api/app/services/order", { method: "PUT", body: JSON.stringify({ ids }) }),
  patchService: (id: string, body: object) => mutate(`/api/app/services/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  delService: (id: string) => mutate(`/api/app/services/${id}`, { method: "DELETE" }),
  addCategory: (name: string) => mutate("/api/app/categories", { method: "POST", body: JSON.stringify({ name }) }),
  patchCategory: (id: string, body: object) => mutate(`/api/app/categories/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  delCategory: (id: string) => mutate(`/api/app/categories/${id}`, { method: "DELETE" }),
  putHours: (hours: object[]) => mutate("/api/app/hours", { method: "PUT", body: JSON.stringify({ hours }) }),
  putStaffHours: (id: string, hours: { weekday: number; startHm: string; endHm: string }[]) =>
    mutate(`/api/app/staff/${id}/hours`, { method: "PUT", body: JSON.stringify({ hours }) }),
  putLogo: (body: FormData) => mutate("/api/app/logo", { method: "POST", body }),
  putPriceList: (body: FormData) => mutate("/api/app/price-list", { method: "POST", body }),
  delPriceList: () => mutate("/api/app/price-list", { method: "DELETE" }),
  delLogo: () => mutate("/api/app/logo", { method: "DELETE" }),
  putNotify: (on: boolean) => mutate("/api/app/notify", { method: "PUT", body: JSON.stringify({ on }) }),
  putMailSign: (sign: string) => mutate("/api/app/mail-sign", { method: "PUT", body: JSON.stringify({ sign }) }),
  putContact: (body: { address: string; phone: string; email: string; website: string; firstName?: string; lastName?: string; street?: string; houseNo?: string; zip?: string; city?: string }) =>
    mutate("/api/app/contact", { method: "PUT", body: JSON.stringify(body) }),
  putBrand: (brand: string) => mutate("/api/app/brand", { method: "PUT", body: JSON.stringify({ brand }) }),
  putPrivacy: async (mode: "template" | "custom", text = "") => {
    const slug = peek<Bootstrap>("/api/app/bootstrap")?.tenant.slug;
    const saved = await mutate<{ privacyMode: string; privacyText: string }>("/api/app/privacy", { method: "PUT", body: JSON.stringify({ mode, text }) });
    if (slug) mem.delete(`/api/public/${slug}`);
    return saved;
  },
  google: () => req<GoogleLink>("/api/app/google"),
  googleCalendars: () => req<{ calendars: { id: string; summary: string }[] }>("/api/app/google/calendars"),
  putGoogleCalendar: (calendarId: string) =>
    req<GoogleLink>("/api/app/google/calendar", { method: "POST", body: JSON.stringify({ calendarId }) }),
  dropGoogle: () => req<GoogleLink>("/api/app/google", { method: "DELETE" }),
  outlook: () => req<GoogleLink>("/api/app/outlook"),
  outlookCalendars: () => req<{ calendars: { id: string; summary: string }[] }>("/api/app/outlook/calendars"),
  putOutlookCalendar: (calendarId: string) =>
    req<GoogleLink>("/api/app/outlook/calendar", { method: "POST", body: JSON.stringify({ calendarId }) }),
  dropOutlook: () => req<GoogleLink>("/api/app/outlook", { method: "DELETE" }),
  putMailImage: (body: FormData) => mutate("/api/app/mail-image", { method: "POST", body }),
  delMailImage: () => mutate("/api/app/mail-image", { method: "DELETE" }),
  timeOff: () => inflight<{ timeOff: TimeOff[] }>("/api/app/time-off"),
  previewTimeOff: (body: object) => req<{ bookings: { id: string; serviceId: string | null; startsAt: string; endsAt: string; guestName: string; guestEmail: string; guestPhone: string; note: string }[] }>("/api/app/time-off", { method: "POST", body: JSON.stringify({ ...body, preview: true }) }),
  addTimeOff: (body: object) => mutate("/api/app/time-off", { method: "POST", body: JSON.stringify(body) }),
  eraseGuest: (id: string) => mutate<{ erased: number }>(`/api/app/bookings/${id}/erase`, { method: "POST", body: "{}" }),
  exportGuest: async (id: string) => {
    const data = await req<unknown>(`/api/app/bookings/${id}/export`);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "auskunft.json";
    a.click();
    URL.revokeObjectURL(url);
  },
  deactivateTenant: (id: string) => mutate(`/api/admin/tenants/${id}/deactivate`, { method: "POST" }, "/api/admin"),
  reactivateTenant: (id: string) => mutate(`/api/admin/tenants/${id}/reactivate`, { method: "POST" }, "/api/admin"),
  deleteTenant: (id: string, confirm: string) =>
    mutate<{ ok: boolean; logins: number; left?: string[] }>(`/api/admin/tenants/${id}`, { method: "DELETE", body: JSON.stringify({ confirm }) }, "/api/admin"),
  delTimeOff: (id: string) => mutate(`/api/app/time-off/${id}`, { method: "DELETE" }),
  bookings: () => inflight<{ bookings: Booking[] }>("/api/app/bookings"),
  addBooking: async (body: object) => {
    const r = await mutate<{ booking: Booking }>("/api/app/bookings", { method: "POST", body: JSON.stringify(body) });
    placeBooking(r.booking);
    return r;
  },
  patchBooking: async (id: string, body: object) => {
    const r = await mutate<{ booking: Booking }>(`/api/app/bookings/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    placeBooking(r.booking);
    return r;
  },
  cancelBooking: (id: string) => mutate(`/api/app/bookings/${id}/cancel`, { method: "POST" }),
  noshowBooking: async (id: string, missed: boolean) => {
    const r = await mutate<{ booking: Booking }>(`/api/app/bookings/${id}/noshow`, { method: "POST", body: JSON.stringify({ missed }) });
    placeBooking(r.booking);
    return r;
  },
  sync: () => bust("/api/app"),
  pub: (slug: string) => inflight<Pub>(`/api/public/${slug}`),
  slots: (slug: string, serviceId: string, staffId?: string, extraIds?: string[]) =>
    inflight<{ slots: { start: string; end: string; staffId: string }[] }>(
      `/api/public/${slug}/slots?serviceId=${serviceId}${staffId ? `&staffId=${staffId}` : ""}${extraIds?.length ? `&extra=${extraIds.join(",")}` : ""}`,
    ),
  book: (slug: string, body: object) => req(`/api/public/${slug}/book`, { method: "POST", body: JSON.stringify(body) }),
  storno: (slug: string, token: string) =>
    req<StornoView>(`/api/public/${slug}/storno/${encodeURIComponent(token)}`),
  dropStorno: (slug: string, token: string) =>
    req<StornoView>(`/api/public/${slug}/storno/${encodeURIComponent(token)}`, { method: "POST" }),
  stornoSlots: (slug: string, token: string) =>
    req<{ slots: { start: string; end: string; staffId: string }[] }>(`/api/public/${slug}/storno/${encodeURIComponent(token)}/slots`),
  moveStorno: (slug: string, token: string, start: string) =>
    req<StornoView>(`/api/public/${slug}/storno/${encodeURIComponent(token)}/move`, { method: "POST", body: JSON.stringify({ start }) }),
  confirm: (slug: string, id: string, pin: string) =>
    req<{ booking: { id: string; startsAt: string } }>(`/api/public/${slug}/bookings/${id}/confirm`, {
      method: "POST",
      body: JSON.stringify({ pin }),
    }),
  prefetch(to: string) {
    const warm = (path: string) => {
      void inflight(path).catch(() => {});
    };
    if (to === "/app") {
      warm("/api/app/bootstrap");
      const d = new Date();
      const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
      const cur = z.toISOString().slice(0, 10);
      const mon = new Date(cur + "T12:00:00");
      mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
      for (const delta of [-7, 0, 7]) {
        const x = new Date(mon);
        x.setDate(mon.getDate() + delta);
        const y = new Date(x.getTime() - x.getTimezoneOffset() * 60000);
        warm(`/api/app/week?from=${y.toISOString().slice(0, 10)}`);
      }
    } else if (to === "/app/dashboard") {
      warm("/api/app/dashboard");
    } else if (to === "/app/termine") {
      warm("/api/app/bootstrap");
      warm("/api/app/bookings");
    } else if (to === "/app/mitarbeiter") {
      warm("/api/app/bootstrap");
      warm("/api/app/bookings");
      warm("/api/app/time-off");
    } else if (to === "/app/abwesenheit" || to === "/app/sperren") {
      warm("/api/app/bootstrap");
      warm("/api/app/time-off");
    } else if (to.startsWith("/app")) warm("/api/app/bootstrap");
    else if (to === "/admin/dashboard") warm("/api/admin/dashboard");
    else if (to === "/admin") warm("/api/admin/tenants");
  },
};

export type SetupProgress = {
  chapter: 1 | 2 | 3 | 4 | 5;
  node: string;
  answers: Record<string, unknown>;
  done: number[];
};

export type SetupStatus = {
  state: "open" | "finished" | "expired" | "revoked";
  url?: string;
  chapter: number | null;
  expiresAt: string;
  finishedAt: string | null;
};

export type TenantRow = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  showRevenue?: boolean;
  deletedAt?: string | null;
  purgeAt?: string | null;
  address?: string;
  phone?: string;
  contactEmail?: string;
  website?: string;
  contactFirst?: string;
  contactLast?: string;
  street?: string;
  houseNo?: string;
  zip?: string;
  city?: string;
  bookUrl?: string;
  iframe?: string;
};

export type Staff = { id: string; name: string; active: boolean; photoUrl?: string | null; color?: string | null };
export type StaffShift = { staffId: string; weekday: number; startHm: string; endHm: string };
export type ServiceCategory = { id: string; name: string };
export type Service = { id: string; name: string; durationMin: number; bufferMin: number; applyMin?: number; processMin?: number; active: boolean; staffIds: string[]; crossIds?: string[]; categoryId?: string | null; priceCents?: number | null; priceMaxCents?: number | null; priceFrom?: boolean; info?: string };
export type Booking = {
  id: string;
  staffId: string | null;
  serviceId: string;
  startsAt: string;
  endsAt: string;
  applyMin?: number;
  processMin?: number;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  note: string;
  status: string;
};
export type TimeOff = { id: string; staffId: string; startsAt: string; endsAt: string; reason: string };
export type GoogleLink = { configured: boolean; email: string; calendarId: string; calendarName: string; consent?: string };
export type Bootstrap = {
  tenant: { id: string; name: string; slug?: string; timezone: string; logoUrl?: string | null; priceListUrl?: string | null; notifySalon?: boolean; mailSign?: string | null; mailImageUrl?: string | null; address?: string; phone?: string; contactEmail?: string; website?: string; brand?: string; privacyMode?: string; privacyText?: string; contactFirst?: string; contactLast?: string; street?: string; houseNo?: string; zip?: string; city?: string };
  staff: Staff[];
  staffHours: StaffShift[];
  categories: ServiceCategory[];
  services: Service[];
  hours: { weekday: number; startHm: string; endHm: string }[];
};
export type AdminFleet = {
  monthLabel: string;
  year: number;
  tenants: number;
  active: number;
  locked: number;
  newTenants: number;
  appointments: number;
  appointmentsDelta: number;
  revenueCents: number;
  revenueDeltaCents: number;
  today: number;
  months: { label: string; count: number }[];
  attention: { id: string; name: string; reason: string }[];
  activity: { id: string; name: string; month: number; last: string }[];
};

export type Dashboard = {
  monthLabel: string;
  year: number;
  showRevenue?: boolean;
  today?: number;
  todayLeft?: number;
  revenueCents?: number;
  openCents?: number;
  revenueDeltaCents?: number;
  appointments: number;
  appointmentsDelta: number;
  bookings: number;
  bookingsDelta: number;
  customers: number;
  customersDelta: number;
  months: { label: string; count?: number; revenueCents?: number; openCents?: number }[];
  services: { name: string; count: number }[];
  origins: { label: string; calendar: number; page: number }[];
  weekdays: { label: string; count: number }[];
};
export type WeekPayload = {
  from: string;
  timezone: string;
  bookings: Booking[];
  timeOff: TimeOff[];
};
export type Pub = {
  tenant: { name: string; slug: string; timezone: string; logoUrl?: string | null; priceListUrl?: string; phone?: string; brand?: string; address?: string; contactEmail?: string; website?: string; privacyMode?: string; privacyText?: string };
  staff: { id: string; name: string; photoUrl?: string | null }[];
  categories: ServiceCategory[];
  services: { id: string; name: string; durationMin: number; bufferMin?: number; categoryId?: string | null; priceCents?: number | null; priceMaxCents?: number | null; priceFrom?: boolean; info?: string; staffIds: string[]; crossIds?: string[] }[];
};
