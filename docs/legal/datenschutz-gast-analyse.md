# Datenschutz für Gäste (Buchungsfenster) – rechtliche Analyse und fertige Fassung

Stand der Analyse: 30.11.2026 · Gegenstand: `client/src/privacy.tsx` (`GuestPrivacy`), Buchungsablauf in `server/routes.ts`, `server/guest.ts`, `server/mail.ts`, `server/sms.ts`, `server/google.ts`, `client/src/Book.tsx`.

Das ist eine fachliche Prüfung gegen DSGVO, BDSG, TDDDG und DDG anhand des tatsächlichen Verhaltens der Software. Sie ersetzt keine anwaltliche Freigabe. Sie sagt aber genau, was im Code und im Text nicht zusammenpasst.

Rollen: Der **Betrieb** (Salon) ist Verantwortlicher (Art. 4 Nr. 7, Art. 13 DSGVO). Die **FLH GmbH** ist Auftragsverarbeiter (Art. 28). Der **Gast** ist betroffene Person.

---

## Umsetzungsstand (1. Dezember 2026)

Umgesetzt im Programm (Abschnitt B der Analyse):

- **Automatische Löschung** (`server/retention.ts`, Regeln in `server/retention-rules.ts`): täglich über `/api/cron/retention` (Vercel, 03:17 UTC) und bei selbst gehostetem Betrieb zusätzlich einmal beim Start und alle 24 Stunden. Termine 12 Monate nach Ende, stornierte Termine 30 Tage nach dem Ende des ursprünglich gebuchten Termins (es gibt keinen Zeitpunkt der Stornierung in der Datenbank), „nicht erschienen“ 12 Monate, Abwesenheit „Krankheit“ nach Ende zu „Abwesend“, alle Abwesenheiten 12 Monate nach Ende, abgelaufene Sitzungen sofort. Geleert werden Name, E-Mail, Telefon, Notiz, Abbruch-Link und Prüfwert. Ein vorhandener Google-Termin wird zur Nachführung markiert.
- **Sperre befristet:** nur „nicht erschienen“-Termine der letzten 12 Monate sperren.
- **Gast löschen:** Termin öffnen, „Daten dieses Gastes löschen …“. Betrifft alle Termine mit derselben E-Mail oder Telefonnummer, nicht aber kommende (erst stornieren).
- **Vertragsende:** im Admin unter Mandant „Daten und Vertragsende“: Export als JSON-Datei, dann endgültiges Löschen (Termine, Mitarbeiter, Leistungen, Bilder, Google-Verbindung, Logins inklusive Supabase-Auth). Bestätigung durch Eintippen des Slugs.
- **Hinweis für Betriebe** im Kalender und Dashboard, wenn Anschrift oder E-Mail unter Unternehmen › Kontakt fehlen.
- **Formular:** Haken nur als Kenntnisnahme, Hinweis „bitte keine Gesundheitsangaben“ am Notizfeld.

Geprüft mit einem Datenbanktest (16 Fälle) und einem Test der Schnittstellen (Gast löschen, Export, Löschen mit falscher Bestätigung und ohne Recht, Cron ohne Geheimnis).

Noch offen: Impressum der FLH GmbH (Link), AGB, Auftragsverarbeitungsvertrag, Verzeichnis der Verarbeitungstätigkeiten, die Tatsachen aus Abschnitt D und die gelben Platzhalter in der Erklärung.

---

## A. Befund

### Kritisch (vor Livegang mit echten Gästen beheben)

