import { useEffect, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { guestVars } from "../../server/brand.ts";
import { api, useApi, type ApiErr, type Bootstrap } from "./api";
import { Modal } from "./ui";

const STAND = "21. Oktober 2026";
const STAND_GAST = "2. Dezember 2026";

export function MandantPrivacy() {
  return (
    <>
      <p>
        Diese Hinweise gelten für das Buchungswerkzeug Kalendaa (FLH DIGITAL), also für Anmeldung, Mandantenkonto und Kalender.
        Sie gelten für Sie als Mandant. Was Ihre Gäste im Buchungsfenster erfahren, steht in einer eigenen Erklärung auf der Buchungsseite.
      </p>

      <h2>Verantwortlicher</h2>
      <p>
        Verantwortlich für Ihre Kontodaten ist die FLH GmbH, Carl-Zeiss-Ring 17, 85737 Ismaning, Telefon +49 89 4111 901 10,
        E-Mail mail@flh-mediadigital.de. Geschäftsführer sind Frough Hamid und Leon Hamid. Ein Datenschutzbeauftragter ist nicht benannt.
      </p>

      <h2>Kontodaten</h2>
      <p>Wenn wir Ihr Mandantenkonto anlegen und Sie sich anmelden, verarbeiten wir:</p>
      <ul>
        <li>Name und E-Mail-Adresse der anmeldeberechtigten Person</li>
        <li>das Passwort, ausschließlich als Prüfwert beim Anmeldedienst, nie im Klartext</li>
        <li>Ihre Rolle (Mandant) und die Zuordnung zu Ihrem Betrieb</li>
        <li>den Namen des Betriebs, Zeitzone, Leistungen, Preise, Kategorien und Öffnungszeiten</li>
      </ul>
      <p>
        Zweck ist der Vertrag über die Bereitstellung des Werkzeugs: Konto einrichten, Anmeldung prüfen, Kalender und Buchungsmaske betreiben.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Name, E-Mail und Passwort sind dafür erforderlich. Ohne diese Angaben gibt es kein Konto.
      </p>

      <h2>Anmeldung und Sitzung</h2>
      <p>
        Die Anmeldung läuft über Supabase Auth. Nach erfolgreicher Anmeldung setzen wir ein Sitzungs-Cookie mit dem Namen <code>sid</code>.
        Es enthält einen zufälligen Sitzungsschlüssel, ist nur über HTTP lesbar (httpOnly), im Live-Betrieb nur über eine verschlüsselte Verbindung gültig (secure) und auf SameSite=Lax gesetzt.
        In der Datenbank liegt nur ein Prüfwert dieses Schlüssels, zusammen mit der Ablaufzeit. Die Sitzung gilt sieben Tage, bis zur Abmeldung oder bis das Passwort neu gesetzt wird.
      </p>
      <p>
        Beim Zurücksetzen des Passworts schicken wir eine E-Mail mit einem einmaligen Link des Anmeldedienstes. Der darin enthaltene Zugriffsschlüssel wird im Sitzungsspeicher des Browsers unter dem Schlüssel <code>flh-recovery</code> gehalten, bis das neue Passwort gespeichert ist, eine Anmeldung oder Abmeldung im selben Tab erfolgt oder der Tab geschlossen wird.
      </p>
      <p>
        Zum Schutz vor Fehlversuchen merken wir uns für 15 Minuten im Arbeitsspeicher des Servers, wie oft eine IP-Adresse Anmeldung, Passwort-Mail oder Passwort-Setzen aufgerufen hat.
        Die IP-Adresse wird dafür nicht in die Datenbank geschrieben und nicht mit Ihrem Konto verknüpft. Nach 15 Minuten oder mit dem Neustart des Prozesses ist der Zähler weg.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse ist, Anmeldungen vor Ausprobieren von Passwörtern zu schützen.
        Sie können dieser Verarbeitung nach Art. 21 DSGVO widersprechen. Weil der Schutz ohne diesen Zähler nicht funktioniert, können wir die Anmeldung dann vorübergehend sperren.
      </p>

      <h2>Daten, die Sie für Ihren Betrieb eintragen</h2>
      <p>
        Namen und Fotos Ihrer Mitarbeiter, Ihr Logo, Abwesenheiten und die Termine Ihrer Gäste (Name, E-Mail, Telefon, Notiz, Leistung, Zeitpunkt, Status) speichern wir, weil Sie das im Kalender so anlegen oder weil ein Gast sie im Buchungsfenster einträgt.
        Verantwortlich für diese Daten gegenüber Mitarbeitern und Gästen sind Sie. Wir verarbeiten sie nur in Ihrem Auftrag und nach Ihrer Weisung, um Kalender, Buchungsmaske und die dazugehörigen E-Mails und SMS bereitzustellen (Art. 28 DSGVO).
        Fotos und Logo liegen in einem öffentlich abrufbaren Speicher, weil das Buchungsfenster sie anzeigt.
      </p>
      <p>
        Sie sind dafür zuständig, Ihre Mitarbeiter über Namen und Foto im Buchungsfenster zu informieren und Ihren Gästen die Erklärung im Buchungsfenster zur Verfügung zu stellen. Die Erklärung der Gäste nennt Ihren Betrieb als Verantwortlichen.
      </p>

      <h2>E-Mail</h2>
      <p>
        Passwort-Links versendet der Anmeldedienst Supabase. Buchungscodes und Bestätigungen an Gäste versendet im Live-Betrieb der SMTP-Dienst Mittwald CM Service GmbH &amp; Co. KG, Espelkamp.
        Die Anwendung selbst legt kein Mailarchiv an. Der Versanddienst verarbeitet Empfänger, Betreff und Inhalt, soweit das für die Zustellung nötig ist.
      </p>

      <h2>Empfänger</h2>
      <p>Wir geben Ihre Daten nicht weiter, außer an die Dienstleister, die den Betrieb technisch tragen:</p>
      <ul>
        <li>Supabase Inc., USA: Datenbank, Anmeldung und Bildspeicher</li>
        <li>Vercel Inc., USA: Hosting der Anwendung. Beim Aufruf können dort Verbindungsdaten anfallen (IP-Adresse, Zeitpunkt, aufgerufene Adresse). Die Anwendung speichert diese Protokolle nicht</li>
        <li>Mittwald CM Service GmbH &amp; Co. KG, Espelkamp: Versand der Buchungsmails</li>
      </ul>
      <p>
        Supabase und Vercel sitzen in den USA. Ob ein konkretes Projekt in der EU oder in den USA liegt, hängt von dessen Region ab.
        Soweit personenbezogene Daten in die USA übermittelt werden, geschieht das auf Grundlage eines Angemessenheitsbeschlusses, soweit der Empfänger darunter fällt, sonst auf Grundlage von Standardvertragsklauseln nach Art. 46 DSGVO.
        Mittwald verarbeitet in Deutschland.
      </p>

      <h2>Speicherdauer</h2>
      <p>
        Kontodaten speichern wir für die Dauer des Vertrags über das Werkzeug. Sitzungen enden nach sieben Tagen oder mit der Abmeldung, abgelaufene Sitzungen werden täglich gelöscht.
        Der Zähler zur Anmeldebegrenzung liegt 15 Minuten im Arbeitsspeicher. Mitarbeiter, Leistungen und Bilder bleiben gespeichert, bis Sie sie ändern oder löschen oder das Mandantenkonto endet.
        Die Angaben von Gästen löschen wir automatisch einmal täglich: bei gebuchten Terminen 60 Tage nach dem Ende des Termins, bei stornierten Terminen 14 Tage nach dem Ende des ursprünglich gebuchten Termins, bei als „nicht erschienen“ markierten Terminen 12 Monate nach dem Termin.
        Dabei werden Name, E-Mail, Telefonnummer, Notiz und die Schlüssel zum Verschieben und Bestätigen entfernt. Leistung, Zeit, Person und Status bleiben ohne Namen in Ihrer Auswertung. Auf Verlangen eines Gastes können Sie seine Daten im Kalender sofort löschen oder als JSON-Datei ausgeben.
        Die Notiz im Buchungsfenster ist freiwillig. Gesundheitsangaben gehören nicht hinein.
        Abwesenheiten Ihrer Mitarbeiter mit dem Grund „Krankheit“ werden nach ihrem Ende auf „Abwesend“ gesetzt, alle Abwesenheiten 12 Monate nach ihrem Ende gelöscht.
        Neue Buchungen brauchen keinen Code. Ein älterer offener Code verfällt nach 15 Minuten, der Termin wird dann storniert.
        Endet der Vertrag, stellen wir Ihnen alle Daten Ihres Betriebs als Datei bereit. Danach wird der Betrieb deaktiviert, und nach spätestens 15 Tagen löschen wir Termine, Mitarbeiter, Leistungen, Bilder, die Google-Verbindung und die Logins, auch beim Anmeldedienst. Sicherungskopien des Datenbankanbieters laufen nach 7 Tagen aus.
      </p>

      <h2>Rechte</h2>
      <p>
        Sie haben das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung und Datenübertragbarkeit (Art. 15 bis 20 DSGVO) sowie, soweit wir uns auf ein berechtigtes Interesse stützen, das Recht auf Widerspruch nach Art. 21 DSGVO.
        Eine Einwilligung holen wir für diese Verarbeitungen nicht ein. Ein Widerruf einer Einwilligung ist deshalb hier nicht der passende Weg.
        Es gibt keine automatisierte Entscheidung und kein Profiling nach Art. 22 DSGVO.
      </p>
      <p>
        Für die Daten Ihrer Gäste und Mitarbeiter nehmen Sie die Betroffenenrechte als Verantwortlicher selbst wahr. Wir unterstützen Sie dabei im Rahmen der Auftragsverarbeitung.
      </p>
      <p>
        Beschwerde können Sie bei einer Aufsichtsbehörde einlegen, insbesondere beim Bayerischen Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach.
      </p>

      <h2>Cookies im Mandantenbereich</h2>
      <p>
        Das Cookie <code>sid</code> ist für die Anmeldung erforderlich. Dafür brauchen wir keine Einwilligung (§ 25 Abs. 2 Nr. 2 TDDDG).
        Werbung, Reichweitenmessung und Cookies Dritter setzen wir nicht.
      </p>
      <p className="note">Stand: {STAND}</p>
    </>
  );
}

type Betrieb = { name: string; address?: string; email?: string; phone?: string; website?: string };

// Eine Stelle, die noch eine Tatsache braucht. Sichtbar markiert, damit sie vor dem Livegang nicht übersehen wird.
function Ph({ children }: { children: ReactNode }) {
  return <mark className="ph">[Platzhalter: {children}]</mark>;
}

export function GuestPrivacy({ tenant }: { tenant: Betrieb | null }) {
  const general = !tenant;
  const name = tenant?.name ?? "";
  const address = tenant?.address?.trim().replace(/\s*\n+\s*/g, ", ") ?? "";
  const email = tenant?.email?.trim() ?? "";
  const phone = tenant?.phone?.trim() ?? "";
  const site = tenant?.website?.trim() ?? "";
  const siteHref = site && /^https?:\/\//i.test(site) ? site : site ? `https://${site}` : "";
  return (
    <>
      <p>
        {general
          ? "Diese Hinweise gelten für Sie als Gast, wenn Sie bei einem Betrieb in dessen Buchungsfenster einen Termin buchen, verschieben oder absagen. Das ist die allgemeine Fassung. In Ihrem Buchungsfenster finden Sie über „Datenschutzerklärung-Buchungssystem“ dieselbe Erklärung mit Name und Kontaktdaten Ihres Betriebs."
          : `Diese Hinweise gelten für Sie als Gast, wenn Sie bei ${name} in diesem Fenster einen Termin buchen, verschieben oder absagen.`}
        {" "}Die Erklärung des Software-Kontos des Betriebs ist eine andere Seite und betrifft Sie nicht.
        Was die Website des Betriebs außerhalb dieses Fensters verarbeitet, etwa eigene Statistik, steht in deren eigener Datenschutzerklärung.
      </p>

      <h2>1. Verantwortlicher</h2>
      <p>
        {general
          ? "Verantwortlich für Ihre Termindaten ist der Betrieb, bei dem Sie den Termin buchen (im Folgenden „der Betrieb“). Name und Kontaktdaten des Betriebs stehen in der Erklärung in Ihrem Buchungsfenster (Link „Datenschutzerklärung-Buchungssystem“) und im Impressum seiner Website."
          : `Verantwortlich für Ihre Termindaten ist ${name} (im Folgenden „der Betrieb“).`}
        {general ? null : address || email || phone ? (
          <>
            {" "}Kontakt:{" "}
            {[address, email ? `E-Mail ${email}` : "", phone ? `Telefon ${phone}` : ""].filter(Boolean).join(", ")}.
          </>
        ) : (
          <>
            {" "}Die Kontaktdaten des Betriebs stehen im Impressum seiner Website{siteHref ? " (Link unten)" : ""}.
          </>
        )}
        {siteHref ? (
          <>
            {" "}Impressum und Homepage des Betriebs: <a href={siteHref} target="_blank" rel="noreferrer">{site}</a>.
          </>
        ) : null}
      </p>
      <h2>2. Welche Daten und wozu</h2>
      <p>Wenn Sie einen Termin buchen, verarbeiten wir:</p>
      <ul>
        <li>
          Ihren Namen und Ihre Telefonnummer. Beides ist erforderlich: Der Name ordnet den Termin Ihnen zu, die Telefonnummer dient der SMS-Bestätigung, der SMS-Erinnerung und Rückfragen zum Termin.
          Ohne diese Angaben kann der Termin nicht gebucht werden.
        </li>
        <li>Ihre E-Mail-Adresse, wenn Sie sie eintragen. Sie ist freiwillig. Ohne sie bekommen Sie Bestätigung, Erinnerung und Änderungen nur per SMS.</li>
        <li>
          eine Notiz, wenn Sie sie eintragen (freiwillig), zum Beispiel dass Sie später kommen.
          Bitte keine Gesundheitsangaben, zum Beispiel Allergie, Schwangerschaft oder Haut. Solche Angaben werden nicht abgefragt.
        </li>
        <li>die gewählte Leistung, die gewünschte Person, Beginn und Ende, eine Buchungsnummer, einen zufälligen Link zum Verschieben oder Absagen und den Status (bestätigt, storniert, nicht erschienen)</li>
      </ul>
      <p>
        Buchen Sie für eine andere Person, zum Beispiel für ein Kind, tragen Sie deren Namen und Ihre eigene Telefonnummer ein. Informieren Sie diese Person bitte über diese Erklärung.
      </p>
      <p>
        Namen und Fotos der auswählbaren Personen und das Logo legt der Betrieb an. Das sind Angaben zu seinen Mitarbeitern und zu ihm selbst, nicht zu Ihnen.
        Sie liegen in einem öffentlich abrufbaren Speicher, weil dieses Fenster sie anzeigt.
      </p>
      <p>
        Zweck ist die Vereinbarung und Durchführung des Termins: speichern, bestätigen, daran erinnern, Verschieben und Absagen ermöglichen und Rückfragen beantworten.
        Rechtsgrundlage dafür ist Art. 6 Abs. 1 lit. b DSGVO (Vertrag oder vorvertragliche Maßnahme auf Ihre Anfrage). Dafür brauchen Sie keine Einwilligung.
        Die Notiz ist freiwillig. Tragen Sie dort etwas ein, gilt dafür dieselbe Rechtsgrundlage.
      </p>

      <h2>3. E-Mail</h2>
      <p>
        Haben Sie eine E-Mail-Adresse angegeben, erhalten Sie sofort eine Bestätigung. Sie enthält Ihren Namen, die Leistung, gegebenenfalls die Person, die Uhrzeit, den Namen des Betriebs,
        einen Link zum Verschieben oder Absagen und eine Kalenderdatei (termin.ics) mit denselben Angaben.
        Wurde der Termin mehr als 24 Stunden im Voraus gebucht, erhalten Sie 24 Stunden vorher eine Erinnerung. Verschieben oder sagen Sie über den Link ab, erhalten Sie eine Mitteilung dazu. Auf Wunsch des Betriebs bekommt auch der Betrieb eine E-Mail, wenn Sie online buchen, verschieben oder absagen. Sie enthält Ihren Namen, Ihre Telefonnummer, Ihre E-Mail-Adresse (falls angegeben), die Termindaten und Ihre Notiz (nur bei neuer Buchung).
        Diese Nachrichten gehören zur Durchführung des Termins. Es ist keine Werbung.
      </p>
      <p>
        Den Versand übernimmt die Mittwald CM Service GmbH &amp; Co. KG, Espelkamp (Deutschland), über den Mailserver der FLH GmbH.
        Die Anwendung legt kein Mailarchiv an. Der Versanddienst verarbeitet Empfänger, Betreff und Inhalt nur, soweit es für die Zustellung nötig ist.
      </p>

      <h2>4. SMS</h2>
      <p>
        Die Bestätigung geht immer als SMS an Ihre Telefonnummer, auch wenn Sie eine E-Mail angegeben haben. Sie nennt die Leistung, gegebenenfalls die Person, die Uhrzeit und den Link zum Verschieben oder Absagen.
        Wurde der Termin mehr als 24 Stunden im Voraus gebucht, erhalten Sie 24 Stunden vorher immer eine Erinnerungs-SMS.
        Die Anwendung selbst legt kein SMS-Archiv an.
      </p>
      <p>
        Den Versand übernimmt die seven communications GmbH &amp; Co. KG, Willestraße 4–6, 24103 Kiel (seven.io), als Unterauftragsverarbeiter der FLH GmbH.
        seven verarbeitet Ihre Rufnummer und den Inhalt der SMS innerhalb der Europäischen Union beziehungsweise des Europäischen Wirtschaftsraums.
        Zur Zustellung, Abrechnung und Klärung von Reklamationen führt seven ein Protokoll mit Rufnummer, Zeitpunkt, Zustellstatus, Mobilfunkanbieter und Kosten. Es enthält auch den Text der SMS, also Leistung, Zeit und den Link zum Verschieben oder Absagen. Es wird nach 7 Tagen automatisch gelöscht.
      </p>
      <p>
        Haben Sie eine Rufnummer außerhalb des EWR angegeben, geht die SMS zur Zustellung an den Mobilfunkanbieter im Empfängerland. Grundlage ist Art. 49 Abs. 1 lit. b DSGVO: Die Übermittlung ist nötig, damit Sie die Nachricht zu Ihrem Termin erhalten.
      </p>

      <h2>5. Verschieben und Absagen</h2>
      <p>
        Der Link in E-Mail und SMS öffnet eine Seite nur für diesen Termin. Der Schlüssel in der Adresse ist zufällig.
        In der Datenbank liegt nur ein Prüfwert dieses Schlüssels. Daraus lässt sich der Link nicht zurückrechnen.
        In der Nachricht steht der Link, weil Sie ihn sonst nicht öffnen können. Wer ihn hat, kann den Termin verschieben oder absagen. Geben Sie ihn deshalb nicht weiter. Die Seite zeigt die Kontaktdaten, die der Betrieb hinterlegt hat.
      </p>

      <h2>6. Kalender des Betriebs</h2>
      <p>
        Hat der Betrieb seinen Kalender mit Google verbunden, übernimmt er den Termin dorthin: Ihren Namen, Ihre Telefonnummer, E-Mail, die Notiz, falls eine eingetragen ist, die Leistung, die Person und die Uhrzeit.
        Verantwortlich für diese Übernahme ist der Betrieb. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, soweit der Betrieb den Termin in seinem eigenen Kalender führt. Empfänger ist Google Ireland Limited, Irland. Google kann die Daten auch in den USA verarbeiten, auf Grundlage der Standardvertragsklauseln nach Art. 46 DSGVO oder des EU-US-Datenschutzrahmens.
        Ohne diese Verbindung bleibt der Termin im Kalender des Betriebs.
        Werden Angaben gelöscht oder läuft eine Frist aus Abschnitt 11 ab, schreibt derselbe Löschlauf den Eintrag im Google-Kalender fort oder entfernt ihn.
        Was dieser Lauf in der verfügbaren Zeit nicht schafft, bleibt markiert und wird im nächsten Lauf nachgezogen.
        Wechselt der Betrieb den Kalender, werden die bisherigen Einträge im alten Kalender gelöscht.
      </p>

      <h2>7. Sperre der Online-Buchung nach nicht wahrgenommenem Termin</h2>
      <p>
        Erscheint ein Gast nicht zu einem gebuchten Termin und sagt auch nicht ab, kann der Betrieb den Termin als „nicht erschienen“ markieren. Das entscheidet eine Person des Betriebs, nicht die Software.
        Folge der Markierung: Mit derselben E-Mail-Adresse oder Telefonnummer ist bei diesem Betrieb für 12 Monate keine Online-Buchung mehr möglich.
        Dazu gleicht die Software bei jeder Buchung E-Mail-Adresse und Telefonnummer mit den als „nicht erschienen“ markierten Terminen dieses einen Betriebs ab. Sie können weiter telefonisch oder persönlich buchen. Die Telefonnummer des Betriebs wird Ihnen dann angezeigt.
      </p>
      <p>
        Zweck ist der Schutz des Betriebs vor Terminen, die ausfallen, ohne dass er sie neu vergeben kann. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse des Betriebs ist, nicht wiederholt Termine ohne Absage zu verlieren.
        Die Sperre endet nach 12 Monaten, spätestens mit der Löschung der Daten (Abschnitt 11).
        Sie können nach Art. 21 DSGVO widersprechen. Wurde ein Termin Ihrer Meinung nach zu Unrecht als „nicht erschienen“ markiert, etwa weil Sie abgesagt hatten oder die Nummer früher einer anderen Person gehörte, wenden Sie sich an den Betrieb. Er kann die Markierung aufheben.
      </p>

      <h2>8. Schutz vor Missbrauch</h2>
      <p>
        Vor dem Absenden löst Ihr Browser eine kurze Rechenaufgabe, deren Ergebnis wir auf unserem Server prüfen. Dabei wird kein Konto angelegt, und es wird nichts an einen anderen Anbieter geschickt.
      </p>
      <p>
        Für 15 Minuten zählt der Server im Arbeitsspeicher, wie oft eine IP-Adresse Buchungen anstößt, und ebenso, wie oft dieselbe Telefonnummer oder E-Mail-Adresse bei diesem Betrieb gebucht wird.
        Die IP-Adresse wird nicht in Ihren Termineintrag geschrieben. Der Zähler endet nach 15 Minuten oder mit dem Neustart des Prozesses.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Das berechtigte Interesse des Betriebs und der FLH GmbH ist, die Buchung vor automatisierten und massenhaften Anfragen zu schützen.
        Sie können widersprechen (Art. 21 DSGVO). Ohne diesen Zähler können wir die Buchung vor Missbrauch nicht schützen und müssten sie gegebenenfalls vorübergehend sperren.
      </p>

      <h2>9. Aufruf der Seite und Speicher im Browser</h2>
      <p>
        Beim Laden prüft die Seite, ob in diesem Browser schon eine Anmeldung für das Werkzeug besteht. Als Gast wird dabei kein Konto angelegt und nichts zugeordnet.
        Ein Anmelde-Cookie setzen wir für Gäste nicht. Werbung, Reichweitenmessung sowie Schriften oder Skripte von Dritten werden nicht geladen.
      </p>
      <p>
        Der Hoster verarbeitet beim Aufruf Verbindungsdaten (IP-Adresse, Zeitpunkt, aufgerufene Adresse) in technischen Protokollen. Das ist nötig, um die Seite auszuliefern und den Betrieb zu sichern (Art. 6 Abs. 1 lit. f DSGVO).
        Die Buchungsanwendung speichert diese Protokolle nicht.
        Vercel speichert diese Protokolle höchstens 14 Tage.
      </p>
      <p>
        Ein Hinweis am unteren Rand erklärt, dass keine Werbe-Cookies gesetzt werden. Wenn Sie ihn schließen, merkt sich der Browser das lokal unter dem Schlüssel <code>flh-book-ok</code>, damit er nicht bei jedem Aufruf wieder erscheint.
        Dieser Eintrag enthält keine Buchungsdaten und wird nicht an uns gesendet. Er ist für diese Funktion erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).
      </p>

      <h2>10. Empfänger und Übermittlung in Drittländer</h2>
      <p>Ihre Termindaten sieht der Betrieb in seinem Kalender. Technisch verarbeiten sie außerdem als Auftragsverarbeiter oder Unterauftragsverarbeiter:</p>
      <ul>
        <li>FLH GmbH, Ismaning: Betrieb der Anwendung</li>
        <li>Supabase Inc., USA: Datenbank und, falls der Betrieb ein Logo oder Mitarbeiterfotos hinterlegt hat, der öffentliche Bildspeicher</li>
        <li>Vercel Inc., USA: Hosting der Anwendung</li>
        <li>Mittwald CM Service GmbH &amp; Co. KG, Espelkamp: E-Mail, wenn Sie eine Adresse angegeben haben</li>
        <li>seven communications GmbH &amp; Co. KG, Kiel: SMS an Ihre Telefonnummer</li>
        <li>Google Ireland Limited, Irland: nur wenn der Betrieb seinen Google-Kalender verbunden hat</li>
      </ul>
      <p>
        Die Datenbank samt Sicherungskopien liegt in Irland (Europäische Union). Die Anwendung läuft bei Vercel in Frankfurt am Main (Deutschland).
        Supabase Inc. und Vercel Inc. haben ihren Sitz in den USA. Beide können Verwaltungs-, Verbindungs- und Protokolldaten sowie Daten für Support und Betrieb auch in den USA verarbeiten, und ein Zugriff aus den USA ist nicht ausgeschlossen.
        Das ist durch die Standardvertragsklauseln der EU-Kommission (Durchführungsbeschluss (EU) 2021/914, Art. 46 Abs. 2 lit. c DSGVO) abgesichert, die Teil der Auftragsverarbeitungsverträge mit Supabase und Vercel sind. Eine Kopie erhalten Sie auf Anfrage bei der FLH GmbH.
        Mittwald verarbeitet in Deutschland, seven innerhalb der EU beziehungsweise des EWR, die FLH GmbH in Deutschland. Eine Weitergabe zu Werbezwecken findet nicht statt.
      </p>

      <h2>11. Speicherdauer</h2>
      <p>Die Software löscht Ihre Angaben automatisch, einmal täglich:</p>
      <ul>
        <li>Gebuchte Termine: Name, E-Mail, Telefonnummer und Notiz werden <strong>60 Tage nach dem Ende des Termins</strong> gelöscht. Danach bleiben nur Leistung, Zeit und Preis ohne Namen in der Auswertung des Betriebs.</li>
        <li>Stornierte Termine: <strong>14 Tage nach dem Ende des ursprünglich gebuchten Termins</strong>.</li>
        <li>Als „nicht erschienen“ markierte Termine: <strong>12 Monate nach dem Termin</strong>. Damit endet auch die Sperre aus Abschnitt 7.</li>
        <li>Auf Ihr Verlangen löscht der Betrieb Ihre Daten sofort. Das gilt für alle Termine bei diesem Betrieb mit Ihrer E-Mail-Adresse oder Telefonnummer. Hat der Betrieb noch einen kommenden Termin für Sie vorgemerkt, wird dieser zuerst storniert. Dieselbe Stelle gibt Ihnen auf Verlangen eine JSON-Datei mit Name, E-Mail, Telefon, Notiz, Leistung, Person, Zeit und Status (Auskunft und Datenübertragbarkeit). Schlüssel und interne Kennungen stehen nicht darin.</li>
        <li>Das Protokoll von seven (Abschnitt 4) wird nach 7 Tagen automatisch gelöscht.</li>
      </ul>
      <p>
        Die 60 Tage nach einem gebuchten Termin reichen für Rückfragen zum Termin. Die 12 Monate bei „nicht erschienen“ sind nötig, damit der Betrieb die Sperre aus Abschnitt 7 halten und Ansprüche abwehren kann (Art. 6 Abs. 1 lit. f DSGVO).
        Endet der Vertrag des Betriebs mit der FLH GmbH, werden alle Daten des Betriebs, einschließlich Ihrer Termindaten, nach Rückgabe an den Betrieb innerhalb von 15 Tagen gelöscht.
        Der Datenbankanbieter legt täglich eine Sicherungskopie der Datenbank an und hält sie 7 Tage vor. Gelöschte Daten verschwinden deshalb spätestens 7 Tage nach der Löschung auch aus den Sicherungskopien.
        Bilder (Logo, Mitarbeiterfotos) liegen nicht in diesen Sicherungskopien und sind mit dem Löschen sofort entfernt.
      </p>
      <p>
        In diesem Fenster entstehen keine Rechnungen. Für Rechnungen des Betriebs gelten dessen eigene Aufbewahrungsfristen.
      </p>

      <h2>12. Ihre Rechte</h2>
      <p>
        Gegenüber dem Betrieb haben Sie das Recht auf Auskunft (Art. 15), Berichtigung (Art. 16), Löschung (Art. 17), Einschränkung der Verarbeitung (Art. 18) und Datenübertragbarkeit (Art. 20 DSGVO).
        Soweit die Verarbeitung auf einem berechtigten Interesse beruht (Abschnitte 7, 8, 9 und 11), haben Sie das Recht auf Widerspruch (Art. 21 DSGVO).
        Es gibt keine automatisierte Entscheidung im Sinne von Art. 22 DSGVO und kein Profiling. Die Markierung „nicht erschienen“ setzt immer eine Person, und die Buchung bleibt auf anderem Weg möglich.
      </p>
      <p>
        Sie können sich bei einer Aufsichtsbehörde beschweren (Art. 77 DSGVO), insbesondere in dem Mitgliedstaat Ihres gewöhnlichen Aufenthaltsorts, Ihres Arbeitsplatzes oder des mutmaßlichen Verstoßes.
        Für die FLH GmbH ist das Bayerische Landesamt für Datenschutzaufsicht (BayLDA), Promenade 18, 91522 Ansbach, zuständig. Für den Betrieb ist es die Datenschutzbehörde seines Bundeslandes.
      </p>
      <h2>13. Hinweis auf Ihr Widerspruchsrecht</h2>
      <p>
        <strong>
          Sie haben das Recht, aus Gründen, die sich aus Ihrer besonderen Situation ergeben, jederzeit gegen die Verarbeitung Sie betreffender personenbezogener Daten, die aufgrund von Art. 6 Abs. 1 lit. f DSGVO erfolgt, Widerspruch einzulegen (Art. 21 DSGVO).
        </strong>{" "}
        Das betrifft die Sperre nach einem nicht wahrgenommenen Termin (Abschnitt 7), den Schutz vor Missbrauch (Abschnitt 8), die Protokolle des Hosters (Abschnitt 9) und die Aufbewahrung nach dem Termin (Abschnitt 11).
        Legen Sie Widerspruch ein, verarbeiten wir die Daten nicht mehr, es sei denn, wir können zwingende schutzwürdige Gründe nachweisen, die Ihre Interessen, Rechte und Freiheiten überwiegen, oder die Verarbeitung dient der Geltendmachung, Ausübung oder Verteidigung von Rechtsansprüchen.
        Den Widerspruch richten Sie an den Betrieb. Er ist formfrei.
      </p>
      <p className="note">Stand: {STAND_GAST}</p>
    </>
  );
}

