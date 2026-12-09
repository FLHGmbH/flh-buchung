import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dbSsl } from "./guard.ts";
import * as schema from "./schema.ts";

function loadEnv() {
  const file = join(dirname(fileURLToPath(import.meta.url)), "../.env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i < 1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}
loadEnv();

const here = dirname(fileURLToPath(import.meta.url));
const url = (process.env.DATABASE_URL ?? "").trim();
const isPg = url.startsWith("postgres");
const onVercel = !!process.env.VERCEL;

type Exec = (q: string) => Promise<unknown>;
let execSql: Exec;
let dbExport: ReturnType<typeof drizzlePg>;
let closeDb: () => Promise<void> = async () => {};

if (onVercel || isPg) {
  if (!isPg) throw new Error("DATABASE_URL muss die Supabase-Postgres-URL sein (Pooler, Port 6543).");
  const pooler = /pooler\.supabase\.com|:6543\b/.test(url);
  const pgSql = postgres(url, {
    max: onVercel ? 1 : 4,
    idle_timeout: 20,
    connect_timeout: 10,
    prepare: !pooler,
    ssl: dbSsl(url),
  });
  execSql = (q) => pgSql.unsafe(q);
  dbExport = drizzlePg(pgSql, { schema });
} else {
  mkdirSync(join(here, "../data/pg"), { recursive: true });
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const lite = await PGlite.create({ dataDir: join(here, "../data/pg") });
  execSql = (q) => lite.exec(q);
  dbExport = drizzlePglite(lite, { schema }) as unknown as ReturnType<typeof drizzlePg>;
  closeDb = () => lite.close();
  console.log("DB: PGlite unter data/pg");
}

export const db = dbExport;
export { closeDb };

function ignoreExists(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  if (!/already exists|duplicate|permission denied|must be owner|not allowed|insufficient/i.test(msg)) throw e;
}

function schemaFile(name: string) {
  for (const p of [join(here, name), join(process.cwd(), "server", name)]) {
    if (existsSync(p)) return p;
  }
  throw new Error(`Schema fehlt: ${name}`);
}

export async function migrate() {
  const file = isPg ? "schema.sql" : "schema.lite.sql";
  const sql = readFileSync(schemaFile(file), "utf8");
  for (const stmt of sql.split(";").map((s) => s.trim()).filter(Boolean)) {
    await execSql(stmt).catch(ignoreExists);
  }
  await execSql(`
    CREATE TABLE IF NOT EXISTS sessions (
      token text PRIMARY KEY,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL
    );
  `).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pin_hash text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS pin_expires_at timestamptz`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS cancel_token text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS google_event_id text`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS google_dirty boolean NOT NULL DEFAULT false`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS reminded_at timestamptz`).catch(ignoreExists);
  await execSql(`CREATE TABLE IF NOT EXISTS rate_limits (key text PRIMARY KEY, n integer NOT NULL, reset_at timestamptz NOT NULL)`).catch(ignoreExists);
  // Nur der Server (Tabellen-Eigentümer) darf zählen; über die Supabase-REST-API bleibt die Tabelle zu.
  await execSql(`ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY`).catch(ignoreExists);
  // Abgelaufene Reservierungen und Abwesenheiten je Mitarbeiter schnell finden.
  await execSql(`CREATE INDEX IF NOT EXISTS bookings_pending_expiry ON bookings (pin_expires_at) WHERE status = 'pending'`).catch(ignoreExists);
  await execSql(`CREATE INDEX IF NOT EXISTS time_off_staff_time ON time_off (staff_id, ends_at)`).catch(ignoreExists);
  await execSql(`CREATE INDEX IF NOT EXISTS bookings_staff_end ON bookings (staff_id, ends_at)`).catch(ignoreExists);
  await execSql(`
    CREATE TABLE IF NOT EXISTS google_links (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      refresh_token text NOT NULL,
      email text NOT NULL DEFAULT '',
      calendar_id text NOT NULL DEFAULT '',
      calendar_name text NOT NULL DEFAULT ''
    )
  `).catch(ignoreExists);
  await execSql(`ALTER TABLE google_links ADD COLUMN IF NOT EXISTS sync_token text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS outlook_event_id text`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS outlook_dirty boolean NOT NULL DEFAULT false`).catch(ignoreExists);
  await execSql(`
    CREATE TABLE IF NOT EXISTS outlook_links (
      tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
      refresh_token text NOT NULL,
      email text NOT NULL DEFAULT '',
      calendar_id text NOT NULL DEFAULT '',
      calendar_name text NOT NULL DEFAULT '',
      sync_token text NOT NULL DEFAULT ''
    )
  `).catch(ignoreExists);
  await execSql(`ALTER TABLE outlook_links ADD COLUMN IF NOT EXISTS consent text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`
    CREATE TABLE IF NOT EXISTS setup_links (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      token_hash text NOT NULL UNIQUE,
      created_by uuid REFERENCES users(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      expires_at timestamptz NOT NULL,
      finished_at timestamptz,
      revoked_at timestamptz,
      progress jsonb NOT NULL DEFAULT '{}',
      created jsonb NOT NULL DEFAULT '{"staff":[],"services":[],"categories":[]}',
      last_seen_at timestamptz
    )
  `).catch(ignoreExists);
  await execSql(`
    CREATE TABLE IF NOT EXISTS service_categories (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
      name text NOT NULL,
      sort integer NOT NULL DEFAULT 0
    )
  `).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS category_id uuid REFERENCES service_categories(id) ON DELETE SET NULL`).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS price_cents integer`).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS price_max_cents integer`).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS price_from boolean NOT NULL DEFAULT false`).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS apply_min integer NOT NULL DEFAULT 0`).catch(ignoreExists);
  await execSql(`ALTER TABLE services ADD COLUMN IF NOT EXISTS process_min integer NOT NULL DEFAULT 0`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS apply_min integer NOT NULL DEFAULT 0`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD COLUMN IF NOT EXISTS process_min integer NOT NULL DEFAULT 0`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS logo_url text`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mail_sign text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS mail_image_url text`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS price_list_url text`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS address text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS contact_first text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS contact_last text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS street text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS house_no text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS zip text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS phone text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS contact_email text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS brand text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS privacy_mode text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS privacy_text text NOT NULL DEFAULT ''`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS privacy_chosen_at timestamptz`).catch(ignoreExists);
  await execSql(`ALTER TABLE tenants ADD COLUMN IF NOT EXISTS show_revenue boolean NOT NULL DEFAULT true`).catch(ignoreExists);
  await execSql(`ALTER TABLE service_cross ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0`).catch(ignoreExists);
  await execSql(`ALTER TABLE staff ADD COLUMN IF NOT EXISTS color text`).catch(ignoreExists);
  await execSql(`ALTER TABLE staff ADD COLUMN IF NOT EXISTS photo_url text`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ALTER COLUMN staff_id DROP NOT NULL`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_service_id_fkey`);
  await execSql(`ALTER TABLE bookings ALTER COLUMN service_id DROP NOT NULL`).catch(ignoreExists);
  await execSql(`ALTER TABLE bookings ADD CONSTRAINT bookings_service_id_fkey FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE SET NULL`).catch(ignoreExists);
  if (isPg) {
    await requirePg(`ALTER TABLE staff ADD CONSTRAINT staff_id_tenant UNIQUE (id, tenant_id)`);
    await requirePg(`ALTER TABLE bookings ADD CONSTRAINT bookings_staff_tenant FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id)`);
    await requirePg(`ALTER TABLE time_off ADD CONSTRAINT time_off_staff_tenant FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id)`);
    await requirePg(`ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_no_overlap`);
  }
}

function requirePg(sql: string) {
  return execSql(sql).catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    if (/already exists|duplicate/i.test(msg)) return;
    // ponytail: pooler DDL (gist) must not take the app down; re-apply from the log if this prints
    console.error("migrate constraint", msg);
  });
}
