import { graphEvent, outlookReturn, readOutlookEvent } from "./outlook.ts";

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg);
}

const ev = graphEvent({
  guestName: "Ada",
  guestEmail: "ada@example.de",
  guestPhone: "030",
  note: "kurz",
  startsAt: new Date("2026-10-19T07:00:00Z"),
  endsAt: new Date("2026-10-19T07:45:00Z"),
  serviceName: "Schnitt",
  staffName: "Anna",
});
assert(ev.subject === "Ada · Schnitt", "subject");
assert(ev.body.content.includes("Anna") && ev.body.content.includes("kurz"), "body");
assert(ev.start.dateTime === "2026-10-19T07:00:00" && ev.start.timeZone === "UTC", "start");
assert(ev.end.dateTime === "2026-10-19T07:45:00", "end");

const moved = readOutlookEvent({
  id: "e1",
  subject: "Ada · Schnitt",
  bodyPreview: "Mitarbeiter: Anna",
  start: { dateTime: "2026-10-20T08:00:00.0000000", timeZone: "UTC" },
  end: { dateTime: "2026-10-20T08:45:00.0000000", timeZone: "UTC" },
});
assert(moved && !moved.gone && moved.guestName === "Ada" && moved.serviceName === "Schnitt" && moved.staffName === "Anna", "moved");
assert(moved && moved.start.toISOString() === "2026-10-20T08:00:00.000Z", "utc");
assert(readOutlookEvent({ id: "e2", isCancelled: true })?.gone === true, "gone");
assert(readOutlookEvent({ id: "e3", "@removed": { reason: "deleted" } })?.gone === true, "removed");
assert(readOutlookEvent({ id: "e4", isAllDay: true, start: { dateTime: "2026-10-20T00:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-10-21T00:00:00.0000000", timeZone: "UTC" } }) === null, "all day");
assert(readOutlookEvent({ id: "e5", type: "seriesMaster", subject: "Serie", start: { dateTime: "2026-10-20T08:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-10-20T09:00:00.0000000", timeZone: "UTC" } }) === null, "series");

assert(outlookReturn("access_denied", "", "AADSTS90094: Admin consent is required") === "pending", "admin wait");
assert(outlookReturn("access_denied", "cancel", "") === "cancel", "user cancel");
assert(outlookReturn("access_denied", "", "AADSTS65004: User declined") === "cancel", "declined");
assert(outlookReturn("server_error", "", "boom") === "fail", "other");

console.log("outlook ok");