export function GuestPrivacyPage() {
  const { slug = "" } = useParams();
  const [tenant, setTenant] = useState<{ name: string; address?: string; email?: string; phone?: string; website?: string; privacyMode?: string; privacyText?: string } | null>(null);
  const name = tenant?.name ?? "";
  const [brand, setBrand] = useState("");
  const [missing, setMissing] = useState("");

  useEffect(() => {
    let on = true;
    api.pub(slug).then(
      (d) => { if (on) { setTenant({ name: d.tenant.name, address: d.tenant.address, email: d.tenant.contactEmail, phone: d.tenant.phone, website: d.tenant.website, privacyMode: d.tenant.privacyMode, privacyText: d.tenant.privacyText }); setBrand(d.tenant.brand ?? ""); } },
      (e: ApiErr) => { if (on) setMissing(e.inactive ? e.message : "Diese Buchung gibt es nicht."); },
    );
    return () => { on = false; };
  }, [slug]);

  useEffect(() => {
    const prev = document.title;
    document.title = name ? `Datenschutzerklärung-Buchungssystem · ${name}` : "Datenschutzerklärung-Buchungssystem";
    return () => { document.title = prev; };
  }, [name]);

  return (
    <div className={"book-page" + (brand ? " guest" : "")} style={guestVars(brand) as CSSProperties}>
      <article className="book legal-doc">
        <h1>Datenschutzerklärung-Buchungssystem</h1>
        {missing ? <p>{missing}</p> : tenant ? <StudioPrivacy tenant={tenant} /> : (
          <div className="skel-stack" role="status" aria-label="Laden">
            <span className="bone bone-line" />
            <span className="bone bone-line" />
            <span className="bone bone-line" />
          </div>
        )}
        <p><Link to={`/b/${slug}`}>Zurück zur Buchung</Link></p>
      </article>
    </div>
  );
}

