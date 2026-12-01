import { cutoffs, ERASED, isErased, KEEP } from "./retention-rules.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const now = new Date("2026-12-01T10:00:00Z");
const c = cutoffs(now);
assert(KEEP.bookingMonths === 12 && KEEP.cancelledDays === 30 && KEEP.noshowMonths === 12 && KEEP.timeOffMonths === 12, "Fristen");
assert(c.booking.toISOString().startsWith("2025-12-01"), "12 Monate");
assert(c.noshow.getTime() === c.booking.getTime(), "Sperre wie Termin");
assert(c.timeOff.getTime() === c.booking.getTime(), "Abwesenheit 12 Monate");
assert(c.cancelled.toISOString().startsWith("2026-11-01"), "30 Tage");
assert(isErased({ guestName: ERASED, guestEmail: "", guestPhone: "", note: "" }), "anonymisiert erkannt");
assert(!isErased({ guestName: ERASED, guestEmail: "a@b.de", guestPhone: "", note: "" }), "Rest erkannt");
assert(!isErased({ guestName: "Lea", guestEmail: "", guestPhone: "", note: "" }), "normaler Gast");
console.log("retention.check ok");