| # | Befund | Beleg im Code | Rechtliche Folge |
|---|---|---|---|
| 1 | **Automatische Sperre nach „nicht erschienen“ wird nicht erklärt, und der Text sagt das Gegenteil.** Wer einmal als „nicht erschienen“ markiert wurde, kann mit derselben E-Mail oder Telefonnummer nicht mehr online buchen, ohne Frist. Die Erklärung nennt weder Zweck noch Rechtsgrundlage, Dauer, Widerspruch oder Logik und behauptet: „Es gibt keine automatisierte Entscheidung“. | `guestBlocked`, `blockedGuest`, `noshowBlock` (`routes.ts` 1636–1648, 1784, 1918; `guest.ts`) | Verstoß gegen Art. 5 Abs. 1 lit. a (Transparenz) und Art. 13 Abs. 1 lit. c, Abs. 2 lit. a, b, f. Die Aussage zu Art. 22 ist nach dem Code nicht haltbar. Zusätzlich ist eine unbefristete Speicherung von Verstoßdaten unverhältnismäßig (Art. 5 Abs. 1 lit. e). |
| 2 | **Der Verantwortliche ist in der Erklärung nicht identifizierbar.** Die Seite verweist auf „das Impressum der Website“. Ruft ein Gast `/b/{slug}/datenschutz` direkt auf (Link aus der Mail, aus der SMS), steht dort nur der Name des Betriebs. | `GuestPrivacy`, Zeile 122–124. Anschrift, E-Mail und Homepage sind in der Datenbank vorhanden (`address`, `contact_email`, `website`), werden aber nicht an die Seite geliefert (`/public/:slug` liefert nur `phone`). | Art. 13 Abs. 1 lit. a: Identität und Kontaktdaten müssen in der Information selbst stehen. |
| 3 | **Keine Speicherfrist und keine Löschmöglichkeit.** „Eine automatische Löschfrist ist nicht eingerichtet.“ Stornierte Termine behalten Name, E-Mail, Telefon und Notiz. Im Betriebskalender gibt es nur Stornieren, aber kein Löschen oder Anonymisieren eines Gastes. | `routes.ts`: nur `db.delete` für Mitarbeiter, Leistungen, Kategorien, Sperren; keine Löschung von `bookings` | Art. 13 Abs. 2 lit. a (Dauer oder Kriterien), Art. 5 Abs. 1 lit. e, Art. 17. Der Betrieb kann Löschverlangen technisch nicht erfüllen. |
| 4 | **Kein Auftragsverarbeitungsvertrag.** Die AGB-Seite ist ausdrücklich ein Platzhalter („noch kein Vertragstext“). Es gibt keinen AVV, keine Weisungsregelung, keine Liste der Unterauftragsverarbeiter, die der Betrieb annimmt. | `Login.tsx`, `LegalPage` | Art. 28 Abs. 3 DSGVO verlangt einen Vertrag. Ohne ihn handeln FLH und der Betrieb rechtswidrig (Bußgeldrahmen Art. 83 Abs. 4). Die Gast-Erklärung behauptet aber, FLH sei Auftragsverarbeiter. |
| 5 | **Drittlandübermittlung unbestimmt.** „Ob ein konkretes Projekt in der EU oder in den USA liegt, hängt von dessen Region ab.“ | `GuestPrivacy`, Zeile 230 (ähnlich `MandantPrivacy`, Zeile 75) | Art. 13 Abs. 1 lit. f verlangt eine konkrete Aussage: ob, wohin, auf welcher Grundlage, wo man eine Kopie bekommt. Ein „kommt darauf an“ genügt nicht. |
| 6 | **Keine Anbieterkennzeichnung im Buchungsfenster.** Die Fußzeile hat nur „Datenschutz“, keinen Impressum-Link. `/b/{slug}` ist auch direkt aufrufbar und nennt „Buchung von FLH DIGITAL“. | `Book.tsx` Zeile 593–596 | § 5 DDG (leicht erkennbar, unmittelbar erreichbar). Abmahnfähig. |

### Mittel

