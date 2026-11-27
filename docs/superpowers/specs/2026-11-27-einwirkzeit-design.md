# Einwirkzeit

## Wozu

Beim Färben bleibt der Gast die ganze Zeit, der Friseur aber nicht. Auftragen und Auswaschen belegen ihn. Dazwischen kann er jemand anderen nehmen. Die Nachbearbeitung bleibt das Gegenteil: der Gast ist weg, der Friseur räumt noch auf.

## Ziel

Eine Leistung kann eine Einwirkzeit in der Mitte haben. Der Gasttermin ist ein Block. Der Friseur ist nur in den beiden Arbeitsstücken und in der Nachbearbeitung belegt.

Beispiel, Dauer 90, Auftragen 20, Einwirken 30, Auswaschen 40, Nachbearbeitung 10:

```
09:00–09:20  belegt
09:20–09:50  frei
09:50–10:30  belegt
10:30–10:40  Nachbearbeitung, belegt
```

Ein Schnitt von 09:20 bis 09:50 bei derselben Person ist frei. Ein Schnitt ab 09:10 oder ab 09:45 ist belegt.

## Nicht das Ziel

- Mehrere Einwirkzeiten in einer Leistung.
- Die Lücke im Buchungsfenster erklären. Der Gast bucht die ganze Dauer.
- Die Zusatzleistung derselben Buchung in die Lücke legen. Sie beginnt nach dem ganzen Termin plus Nachbearbeitung.
- Einen zweiten Google-Termin. Es bleibt ein Termin über die ganze Gastzeit.
- Einen Stuhl oder eine zweite Ressource. Frei heißt: diese Person ist frei.

## Anlegen

Die Dauer bleibt das Feld für Leistungen ohne Einwirkzeit.

Schalter „Mit Einwirkzeit“. Danach drei Felder, die sich zur Dauer addieren, die Dauer ist dann nur noch Anzeige:

```
Auftragen   [20]
Einwirken   [30]
Auswaschen  [40]
Dauer       90 Min.
20 Min. arbeiten, 30 Min. frei, 40 Min. arbeiten.
```

Jedes Stück mindestens 5 Minuten. Summe höchstens 480. Nachbearbeitung bleibt eigenes Feld, 0–120, und hängt hinter dem Auswaschen.

Ohne Schalter sind Auftragen und Einwirken 0. Bestehende Leistungen bleiben ein Block.

## Was gespeichert wird

An der Leistung: `applyMin` und `processMin`, sonst 0. Auswaschen ist `durationMin - applyMin - processMin`.

Am Termin dieselben zwei Zahlen, kopiert beim Anlegen. Eine spätere Änderung der Leistung verschiebt alte Termine nicht. Verschieben im Kalender behält die beiden Zahlen und schiebt nur den Anfang.

## Belegt

`busySpans(start, end, applyMin, processMin, bufferMin)` liefert die belegten Stücke.

Ohne Einwirkzeit ein Stück von Anfang bis Ende plus Nachbearbeitung, wie heute.

Mit Einwirkzeit zwei Stücke: Anfang bis Anfang plus Auftragen, und Anfang des Auswaschens bis Ende plus Nachbearbeitung.

Freie Zeiten, die interne Terminprüfung und die Prüfung im Dialog benutzen diese Stücke. Abwesenheit bleibt ein durchgehendes Stück.

Die Datenbank sperrt heute die ganze Gastspanne (`bookings_no_overlap`). Das verbietet den zweiten Termin in der Lücke. Die Sperre fällt weg. Die Prüfung im Server bleibt die Grenze, derselbe Stand wie bei der Nachbearbeitung, die der Index schon heute nicht kennt.

## Kalender

Tag und Woche: der Block ist weiter so hoch wie die ganze Gastzeit. Die Einwirkzeit ist darin schraffiert und heißt „Einwirken“, wenn der Platz reicht. Die Uhrzeit am Block bleibt Anfang und Ende des Gastes.

Zwei Termine, deren belegte Stücke sich nicht schneiden, stehen in derselben Spalte. Der kürzere liegt über der Schraffur. Schneiden sich die belegten Stücke, stehen sie nebeneinander wie heute.

Die Monatszellen bleiben ohne Schraffur.

## Wege, die nicht genommen werden

Drei getrennte Termine. Der Gast, die Mail und Google würden zerfallen, Verschieben würde drei Dinge anfassen.

Nur eine Minutenangabe ohne „nach wie vielen Minuten“. Dann liegt die Lücke an einer geratenen Stelle.

Die Nachbearbeitung dafür nehmen. Die belegt den Friseur, nachdem der Gast weg ist.
