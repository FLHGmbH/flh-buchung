import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useApi, type AdminFleet, type SetupStatus, type TenantRow, api } from "./api";
import { contactError, joinAddress, partsFrom, type ContactParts } from "./contactFields";
import { houseInput, phoneInput, zipInput } from "../../server/guest.ts";
import { Bars, vsLast } from "./Dashboard";
import { Avatar, PageHead, Skel, euro } from "./ui";

type TenantDetail = {
  tenant: TenantRow;
  admins: { id: string; email: string; name: string }[];
  bookUrl: string;
  iframe: string;
  setup: SetupStatus | null;
};

const dayText = (iso: string) => new Date(iso).toLocaleDateString("de-DE");

function purgeLine(purgeAt: string) {
  const days = Math.ceil((new Date(purgeAt).getTime() - Date.now()) / 86400000);
  if (days < -1) return "Automatische Löschung hängt, bitte von Hand löschen";
  if (days <= 0) return "Wird beim nächsten nächtlichen Lauf gelöscht";
  return `Noch ${days} ${days === 1 ? "Tag" : "Tage"} · Löschung ab ${dayText(purgeAt)}`;
}

function setupLine(s: SetupStatus | null) {
  if (!s) return "Noch kein Link";
  const day = (iso: string) => new Date(iso).toLocaleDateString("de-DE");
  if (s.state === "open" && s.chapter == null) return `Offen · noch nicht geöffnet · gültig bis ${day(s.expiresAt)}`;
  if (s.state === "open") return `Offen · Kapitel ${Math.min(s.chapter ?? 4, 4)} von 4 · gültig bis ${day(s.expiresAt)}`;
  if (s.state === "finished") return `Abgeschlossen am ${day(s.finishedAt || s.expiresAt)}`;
  if (s.state === "expired") return "Abgelaufen";
  return "Widerrufen";
}