| # | Befund | Hinweis |
|---|---|---|
| 7 | **Einwilligungs-Anschein im Formular.** Der Haken lautet: „Ich habe die Datenschutzerklärung gelesen. {Betrieb} darf die Angaben aus diesem Formular für den Termin speichern.“ Die Rechtsgrundlage ist Art. 6 Abs. 1 lit. b, nicht Einwilligung. Der Satz „darf speichern“ klingt nach Einwilligung und widerspricht dem Text („nicht auf eine Einwilligung“). | Haken nur noch als Kenntnisnahme formulieren. |
| 8 | **Notizfeld und besondere Kategorien.** Gäste schreiben dort erfahrungsgemäß Allergien, Unverträglichkeiten, Schwangerschaft, Hautprobleme. Das sind Gesundheitsdaten (Art. 9). Der Text deckt das nicht ab. | Hinweis am Feld und Satz in der Erklärung (siehe Fassung). |
| 9 | **Google-Kalender.** Es wird nur Google Ireland genannt. Google verarbeitet auch in den USA. | Ergänzen. Der Betrieb ist für die Verbindung verantwortlich (sein Konto), nicht FLH. |
| 10 | **Hoster-Protokolle.** „Wie lange der Hoster sie behält, bestimmt er.“ Das ist keine Angabe zur Dauer (Art. 13 Abs. 2 lit. a). | Kriterium nennen (Betriebssicherheit, kurzfristige Löschung nach den Standardeinstellungen des Hosters). |
| 11 | **Datumsangaben widersprüchlich.** Konstante `STAND` = 21. Oktober 2026, die Gast-Erklärung schreibt „27. Oktober 2026“ hart. | Eine Quelle für das Datum. |
| 12 | **Pflichtfeld Telefon.** Telefon ist Pflicht, auch wenn eine E-Mail angegeben wird. Die Begründung (SMS-Erinnerung) steht im Text, ist aber nur knapp. | Zulässig, wenn ausdrücklich begründet. Dafür besser eine eigene kurze Begründung. |
| 13 | **„Powered by FLH – Kalender“ in den Gästemails.** Reiner Hinweis ohne Tracking, aber an der Grenze zu § 7 UWG (Werbung in Transaktionsmails). | Neutral bleiben, keine Werbetexte. Aktuell vertretbar. |

### Niedrig / in Ordnung

- Rechtsgrundlagen für Buchung, E-Mail, SMS, Erinnerung (Art. 6 Abs. 1 lit. b) sind richtig gewählt. Missbrauchsschutz (IP-Zähler, Altcha) mit lit. f ist richtig begründet und kommt ohne Dritte aus.
- Keine Werbe-Cookies, keine Analyse, kein Drittanbieter-Embed im Buchungsfenster (keine externen Schriften oder Skripte gefunden). Das Speichern von `flh-book-ok` ist vertretbar nach § 25 Abs. 2 Nr. 2 TDDDG.
- Betroffenenrechte, Beschwerderecht, keine DSB-Pflicht sind korrekt dargestellt.
- E-Mail-Versand läuft ausschließlich über den eigenen SMTP (Mittwald). Die Konfiguration nennt `RESEND_API_KEY` nur als Altlast in `.env`. Im Code wird Resend nicht aufgerufen und muss daher nicht genannt werden.

---

## B. Technische Änderungen, damit der Text wahr ist

Der fertige Text unten verspricht Dinge. Diese sieben Punkte müssen im Produkt so umgesetzt sein, sonst ist die Erklärung falsch:

1. **Löschfristen automatisch.** Täglicher Lauf (zusätzlich zum bestehenden Cron `/api/cron/remind`):
   - Termine **12 Monate nach ihrem Ende**: Name, E-Mail, Telefon, Notiz und Abbruch-Schlüssel leeren, Name wird zu „Gelöscht“. Leistung, Zeit und Preis bleiben für die Auswertung des Betriebs (ohne Personenbezug).
   - **Stornierte** Termine: **30 Tage nach der Stornierung** dieselbe Anonymisierung.
   - **Nicht erschienen**: **12 Monate nach dem Termin** Anonymisierung. Damit endet auch die Sperre.
2. **Sperre befristen.** `guestBlocked` berücksichtigt nur Termine mit Status „nicht erschienen“, die weniger als 12 Monate zurückliegen.
3. **Gast löschen.** Im Betriebskalender (Termin öffnen) eine Aktion „Daten des Gastes löschen“. Sie anonymisiert alle Termine mit gleicher E-Mail oder Telefonnummer sofort.
4. **Kontaktangaben des Betriebs verpflichtend.** Anschrift und E-Mail-Adresse müssen unter Unternehmen ausgefüllt sein, sonst bleibt das Buchungsfenster gesperrt oder zeigt dem Betrieb eine Warnung im Dashboard. `/public/:slug` liefert `address`, `contactEmail` und `website`, die Erklärung zeigt sie an.
5. **Impressum.** Fußzeile im Buchungsfenster und in der Erklärung: „Impressum“ (FLH GmbH) und, wenn der Betrieb eine Homepage hinterlegt hat, „Impressum des Betriebs“ als Link zu dessen Homepage.
6. **Formular.** Haken: „Ich habe die Datenschutzerklärung zur Kenntnis genommen.“ Am Notizfeld: „Bitte keine Gesundheitsangaben eintragen.“
7. **Region festlegen und prüfen** (Abschnitt D).

