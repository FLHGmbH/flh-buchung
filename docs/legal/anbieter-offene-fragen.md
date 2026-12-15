# Anbieter: offene Fragen und Antworten

Stand: 15. Dezember 2026. Quelle ist der Code und die Texte in `docs/legal`. Was nur im Konto oder im Vertrag steht, ist `[noch offen]`.

## Vercel

**Frage.** Welcher FLH-Tarif gilt, und ist das DPA angenommen? Das veröffentlichte DPA gilt für Pro und Enterprise.

**Antwort.** Der Tarif ist **Pro**. Im Projekt steht unter Function Regions nur Frankfurt (`fra1`, eu-central-1), als Override. Das DPA ([vercel.com/legal/dpa](https://vercel.com/legal/dpa), Stand 17. März 2026, wirksam ab 31. März 2026) gilt für Pro und Enterprise und wird mit dem Vertrag verbindlich, ohne extra Unterschrift. Die FLH ist für die Kundendaten Verantwortliche oder selbst Auftragsverarbeiterin, Vercel ist Auftragsverarbeiter. Für Kontodaten und Nutzungsdaten ist Vercel selbst verantwortlich.

Die Funktionen laufen in Frankfurt. Das DPA sagt dazu: die Hauptanlagen von Vercel liegen in den USA, eine Verarbeitung ist auch dort und bei Unterauftragnehmern weltweit möglich. Infrastruktur sind AWS, Azure und Google Cloud. Backups werden weltweit gespiegelt. Übermittlungen aus dem EWR laufen über die Standardvertragsklauseln von 2021, irisches Recht, Aufsicht ist die irische Datenschutzkommission. Die Liste der Unterauftragnehmer steht auf [security.vercel.com](https://security.vercel.com). Neue Unterauftragnehmer meldet Vercel nur, wenn man sich unter privacy@vercel.com einträgt. Widerspruch ist innerhalb von fünf Tagen möglich.

Kundendaten sind im Ruhezustand mit AES-256 verschlüsselt und auf dem Weg mit TLS 1.2 oder höher. Besondere Datenkategorien darf man bei Vercel nicht ablegen. Export und Löschen macht der Kunde selbst. Nach Vertragsende löscht Vercel die Kundendaten in einer angemessenen Frist. Eine feste Tageszahl nennt das DPA nicht. Gesetzliche Aufbewahrung kann bleiben.

## Supabase

**Frage.** Wo liegt die Datenbank, wo liegen die Backups, wie lange werden Backups behalten, und gibt es Zugriffe aus Drittländern?

**Antwort.** Projekt „FLH Kalender Tool“, Tarif **Pro**. Die Region ist **eu-west-1, West EU (Irland)**, nicht Frankfurt. Die Gast-Erklärung, die `eu-central-1` nennt, stimmt damit nicht.

Datenbank, Auth und Storage liegen in dieser Region. Tägliche physische Backups laufen um Mitternacht der Projektregion. Im Dashboard liegen Sicherungen vom 8. bis 15. Dezember 2026. Beim Pro-Tarif behält Supabase die letzten 7 Tage. Laut DPA liegen diese Backups in derselben Region wie die Datenbank, also in Irland. Dateien aus dem Storage (Logos, Mitarbeiterfotos) sind in den Datenbank-Backups nicht enthalten.

Das DPA ([supabase.com/legal/customer-resources/data-processing-addendum](https://supabase.com/legal/customer-resources/data-processing-addendum)) gilt mit dem Kundenvertrag. Für die Gastdaten ist der Betrieb verantwortlich, die FLH Auftragsverarbeiterin und Supabase Unterauftragsverarbeiter. Datenbank und Backups bleiben in Irland. Metadaten, Systemlogs, Telemetrie und Support können woanders verarbeitet werden, der Support auch außerhalb der EU. Übermittlungen laufen über die Standardvertragsklauseln von 2021, irisches Recht, Gerichte in Irland. Nach dem Löschen des Projekts löscht Supabase die Daten einschließlich der Backups innerhalb von 30 Tagen. Systemlogs dürfen bis zu 365 Tage bleiben.

Beim Passwort-Reset geht die E-Mail-Adresse an die Supabase-Admin-API (`generate_link`). Die Mail selbst verschickt Supabase nicht.

## Mittwald

**Frage.** Deckt der bestehende AVV sämtliche SMTP-Verarbeitungen ab, einschließlich der Passwort-Reset-Mails?

**Antwort.** Es liegt ein AVV vom 18. Juni 2018 vor, gültig ohne Unterschrift. Auftraggeber ist **FLH Network**, B. Hayati, Konrad-Zuse-Platz 8, 81829 München. Auftragnehmer ist die Mittwald CM Service GmbH & Co. KG, Espelkamp.

Gegenstand ist Hosting von Servern und den Anwendungen darauf, plus Administration und Support. Als Art der Verarbeitung ist das Übermitteln per E-Mail von Nachrichten genannt, ohne Beschränkung auf Terminmails. Die Passwort-Mail läuft über denselben SMTP-Weg wie die Terminmails (`SMTP_HOST`): Empfänger, Betreff, Text und Link. Die Anwendung legt kein Mailarchiv an. Eine eigene Zeile für SMTP oder für Passwort-Mails gibt es nicht. Unter „Sonstige Daten“ ist nichts eingetragen. Betroffene sind unter anderem Beschäftigte, Webseitenbesucher sowie Kunden und Interessenten des Auftraggebers. Gäste der Salons und die Login-Nutzer stehen nicht eigens da.

Die Verarbeitung bleibt in der EU oder im EWR. Ein Drittland braucht vorherige Zustimmung. Unterauftragnehmer stehen auf [mittwald.de/unsere-dienstleister](https://www.mittwald.de/unsere-dienstleister/). Neue kommen nur mit vorheriger Information und Einspruchsrecht. Datenschutzbeauftragter damals: Andreas Durnio, datenschutz@mittwald.de. Backups hält Mittwald tarifabhängig mindestens vom Vortag. Bei Root-Servern sichert der Auftraggeber selbst.

## seven.io

**Frage.** Liegt ein AVV vor? Welche Unterauftragnehmer gibt es? Welche Löschfrist gilt für das Journal? Welche internationalen Zustellwege gibt es?

**Antwort.** Es gilt der Standard-AVV der seven communications GmbH & Co. KG, Kiel, Version 2.3, Stand Oktober 2026. Er wird mit dem Kundenkonto elektronisch angenommen, eine separate Unterschrift ist nicht nötig.

Die Anwendung schickt Rufnummer und Text an `gateway.seven.io` und speichert selbst kein Journal. Im seven-Konto steht die automatische Journal-Löschung auf **nach 7 Tagen**. Der AVV nennt als Standard 90 Tage. Die Kontoeinstellung geht vor. Die Ländervorwahl im Konto ist 49. Die Anwendung filtert Zielländer nicht.

Unterauftragnehmer stehen in [seven.io/de/subunternehmer](https://www.seven.io/de/subunternehmer/) und gelten mit dem AVV als genehmigt. Änderungen kündigt seven 30 Tage vorher an, Widerspruch ist in der Frist möglich. Mobilfunkbetreiber, die nur zustellen, sind keine Unterauftragnehmer.

Die Verarbeitung bleibt in der EU oder im EWR. Eine SMS ins Ausland geht mit Rufnummer und Text an den Mobilfunkanbieter im Empfängerland. Dafür nennt der AVV Art. 49 Abs. 1 lit. b DSGVO. Welches Land das ist, entscheidet die Rufnummer, die der Betrieb speichert. Für andere Drittlandfälle nennt Anhang D Angemessenheitsbeschluss oder die Standardvertragsklauseln von 2021.

## Google und Microsoft

**Frage.** Wer ist Kontoinhaber, wer ist vertraglich zuständig, welche Datenfelder gehen hinüber, und wie wird gelöscht?

**Antwort.** Die OAuth-Anwendung für Google liegt in einem FLH-Konto in der Google Cloud Console. Die Microsoft-Anwendung wird von Previder oder dem IT-Dienstleister administriert. Previder ist ein IT-Dienstleister und Microsoft-Partner (CSP). Ein zentrales FLH-Kalenderkonto gibt es nicht. Verbunden wird das Konto, mit dem sich der Betrieb anmeldet. Die Termine liegen in diesem Konto, nicht im Cloud-Projekt der FLH. Die Anwendung legt dort keine Gastdaten ab.

Verantwortlich für die Kopie im Kalender ist der Betrieb. Ist das Konto Google Workspace oder Microsoft 365, ist Google beziehungsweise Microsoft Auftragsverarbeiter dieses Kontos. Das Cloud-DPA ([cloud.google.com/terms/data-processing-addendum](https://cloud.google.com/terms/data-processing-addendum)) sagt: Google ist Auftragsverarbeiter, der Kunde ist Verantwortlicher oder selbst Auftragsverarbeiter. Kundendaten darf Google in jedem Land verarbeiten, in dem Google oder ein Unterauftragnehmer Anlagen hat. Das Microsoft-DPA ([Products and Services Data Protection Addendum](https://www.microsoft.com/licensing/docs/view/Microsoft-Products-and-Services-Data-Protection-Addendum-DPA)) gilt für die Microsoft-365-Dienste des Postfachinhabers. Bei einem privaten Konto verarbeitet der Anbieter es nach seiner eigenen Datenschutzerklärung. Welches der beiden der Betrieb nutzt, steht im Code nicht.

Übertragen wird derselbe Termin: Name, Leistung, Mitarbeiter, Telefon, E-Mail, Notiz, Beginn und Ende. Google darf die Kalenderliste lesen und Termine schreiben (`calendar.calendarlist.readonly`, `calendar.events`). Microsoft darf `Calendars.ReadWrite`, `offline_access` und `User.Read`. `User.Read` liest die Anmeldeadresse (`mail`, `userPrincipalName`). Das Refresh-Token liegt verschlüsselt in der Datenbank.

Der tägliche Löschlauf zieht vorhandene Google- und Outlook-Termine nach. Beim Trennen löscht die Anwendung die Termine im verbundenen Kalender und entfernt die Verbindung lokal. Bei Google wird das Token zusätzlich unter `oauth2.googleapis.com/revoke` widerrufen. Bei Microsoft wird das Token nur lokal gelöscht. Der Betrieb kann die App in seinem Microsoft-Konto selbst entfernen. Fehlt die Admin-Zustimmung, sperrt die Firmen-IT die Verbindung.

Bei Google bleibt ein gelöschter Termin 30 Tage im Papierkorb dieses Kalenders, danach ist er weg. Wer den Kalender bearbeiten darf, kann ihn vorher wiederherstellen oder endgültig löschen. Die API kann den Papierkorb nicht leeren. Bis dahin kann der Termin noch mit dem Status „cancelled“ auftauchen. Quelle: [Google-Kalender-Hilfe](https://support.google.com/calendar/answer/37113).

Bei Microsoft nimmt Graph den Termin aus dem Kalender. In Exchange Online bleiben Kalendereinträge in den wiederherstellbaren Elementen und werden standardmäßig nach 120 Tagen gelöscht. Andere gelöschte Elemente bleiben 14 Tage, ein Administrator kann das bis auf 30 Tage setzen. Eine Haltepflicht stoppt diese Löschung. Kalenderdiagnoseprotokolle löscht Microsoft nach 31 Tagen. Quellen: [Recoverable Items](https://learn.microsoft.com/en-us/exchange/security-and-compliance/recoverable-items-folder/recoverable-items-folder), [Calendar diagnostic logs](https://learn.microsoft.com/en-us/troubleshoot/exchange/calendars/cdl/get-calendar-diagnostic-logs).
