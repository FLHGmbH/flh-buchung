CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  timezone text NOT NULL DEFAULT 'Europe/Berlin',
  active boolean NOT NULL DEFAULT true,
  min_notice_min integer NOT NULL DEFAULT 120,
  logo_url text,
  address text NOT NULL DEFAULT '',
  contact_first text NOT NULL DEFAULT '',
  contact_last text NOT NULL DEFAULT '',
  street text NOT NULL DEFAULT '',
  house_no text NOT NULL DEFAULT '',
  zip text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  website text NOT NULL DEFAULT '',
  brand text NOT NULL DEFAULT '',
  mail_sign text NOT NULL DEFAULT '',
  mail_image_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  tenant_id uuid REFERENCES tenants(id) ON DELETE CASCADE,
  role text NOT NULL,
  UNIQUE (user_id, tenant_id)
);

CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  sort integer NOT NULL DEFAULT 0,
  photo_url text,
  color text
);

CREATE TABLE IF NOT EXISTS service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort integer NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_id uuid REFERENCES service_categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  duration_min integer NOT NULL,
  buffer_min integer NOT NULL DEFAULT 0,
  apply_min integer NOT NULL DEFAULT 0,
  process_min integer NOT NULL DEFAULT 0,
  price_cents integer,
  price_max_cents integer,
  price_from boolean NOT NULL DEFAULT false,
  info text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS service_cross (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  other_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  sort integer NOT NULL DEFAULT 0,
  PRIMARY KEY (service_id, other_id)
);

CREATE TABLE IF NOT EXISTS service_staff (
  service_id uuid NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  PRIMARY KEY (service_id, staff_id)
);

CREATE TABLE IF NOT EXISTS staff_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  weekday integer NOT NULL,
  start_hm text NOT NULL,
  end_hm text NOT NULL
);

CREATE TABLE IF NOT EXISTS opening_hours (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  weekday integer NOT NULL,
  start_hm text NOT NULL,
  end_hm text NOT NULL
);

CREATE TABLE IF NOT EXISTS time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  reason text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  staff_id uuid REFERENCES staff(id),
  service_id uuid REFERENCES services(id) ON DELETE SET NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  apply_min integer NOT NULL DEFAULT 0,
  process_min integer NOT NULL DEFAULT 0,
  guest_name text NOT NULL,
  guest_email text NOT NULL DEFAULT '',
  guest_phone text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'confirmed',
  pin_hash text NOT NULL DEFAULT '',
  pin_expires_at timestamptz,
  cancel_token text NOT NULL DEFAULT '',
  google_event_id text,
  google_dirty boolean NOT NULL DEFAULT false,
  outlook_event_id text,
  outlook_dirty boolean NOT NULL DEFAULT false,
  reminded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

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
);
ALTER TABLE setup_links ADD COLUMN IF NOT EXISTS token text;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS notify_salon boolean NOT NULL DEFAULT true;
ALTER TABLE services ADD COLUMN IF NOT EXISTS sort integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS google_links (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  email text NOT NULL DEFAULT '',
  calendar_id text NOT NULL DEFAULT '',
  calendar_name text NOT NULL DEFAULT '',
  sync_token text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS outlook_links (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  refresh_token text NOT NULL,
  email text NOT NULL DEFAULT '',
  calendar_id text NOT NULL DEFAULT '',
  calendar_name text NOT NULL DEFAULT '',
  sync_token text NOT NULL DEFAULT '',
  consent text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS bookings_staff_time ON bookings (staff_id, starts_at);
CREATE INDEX IF NOT EXISTS bookings_tenant_time ON bookings (tenant_id, starts_at);

ALTER TABLE staff ADD CONSTRAINT staff_id_tenant UNIQUE (id, tenant_id);
ALTER TABLE bookings ADD CONSTRAINT bookings_staff_tenant FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id);
ALTER TABLE time_off ADD CONSTRAINT time_off_staff_tenant FOREIGN KEY (staff_id, tenant_id) REFERENCES staff(id, tenant_id);
