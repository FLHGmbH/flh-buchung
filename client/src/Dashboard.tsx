import { useApi, type Dashboard } from "./api";
import { ContactNotice, euro, PageHead, Skel } from "./ui";

const SLICE = ["#006478", "#408b9a", "#ff9600", "#253239", "#80b1bb", "#ffb040"];

export function vsLast(n: number, money = false) {
  if (n === 0) return "wie im Vormonat";
  const abs = money ? euro(Math.abs(n)) : String(Math.abs(n));
  return n > 0 ? `${abs} mehr als im Vormonat` : `${abs} weniger als im Vormonat`;
}

export function Bars({
  rows,
  tone = "petrol",
}: {
  rows: { label: string; value: number; stack?: number; caption?: string }[];
  tone?: "petrol" | "split";
}) {
  const max = Math.max(1, ...rows.map((r) => r.value + (r.stack ?? 0)));
  const label = rows
    .map((r) => (tone === "split" ? `${r.label}: Kalender ${r.value}, Buchungsseite ${r.stack ?? 0}` : `${r.label} ${r.caption ?? r.value}`))
    .join(", ");
  return (
    <div className="bars" role="img" aria-label={label}>
      {rows.map((r) => {
        const total = r.value + (r.stack ?? 0);
        const h = (total / max) * 100;
        return (
          <div className="bar" key={r.label}>
            <div className="bar-track">
              {tone === "split" && total > 0 ? (
                <div className="bar-stack" style={{ height: `${h}%` }}>
                  <i className="is-page" style={{ flexGrow: r.stack ?? 0 }} />
                  <i className="is-cal" style={{ flexGrow: r.value }} />
                </div>
              ) : (
                <i className={r.value > 0 ? "is-cal" : "is-empty"} style={{ height: r.value > 0 ? `${h}%` : undefined }} />
              )}
            </div>
            <span>{r.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function Donut({ parts }: { parts: { name: string; count: number }[] }) {
  const total = parts.reduce((n, p) => n + p.count, 0);
  if (!total) return <p className="hint-line">Noch keine Buchung.</p>;
  let acc = 0;
  const stops = parts.map((p, i) => {
    const start = acc;
    acc += (p.count / total) * 100;
    return `${SLICE[i % SLICE.length]} ${start}% ${acc}%`;
  });
  return (
    <div className="donut-row">
      <div
        className="donut"
        style={{ background: `conic-gradient(${stops.join(", ")})` }}
        role="img"
        aria-label={parts.map((p) => `${p.name} ${p.count}`).join(", ")}
      >
        <span>{total}</span>
      </div>
      <ul className="legend">
        {parts.map((p, i) => (
          <li key={p.name}>
            <i style={{ background: SLICE[i % SLICE.length] }} />
            <span>{p.name}</span>
            <strong>{p.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function DashboardPage() {
  const data = useApi<Dashboard>("/api/app/dashboard");
  if (!data) return <Skel kind="dash" />;
  const money = data.showRevenue !== false;
  const yearDone = data.months.reduce((n, m) => n + (m.revenueCents ?? 0), 0);
  const yearOpen = data.months.reduce((n, m) => n + (m.openCents ?? 0), 0);
  const yearCount = data.months.reduce((n, m) => n + (m.count ?? 0), 0);
  const today = data.today ?? 0;
  const todayLeft = data.todayLeft ?? 0;
  return (
    <div className="page wide">
      <PageHead title="Dashboard" lead={money ? `${data.monthLabel}. Umgesetzt ist der Listenpreis bestätigter Termine, die schon begonnen haben. Möglich sind bestätigte Termine, die noch kommen. Stornierte und nicht erschienene zählen nicht.` : `${data.monthLabel}. Stornierte Termine zählen nicht.`} />
      <ContactNotice />
      <div className="stat-row four" data-tour="dashboard">
        <div className="stat">
          {money ? (
            <>
              <strong>
                {euro(data.revenueCents ?? 0)}
                <span className="stat-maybe">{euro(data.openCents ?? 0)} möglich</span>
              </strong>
              <span>Umgesetzt im {data.monthLabel.split(" ")[0]}</span>
              <p className="stat-note">{vsLast(data.revenueDeltaCents ?? 0, true)}</p>
            </>
          ) : (
            <>
              <strong>{today}</strong>
              <span>Termine heute</span>
              <p className="stat-note">{today === 0 ? "Heute keine Termine" : todayLeft ? `${todayLeft} davon noch nicht begonnen` : "Alle schon begonnen"}</p>
            </>
          )}
        </div>
        <div className="stat">
          <strong>{data.appointments}</strong>
          <span>Termine im {data.monthLabel.split(" ")[0]}</span>
          <p className="stat-note">{vsLast(data.appointmentsDelta)}</p>
        </div>
        <div className="stat">
          <strong>{data.bookings}</strong>
          <span>Buchungen insgesamt</span>
          <p className="stat-note">{data.bookingsDelta} in diesem Monat</p>
        </div>
        <div className="stat">
          <strong>{data.customers}</strong>
          <span>Kunden insgesamt</span>
          <p className="stat-note">{data.customersDelta} neu in diesem Monat</p>
        </div>
      </div>
      <div className="dash-grid">
        <section className="dash-card">
          <h2>{money ? "Umgesetzt nach Monat" : "Termine nach Monat"}</h2>
          <p className="sub">{money ? <>{data.year} · {euro(yearDone)} umgesetzt <span className="stat-maybe">{euro(yearOpen)} möglich</span></> : `${data.year} · ${yearCount} Termine`}</p>
          <Bars rows={data.months.map((m) => money ? { label: m.label, value: m.revenueCents ?? 0, caption: euro(m.revenueCents ?? 0) } : { label: m.label, value: m.count ?? 0 })} />
        </section>
        <section className="dash-card">
          <h2>Beliebteste Leistungen</h2>
          <p className="sub">Gesamt</p>
          <Donut parts={data.services} />
        </section>
        <section className="dash-card">
          <h2>Buchungen nach Herkunft</h2>
          <p className="sub">{data.year}</p>
          <ul className="legend flat">
            <li><i style={{ background: "#006478" }} /><span>Kalender</span></li>
            <li><i style={{ background: "#ff9600" }} /><span>Buchungsseite</span></li>
          </ul>
          <Bars
            tone="split"
            rows={data.origins.map((m) => ({ label: m.label, value: m.calendar, stack: m.page }))}
          />
        </section>
        <section className="dash-card">
          <h2>Buchungen nach Wochentag</h2>
          <p className="sub">Gesamt</p>
          <Bars rows={data.weekdays.map((d) => ({ label: d.label, value: d.count }))} />
        </section>
      </div>
    </div>
  );
}