function StudioPrivacy({ tenant }: { tenant: { name: string; address?: string; email?: string; phone?: string; website?: string; privacyMode?: string; privacyText?: string } }) {
  if (tenant.privacyMode === "custom" && tenant.privacyText?.trim()) return <div className="own-privacy">{tenant.privacyText}</div>;
  if (tenant.privacyMode === "template") return <GuestPrivacy tenant={tenant} />;
  return <p>Dieser Betrieb hat noch keine Datenschutzerklärung hinterlegt.</p>;
}

const PRIVACY_CHOICES = [
  { id: "template", title: "Vorlage verwenden", badge: "Empfohlen", text: "Fertige Erklärung mit dem Namen und den Kontaktdaten deines Betriebs." },
  { id: "custom", title: "Eigene erstellen", badge: "", text: "Du fügst deinen eigenen Text ein. Er ersetzt die Vorlage." },
] as const;

export function PrivacyPrompt() {
  const boot = useApi<Bootstrap>("/api/app/bootstrap");
  const mode = boot?.tenant.privacyMode;
  const [choice, setChoice] = useState<"template" | "custom" | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  if (!boot || mode === "template" || mode === "custom") return null;
  const ready = choice === "template" || (choice === "custom" && Boolean(text.trim()));
  function confirm(e: FormEvent) {
    e.preventDefault();
    if (!choice || !ready) return;
    setErr("");
    setPending(true);
    api.putPrivacy(choice, text)
      .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
      .finally(() => setPending(false));
  }
  return (
    <Modal title="Datenschutzerklärung" locked onClose={() => {}}>
      <form onSubmit={confirm}>
        <p className="ask-copy">Du bist für die Erklärung deiner Gäste verantwortlich. Die Vorlage ist ein Angebot und gilt erst, wenn du sie übernimmst.</p>
        <fieldset className="pick-list" disabled={pending}>
          <legend>Welche Erklärung sollen deine Gäste sehen?</legend>
          {PRIVACY_CHOICES.map((c) => (
            <label key={c.id} className={"pick" + (choice === c.id ? " on" : "")}>
              <input type="radio" name="privacy-choice" value={c.id} checked={choice === c.id} onChange={() => setChoice(c.id)} />
              <span className="pick-body">
                <span className="pick-title">
                  {c.title}
                  {c.badge ? <em className="pick-badge">{c.badge}</em> : null}
                </span>
                <span className="pick-text">{c.text}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {choice === "custom" ? (
          <label className="field pick-own">
            <span>Eigener Text</span>
            <textarea className="privacy-text" value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        ) : null}
        {err ? <p className="err" role="alert">{err}</p> : null}
        <div className="modal-foot">
          <button className="btn" type="submit" disabled={pending || !ready}>Bestätigen</button>
        </div>
      </form>
    </Modal>
  );
}

// /datenschutz: die allgemeine Fassung für Gäste. Die Fassung mit den Daten eines Betriebs liegt unter /b/{slug}/datenschutz.
export function PublicPrivacyPage() {
  useEffect(() => {
    const prev = document.title;
    document.title = "Datenschutzerklärung-Buchungssystem";
    return () => { document.title = prev; };
  }, []);
  return (
    <div className="book-page">
      <article className="book legal-doc">
        <h1>Datenschutzerklärung-Buchungssystem</h1>
        <GuestPrivacy tenant={null} />
        <p><Link to="/datenschutz-betriebe">Datenschutzerklärung für Betriebe (Mandantenkonto)</Link></p>
      </article>
    </div>
  );
}