export function AdminList() {
  const rows = useApi<{ tenants: TenantRow[] }>("/api/admin/tenants");
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const all = rows?.tenants ?? [];
  const tenants = all.filter((t) => !t.deletedAt);
  const match = (t: TenantRow) => `${t.name} ${t.slug}`.toLowerCase().includes(q.trim().toLowerCase());
  const shown = tenants.filter(match);
  const gone = all.filter((t) => t.deletedAt && match(t));
  if (!rows) return <Skel kind="table" />;
  const active = tenants.filter((t) => t.active).length;
  return (
    <div className="page">
      <header className="page-head">
        <div className="head-tools">
          <h1>Mandanten</h1>
          <label className="search">
            <span aria-hidden="true">⌕</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name oder Slug suchen" />
          </label>
        </div>
        <Link className="btn" to="/admin/neu">+ Neuer Mandant</Link>
      </header>
      {tenants.length ? (
        <div className="stat-row">
          <div className="stat">
            <strong>{tenants.length}</strong>
            <span>Betriebe</span>
          </div>
          <div className="stat">
            <strong>{active}</strong>
            <span>Aktiv</span>
          </div>
          <div className="stat">
            <strong>{tenants.length - active}</strong>
            <span>Gesperrt</span>
          </div>
        </div>
      ) : null}
      {tenants.length === 0 && all.length === 0 ? (
        <div className="empty">
          <p>Noch kein Mandant. Leg den ersten an, dann kommt das Buchungs-iframe auf die Homepage.</p>
          <Link className="btn" to="/admin/neu">+ Neuer Mandant</Link>
        </div>
      ) : shown.length === 0 ? (
        gone.length ? null : (
          <div className="empty">
            <p>{q.trim() ? `Kein Treffer für „${q.trim()}“.` : "Kein aktiver Mandant."}</p>
          </div>
        )
      ) : (
        <div className="card-table">
          <table className="table quiet click">
            <thead>
              <tr>
                <th>Betrieb</th>
                <th>Buchung</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id} onClick={() => nav(`/admin/${t.id}`)}>
                  <td>
                    <div className="who-cell">
                      <Avatar name={t.name} size={32} />
                      <div>
                        <strong>{t.name}</strong>
                        <small>/{t.slug}</small>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span className="mono-url">{t.bookUrl?.replace(/^https?:\/\//, "")}</span>
                  </td>
                  <td>
                    <span className={"status" + (t.active ? " is-ok" : " is-off")}>
                      <i />
                      {t.active ? "Aktiv" : "Gesperrt"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {gone.length ? (
        <section className="gone" aria-labelledby="gone-head">
          <h2 id="gone-head">Inaktiv</h2>
          <p className="hint-line">Buchungsseite und Salon-Zugang sind zu. Nach Ablauf der Frist wird alles endgültig gelöscht.</p>
          {err ? <p className="err" role="alert">{err}</p> : null}
          <ul className="card-table gone-list">
            {gone.map((t) => (
              <li key={t.id}>
                <Link className="who-cell gone-who" to={`/admin/${t.id}`}>
                  <Avatar name={t.name} size={32} />
                  <div>
                    <strong>{t.name}</strong>
                    <small>/{t.slug} · {t.purgeAt ? purgeLine(t.purgeAt) : ""}</small>
                  </div>
                </Link>
                <div className="head-tools">
                  <button
                    className="btn outline"
                    type="button"
                    disabled={busy === t.id}
                    onClick={() => {
                      setBusy(t.id);
                      setErr("");
                      api.reactivateTenant(t.id)
                        .catch((ex) => setErr(ex instanceof Error ? ex.message : "Reaktivieren fehlgeschlagen."))
                        .finally(() => setBusy(""));
                    }}
                  >
                    Reaktivieren
                  </button>
                  <Link className="btn danger-line" to={`/admin/${t.id}`}>Endgültig löschen…</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function slugify(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48);
}

export function AdminNew() {
  const nav = useNavigate();
  const slugOwn = useRef(false);
  const [form, setForm] = useState({ name: "", slug: "", adminEmail: "", adminPassword: "", firstName: "", lastName: "", street: "", houseNo: "", zip: "", city: "", contactEmail: "", phone: "", website: "" });
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  const issue = contactError({ ...form, email: form.contactEmail });
  function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    if (issue) { setErr(issue); setPending(false); return; }
    setPending(true);
    const adminName = [form.firstName, form.lastName].filter(Boolean).join(" ");
    api
      .createTenant({ ...form, adminName, address: joinAddress(form) })
      .then((r) => nav(`/admin/${(r as { tenant: { id: string } }).tenant.id}`))
      .catch((ex) => {
        setErr(ex.message);
        setPending(false);
      });
  }
  return (
    <div className="page slim">
      <PageHead
        title="Neuer Mandant"
        lead="Betrieb anlegen und KD-Login in Supabase Auth setzen."
        aside={
          <Link className="btn outline" to="/admin">
            Zurück
          </Link>
        }
      />
      {err ? <p className="err" role="alert">{err}</p> : null}
      <form className="hours-card" onSubmit={submit} autoComplete="off">
        <div className="card-head">Betrieb</div>
        <div className="card-body">
          <div className="fields-2">
            <label className="field">
              <span>Betriebsname</span>
              <input name="tenant-name" value={form.name} onChange={(e) => {
                const name = e.target.value;
                setForm((f) => ({ ...f, name, slug: slugOwn.current ? f.slug : slugify(name) }));
              }} required autoComplete="organization" placeholder="Musterbetrieb" />
            </label>
            <label className="field">
              <span>Slug (URL)</span>
              <input name="tenant-slug" value={form.slug} onChange={(e) => {
                const slug = e.target.value;
                slugOwn.current = slug !== "" && slug !== slugify(form.name);
                setForm((f) => ({ ...f, slug: slugOwn.current ? slug : slugify(f.name) }));
              }} autoComplete="off" spellCheck={false} inputMode="url" />
            </label>
          </div>
          <p className="hint-line">Der Slug füllt sich aus dem Namen. Du kannst ihn danach noch ändern.</p>
        </div>
        <div className="card-head">Kontakt des Betriebs</div>
        <div className="card-body">
          <p className="hint-line">Diese Angaben stehen in der Datenschutzerklärung für Gäste. Der Betrieb ist dort der Verantwortliche (Art. 13 DSGVO). Anschrift und E-Mail sind Pflicht.</p>
          <div className="fields-2">
            <label className="field">
              <span>Vorname</span>
              <input name="contact-first" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} autoComplete="given-name" />
            </label>
            <label className="field">
              <span>Name</span>
              <input name="contact-last" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} autoComplete="family-name" />
            </label>
          </div>
          <div className="fields-2">
            <label className="field">
              <span>Straße</span>
              <input name="tenant-address" value={form.street} onChange={(e) => setForm({ ...form, street: e.target.value })} required autoComplete="address-line1" />
            </label>
            <label className="field">
              <span>Hausnr.</span>
              <input value={form.houseNo} onChange={(e) => setForm({ ...form, houseNo: houseInput(e.target.value) })} autoComplete="address-line2" inputMode="numeric" placeholder="14" pattern="\d{1,4}[A-Za-z]?(?:[/-]\d{1,4}[A-Za-z]?)?" />
            </label>
          </div>
          <div className="fields-2">
            <label className="field">
              <span>PLZ</span>
              <input value={form.zip} onChange={(e) => setForm({ ...form, zip: zipInput(e.target.value) })} required autoComplete="postal-code" inputMode="numeric" maxLength={5} pattern="\d{5}" placeholder="12345" />
            </label>
            <label className="field">
              <span>Ort</span>
              <input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} required autoComplete="address-level2" />
            </label>
          </div>
          <div className="fields-2">
            <label className="field">
              <span>Telefon</span>
              <input type="tel" name="tenant-phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: phoneInput(e.target.value) })} autoComplete="off" inputMode="tel" placeholder="030 12345678" />
            </label>
            <label className="field">
              <span>E-Mail</span>
              <input type="email" name="tenant-contact-email" value={form.contactEmail} onChange={(e) => setForm({ ...form, contactEmail: e.target.value })} required autoComplete="off" placeholder="salon@musterbetrieb.de" />
            </label>
          </div>
          <label className="field">
            <span>Website</span>
            <input name="tenant-website" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} autoComplete="off" inputMode="url" placeholder="https://musterbetrieb.de" />
          </label>
        </div>
        <div className="card-head">KD-Login</div>
        <div className="card-body">
          <p className="hint-line">Der Login-Name ist Vorname und Name von oben. Leer lassen, dann gilt der Betriebsname.</p>
          <div className="fields-2">
            <label className="field">
              <span>E-Mail</span>
              <input type="email" name="admin-email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} required autoComplete="off" placeholder="max@mustermann.de" />
            </label>
            <label className="field">
              <span>Passwort</span>
              <input type="password" name="admin-password" autoComplete="new-password" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} minLength={8} required />
            </label>
          </div>
          <p className="hint-line">Mindestens 8 Zeichen. Der KD loggt sich damit ins Mandanten-Panel ein.</p>
        </div>
        <div className="hours-foot">
          {issue ? <p className="err" role="alert">{issue}</p> : null}
          <button className="btn" type="submit" disabled={pending || Boolean(issue)}>{pending ? "Anlegen…" : "Mandant anlegen"}</button>
        </div>
      </form>
    </div>
  );
}

function ContactCard({ tenant, onSaved }: { tenant: TenantRow; onSaved: (c: ContactParts & { address: string; contactEmail: string; phone: string; website: string; contactFirst: string; contactLast: string }) => void }) {
  const seeded = partsFrom(tenant);
  const [f, setF] = useState({ ...seeded, contactEmail: tenant.contactEmail ?? "", phone: tenant.phone ?? "", website: tenant.website ?? "" });
  const [state, setState] = useState<{ err: string; ok: boolean; pending: boolean }>({ err: "", ok: false, pending: false });
  const issue = contactError({ zip: f.zip, houseNo: f.houseNo, phone: f.phone, email: f.contactEmail, website: f.website });
  const missing = !f.street.trim() || !f.zip.trim() || !f.city.trim() || !f.contactEmail.trim() || Boolean(issue);
  function set<K extends keyof typeof f>(key: K, value: (typeof f)[K]) {
    setF({ ...f, [key]: value });
    setState((s) => ({ ...s, ok: false }));
  }
  return (
    <article className="hours-card">
      <div className="card-head">Kontakt des Betriebs</div>
      <form
        className="card-body"
        onSubmit={(e) => {
          e.preventDefault();
          if (issue) { setState({ err: issue, ok: false, pending: false }); return; }
          const body = { ...f, address: joinAddress(f), contactFirst: f.firstName, contactLast: f.lastName };
          setState({ err: "", ok: false, pending: true });
          api.patchTenant(tenant.id, body)
            .then(() => { setState({ err: "", ok: true, pending: false }); onSaved(body); })
            .catch((ex) => setState({ err: ex instanceof Error ? ex.message : "Speichern fehlgeschlagen.", ok: false, pending: false }));
        }}
      >
        <p className="hint-line">
          Steht in der Datenschutzerklärung für Gäste. Straße, PLZ, Ort und E-Mail sind Pflicht, sonst fehlt dort der Verantwortliche.
          {missing ? " Hier fehlen noch Angaben." : ""}
        </p>
        <div className="fields-2">
          <label className="field"><span>Vorname</span><input value={f.firstName} onChange={(e) => set("firstName", e.target.value)} autoComplete="given-name" /></label>
          <label className="field"><span>Name</span><input value={f.lastName} onChange={(e) => set("lastName", e.target.value)} autoComplete="family-name" /></label>
        </div>
        <div className="fields-2">
          <label className="field"><span>Straße</span><input value={f.street} onChange={(e) => set("street", e.target.value)} required autoComplete="address-line1" /></label>
          <label className="field"><span>Hausnr.</span><input value={f.houseNo} onChange={(e) => set("houseNo", houseInput(e.target.value))} autoComplete="address-line2" inputMode="numeric" placeholder="14" /></label>
        </div>
        <div className="fields-2">
          <label className="field"><span>PLZ</span><input value={f.zip} onChange={(e) => set("zip", zipInput(e.target.value))} required autoComplete="postal-code" inputMode="numeric" maxLength={5} pattern="\d{5}" placeholder="12345" /></label>
          <label className="field"><span>Ort</span><input value={f.city} onChange={(e) => set("city", e.target.value)} required autoComplete="address-level2" /></label>
        </div>
        <div className="fields-2">
          <label className="field"><span>Telefon</span><input type="tel" value={f.phone} onChange={(e) => set("phone", phoneInput(e.target.value))} inputMode="tel" placeholder="030 12345678" /></label>
          <label className="field"><span>E-Mail</span><input type="email" value={f.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} required /></label>
        </div>
        <label className="field">
          <span>Website</span>
          <input value={f.website} inputMode="url" onChange={(e) => set("website", e.target.value)} />
        </label>
        {issue || state.err ? <p className="err" role="alert">{issue || state.err}</p> : null}
        {state.ok ? <p className="ok" role="status">Gespeichert.</p> : null}
        <button className="btn" type="submit" disabled={state.pending || Boolean(issue)}>{state.pending ? "Speichern…" : "Speichern"}</button>
      </form>
    </article>
  );
}

export function AdminDetail() {
  const { id } = useParams();
  const [data, setData] = useState<TenantDetail | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [copied, setCopied] = useState<"iframe" | "url" | "setup" | null>(null);
  const [setupUrl, setSetupUrl] = useState("");
  const link = setupUrl || data?.setup?.url || "";
  const [setupErr, setSetupErr] = useState("");
  const [setupBusy, setSetupBusy] = useState(false);
  const [frameOn, setFrameOn] = useState(false);
  const [pw, setPw] = useState({ userId: "", err: "", ok: false, pending: false });
  const [del, setDel] = useState({ confirm: "", err: "", pending: false });
  const [revErr, setRevErr] = useState("");
  const leave = useNavigate();
  useEffect(() => {
    if (!id) return;
    let on = true;
    setData(null);
    setLoadErr("");
    setFrameOn(false);
    setSetupUrl("");
    setSetupErr("");
    api.tenant(id).then(
      (d) => { if (on) setData(d); },
      (e) => { if (on) setLoadErr(e instanceof Error ? e.message : "Mandant nicht geladen."); },
    );
    return () => { on = false; };
  }, [id]);
  if (loadErr) {
    return (
      <div className="page">
        <PageHead
          title="Mandant"
          aside={<Link className="btn outline" to="/admin">Alle Mandanten</Link>}
        />
        <p className="err" role="alert">{loadErr}</p>
      </div>
    );
  }
  if (!data?.tenant) return <Skel kind="hours" />;
  const admins = data.admins ?? [];
  const adminId = pw.userId || admins[0]?.id || "";
  const kd = admins.find((a) => a.id === adminId) ?? admins[0];
  function mark(kind: "iframe" | "url" | "setup", text: string) {
    navigator.clipboard.writeText(text).then(() => setCopied(kind));
  }
  function reload() {
    return api.tenantAgain(data!.tenant.id).then((d) => {
      setData(d);
      setSetupUrl("");
      setFrameOn(false);
      setDel({ confirm: "", err: "", pending: false });
    });
  }
  function lifecycle(run: (id: string) => Promise<unknown>) {
    setDel((s) => ({ ...s, pending: true, err: "" }));
    run(data!.tenant.id)
      .then(reload)
      .catch((ex) => setDel((s) => ({ ...s, pending: false, err: ex instanceof Error ? ex.message : "Das hat nicht geklappt." })));
  }
  const exportLink = <a className="btn outline" href={`/api/admin/tenants/${encodeURIComponent(data.tenant.id)}/export`} download>Daten als Datei laden</a>;
  if (data.tenant.deletedAt) {
    return (
      <div className="page slim">
        <PageHead
          title={data.tenant.name}
          lead={`/${data.tenant.slug}`}
          aside={<Link className="btn outline" to="/admin">Alle Mandanten</Link>}
        />
        <article className="hours-card gone-card">
          <div className="card-head">Inaktiv seit {dayText(data.tenant.deletedAt)}</div>
          <div className="card-body">
            <p><strong>{data.tenant.purgeAt ? purgeLine(data.tenant.purgeAt) : ""}</strong></p>
            <p className="hint-line">Die Buchungsseite zeigt nur einen Hinweis, der Salon kann sich nicht anmelden, Erinnerungen gehen nicht raus. Alle Daten sind noch da. Beim Reaktivieren läuft alles wie vorher, nur ein Einrichtungslink muss neu erzeugt werden.</p>
            <div className="head-tools card-actions">
              <button className="btn" type="button" disabled={del.pending} onClick={() => lifecycle(api.reactivateTenant)}>Reaktivieren</button>
              {exportLink}
            </div>
          </div>
        </article>
        <article className="hours-card danger-card">
          <div className="card-head">Endgültig löschen</div>
          <div className="card-body">
            <p className="hint-line">Löscht sofort alles: Termine, Mitarbeiter, Leistungen, Bilder, Preisliste, Kalender-Verbindungen und Logins. Das lässt sich nicht rückgängig machen.</p>
            <label className="field follow">
              <span>Zum Löschen den Slug <code>{data.tenant.slug}</code> eintippen</span>
              <input value={del.confirm} onChange={(e) => setDel((s) => ({ ...s, confirm: e.target.value, err: "" }))} autoComplete="off" />
            </label>
            {del.err ? <p className="err" role="alert">{del.err}</p> : null}
            <button
              className="btn danger"
              type="button"
              disabled={del.pending || del.confirm !== data.tenant.slug}
              onClick={() => {
                setDel((s) => ({ ...s, pending: true, err: "" }));
                api.deleteTenant(data.tenant.id, del.confirm)
                  .then((r) => {
                    if (r.left?.length) alert(`Der Betrieb ist gelöscht. ${r.left.join(" und ")} hat die Kalendereinträge nicht herausgegeben. Sie stehen noch im Kalender des Salons und müssen dort von Hand gelöscht werden.`);
                    leave("/admin");
                  })
                  .catch((ex) => setDel((s) => ({ ...s, pending: false, err: ex instanceof Error ? ex.message : "Löschen fehlgeschlagen." })));
              }}
            >
              {del.pending ? "Bitte warten…" : "Alles endgültig löschen"}
            </button>
          </div>
        </article>
      </div>
    );
  }
  return (
    <div className="page">
      <PageHead
        title={data.tenant.name}
        lead={`/${data.tenant.slug}`}
        aside={
          <div className="head-tools">
            <Link className="btn outline" to="/admin">
              Alle Mandanten
            </Link>
            <button
              className={data.tenant.active ? "btn outline" : "btn"}
              type="button"
              onClick={() => {
                const active = !data.tenant.active;
                api.patchTenant(data.tenant.id, { active }).then(() => {
                  setData((d) => (d ? { ...d, tenant: { ...d.tenant, active } } : d));
                });
              }}
            >
              {data.tenant.active ? "Sperren" : "Aktivieren"}
            </button>
          </div>
        }
      />
      <div className="admin-grid">
        <article className="hours-card">
          <div className="card-head">Betrieb</div>
          <div className="card-body">
            <div className="who-cell pad">
              <Avatar name={data.tenant.name} size={40} />
              <div>
                <strong>{data.tenant.name}</strong>
                <small>/{data.tenant.slug}</small>
              </div>
            </div>
            <span className={"status" + (data.tenant.active ? " is-ok" : " is-off")}>
              <i />
              {data.tenant.active ? "Aktiv" : "Gesperrt"}
            </span>
            <label className="check follow">
              <input
                type="checkbox"
                checked={data.tenant.showRevenue !== false}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => {
                  const showRevenue = e.target.checked;
                  const prev = data.tenant.showRevenue !== false;
                  setRevErr("");
                  setData((d) => (d ? { ...d, tenant: { ...d.tenant, showRevenue } } : d));
                  api.patchTenant(data.tenant.id, { showRevenue }).catch((ex) => {
                    setData((d) => (d ? { ...d, tenant: { ...d.tenant, showRevenue: prev } } : d));
                    setRevErr(ex instanceof Error ? ex.message : "Speichern fehlgeschlagen.");
                  });
                }}
              />
              Umsatz im Dashboard anzeigen
            </label>
            {revErr ? <p className="err" role="alert">{revErr}</p> : null}
            <p className="hint-line">Ausgeschaltet sieht der Betrieb Termine heute statt Umsatz.</p>
            <div className="field follow">
              <span>Buchungs-URL</span>
              <div className="copy-row">
                <input readOnly aria-label="Buchungs-URL" value={data.bookUrl} />
                <button className="btn outline" type="button" onClick={() => mark("url", data.bookUrl)}>
                  {copied === "url" ? "Kopiert" : "Kopieren"}
                </button>
              </div>
            </div>
          </div>
        </article>
        <article className="hours-card">
          <div className="card-head">KD-Login</div>
          <div className="card-body">
            {kd ? (
              <div className="who-cell pad">
                <Avatar name={kd.name || kd.email} size={40} />
                <div>
                  <strong>{kd.name || "KD"}</strong>
                  <small>{kd.email}</small>
                </div>
              </div>
            ) : (
              <p className="hint-line">Kein KD hinterlegt.</p>
            )}
            {kd ? (
              <>
                {pw.err ? <p className="err" role="alert">{pw.err}</p> : null}
                {pw.ok ? <p className="ok" role="status">Reset-Mail ist raus. KD setzt das Passwort über den Link.</p> : null}
                {admins.length > 1 ? (
                  <label className="field">
                    <span>Admin</span>
                    <select value={adminId} onChange={(e) => setPw((s) => ({ ...s, userId: e.target.value, ok: false }))}>
                      {admins.map((a) => (
                        <option key={a.id} value={a.id}>{a.name} ({a.email})</option>
                      ))}
                    </select>
                  </label>
                ) : null}
                <button
                  className="btn"
                  type="button"
                  disabled={pw.pending}
                  onClick={() => {
                    setPw((s) => ({ ...s, err: "", ok: false, pending: true }));
                    api
                      .recover(kd.email)
                      .then(() => setPw((s) => ({ ...s, ok: true, pending: false })))
                      .catch((ex) => setPw((s) => ({ ...s, err: ex.message, ok: false, pending: false })));
                  }}
                >
                  {pw.pending ? "Senden…" : "Passwort-Reset-Mail versenden"}
                </button>
              </>
            ) : null}
          </div>
        </article>
      </div>
      <ContactCard
        key={data.tenant.id}
        tenant={data.tenant}
        onSaved={(c) => setData((d) => (d ? { ...d, tenant: { ...d.tenant, ...c } } : d))}
      />
      <article className="hours-card">
        <div className="card-head">iframe für die Homepage</div>
        <div className="card-body">
          <p className="hint-line">Snippet komplett (iframe und Skript) in die Kunden-Website einsetzen. Das Fenster passt seine Höhe dann selbst an, am Handy ohne doppeltes Scrollen. Ältere Snippets ohne Skript laufen weiter, nur mit fester Höhe.</p>
          <pre className="code">{data.iframe}</pre>
          <div className="head-tools card-actions">
            <button className="btn" type="button" onClick={() => mark("iframe", data.iframe)}>
              {copied === "iframe" ? "Kopiert" : "Snippet kopieren"}
            </button>
            <a className="btn outline" href={data.bookUrl} target="_blank" rel="noreferrer">
              Buchungsseite öffnen
            </a>
          </div>
          <div className="embed-preview">
            {!frameOn ? (
              <div className="preview-empty" aria-busy="true">
                <p>Vorschau wird geladen…</p>
                <a className="btn outline" href={data.bookUrl} target="_blank" rel="noreferrer">Buchungsseite öffnen</a>
              </div>
            ) : null}
            <iframe
              title="Buchungsvorschau"
              src={`/b/${encodeURIComponent(data.tenant.slug)}`}
              className={"preview-frame" + (frameOn ? "" : " is-wait")}
              onLoad={() => setFrameOn(true)}
            />
          </div>
        </div>
      </article>
      <article className="hours-card">
        <div className="card-head">Einrichtungs-Chat</div>
        <div className="card-body">
          <p className="hint-line">{setupLine(data.setup ?? null)}</p>
          {data.setup?.state === "open" && link ? (
            <>
              <div className="field">
                <span>Link</span>
                <div className="copy-row">
                  <input readOnly aria-label="Einrichtungslink" value={link} onFocus={(e) => e.currentTarget.select()} />
                  <button className="btn outline" type="button" onClick={() => mark("setup", link)}>
                    {copied === "setup" ? "Kopiert" : "Kopieren"}
                  </button>
                </div>
              </div>
              <p className="hint-line">Der Link bleibt hier sichtbar, solange er gilt. Schick ihn direkt an den Salon.</p>
            </>
          ) : data.setup?.state === "open" ? (
            <p className="hint-line">Dieser Link wurde vor der Umstellung erzeugt und lässt sich nicht mehr anzeigen. „Neuen Link erzeugen“ macht einen, der dauerhaft sichtbar bleibt.</p>
          ) : null}
          {setupErr ? <p className="err" role="alert">{setupErr}</p> : null}
          <div className="head-tools card-actions">
            <button
              className="btn"
              type="button"
              disabled={setupBusy}
              onClick={() => {
                if (data.setup?.state === "open" && !confirm("Der alte Link wird ungültig. Weiter?")) return;
                setSetupBusy(true);
                setSetupErr("");
                api.adminSetupLink(data.tenant.id).then(
                  (r) => {
                    setSetupUrl(r.url);
                    setData((d) => (d ? { ...d, setup: { state: "open", url: r.url, chapter: null, expiresAt: r.expiresAt, finishedAt: null } } : d));
                    setSetupBusy(false);
                  },
                  (e) => {
                    setSetupErr(e instanceof Error ? e.message : "Link nicht erzeugt.");
                    setSetupBusy(false);
                  },
                );
              }}
            >
              {data.setup ? "Neuen Link erzeugen" : "Link erzeugen"}
            </button>
            {data.setup?.state === "open" ? (
              <button
                className="btn outline"
                type="button"
                disabled={setupBusy}
                onClick={() => {
                  setSetupBusy(true);
                  setSetupErr("");
                  api.adminRevokeSetup(data.tenant.id).then(
                    () => {
                      setSetupUrl("");
                      setData((d) => (d?.setup ? { ...d, setup: { ...d.setup, state: "revoked" } } : d));
                      setSetupBusy(false);
                    },
                    (e) => {
                      setSetupErr(e instanceof Error ? e.message : "Widerruf fehlgeschlagen.");
                      setSetupBusy(false);
                    },
                  );
                }}
              >
                Link widerrufen
              </button>
            ) : null}
          </div>
        </div>
      </article>
      <article className="hours-card">
        <div className="card-head">Daten und Vertragsende</div>
        <div className="card-body">
          <p className="hint-line">
            Endet der Vertrag, bekommt der Betrieb zuerst eine Datei mit all seinen Daten (Art. 20 DSGVO). „Betrieb löschen“ setzt ihn auf inaktiv. 14 Tage lang lässt er sich reaktivieren, danach wird alles endgültig gelöscht.
            Sicherungskopien des Datenbankanbieters laufen nach dessen Frist aus.
          </p>
          {del.err ? <p className="err" role="alert">{del.err}</p> : null}
          <div className="head-tools card-actions">
            {exportLink}
            <button
              className="btn danger-line"
              type="button"
              disabled={del.pending}
              onClick={() => {
                if (!confirm(`${data.tenant.name} löschen? Buchungsseite und Salon-Zugang sind sofort zu. 14 Tage lang kannst du reaktivieren, danach wird alles endgültig gelöscht. Gäste mit offenen Terminen werden nicht benachrichtigt.`)) return;
                lifecycle(api.deactivateTenant);
              }}
            >
              {del.pending ? "Bitte warten…" : "Betrieb löschen"}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}

export function AdminDashboard() {
  const data = useApi<AdminFleet>("/api/admin/dashboard");
  const nav = useNavigate();
  if (!data) return <Skel kind="dash" />;
  const month = data.monthLabel.split(" ")[0];
  if (!data.tenants) {
    return (
      <div className="page wide">
        <PageHead title="Dashboard" lead="Noch kein Mandant." />
        <div className="empty">
          <p>Leg den ersten Betrieb an. Hier siehst du danach, wer eingerichtet ist und wer bucht.</p>
          <Link className="btn" to="/admin/neu">+ Neuer Mandant</Link>
        </div>
      </div>
    );
  }
  return (
    <div className="page wide">
      <PageHead
        title="Dashboard"
        lead={`${data.monthLabel}. Stornierte Termine zählen nicht. Umsatz nur aus bestätigten Terminen zum aktuellen Preis.`}
      />
      <div className="stat-row four">
        <div className="stat">
          <strong>{data.active}</strong>
          <span>Aktive Mandanten</span>
          <p className="stat-note">
            {data.locked ? `${data.locked} gesperrt` : "keiner gesperrt"}
            {data.newTenants ? ` · ${data.newTenants} neu` : ""}
          </p>
        </div>
        <div className="stat">
          <strong>{data.today}</strong>
          <span>Termine heute</span>
          <p className="stat-note">{data.appointments} im {month}</p>
        </div>
        <div className="stat">
          <strong>{data.appointments}</strong>
          <span>Termine im {month}</span>
          <p className="stat-note">{vsLast(data.appointmentsDelta)}</p>
        </div>
        <div className="stat">
          <strong>{euro(data.revenueCents)}</strong>
          <span>Umsatz im {month}</span>
          <p className="stat-note">{vsLast(data.revenueDeltaCents, true)}</p>
        </div>
      </div>
      <div className="dash-grid">
        <section className="dash-card">
          <h2>Nachschauen</h2>
          <p className="sub">Gesperrt, unvollständig, oder seit 45 Tagen ohne Buchung</p>
          {data.attention.length ? (
            <table className="table quiet click">
              <tbody>
                {data.attention.map((t) => (
                  <tr key={t.id} onClick={() => nav(`/admin/${t.id}`)}>
                    <td><strong>{t.name}</strong></td>
                    <td>
                      <span className={"status" + (t.reason === "Gesperrt" ? " is-off" : " is-look")}>
                        <i />
                        {t.reason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint-line">Nichts offen. Jeder aktive Betrieb hat Mitarbeiter, Leistungen und eine Buchung der letzten 45 Tage.</p>
          )}
        </section>
        <section className="dash-card">
          <h2>Buchungen nach Monat</h2>
          <p className="sub">{data.year} · alle Mandanten</p>
          <Bars rows={data.months.map((m) => ({ label: m.label, value: m.count }))} />
        </section>
        <section className="dash-card">
          <h2>Aktiv im {month}</h2>
          <p className="sub">Betriebe mit mindestens einem Termin</p>
          {data.activity.length ? (
            <table className="table quiet click">
              <tbody>
                {data.activity.map((t) => (
                  <tr key={t.id} onClick={() => nav(`/admin/${t.id}`)}>
                    <td><strong>{t.name}</strong></td>
                    <td>{t.month}</td>
                    <td>{t.last}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint-line">In diesem Monat hat noch kein Betrieb gebucht.</p>
          )}
        </section>
      </div>
    </div>
  );
}
