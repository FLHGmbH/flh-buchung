// Löschkonzept (Art. 5 Abs. 1 lit. e DSGVO). Dieselben Zahlen stehen in der Datenschutzerklärung für Gäste (privacy.tsx, Abschnitt 11):
//  - gebuchter oder offener Termin: 60 Tage nach dem Ende des Termins
//  - stornierter Termin: 14 Tage nach dem Ende des ursprünglich gebuchten Termins
//  - nicht erschienen, und die Sperre dazu: 12 Monate nach dem Ende des Termins
//  - Abwesenheit eines Mitarbeiters: Grund „Krankheit“ wird nach dem Ende unkenntlich, der Eintrag nach 12 Monaten gelöscht
//  - abgelaufene Anmelde-Sitzungen: sofort
export const KEEP = { bookingDays: 60, cancelledDays: 14, noshowMonths: 12, timeOffMonths: 12 } as const;
export const ERASED = "Gelöscht";
export const SICK = "Krankheit";
export const ABSENT = "Abwesend";

function minusMonths(now: Date, months: number) {
  const d = new Date(now);
  d.setMonth(d.getMonth() - months);
  return d;
}

export function cutoffs(now: Date) {
  return {
    booking: new Date(now.getTime() - KEEP.bookingDays * 86_400_000),
    cancelled: new Date(now.getTime() - KEEP.cancelledDays * 86_400_000),
    noshow: minusMonths(now, KEEP.noshowMonths),
    timeOff: minusMonths(now, KEEP.timeOffMonths),
  };
}

export function isErased(b: { guestName: string; guestEmail: string; guestPhone: string; note: string }) {
  return b.guestName === ERASED && !b.guestEmail && !b.guestPhone && !b.note;
}
