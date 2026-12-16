import { cutoffs, ERASED, isErased, KEEP } from "./retention-rules.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const now = new Date("2026-12-01T10:00:00Z");
const c = cutoffs(now);
assert(KEEP.bookingDays === 60 && KEEP.cancelledDays === 14 && KEEP.noshowMonths === 12 && KEEP.timeOffMonths === 12, "Fristen");
assert(c.booking.toISOString().startsWith("2026-10-02"), "60 Tage");
assert(c.noshow.toISOString().startsWith("2025-12-01"), "No-Show 12 Monate");
assert(c.timeOff.toISOString().startsWith("2025-12-01"), "Abwesenheit 12 Monate");
assert(c.cancelled.toISOString().startsWith("2026-11-17"), "14 Tage");
assert(isErased({ guestName: ERASED, guestEmail: "", guestPhone: "", note: "" }), "anonymisiert erkannt");
assert(!isErased({ guestName: ERASED, guestEmail: "a@b.de", guestPhone: "", note: "" }), "Rest erkannt");
assert(!isErased({ guestName: "Lea", guestEmail: "", guestPhone: "", note: "" }), "normaler Gast");
console.log("retention.check ok");