---

## C. Fertige Erklärung für Gäste

Der Absatz „Verantwortlicher“ wird aus den Unternehmensdaten des Betriebs zusammengesetzt. Unten steht er mit dem Demo-Salon als Beispiel. Alle anderen Absätze sind feststehender Text.

---

### Datenschutzerklärung

**für die Buchung eines Termins bei Salon Demo über dieses Buchungsfenster**

Diese Erklärung gilt für Sie als Gast, wenn Sie in diesem Fenster einen Termin buchen, verschieben oder absagen. Was die Website des Betriebs außerhalb dieses Fensters verarbeitet (zum Beispiel Statistik), steht in deren eigener Datenschutzerklärung.

**1. Verantwortlicher**

Verantwortlich für Ihre Termindaten ist:
Salon Demo, Musterstraße 1, 12345 Berlin, E-Mail salon@example.de, Telefon 030 12345678, https://salon.de (im Folgenden „der Betrieb“).

Die FLH GmbH, Carl-Zeiss-Ring 17, 85737 Ismaning, Telefon +49 89 4111 901 10, E-Mail mail@flh-mediadigital.de (Geschäftsführer Frough Hamid und Leon Hamid), betreibt nur die Technik dieses Fensters und verarbeitet Ihre Daten im Auftrag des Betriebs nach Art. 28 DSGVO. Ein Datenschutzbeauftragter ist weder beim Betrieb noch bei der FLH GmbH benannt. Anfragen zu Ihren Daten richten Sie an den Betrieb. Antwortet er nicht, schreiben Sie an die FLH GmbH. Sie leitet Ihr Anliegen an den Betrieb weiter und setzt dessen Weisung um.

**2. Welche Daten wir verarbeiten und warum**

Für die Buchung verarbeiten wir:

- Ihren Namen und Ihre Telefonnummer. Beides ist erforderlich: Der Name ordnet den Termin Ihnen zu, die Telefonnummer dient der SMS-Bestätigung und der SMS-Erinnerung und dazu, Sie bei Rückfragen zum Termin zu erreichen. Ohne diese Angaben kann der Termin nicht gebucht werden.
- Ihre E-Mail-Adresse, wenn Sie sie eintragen. Sie ist freiwillig. Ohne sie bekommen Sie Bestätigung, Erinnerung und Änderungsmitteilungen nur per SMS.
- eine Notiz, wenn Sie sie eintragen (freiwillig). **Bitte tragen Sie dort keine Gesundheitsangaben ein**, zum Beispiel Allergien oder Erkrankungen. Wenn Sie es dennoch tun, ist die Angabe freiwillig, und der Betrieb darf sie nur für diesen Termin verwenden. Sie können sie jederzeit löschen lassen.
- die gewählte Leistung, die gewünschte Person, Beginn und Ende des Termins, eine Buchungsnummer, einen zufälligen Link zum Verschieben oder Absagen und den Status (bestätigt, storniert, nicht erschienen).

Zweck ist die Vereinbarung und Durchführung des Termins: Termin speichern, bestätigen, daran erinnern, Verschieben und Absagen ermöglichen und Rückfragen beantworten. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Vertrag oder vorvertragliche Maßnahme auf Ihre Anfrage).

Mit dem Haken im Formular bestätigen Sie nur, dass Sie diese Erklärung zur Kenntnis genommen haben. Es ist keine Einwilligung. Sie brauchen für die Buchung keine.

**3. E-Mail**

Haben Sie eine E-Mail-Adresse angegeben, erhalten Sie sofort eine Bestätigung. Sie enthält Ihren Namen, die Leistung, gegebenenfalls die Person, die Uhrzeit, den Namen des Betriebs, einen Link zum Verschieben oder Absagen und eine Kalenderdatei (termin.ics). Wurde der Termin mehr als 24 Stunden im Voraus gebucht, erhalten Sie 24 Stunden vorher eine Erinnerung. Verschieben oder sagen Sie über den Link ab, erhalten Sie eine Mitteilung dazu.
Den Versand übernimmt die Mittwald CM Service GmbH & Co. KG, Espelkamp (Deutschland), über den Mailserver der FLH GmbH. Die Anwendung legt kein Mailarchiv an. Der Versanddienst verarbeitet Empfänger, Betreff und Inhalt nur, soweit es für die Zustellung nötig ist.
Diese Nachrichten gehören zur Durchführung des Termins. Es ist keine Werbung.

