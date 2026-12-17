import { boolean, integer, jsonb, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  active: boolean("active").notNull().default(true),
  showRevenue: boolean("show_revenue").notNull().default(true),
  // Gesetzt = inaktiv: alles zu, nach PURGE_DAYS endgültig gelöscht.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  minNoticeMin: integer("min_notice_min").notNull().default(120),
  logoUrl: text("logo_url"),
  priceListUrl: text("price_list_url"),
  address: text("address").notNull().default(""),
  contactFirst: text("contact_first").notNull().default(""),
  contactLast: text("contact_last").notNull().default(""),
  street: text("street").notNull().default(""),
  houseNo: text("house_no").notNull().default(""),
  zip: text("zip").notNull().default(""),
  city: text("city").notNull().default(""),
  phone: text("phone").notNull().default(""),
  contactEmail: text("contact_email").notNull().default(""),
  website: text("website").notNull().default(""),
  brand: text("brand").notNull().default(""),
  privacyMode: text("privacy_mode").notNull().default(""),
  privacyText: text("privacy_text").notNull().default(""),
  privacyChosenAt: timestamp("privacy_chosen_at", { withTimezone: true }),
  mailSign: text("mail_sign").notNull().default(""),
  // Mail an den Salon, wenn ein Gast online bucht, storniert oder verschiebt. An, bis der Salon es ausschaltet.
  notifySalon: boolean("notify_salon").notNull().default(true),
  mailImageUrl: text("mail_image_url"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const googleLinks = pgTable("google_links", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  refreshToken: text("refresh_token").notNull(),
  email: text("email").notNull().default(""),
  calendarId: text("calendar_id").notNull().default(""),
  calendarName: text("calendar_name").notNull().default(""),
  syncToken: text("sync_token").notNull().default(""),
});

export const outlookLinks = pgTable("outlook_links", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  refreshToken: text("refresh_token").notNull(),
  email: text("email").notNull().default(""),
  calendarId: text("calendar_id").notNull().default(""),
  calendarName: text("calendar_name").notNull().default(""),
  syncToken: text("sync_token").notNull().default(""),
  consent: text("consent").notNull().default(""),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable("memberships", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tenantId: uuid("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
});

export const staff = pgTable("staff", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  sort: integer("sort").notNull().default(0),
  photoUrl: text("photo_url"),
  color: text("color"),
});

export const serviceCategories = pgTable("service_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const services = pgTable("services", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  categoryId: uuid("category_id").references(() => serviceCategories.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  durationMin: integer("duration_min").notNull(),
  bufferMin: integer("buffer_min").notNull().default(0),
  applyMin: integer("apply_min").notNull().default(0),
  processMin: integer("process_min").notNull().default(0),
  priceCents: integer("price_cents"),
  priceMaxCents: integer("price_max_cents"),
  priceFrom: boolean("price_from").notNull().default(false),
  info: text("info").notNull().default(""),
  active: boolean("active").notNull().default(true),
  // Reihenfolge im Buchungsfenster, innerhalb der Kategorie.
  sort: integer("sort").notNull().default(0),
});

export const serviceCross = pgTable(
  "service_cross",
  {
    serviceId: uuid("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    otherId: uuid("other_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.otherId] })],
);

export const serviceStaff = pgTable(
  "service_staff",
  {
    serviceId: uuid("service_id").notNull().references(() => services.id, { onDelete: "cascade" }),
    staffId: uuid("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.staffId] })],
);

export const staffHours = pgTable("staff_hours", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  staffId: uuid("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  weekday: integer("weekday").notNull(),
  startHm: text("start_hm").notNull(),
  endHm: text("end_hm").notNull(),
});

export const openingHours = pgTable("opening_hours", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  weekday: integer("weekday").notNull(),
  startHm: text("start_hm").notNull(),
  endHm: text("end_hm").notNull(),
});

export const timeOff = pgTable("time_off", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  staffId: uuid("staff_id").notNull().references(() => staff.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  reason: text("reason").notNull().default(""),
});

export const bookings = pgTable("bookings", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  staffId: uuid("staff_id").references(() => staff.id),
  serviceId: uuid("service_id").references(() => services.id, { onDelete: "set null" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  applyMin: integer("apply_min").notNull().default(0),
  processMin: integer("process_min").notNull().default(0),
  guestName: text("guest_name").notNull(),
  guestEmail: text("guest_email").notNull().default(""),
  guestPhone: text("guest_phone").notNull().default(""),
  note: text("note").notNull().default(""),
  status: text("status").notNull().default("confirmed"),
  pinHash: text("pin_hash").notNull().default(""),
  pinExpiresAt: timestamp("pin_expires_at", { withTimezone: true }),
  cancelToken: text("cancel_token").notNull().default(""),
  googleEventId: text("google_event_id"),
  googleDirty: boolean("google_dirty").notNull().default(false),
  outlookEventId: text("outlook_event_id"),
  outlookDirty: boolean("outlook_dirty").notNull().default(false),
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  token: text("token").primaryKey(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const setupLinks = pgTable("setup_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  progress: jsonb("progress").$type<{ chapter?: number }>().notNull().default({}),
  created: jsonb("created").$type<{ staff: string[]; services: string[]; categories: string[] }>().notNull().default({ staff: [], services: [], categories: [] }),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  // Der Link selbst, damit der Admin ihn jederzeit wieder sehen kann, solange er gilt. Wird bei Widerruf/Abschluss geleert.
  token: text("token"),
});

// Versuchszähler für Login, Buchung, PIN … (Schlüssel gehasht). In der DB, damit das Limit
// auch über mehrere Serverless-Instanzen hinweg gilt.
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  n: integer("n").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});
