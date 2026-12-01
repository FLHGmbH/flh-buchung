import { and, eq, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db } from "./db.ts";
import { phoneKey } from "./guest.ts";
import { bookings, sessions, timeOff } from "./schema.ts";

import { ABSENT, cutoffs, ERASED, KEEP, SICK } from "./retention-rules.ts";
export { ABSENT, cutoffs, ERASED, isErased, KEEP, SICK } from "./retention-rules.ts";

// Alles, was eine Person erkennbar macht, wird geleert. Leistung, Zeit, Person und Status bleiben, weil sie die Auswertung des Betriebs brauchen.
const wipe = {
  guestName: ERASED,
  guestEmail: "",
  guestPhone: "",
  note: "",
  cancelToken: "",
  pinHash: "",
  pinExpiresAt: null,
  // Ein Google-Termin mit dem Namen soll nachgezogen oder entfernt werden.
  googleDirty: sql`(${bookings.googleDirty} or ${bookings.googleEventId} is not null)`,
};

const notErased = or(
  ne(bookings.guestName, ERASED),
  ne(bookings.guestEmail, ""),
  ne(bookings.guestPhone, ""),
  ne(bookings.note, ""),
  ne(bookings.cancelToken, ""),
  ne(bookings.pinHash, ""),
);

export async function runRetention(now = new Date()) {
  const cut = cutoffs(now);
  const old = await db
    .update(bookings)
    .set(wipe)
    .where(and(notErased, or(and(eq(bookings.status, "cancelled"), lt(bookings.endsAt, cut.cancelled)), and(ne(bookings.status, "cancelled"), lt(bookings.endsAt, cut.booking)))))
    .returning({ id: bookings.id });
  // Abwesenheit: „Krankheit“ ist ein Gesundheitsdatum (Art. 9 DSGVO). Nach dem Ende bleibt nur „Abwesend“.
  const sick = await db
    .update(timeOff)
    .set({ reason: ABSENT })
    .where(and(eq(timeOff.reason, SICK), lt(timeOff.endsAt, now)))
    .returning({ id: timeOff.id });
  const away = await db.delete(timeOff).where(lt(timeOff.endsAt, cut.timeOff)).returning({ id: timeOff.id });
  const sess = await db.delete(sessions).where(lt(sessions.expiresAt, now)).returning({ token: sessions.token });
  return { bookings: old.length, sick: sick.length, timeOff: away.length, sessions: sess.length };
}

// Löschverlangen eines Gastes (Art. 17 DSGVO): alle Termine dieses Betriebs mit derselben E-Mail-Adresse oder Telefonnummer.
// Kommende Termine bleiben, sie sind noch nicht erfüllt (Art. 17 Abs. 3 lit. b). Der Betrieb storniert sie zuerst.
export async function eraseGuest(tenantId: string, bookingId: string, now = new Date()) {
  const rows = await db
    .select({ id: bookings.id, guestEmail: bookings.guestEmail, guestPhone: bookings.guestPhone, status: bookings.status, endsAt: bookings.endsAt })
    .from(bookings)
    .where(eq(bookings.tenantId, tenantId));
  const own = rows.find((r) => r.id === bookingId);
  if (!own) return { ok: false as const, status: 404, error: "Termin nicht gefunden." };
  const mail = own.guestEmail.trim().toLowerCase();
  const tel = phoneKey(own.guestPhone);
  const same = rows.filter((r) => r.id === own.id
    || (mail.includes("@") && r.guestEmail.trim().toLowerCase() === mail)
    || (tel.length >= 8 && phoneKey(r.guestPhone) === tel));
  const upcoming = same.filter((r) => (r.status === "confirmed" || r.status === "pending") && r.endsAt > now);
  if (upcoming.length) {
    return { ok: false as const, status: 409, error: upcoming.length === 1 ? "Der Gast hat noch einen kommenden Termin. Storniere ihn zuerst." : `Der Gast hat noch ${upcoming.length} kommende Termine. Storniere sie zuerst.` };
  }
  const hit = await db
    .update(bookings)
    .set(wipe)
    .where(and(eq(bookings.tenantId, tenantId), inArray(bookings.id, same.map((r) => r.id))))
    .returning({ id: bookings.id });
  return { ok: true as const, erased: hit.length };
}

let timer: ReturnType<typeof setInterval> | null = null;

// Selbst gehosteter Betrieb: einmal beim Start und danach täglich. Auf Vercel ruft der Cron /api/cron/retention. RETENTION_AUTORUN=0 schaltet den Selbstlauf ab.
export function scheduleRetention() {
  if (timer || process.env.VERCEL || process.env.RETENTION_AUTORUN === "0") return;
  const go = () => runRetention().then((r) => { if (r.bookings || r.timeOff || r.sick || r.sessions) console.log("Aufbewahrung:", r); }).catch((e) => console.error("retention", e instanceof Error ? e.message : e));
  setTimeout(go, 15_000).unref?.();
  timer = setInterval(go, 24 * 3_600_000);
  timer.unref?.();
}
