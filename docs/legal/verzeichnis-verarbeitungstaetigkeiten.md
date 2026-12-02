# Verzeichnis von Verarbeitungstätigkeiten

Stand: 2. Dezember 2026. Lebendes Verzeichnis nach Art. 30 DSGVO für Kalendaa. Es beschreibt, was der Code tut. Es ersetzt keinen Auftragsverarbeitungsvertrag und keine anwaltliche Prüfung.

Die Buchung ist eine regelmäßige Verarbeitung. Die Ausnahme in Art. 30 Abs. 5 (unter 250 Beschäftigte und nur gelegentliche Verarbeitung) greift nicht. Besondere Kategorien nach Art. 9 werden nicht abgefragt. Das Notizfeld bittet ausdrücklich, keine Gesundheitsangaben einzutragen.

## A. FLH GmbH als Auftragsverarbeiter (Art. 30 Abs. 2)

Verantwortliche sind die Betriebe, die Kalendaa nutzen. Auftragsverarbeiter ist die FLH GmbH, Carl-Zeiss-Ring 17, 85737 Ismaning, mail@flh-mediadigital.de. Ein Datenschutzbeauftragter ist nicht benannt. Ob einer zu benennen ist, hängt von § 38 BDSG und Art. 37 ab und steht nicht in diesem Verzeichnis.

| Verarbeitung | Kategorien betroffener Personen | Kategorien personenbezogener Daten | Unterauftragsverarbeiter |
|---|---|---|---|
| Terminbuchung, Kalender, Löschen, Auskunftsdatei | Gäste des Betriebs | Name, Telefon, freiwillige E-Mail, freiwillige Notiz ohne Gesundheitsangaben, Leistung, Person, Zeit, Status | Supabase (Datenbank, Region laut Vertrag), Vercel (Anwendung, Frankfurt, `fra1`) |
| E-Mail zu Termin und Erinnerung | Gäste mit E-Mail-Adresse | Empfänger, Betreff, Inhalt der Terminnachricht, Link zum Verschieben oder Absagen | Mittwald CM Service GmbH & Co. KG, Espelkamp |
| SMS zu Termin und Erinnerung | Gäste | Rufnummer, Text der SMS, Link | seven communications GmbH & Co. KG, Kiel |
| Google-Kalender, nur wenn der Betrieb ihn verbindet | Gäste, Mitarbeiter | Name, Telefon, E-Mail, betriebliche Notiz, Leistung, Person, Zeit | Google Ireland Limited. Der Betrieb ist dafür verantwortlich, nicht die FLH |
| Mitarbeiter im Buchungsfenster | Beschäftigte des Betriebs | Name, Foto, Arbeitszeit, Abwesenheit. „Krankheit“ wird nach dem Ende zu „Abwesend“ | Supabase, öffentlicher Bildspeicher für Logo und Foto |

Übermittlungen: Supabase Inc. und Vercel Inc. sitzen in den USA. Die Gast-Erklärung nennt die Region und die Standardvertragsklauseln. Diese Angaben müssen zum jeweiligen Vertrag passen. Mittwald, seven und die FLH verarbeiten in der EU.

Technische und organisatorische Maßnahmen, soweit sie im Programm stehen: Zugang nur mit Sitzung, Sitzungsschlüssel nur als SHA-256, Storno-Schlüssel nur als SHA-256, Passwort mit scrypt, Google-Refresh-Token mit AES-256-GCM, TLS über den Hoster, Löschlauf täglich, Auskunftsdatei ohne Schlüssel und ohne interne Kennungen, Cron nur mit Geheimnis.

Löschung und Rückgabe bei Vertragsende: Export des Betriebs als JSON, danach Löschen von Terminen, Mitarbeitern, Leistungen, Bildern, Google-Verbindung und Logins einschließlich Supabase Auth.

## B. FLH GmbH als Verantwortliche für das Mandantenkonto (Art. 30 Abs. 1)

| Feld | Inhalt |
|---|---|
| Tätigkeit | Mandantenkonto und Anmeldung |
| Zweck | Vertrag über Kalendaa bereitstellen |
| Rechtsgrundlage | Art. 6 Abs. 1 lit. b DSGVO. Fehlversuchszähler: Art. 6 Abs. 1 lit. f, 15 Minuten im Arbeitsspeicher, keine Speicherung der IP-Adresse |
| Betroffene | Anmeldeberechtigte Personen der Betriebe, Plattform-Admin |
| Daten | Name, E-Mail, Passwort nur als Prüfwert beim Anmeldedienst, Rolle, Zuordnung zum Betrieb |
| Empfänger | Supabase Auth, Vercel, Mittwald für die Passwort-Mail |
| Speicherdauer | Vertragsdauer. Sitzung sieben Tage. Abgelaufene Sitzungen im täglichen Lauf |
| Drittland | Sitz von Supabase und Vercel in den USA, Absicherung nach dem Vertrag mit diesen Anbietern |

## C. Betrieb als Verantwortlicher für Gastdaten (Art. 30 Abs. 1)

Der Betrieb führt dieses Verzeichnis für seine Gäste selbst. Die folgende Zeile ist die Fassung, die zum Programm passt.

| Feld | Inhalt |
|---|---|
| Tätigkeit | Online-Termin und Kalender |
| Zweck | Termin vereinbaren, bestätigen, erinnern, verschieben, absagen |
| Rechtsgrundlage | Art. 6 Abs. 1 lit. b. Sperre nach „nicht erschienen“, Missbrauchszähler, Aufbewahrung nach dem Termin: Art. 6 Abs. 1 lit. f. Keine Einwilligung. Gesundheitsangaben werden nicht abgefragt |
| Betroffene | Gäste, auch wenn für eine andere Person gebucht wird |
| Daten | Name, Telefon, freiwillige E-Mail, freiwillige Notiz, Leistung, gewünschte Person, Zeit, Status. In die Notiz gehören keine Gesundheitsangaben |
| Empfänger | FLH als Auftragsverarbeiter, dazu die Unterauftragsverarbeiter aus Abschnitt A. Google nur bei eigener Verbindung |
| Speicherdauer | 12 Monate nach Terminende. Storno: 30 Tage nach dem ursprünglichen Terminende. Sperre nur innerhalb dieser 12 Monate und nur in diesem Betrieb. Google wird im selben Löschlauf nachgezogen. Auskunft als `auskunft.json` im Termin, Löschen derselben Stelle |
| Rechte | Auskunft, Berichtigung, Löschung, Einschränkung, Übertragbarkeit, Widerspruch. Die Datei und das Löschen macht der Betrieb im Termin. Identität des Gastes prüft der Betrieb außerhalb des Programms |

## D. Was dieses Verzeichnis nicht abdeckt

Auftragsvertrag nach Art. 28 und die Nutzungsbedingungen liegen außerhalb des Programms. Datenschutz-Folgenabschätzung, Benennung eines Datenschutzbeauftragten, und der Nachweis, dass Region und Löschfristen von Supabase, Vercel und seven zum abgeschlossenen Vertrag passen, ebenfalls.