**4. SMS**

Sie erhalten die Bestätigung immer als SMS an Ihre Telefonnummer, auch wenn Sie eine E-Mail angegeben haben. Sie nennt die Leistung, gegebenenfalls die Person, die Uhrzeit und den Link zum Verschieben oder Absagen. Wurde der Termin mehr als 24 Stunden im Voraus gebucht, erhalten Sie 24 Stunden vorher immer eine Erinnerungs-SMS. Die Anwendung legt kein SMS-Archiv an.
Den Versand übernimmt die seven communications GmbH & Co. KG, Willestr. 4–6, 24103 Kiel (seven.io). Die Verarbeitung findet in Deutschland statt.

**5. Verschieben und Absagen**

Der Link in E-Mail und SMS öffnet eine Seite nur für diesen Termin. Der Schlüssel in der Adresse ist zufällig. Wer den Link hat, kann den Termin verschieben oder absagen. Geben Sie ihn deshalb nicht weiter. Die Seite zeigt die Kontaktdaten des Betriebs.

**6. Kalender des Betriebs**

Hat der Betrieb seinen Google-Kalender verbunden, übernimmt er den Termin dorthin: Ihren Namen, Ihre Telefonnummer, E-Mail, Notiz, Leistung, Person und Uhrzeit. Verantwortlich für diese Übernahme ist der Betrieb. Google Ireland Limited, Irland, verarbeitet die Daten dabei; Google kann sie auch in den USA verarbeiten, auf Grundlage der Standardvertragsklauseln nach Art. 46 DSGVO und gegebenenfalls des EU-US-Datenschutzrahmens. Ohne diese Verbindung bleibt der Termin im Kalender des Betriebs.

**7. Sperre der Online-Buchung nach nicht wahrgenommenem Termin**

Erscheint ein Gast nicht zu einem gebuchten Termin und sagt auch nicht ab, kann der Betrieb den Termin als „nicht erschienen“ markieren. Das entscheidet eine Person des Betriebs, nicht die Software. Folge dieser Markierung: Mit derselben E-Mail-Adresse oder Telefonnummer ist für 12 Monate keine Online-Buchung bei diesem Betrieb mehr möglich. Die Software gleicht dazu bei jeder Buchung E-Mail-Adresse und Telefonnummer mit den als „nicht erschienen“ markierten Terminen dieses Betriebs ab, und zwar nur bei diesem Betrieb. Sie können dann weiter telefonisch oder persönlich buchen. Die Telefonnummer des Betriebs wird Ihnen dabei angezeigt.
Zweck ist der Schutz des Betriebs vor ausgefallenen Terminen, die er nicht neu vergeben kann. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse des Betriebs ist, Termine nicht wiederholt ohne Absage zu verlieren. Die Sperre endet automatisch nach 12 Monaten, spätestens mit der Löschung der Daten (Abschnitt 11).
Sie können dieser Verarbeitung nach Art. 21 DSGVO widersprechen. Wenn Sie meinen, ein Termin wurde zu Unrecht als „nicht erschienen“ markiert (zum Beispiel weil Sie abgesagt hatten oder die Nummer früher einer anderen Person gehörte), wenden Sie sich an den Betrieb. Er kann die Markierung aufheben. Eine Entscheidung allein durch die Software findet nicht statt: Die Markierung setzt immer eine Person, und die Buchung ist weiter auf anderem Weg möglich.

**8. Schutz vor Missbrauch**

