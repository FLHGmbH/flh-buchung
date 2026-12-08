import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, type GoogleLink } from "./api";

// Kalender-Verbindungen (Google, Outlook). Leben im Einstellungs-Fenster hinter dem Namen unten links.
export function OutlookSync() {
  const [params] = useSearchParams();
  const flag = params.get("outlook");
  const [row, setRow] = useState<GoogleLink | null>(null);
  const [cals, setCals] = useState<{ id: string; summary: string }[]>([]);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api.outlook()
      .then((r) => {
        setRow(r);
        setPick(r.calendarId);
        if (r.email || r.calendarId) {
          api.outlookCalendars().then((list) => setCals(list.calendars)).catch(() => setErr("Kalenderliste nicht geladen."));
        }
      })
      .catch(() => setErr("Outlook-Status nicht geladen."));
  }, []);
  if (!row) return err ? <p className="err" role="alert">{err}</p> : null;
  const note = flag === "verbunden"
    ? "Outlook ist verbunden. Bestehende bestätigte Termine werden nachgetragen."
    : flag === "abgebrochen"
      ? "Outlook-Anmeldung abgebrochen."
      : flag === "ausstehend"
        ? "Die Freigabe ist angefragt und bleibt offen. Es geht keine neue Anfrage raus."
        : flag === "fehler"
          ? "Outlook-Verbindung fehlgeschlagen."
          : "";
  const linked = Boolean(row.email || row.calendarId);
  const waiting = row.consent === "pending";
  return (
    <>
      {note ? <p className="hint-line">{note}</p> : null}
      {err ? <p className="err" role="alert">{err}</p> : null}
      {linked ? (
        <>
          <p className="hint-line">
            Verbunden{row.email ? ` als ${row.email}` : ""}{row.calendarName ? `, Kalender ${row.calendarName}` : ""}.
          </p>
          {cals.length > 1 || (!row.calendarId && cals.length > 0) ? (
            <label className="field">
              <span>Kalender</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                {cals.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
              </select>
            </label>
          ) : null}
          <div className="hours-foot">
            {pick && pick !== row.calendarId ? (
              <button
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => {
                  setPending(true);
                  setErr("");
                  api.putOutlookCalendar(pick)
                    .then((r) => { setRow(r); setPick(r.calendarId); })
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPending(false));
                }}
              >
                Kalender übernehmen
              </button>
            ) : null}
            <button
              type="button"
              className="btn outline"
              disabled={pending}
              onClick={() => {
                setPending(true);
                setErr("");
                api.dropOutlook()
                  .then((r) => { setRow(r); setCals([]); setPick(""); })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Trennen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Trennen
            </button>
          </div>
        </>
      ) : waiting ? (
        <>
          <p className="hint-line">Freigabe ist bei eurer IT angefragt. Sobald sie bestätigt ist, verbindet dieser Knopf den Kalender.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/outlook/start?check=1">Verbindung prüfen</a>
          </div>
        </>
      ) : row.configured ? (
        <>
          <p className="hint-line">Termine dieses Betriebs landen im Outlook-Kalender des Kontos, mit dem du dich anmeldest.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/outlook/start">Outlook Kalender synchronisieren</a>
          </div>
        </>
      ) : (
        <>
          <p className="hint-line">Der Server hat noch keine Outlook-Client-Daten.</p>
          <div className="hours-foot">
            <button type="button" className="btn" disabled>Outlook Kalender synchronisieren</button>
          </div>
        </>
      )}
    </>
  );
}

export function GoogleSync() {
  const [params] = useSearchParams();
  const flag = params.get("google");
  const [row, setRow] = useState<GoogleLink | null>(null);
  const [cals, setCals] = useState<{ id: string; summary: string }[]>([]);
  const [pick, setPick] = useState("");
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api.google()
      .then((r) => {
        setRow(r);
        setPick(r.calendarId);
        if (r.email || r.calendarId) {
          api.googleCalendars().then((list) => setCals(list.calendars)).catch(() => setErr("Kalenderliste nicht geladen."));
        }
      })
      .catch(() => setErr("Google-Status nicht geladen."));
  }, []);
  if (!row) return err ? <p className="err" role="alert">{err}</p> : null;
  const note = flag === "verbunden"
    ? "Google ist verbunden. Bestehende bestätigte Termine werden nachgetragen."
    : flag === "abgebrochen"
      ? "Google-Anmeldung abgebrochen."
      : flag === "fehler"
        ? "Google-Verbindung fehlgeschlagen."
        : "";
  const linked = Boolean(row.email || row.calendarId);
  return (
    <>
      {note ? <p className="hint-line">{note}</p> : null}
      {err ? <p className="err" role="alert">{err}</p> : null}
      {linked ? (
        <>
          <p className="hint-line">
            Verbunden{row.email ? ` als ${row.email}` : ""}{row.calendarName ? `, Kalender ${row.calendarName}` : ""}.
          </p>
          {cals.length > 1 || (!row.calendarId && cals.length > 0) ? (
            <label className="field">
              <span>Kalender</span>
              <select value={pick} onChange={(e) => setPick(e.target.value)}>
                {cals.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}
              </select>
            </label>
          ) : null}
          <div className="hours-foot">
            {pick && pick !== row.calendarId ? (
              <button
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => {
                  setPending(true);
                  setErr("");
                  api.putGoogleCalendar(pick)
                    .then((r) => { setRow(r); setPick(r.calendarId); })
                    .catch((ex) => setErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen."))
                    .finally(() => setPending(false));
                }}
              >
                Kalender übernehmen
              </button>
            ) : null}
            <button
              type="button"
              className="btn outline"
              disabled={pending}
              onClick={() => {
                setPending(true);
                setErr("");
                api.dropGoogle()
                  .then((r) => { setRow(r); setCals([]); setPick(""); })
                  .catch((ex) => setErr(ex instanceof Error ? ex.message : "Trennen fehlgeschlagen."))
                  .finally(() => setPending(false));
              }}
            >
              Trennen
            </button>
          </div>
        </>
      ) : row.configured ? (
        <>
          <p className="hint-line">Termine dieses Betriebs landen im Google-Kalender des Kontos, mit dem du dich anmeldest.</p>
          <div className="hours-foot">
            <a className="btn" href="/api/app/google/start">Google Kalender synchronisieren</a>
          </div>
        </>
      ) : (
        <>
          <p className="hint-line">Der Server hat noch keine Google-Client-Daten.</p>
          <div className="hours-foot">
            <button type="button" className="btn" disabled>Google Kalender synchronisieren</button>
          </div>
        </>
      )}
    </>
  );
}
