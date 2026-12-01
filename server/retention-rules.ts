// Löschkonzept (Art. 5 Abs. 1 lit. e DSGVO). Dieselben Zahlen stehen in der Datenschutzerklärung für Gäste (privacy.tsx, Abschnitt 11):
//  - Termin (bestätigt, offen, nicht erschienen): 12 Monate nach dem Ende des Termins
//  - stornierter Termin: 30 Tage nach dem Ende des ursprünglich gebuchten Termins
//  - Sperre nach „nicht erschienen“: nur solange der Termin keine 12 Monate zurückliegt
//  - Abwesenheit eines Mitarbeiters: Grund „Krankheit“ wird nach dem Ende unkenntlich, der Eintrag nach 12 Monaten gelöscht
//  - abgelaufene Anmelde-Sitzungen: sofort
export const KEEP = { bookingMonths: 12, cancelledDays: 30, noshowMonths: 12, timeOffMonths: 12 } as const;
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
    booking: minusMonths(now, KEEP.bookingMonths),
    cancelled: new Date(now.getTime() - KEEP.cancelledDays * 86_400_000),
    noshow: minusMonths(now, KEEP.noshowMonths),
    timeOff: minusMonths(now, KEEP.timeOffMonths),
  };
}

export function isErased(b: { guestName: string; guestEmail: string; guestPhone: string; note: string }) {
  return b.guestName === ERASED && !b.guestEmail && !b.guestPhone && !b.note;
}