Vor dem Absenden löst Ihr Browser eine kurze Rechenaufgabe, deren Ergebnis wir auf dem Server prüfen. Dabei wird kein Konto angelegt, und es wird nichts an einen anderen Anbieter geschickt.
Für 15 Minuten zählt der Server im Arbeitsspeicher, wie oft eine IP-Adresse Buchungen anstößt, und ebenso, wie oft dieselbe Telefonnummer oder E-Mail-Adresse bei diesem Betrieb gebucht wird. Die IP-Adresse wird nicht in Ihren Termin geschrieben. Der Zähler endet nach 15 Minuten oder mit dem Neustart des Prozesses.
Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse des Betriebs und der FLH GmbH ist, die Buchung vor automatisierten und massenhaften Anfragen zu schützen. Sie können widersprechen (Art. 21 DSGVO). Ohne diesen Zähler können wir die Buchung vor Missbrauch nicht schützen und müssten sie gegebenenfalls vorübergehend sperren.

**9. Aufruf der Seite, Speicher im Browser**

Beim Laden prüft die Seite, ob in diesem Browser bereits eine Anmeldung für das Werkzeug besteht. Als Gast wird dabei kein Konto angelegt und nichts zugeordnet. Ein Anmelde-Cookie setzen wir für Gäste nicht. Werbung, Reichweitenmessung, Schriften oder Skripte von Dritten werden nicht geladen.
Der Hoster verarbeitet beim Aufruf Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse) in technischen Protokollen. Das ist nötig, um die Seite auszuliefern und den Betrieb zu sichern (Art. 6 Abs. 1 lit. f DSGVO). Der Hoster löscht diese Protokolle nach seinen Standardfristen kurzfristig. Die Buchungsanwendung speichert sie nicht.
Ein Hinweis am unteren Rand erklärt, dass keine Werbe-Cookies gesetzt werden. Wenn Sie ihn schließen, merkt sich der Browser das lokal unter dem Schlüssel `flh-book-ok`, damit er nicht bei jedem Aufruf wieder erscheint. Der Eintrag enthält keine Buchungsdaten und wird nicht an uns gesendet. Er ist für diese Funktion erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).

**10. Empfänger und Übermittlung in Drittländer**

Ihre Termindaten sieht der Betrieb in seinem Kalender. Technisch verarbeiten sie außerdem als Auftragsverarbeiter oder Unterauftragsverarbeiter:

- FLH GmbH, Ismaning (Betrieb der Anwendung)
- Supabase Inc.: Datenbank und, falls der Betrieb ein Logo oder Mitarbeiterfotos hinterlegt hat, der öffentliche Bildspeicher. Die Datenbank liegt in Frankfurt am Main (EU, Region eu-central-1).
- Vercel Inc.: Hosting der Anwendung. Die Funktionen laufen in Frankfurt am Main (EU).
- Mittwald CM Service GmbH & Co. KG, Espelkamp: E-Mail
- seven communications GmbH & Co. KG, Kiel: SMS
- Google Ireland Limited, Irland: nur wenn der Betrieb seinen Google-Kalender verbunden hat

Supabase Inc. und Vercel Inc. haben ihren Sitz in den USA. Ihre Daten liegen und werden bei uns in der EU verarbeitet. Ein Zugriff durch die Unternehmen aus den USA (zum Beispiel für Support) ist nicht ausgeschlossen. Er wird durch Standardvertragsklauseln nach Art. 46 Abs. 2 lit. c DSGVO abgesichert; eine Kopie bekommen Sie auf Anfrage bei der FLH GmbH. Mittwald, seven und die FLH GmbH verarbeiten in Deutschland. Eine Weitergabe zu Werbezwecken findet nicht statt.

**11. Speicherdauer**

- Gebuchte Termine: Wir löschen Name, E-Mail, Telefonnummer und Notiz **12 Monate nach dem Ende des Termins**. Danach bleiben nur Leistung, Zeit und Preis ohne Namen in der Auswertung des Betriebs.
- Stornierte Termine: **30 Tage nach der Stornierung**.
- Als „nicht erschienen“ markierte Termine: **12 Monate nach dem Termin**. Damit endet auch die Sperre aus Abschnitt 7.
- Der Betrieb kann Ihre Daten auf Ihr Verlangen **sofort** löschen.
- Gesetzliche Aufbewahrungspflichten betreffen dieses Fenster nicht, weil hier keine Rechnungen entstehen. Für Rechnungen des Betriebs gelten dessen eigene Fristen.

Die Frist von 12 Monaten ist nötig, damit der Betrieb Rückfragen und Beanstandungen zum Termin klären und Ansprüche abwehren kann (Art. 6 Abs. 1 lit. f DSGVO).

**12. Ihre Rechte**

Gegenüber dem Betrieb haben Sie das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Datenübertragbarkeit (Art. 20). Soweit die Verarbeitung auf Art. 6 Abs. 1 lit. f DSGVO beruht (Abschnitte 7, 8, 9, 11), haben Sie das Recht auf Widerspruch (Art. 21). Wenn Sie sich an den Betrieb wenden und keine Antwort bekommen, wenden Sie sich an die FLH GmbH (Abschnitt 1).

Es gibt keine automatisierte Entscheidung im Sinne von Art. 22 DSGVO und kein Profiling.

Sie haben das Recht, sich bei einer Aufsichtsbehörde zu beschweren (Art. 77 DSGVO), insbesondere in dem Mitgliedstaat Ihres gewöhnlichen Aufenthaltsorts, Ihres Arbeitsplatzes oder des mutmaßlichen Verstoßes. Für die FLH GmbH ist das Bayerische Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach, zuständig; für den Betrieb die Datenschutzbehörde seines Bundeslandes.

Stand: 30. November 2026

---

## D. Fakten, die vor Livegang belegt sein müssen

Der Text in Abschnitt 10 ist nur richtig, wenn diese Fakten stimmen. Prüfung jeweils in wenigen Minuten:

1. **Supabase-Region.** Dashboard → Project Settings → Infrastructure. Die Region muss `eu-central-1` (Frankfurt) sein. Liegt das Projekt woanders, muss der Satz in Abschnitt 10 auf die tatsächliche Region geändert werden oder das Projekt umgezogen werden (Empfehlung: Frankfurt).
2. **Vercel-Funktionsregion.** In `vercel.json` oder den Projekteinstellungen die Function Region auf `fra1` setzen und prüfen.
3. **Unterauftragsverarbeitung.** Mit Supabase, Vercel, Mittwald und seven.io sind Auftragsverarbeitungsverträge (DPA) abzuschließen oder anzunehmen. Supabase und Vercel bieten ihr DPA im Dashboard zur Annahme. Die Bestätigungen gehören in die Ablage der FLH GmbH.

## E. Weitere Papiere, die derselbe Prüfbedarf betrifft

Diese Texte fehlen und sind keine Gast-Seite, aber ohne sie hängt die Gast-Erklärung rechtlich in der Luft:

1. **Auftragsverarbeitungsvertrag FLH GmbH ↔ Betrieb (Art. 28).** Gegenstand, Dauer, Art der Daten, Weisungsrecht, Vertraulichkeit, technische und organisatorische Maßnahmen (Anlage), Unterauftragsverarbeiter (Anlage), Unterstützung bei Betroffenenrechten, Meldung von Datenpannen innerhalb von 48 Stunden, Löschung und Rückgabe bei Vertragsende, Kontrollrechte. Annahme beim Anlegen des Betriebs (Haken im ersten Login oder Teil des Vertrags).
2. **AGB für die Nutzung des Werkzeugs.** Die Seite `/agb` ist heute ausdrücklich Platzhalter und darf so nicht live bleiben.
3. **Impressum der FLH GmbH** als eigene Seite (`/impressum`), verlinkt im Buchungsfenster und im Mandantenbereich.
4. **Hinweis für den Betrieb zu Mitarbeiterdaten.** Namen und Fotos der Mitarbeiter im Buchungsfenster brauchen eine Grundlage beim Betrieb (§ 26 BDSG, bei Fotos in der Regel Einwilligung). Das gehört in den AVV und in die Betriebserklärung.
5. **Verzeichnis von Verarbeitungstätigkeiten** der FLH GmbH als Auftragsverarbeiter (Art. 30 Abs. 2).
6. **Muster für den Betrieb**: Satz für die eigene Website-Datenschutzerklärung („Buchungsfenster von FLH GmbH, Auftragsverarbeitung, siehe …“), damit auch der Betrieb den Einbau des Fensters richtig erklärt.

---

## F. Reihenfolge

1. Abschnitt B (Code) und die Seite in Abschnitt C umsetzen.
2. Abschnitt D belegen.
3. AVV und AGB in Abschnitt E schreiben und im Konto-Onboarding verankern.
4. Anwaltliche Durchsicht der Fassung C und des AVV vor dem ersten echten Mandanten.
