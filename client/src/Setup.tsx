import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { setupApi, type ApiErr, type Bootstrap, type SetupInfo, type SetupProgress } from "./api";
import { CATALOG, type Area, type Tpl } from "./catalog";
import { reduced } from "./motion";
import { Grip, useReorder } from "./reorder";
import { GuestPrivacy } from "./privacy";
import { extrasFor, hoursFrom, nudge, STAFF_COLORS } from "./setupFlow";
import { contactError, joinAddress, partsFrom } from "./contactFields";
import { houseInput, phoneInput, zipInput } from "../../server/guest.ts";
import { CHAPTER_NODES, DAYS, EDIT_IN_PLACE, NODES, START, chapterName, choiceOptions, hoursLabel, photoNames, suggestFor, type Ctx, type Node } from "./setupScript";
import "./setup.css";

const Bot = lazy(() => import("./BotAvatar"));

const sfx = {
  pop: typeof Audio === "undefined" ? null : new Audio("/sfx/kalli-message.mp3"),
  yay: typeof Audio === "undefined" ? null : new Audio("/sfx/kalli-yuhuu.mp3"),
};
if (typeof window !== "undefined") {
  const arm = () => {
    for (const a of [sfx.pop, sfx.yay]) {
      if (!a) continue;
      const loud = a.volume;
      a.volume = 0;
      void a.play().then(() => { a.pause(); a.currentTime = 0; a.volume = loud; }).catch(() => {});
    }
    window.removeEventListener("pointerdown", arm);
  };
  window.addEventListener("pointerdown", arm);
}
function playSfx(which: "pop" | "yay") {
  const a = sfx[which];
  if (!a) return;
  a.volume = which === "yay" ? 0.35 : 0.45;
  a.currentTime = 0;
  void a.play().catch(() => {});
}
type AvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";
type BubbleMark = { ai?: number; photoQ?: string[] };
type Bubble = { id: number; who: "bot" | "me"; text: string; saved?: boolean; node?: string; at?: number; mark?: BubbleMark; leaving?: boolean; edited?: boolean };
type Step = { id: string; n: number };

const CONFETTI: CSSProperties[] = Array.from({ length: 22 }, (_, i) => {
  const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.17;
  const d = 150 + ((i * 37) % 90);
  return {
    "--dx": `${Math.round(Math.cos(a) * d)}px`,
    "--dy": `${Math.round(Math.sin(a) * d * 0.8)}px`,
    "--r": `${(i * 83) % 360}deg`,
    "--c": ["#eab308", "#f472b6", "#34d399", "#60a5fa", "#fb923c"][i % 5],
    animationDelay: `${180 + (i % 5) * 40}ms`,
  } as CSSProperties;
});

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function rand(min: number, max: number) {
  return min + Math.random() * (max - min);
}

/** So lange bräuchte ein Mensch, um den Text zu tippen: 28–45 ms je Zeichen plus Anlauf, gedeckelt. */
function typeMs(text: string) {
  return Math.min(rand(600, 950) + text.length * rand(28, 45), 3200);
}

/** Große Eingaben öffnen sich als eigenes Fenster statt im Chat. */
const SHEET: Record<string, { title: string; open: string }> = {
  contact: { title: "Kontaktdaten", open: "Kontaktdaten eintragen" },
  hours: { title: "Öffnungszeiten", open: "Uhrzeiten eintragen" },
  staffHours: { title: "Arbeitszeiten", open: "Arbeitszeiten eintragen" },
  services: { title: "Leistungen", open: "Leistungen auswählen" },
  prices: { title: "Preise & Dauer", open: "Preise eintragen" },
  who: { title: "Wer macht was?", open: "Leistungen zuordnen" },
  cross: { title: "Zusatzangebot", open: "Angebot auswählen" },
};

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(".setup-sheet-body input, .setup-sheet-body select, .setup-sheet-body button")?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  return (
    <div className="setup-sheet-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="setup-sheet" role="dialog" aria-modal="true" aria-labelledby="setup-sheet-title" ref={box}>
        <header>
          <h2 id="setup-sheet-title">{title}</h2>
          <button className="setup-sheet-x" type="button" aria-label="Schließen" onClick={onClose}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className="setup-sheet-body">{children}</div>
      </div>
    </div>
  );
}

const EDIT_LABEL: Record<string, string> = {
  contact: "Kontaktdaten",
  hours: "Öffnungszeiten",
  mail: "Gruß",
  privacy: "Datenschutz",
  who: "Team",
  solo: "Dein Name",
  names: "Namen",
  shifts: "Arbeitszeiten",
  areas: "Kategorien",
  picks: "Leistungen",
  prices: "Preise",
  whoDoes: "Wer macht was",
  cross: "Zusatzangebot",
  logo: "Logo",
  color: "Farbe",
};

function meta(name: string, content: string) {
  let el = document.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute("name", name);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={"setup-field" + (wide ? " is-wide" : "")}>
      <span>{label}</span>
      {children}
    </label>
  );
}

function Ask({ node, info, boot, answers, onCommit, onJump, brand, onPreview }: {
  node: Node;
  info: SetupInfo;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  onCommit: (value: unknown) => void;
  onJump: (id: string) => void;
  brand: string;
  onPreview: (hex: string) => void;
}) {
  const ask = node.ask;
  if (!ask) return null;
  const ctx = { info, boot, answers } as Ctx;
  if (ask.kind === "choice") {
    return (
      <div className="setup-replies">
        {choiceOptions(node, ctx).map((o, i) => (
          <button key={o.value} className={"setup-reply" + (i === 0 ? " is-first" : "")} type="button" onClick={() => onCommit(o.value)}>{o.label}</button>
        ))}
      </div>
    );
  }
  if (ask.kind === "multi") return <MultiAsk ask={ask} answers={answers} nodeId={node.id} onCommit={onCommit} />;
  if (ask.kind === "text") return <TextAsk ask={ask} ctx={ctx} onCommit={onCommit} />;
  return <CardAsk card={ask.card} node={node} info={info} boot={boot} answers={answers} onCommit={onCommit} onJump={onJump} brand={brand} onPreview={onPreview} />;
}

function MultiAsk({ ask, answers, nodeId, onCommit }: {
  ask: { options: { label: string; value: string }[]; min?: number; custom?: string };
  answers: Record<string, unknown>;
  nodeId: string;
  onCommit: (value: unknown) => void;
}) {
  const prior = answers[nodeId];
  const [on, setOn] = useState<string[]>(Array.isArray(prior) ? prior.map(String) : []);
  // Eigene Einträge (z. B. eine eigene Kategorie) erscheinen als weitere Chips, schon angetippt.
  const [own, setOwn] = useState<string[]>(() => (Array.isArray(prior) ? prior.map(String) : []).filter((v) => !ask.options.some((o) => o.value === v)));
  const [draft, setDraft] = useState("");
  const min = ask.min ?? 1;
  const options = [...ask.options, ...own.map((v) => ({ label: v, value: v }))];
  function addOwn() {
    const v = draft.trim().slice(0, 40);
    if (!v) return;
    const hit = options.find((o) => o.value.toLowerCase() === v.toLowerCase());
    if (!hit) setOwn((cur) => [...cur, v]);
    const value = hit?.value ?? v;
    setOn((cur) => (cur.includes(value) ? cur : [...cur, value]));
    setDraft("");
  }
  return (
    <div className="setup-card">
      <div className="setup-days">
        {options.map((o) => {
          const day = DAYS.find((d) => String(d.v) === o.value);
          return (
            <button key={o.value} type="button" aria-pressed={on.includes(o.value)} aria-label={day?.long ?? o.label} onClick={() => setOn((cur) => cur.includes(o.value) ? cur.filter((x) => x !== o.value) : [...cur, o.value])}>{o.label}</button>
          );
        })}
      </div>
      {ask.custom ? (
        <div className="setup-compose setup-own">
          <input value={draft} placeholder={ask.custom} aria-label={ask.custom} maxLength={40} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addOwn(); } }} />
          <button type="button" disabled={!draft.trim()} onClick={addOwn}>+ Hinzufügen</button>
        </div>
      ) : null}
      <button className="is-go" type="button" disabled={on.length < min} onClick={() => onCommit(on)}>Weiter</button>
    </div>
  );
}


function TextAsk({ ask, ctx, onCommit }: {
  ask: { placeholder: string; prefill?: (c: Ctx) => string; required?: boolean };
  ctx: Ctx;
  onCommit: (value: unknown) => void;
}) {
  const [value, setValue] = useState(ask.prefill?.(ctx) ?? "");
  const blocked = !!ask.required && !value.trim();
  return (
    <form className="setup-card setup-compose" onSubmit={(e) => { e.preventDefault(); if (!blocked) onCommit(value.trim()); }}>
      <input value={value} placeholder={ask.placeholder} aria-label={ask.placeholder} onChange={(e) => setValue(e.target.value)} />
      <button className="is-go setup-send" type="submit" disabled={blocked} aria-label="Senden">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </form>
  );
}

function CardAsk({ card, node, info, boot, answers, onCommit, onJump, brand, onPreview }: {
  card: string;
  node: Node;
  info: SetupInfo;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  onCommit: (value: unknown) => void;
  onJump: (id: string) => void;
  brand: string;
  onPreview: (hex: string) => void;
}) {
  if (card === "contact") return <ContactCard info={info} answers={answers} onCommit={onCommit} />;
  if (card === "hours") return <HoursCard answers={answers} onCommit={onCommit} />;
  if (card === "privacyPreview") return <PrivacyCard info={info} onCommit={onCommit} />;
  if (card === "staffHours") return <StaffHoursCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "services") return <ServicesCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "prices") return <PricesCard answers={answers} onCommit={onCommit} />;
  if (card === "who") return <WhoCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "photo") return <PhotoCard answers={answers} onCommit={onCommit} />;
  if (card === "logo") return <LogoCard onCommit={onCommit} />;
  if (card === "color") return <ColorCard brand={brand} onPreview={onPreview} onCommit={onCommit} />;
  if (card === "summary") return <SummaryCard node={node} boot={boot} answers={answers} onCommit={onCommit} onJump={onJump} />;
  if (card === "existingTeam") return (
    <div className="setup-card">
      <button className="is-go" type="button" onClick={() => onCommit("ok")}>Passt</button>
      <button type="button" onClick={() => onCommit("add")}>Jemand kommt dazu</button>
    </div>
  );
  if (card === "existingServices") return (
    <div className="setup-card">
      <button className="is-go" type="button" onClick={() => onCommit("ok")}>Passt</button>
      <button type="button" onClick={() => onCommit("add")}>Weitere hinzufügen</button>
    </div>
  );
  if (card === "cross") return <CrossCard answers={answers} onCommit={onCommit} />;
  return null;
}

function ContactCard({ info, answers, onCommit }: { info: SetupInfo; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const saved = answers.contact as { firstName?: string; lastName?: string; street?: string; houseNo?: string; zip?: string; city?: string; phone?: string; email?: string; website?: string } | undefined;
  const seeded = partsFrom(saved?.street || saved?.zip ? { ...info.tenant, ...saved, contactFirst: saved.firstName, contactLast: saved.lastName } : info.tenant, info.adminName);
  const [firstName, setFirstName] = useState(saved?.firstName ?? seeded.firstName);
  const [lastName, setLastName] = useState(saved?.lastName ?? seeded.lastName);
  const [street, setStreet] = useState(saved?.street ?? seeded.street);
  const [houseNo, setHouseNo] = useState(saved?.houseNo ?? seeded.houseNo);
  const [zip, setZip] = useState(saved?.zip ?? seeded.zip);
  const [city, setCity] = useState(saved?.city ?? seeded.city);
  const [phone, setPhone] = useState(saved?.phone ?? info.tenant.phone ?? "");
  const [email, setEmail] = useState(saved?.email ?? info.tenant.contactEmail ?? "");
  const [website, setWebsite] = useState(saved?.website ?? info.tenant.website ?? "");
  const issue = contactError({ zip, houseNo, phone, email, website });
  const ready = street.trim().length > 0 && zip.trim().length > 0 && city.trim().length > 0 && email.trim().length > 0 && !issue;
  const known = !!(info.tenant.address && info.tenant.contactEmail);
  return (
    <form className="setup-card" onSubmit={(e) => {
      e.preventDefault();
      if (!ready) return;
      const parts = { firstName: firstName.trim(), lastName: lastName.trim(), street: street.trim(), houseNo: houseNo.trim(), zip: zip.trim(), city: city.trim() };
      onCommit({ ...parts, address: joinAddress(parts), phone: phone.trim(), email: email.trim(), website: website.trim() });
    }}>
      <div className="setup-grid">
        <Field label="Vorname"><input autoComplete="given-name" value={firstName} onChange={(e) => setFirstName(e.target.value)} /></Field>
        <Field label="Name"><input autoComplete="family-name" value={lastName} onChange={(e) => setLastName(e.target.value)} /></Field>
        <Field label="Straße *"><input autoComplete="address-line1" value={street} onChange={(e) => setStreet(e.target.value)} required /></Field>
        <Field label="Hausnr."><input autoComplete="address-line2" inputMode="numeric" placeholder="14" value={houseNo} onChange={(e) => setHouseNo(houseInput(e.target.value))} /></Field>
        <Field label="PLZ *"><input autoComplete="postal-code" inputMode="numeric" maxLength={5} pattern="\d{5}" placeholder="12345" value={zip} onChange={(e) => setZip(zipInput(e.target.value))} required /></Field>
        <Field label="Ort *"><input autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} required /></Field>
        <Field label="Telefon"><input type="tel" autoComplete="tel" inputMode="tel" placeholder="030 12345678" value={phone} onChange={(e) => setPhone(phoneInput(e.target.value))} /></Field>
        <Field label="E-Mail *"><input type="email" autoComplete="email" placeholder="hallo@salon.de" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <Field label="Website" wide><input inputMode="url" placeholder="optional" value={website} onChange={(e) => setWebsite(e.target.value)} /></Field>
      </div>
      {issue ? <p className="err" role="alert">{issue}</p> : null}
      <button className="is-go" type="submit" disabled={!ready}>{known ? "Passt" : "Weiter"}</button>
    </form>
  );
}

function HoursCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const days = ((answers.days as string[]) ?? []).map(Number).sort((a, b) => a - b);
  const split = answers.same === "nein";
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("18:00");
  const [lunch, setLunch] = useState(false);
  const [lunchStart, setLunchStart] = useState("12:00");
  const [lunchEnd, setLunchEnd] = useState("13:00");
  const [per, setPer] = useState<Record<number, { start: string; end: string }>>(() => Object.fromEntries(days.map((d) => [d, { start: "09:00", end: "18:00" }])));
  function save(e: FormEvent) {
    e.preventDefault();
    if (split) {
      const rows = days.flatMap((weekday) => {
        const row = per[weekday] ?? { start: "09:00", end: "18:00" };
        return [{ weekday, startHm: row.start, endHm: row.end }];
      });
      onCommit(rows);
      return;
    }
    onCommit(hoursFrom(days, start, end, lunch ? { start: lunchStart, end: lunchEnd } : undefined));
  }
  return (
    <form className="setup-card" onSubmit={save}>
      {split ? days.map((d) => (
        <div className="setup-dayrow" key={d}>
          <span>{DAYS.find((x) => x.v === d)?.short}</span>
          <input aria-label={`${DAYS.find((x) => x.v === d)?.long} von`} type="time" value={per[d]?.start ?? "09:00"} onChange={(e) => setPer((cur) => ({ ...cur, [d]: { start: e.target.value, end: cur[d]?.end ?? "18:00" } }))} />
          <span className="setup-dash">–</span>
          <input aria-label={`${DAYS.find((x) => x.v === d)?.long} bis`} type="time" value={per[d]?.end ?? "18:00"} onChange={(e) => setPer((cur) => ({ ...cur, [d]: { start: cur[d]?.start ?? "09:00", end: e.target.value } }))} />
        </div>
      )) : (
        <>
          <div className="setup-grid">
            <Field label="Öffnet um"><input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
            <Field label="Schließt um"><input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
          </div>
          <label className="setup-check"><input type="checkbox" checked={lunch} onChange={(e) => setLunch(e.target.checked)} /> Mittagspause</label>
          {lunch ? (
            <div className="setup-grid">
              <Field label="Pause ab"><input type="time" value={lunchStart} onChange={(e) => setLunchStart(e.target.value)} /></Field>
              <Field label="Pause bis"><input type="time" value={lunchEnd} onChange={(e) => setLunchEnd(e.target.value)} /></Field>
            </div>
          ) : null}
        </>
      )}
      <button className="is-go" type="submit">Speichern</button>
    </form>
  );
}

function PrivacyCard({ info, onCommit }: { info: SetupInfo; onCommit: (value: unknown) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="setup-card">
      <button className="is-go" type="button" onClick={() => onCommit("template")}>Vorlage übernehmen (Empfohlen)</button>
      <button type="button" aria-pressed={open} onClick={() => setOpen((v) => !v)}>Vorlage ansehen</button>
      {open ? <div className="setup-preview"><GuestPrivacy tenant={{ name: info.tenant.name, address: info.tenant.address, email: info.tenant.contactEmail, phone: info.tenant.phone, website: info.tenant.website }} /></div> : null}
      <button type="button" onClick={() => onCommit("own")}>Eigenen Text</button>
    </div>
  );
}

function StaffHoursCard({ boot, answers, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const people = (answers.people as { id: string; name: string; color?: string }[] | undefined) ?? [];
  const openDays = [...new Set(boot.hours.map((h) => h.weekday))];
  const dayTimes = (d: number): [string, string] => {
    const h = boot.hours.find((x) => x.weekday === d) ?? boot.hours[0];
    return [h?.startHm.slice(0, 5) ?? "09:00", h?.endHm.slice(0, 5) ?? "18:00"];
  };
  const [rows, setRows] = useState(() => people.map((p) => ({ id: p.id, name: p.name, days: openDays, times: Object.fromEntries(DAYS.map((d) => [d.v, dayTimes(d.v)])) as Record<number, [string, string]>, custom: false })));
  type Row = (typeof rows)[number];
  const patch = (i: number, next: Partial<Row>) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...next } : r)));
  const setTime = (i: number, d: number, k: 0 | 1, v: string) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, times: { ...r.times, [d]: (k === 0 ? [v, r.times[d][1]] : [r.times[d][0], v]) as [string, string] } } : r)));
  const same = (i: number, d: number) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, times: Object.fromEntries(DAYS.map((x) => [x.v, r.times[d]])) as Record<number, [string, string]> } : r)));
  const bad = rows.some((r) => r.custom && (!r.days.length || r.days.some((d) => r.times[d][0] >= r.times[d][1])));
  const color = (i: number) => people[i]?.color ?? boot.staff.find((s) => s.id === rows[i].id)?.color ?? STAFF_COLORS[i % STAFF_COLORS.length];
  const sub = (row: Row) => {
    if (!row.custom) return hoursLabel(boot.hours);
    if (!row.days.length) return "Noch keine Tage gewählt";
    const days = row.days.slice().sort((x, y) => x - y);
    const t = (d: number) => `${row.times[d][0]}–${row.times[d][1]}`;
    return days.every((d) => t(d) === t(days[0]))
      ? `${days.map((d) => DAYS.find((x) => x.v === d)?.short).join(", ")} · ${t(days[0])}`
      : `${days.length} Tage · unterschiedliche Zeiten`;
  };
  return (
    <form className="setup-card" onSubmit={(e) => { e.preventDefault(); if (!bad) onCommit(rows.map((r) => ({ id: r.id, custom: r.custom, hours: r.days.map((d) => ({ weekday: d, startHm: r.times[d][0], endHm: r.times[d][1] })) }))); }}>
      <div className="setup-people">
        {rows.map((row, i) => (
          <section key={row.id} className={"setup-person" + (row.custom ? " is-open" : "")} aria-label={row.name}>
            <div className="setup-person-head">
              <span className="setup-initial" style={{ background: color(i) }} aria-hidden="true">{row.name.trim().slice(0, 1).toUpperCase()}</span>
              <div className="setup-person-name">
                <strong>{row.name}</strong>
                <small>{sub(row)}</small>
              </div>
              <div className="setup-seg" role="group" aria-label={`Arbeitszeit ${row.name}`}>
                <button type="button" aria-pressed={!row.custom} onClick={() => patch(i, { custom: false })}>Wie geöffnet</button>
                <button type="button" aria-pressed={row.custom} onClick={() => patch(i, { custom: true })}>Eigene</button>
              </div>
            </div>
            {row.custom ? (
              <div className="setup-person-body">
                <div className="setup-days setup-days-sm">
                  {DAYS.map((d) => (
                    <button key={d.v} type="button" aria-pressed={row.days.includes(d.v)} aria-label={`${row.name} ${d.long}`} onClick={() => patch(i, { days: row.days.includes(d.v) ? row.days.filter((x) => x !== d.v) : [...row.days, d.v] })}>{d.short}</button>
                  ))}
                </div>
                {DAYS.filter((d) => row.days.includes(d.v)).map((d, n) => (
                  <div key={d.v} className="setup-dayrow">
                    <span className="setup-dayname">{d.short}</span>
                    <div className="setup-range">
                      <input aria-label={`${row.name} ${d.long} von`} type="time" value={row.times[d.v][0]} onChange={(e) => setTime(i, d.v, 0, e.target.value)} />
                      <span className="setup-dash">–</span>
                      <input aria-label={`${row.name} ${d.long} bis`} type="time" value={row.times[d.v][1]} onChange={(e) => setTime(i, d.v, 1, e.target.value)} />
                    </div>
                    {n === 0 && row.days.length > 1 ? <button type="button" className="setup-same" onClick={() => same(i, d.v)}>für alle</button> : <span />}
                    {row.times[d.v][0] >= row.times[d.v][1] ? <p className="setup-error">Ende muss nach dem Beginn liegen.</p> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ))}
      </div>
      <button className="is-go" type="submit" disabled={bad}>Speichern</button>
    </form>
  );
}

function ServicesCard({ boot, answers, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const area = ((answers.areas as Area[]) ?? [])[(answers._ai as number) ?? 0];
  const earlier = ((answers.picks as (Omit<Tpl, "area"> & { area?: string })[] | undefined) ?? []);
  const mine = earlier.filter((p) => p.area === area);
  const taken = new Set([...boot.services.map((s) => s.name), ...earlier.filter((p) => p.area !== area).map((p) => p.name)].map((n) => n.toLowerCase()));
  const popular = area ? [...suggestFor({ boot, answers: { ...answers, picks: earlier.filter((p) => p.area !== area) } } as unknown as Ctx, area), ...extrasFor([area], [...taken])] : [];
  const [picked, setPicked] = useState<Tpl[]>(() => mine.map((p) => ({ ...p, area: area ? [area] : [] })));
  const sorting = useReorder(picked.map((x) => x.name), (names) => setPicked((cur) => names.map((n) => cur.find((x) => x.name === n)!).filter(Boolean)));
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const [all, setAll] = useState(false);
  const isOn = (name: string) => picked.some((p) => p.name.toLowerCase() === name.toLowerCase());
  const query = q.trim().toLowerCase();
  const hits = query
    ? CATALOG.filter((t) => !taken.has(t.name.toLowerCase()) && t.name.toLowerCase().includes(query))
      .sort((x, y) => Number(!x.area.includes(area)) - Number(!y.area.includes(area)) || x.name.toLowerCase().indexOf(query) - y.name.toLowerCase().indexOf(query))
      .slice(0, 6)
    : [];
  const exact = hits.some((h) => h.name.toLowerCase() === query) || isOn(query) || taken.has(query);
  const options: ({ tpl: Tpl } | { custom: string })[] = query ? [...hits.map((tpl) => ({ tpl })), ...(exact ? [] : [{ custom: q.trim() }])] : [];
  function add(tpl: Tpl) {
    if (!isOn(tpl.name)) setPicked((cur) => [...cur, tpl]);
    setQ("");
    setHi(0);
  }
  function choose(o: { tpl: Tpl } | { custom: string }) {
    if ("tpl" in o) add(o.tpl);
    else add({ group: "Eigene", name: o.custom, min: 30, buffer: 0, apply: 0, process: 0, area: area ? [area] : [] });
  }
  function toggle(tpl: Tpl) {
    if (isOn(tpl.name)) setPicked((cur) => cur.filter((p) => p.name !== tpl.name));
    else add(tpl);
  }
  const shown = all ? popular : popular.slice(0, 6);
  return (
    <div className="setup-card">
      <p className="setup-label">Leistung hinzufügen</p>
      <div className="setup-addrow">
      <div className="setup-search">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
        <input
          role="combobox"
          aria-expanded={options.length > 0}
          aria-controls="setup-hits"
          aria-activedescendant={options.length ? `setup-hit-${hi}` : undefined}
          aria-label="Leistung eintippen"
          placeholder={`Eintippen, z. B. ${area === "Herren" ? "Bart trimmen" : "Pony schneiden"}`}
          value={q}
          onChange={(e) => { setQ(e.target.value); setHi(0); }}
          onKeyDown={(e) => {
            if (!options.length) return;
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % options.length); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + options.length) % options.length); }
            if (e.key === "Enter") { e.preventDefault(); choose(options[hi] ?? options[0]); }
            if (e.key === "Escape") { e.stopPropagation(); setQ(""); }
          }}
        />
        {options.length ? (
          <ul className="setup-hits" id="setup-hits" role="listbox">
            {options.map((o, i) => (
              <li key={"tpl" in o ? o.tpl.name : "custom"} id={`setup-hit-${i}`} role="option" aria-selected={i === hi} className={i === hi ? "is-hi" : ""} onMouseDown={(e) => { e.preventDefault(); choose(o); }} onMouseEnter={() => setHi(i)}>
                {"tpl" in o ? (
                  <span>+ {o.tpl.name}</span>
                ) : (
                  <span className="setup-hit-new">+ „{o.custom}“ als eigene Leistung hinzufügen</span>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className="is-go setup-addbtn" disabled={!options.length} onClick={() => choose(options[hi] ?? options[0])}>Hinzufügen</button>
      </div>
      <p className="setup-note">Gibt es die Leistung nicht in der Liste, wird sie als eigene Leistung angelegt.</p>
      {popular.length ? (
        <div className="setup-group">
          <p className="setup-label">Vorschläge für {area} · zum Hinzufügen antippen</p>
          <div className="setup-days setup-chips">
            {shown.map((tpl) => (
              <button key={tpl.name} type="button" aria-pressed={isOn(tpl.name)} onClick={() => toggle(tpl)}>{tpl.name}</button>
            ))}
            {popular.length > 6 ? <button type="button" className="setup-more" onClick={() => setAll((v) => !v)}>{all ? "Weniger" : `Alle anzeigen (${popular.length})`}</button> : null}
          </div>
        </div>
      ) : null}
      <div className="setup-group">
        <p className="setup-label">Deine Auswahl{picked.length ? ` (${picked.length})` : ""}{picked.length > 1 ? " · am Griff ziehen zum Sortieren" : ""}</p>
        {picked.length ? (
          <ul className="setup-picked">
            {picked.map((p) => (
              <li key={p.name} {...sorting.row(p.name)}>
                {picked.length > 1 ? <Grip props={sorting.grip(p.name)} /> : null}
                <span>{p.name}{p.group === "Eigene" ? <em> · eigene</em> : null}</span>
                <button type="button" aria-label={`${p.name} entfernen`} onClick={() => setPicked((cur) => cur.filter((x) => x.name !== p.name))}>
                  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="setup-empty">Noch nichts ausgewählt. Schreib oben eine Leistung oder tipp einen Vorschlag an.</p>}
      </div>
      <button className="is-go" type="button" disabled={!picked.length} onClick={() => onCommit(picked)}>{picked.length ? `${picked.length} übernehmen` : "Weiter"}</button>
    </div>
  );
}

const PRICE_KINDS = [
  { v: "fest", label: "Festpreis" },
  { v: "ohne", label: "ohne Preis" },
];

function PricesCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const picks = (answers.picks as { name: string; min: number; apply?: number; process?: number }[] | undefined) ?? [];
  const before = (answers.priced as { name: string; min: number; kind: string; cents: number | null; max: number | null; apply?: number; process?: number }[] | undefined) ?? [];
  const names = [...new Map(picks.map((p) => [p.name, p])).values()];
  const euro = (c: number | null | undefined) => (c == null ? "" : String(c / 100).replace(".", ","));
  const [rows, setRows] = useState(() => names.map((p) => {
    const old = before.find((b) => b.name === p.name);
    const kind = old?.kind === "ohne" ? "ohne" : "fest";
    const apply = old?.apply ?? p.apply ?? 0;
    const process = old?.process ?? p.process ?? 0;
    const base = old?.min ?? p.min;
    const finish = Math.max(0, base - apply - process);
    const soak = apply >= 5 && process >= 5 && finish >= 5;
    return { name: p.name, min: soak ? apply + process + finish : base, kind, euro: euro(old?.cents), soak, apply: soak ? apply : 0, process: soak ? process : 0, finish: soak ? finish : 0 };
  }));
  type Row = (typeof rows)[number];
  const patch = (i: number, next: Partial<Row>) => setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...next } : r)));
  function cents(raw: string) {
    if (!raw.trim()) return null;
    const n = Number(raw.trim().replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }
  function soakOn(row: Row, on: boolean): Partial<Row> {
    if (!on) return { soak: false, apply: 0, process: 0, finish: 0, min: row.apply + row.process + row.finish || row.min };
    const total = row.min >= 15 ? row.min : 45;
    const apply = total >= 60 ? 20 : 5;
    const process = total >= 60 ? 30 : 5;
    const finish = Math.max(5, total - apply - process);
    return { soak: true, apply, process, finish, min: apply + process + finish };
  }
  function piece(row: Row, key: "apply" | "process" | "finish", delta: 5 | -5): Partial<Row> {
    const next = { ...row, [key]: nudge(row[key], delta) };
    next.min = next.apply + next.process + next.finish;
    return next;
  }
  const bad = (r: Row) => r.soak && (r.apply < 5 || r.process < 5 || r.finish < 5);
  return (
    <form className="setup-card" onSubmit={(e) => {
      e.preventDefault();
      if (rows.some(bad)) return;
      onCommit(rows.map((r) => ({
        name: r.name,
        min: r.soak ? r.apply + r.process + r.finish : r.min,
        kind: r.kind,
        cents: r.kind === "ohne" ? null : cents(r.euro),
        max: null,
        apply: r.soak ? r.apply : 0,
        process: r.soak ? r.process : 0,
      })));
    }}>
      <p className="setup-hint">Hier stellst du Dauer und Preis ein. Beides kannst du später ändern.</p>
      <div className="setup-people">
        {rows.map((row, i) => (
          <section key={row.name} className="setup-price" aria-label={row.name}>
            <div className="setup-price-head">
              <strong>{row.name}</strong>
              {row.soak ? null : (
                <div className="setup-stepper" role="group" aria-label={`Dauer ${row.name}`}>
                  <button type="button" aria-label="5 Minuten weniger" onClick={() => patch(i, { min: nudge(row.min, -5) })}>−</button>
                  <span><small>Dauer</small>{row.min} Min.</span>
                  <button type="button" aria-label="5 Minuten mehr" onClick={() => patch(i, { min: nudge(row.min, 5) })}>+</button>
                </div>
              )}
            </div>
            <label className="setup-check">
              <input type="checkbox" checked={row.soak} onChange={(e) => patch(i, soakOn(row, e.target.checked))} />
              Mit Warte-/Einwirkzeit
            </label>
            <p className="setup-hint">Die Zeit, in der Farbe oder Pflege einzieht. In der Zeit kann schon der nächste Gast starten.</p>
            {row.soak ? (
              <div className="setup-soak">
                {([
                  ["apply", "Auftragen"],
                  ["process", "Warte-/Einwirkzeit"],
                  ["finish", "Auswaschen"],
                ] as const).map(([key, label]) => (
                  <div key={key} className="setup-stepper" role="group" aria-label={`${label} ${row.name}`}>
                    <button type="button" aria-label={`${label} 5 Minuten weniger`} onClick={() => patch(i, piece(row, key, -5))}>−</button>
                    <span><small>{label}</small>{row[key]} Min.</span>
                    <button type="button" aria-label={`${label} 5 Minuten mehr`} onClick={() => patch(i, piece(row, key, 5))}>+</button>
                  </div>
                ))}
              </div>
            ) : null}
            {row.soak ? <p className="setup-muted">Gesamt {row.min} Min. Auftragen, Warte-/Einwirkzeit und Auswaschen.</p> : null}
            <div className="setup-price-row">
              <div className="setup-seg" role="group" aria-label={`Preisart ${row.name}`}>
                {PRICE_KINDS.map((k) => (
                  <button key={k.v} type="button" aria-pressed={row.kind === k.v} onClick={() => patch(i, { kind: k.v })}>{k.label}</button>
                ))}
              </div>
              {row.kind === "ohne" ? <span className="setup-muted">Preis wird nicht angezeigt</span> : (
                <div className="setup-moneys">
                  <label className="setup-money">
                    <input aria-label={`Preis ${row.name}`} inputMode="decimal" placeholder="0,00" value={row.euro} onChange={(e) => patch(i, { euro: e.target.value })} />
                    <span>€</span>
                  </label>
                </div>
              )}
            </div>
          </section>
        ))}
      </div>
      <button className="is-go" type="submit" disabled={rows.some(bad)}>Speichern</button>
    </form>
  );
}

function WhoCard({ boot, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const list = boot.services.filter((x) => x.active);
  // Start: so, wie es gerade gespeichert ist (neue Leistungen ohne Zuordnung gelten für alle).
  const [map, setMap] = useState<Record<string, string[]>>(() => Object.fromEntries(
    boot.staff.map((m) => [m.id, list.filter((x) => !x.staffIds.length || x.staffIds.includes(m.id)).map((x) => x.id)]),
  ));
  // Nach Bereichen (Kategorien) gruppiert, in der Reihenfolge des Buchungsfensters.
  const groups = [
    ...boot.categories.map((c) => ({ id: c.id, name: c.name, items: list.filter((x) => x.categoryId === c.id) })),
    { id: "_", name: "Weitere Leistungen", items: list.filter((x) => !x.categoryId || !boot.categories.some((c) => c.id === x.categoryId)) },
  ].filter((g) => g.items.length);
  const [open, setOpen] = useState(boot.staff[0]?.id ?? "");
  const missing = list.filter((x) => !boot.staff.some((m) => (map[m.id] ?? []).includes(x.id)));
  function setMany(staffId: string, ids: string[], on: boolean) {
    setMap((cur) => {
      const have = new Set(cur[staffId] ?? []);
      for (const id of ids) on ? have.add(id) : have.delete(id);
      return { ...cur, [staffId]: [...have] };
    });
  }
  return (
    <div className="setup-card">
      {boot.staff.map((m) => {
        const mine = new Set(map[m.id] ?? []);
        const shown = open === m.id;
        return (
          <div key={m.id} className="setup-group setup-who">
            <button type="button" className="setup-who-head" aria-expanded={shown} onClick={() => setOpen(shown ? "" : m.id)}>
              <strong>{m.name} macht</strong>
              <small>{mine.size} von {list.length}</small>
            </button>
            {shown ? (
              <>
                <div className="setup-who-bulk">
                  <button type="button" onClick={() => setMany(m.id, list.map((x) => x.id), true)}>Alle</button>
                  <button type="button" onClick={() => setMany(m.id, list.map((x) => x.id), false)}>Keine</button>
                </div>
                {groups.map((g) => {
                  const n = g.items.filter((x) => mine.has(x.id)).length;
                  const all = n === g.items.length;
                  return (
                    <div key={g.id} className="setup-cat">
                      <button
                        type="button"
                        className="setup-cat-head"
                        aria-pressed={all ? "true" : n ? "mixed" : "false"}
                        aria-label={`${g.name}: ${all ? "alle abwählen" : "alle auswählen"}`}
                        onClick={() => setMany(m.id, g.items.map((x) => x.id), !all)}
                      >
                        {g.name} <small>{n}/{g.items.length}</small>
                      </button>
                      <div className="setup-days">
                        {g.items.map((x) => (
                          <button key={x.id} type="button" aria-pressed={mine.has(x.id)} onClick={() => setMany(m.id, [x.id], !mine.has(x.id))}>{x.name}</button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </>
            ) : null}
          </div>
        );
      })}
      {missing.length ? <p className="setup-hint">Noch niemand macht: {missing.map((x) => x.name).join(", ")}</p> : null}
      <button className="is-go" type="button" disabled={missing.length > 0} onClick={() => onCommit(map)}>Speichern</button>
    </div>
  );
}

function CrossCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const picks = (answers.picks as { name: string; extra?: boolean }[] | undefined) ?? [];
  const extras = [...new Set(picks.filter((p) => p.extra).map((p) => p.name))];
  const mains = [...new Set(picks.filter((p) => !p.extra).map((p) => p.name))];
  const [extraOn, setExtraOn] = useState<string[]>(extras);
  const [mainOn, setMainOn] = useState<string[]>(mains);
  function toggle(list: string[], set: (v: string[]) => void, name: string) {
    set(list.includes(name) ? list.filter((n) => n !== name) : [...list, name]);
  }
  const priced = (answers.priced as { name: string; min: number; cents: number | null; kind?: string }[] | undefined) ?? [];
  const mainName = mainOn[0] ?? mains[0] ?? "Ihre Leistung";
  const extraName = extraOn[0] ?? extras[0] ?? "Ihr Zusatz";
  const extraInfo = priced.find((p) => p.name === extraName) ?? picks.find((p) => p.name === extraName);
  const extraMin = (extraInfo as { min?: number } | undefined)?.min;
  const extraCents = (extraInfo as { cents?: number | null; kind?: string } | undefined);
  const detail = [extraMin ? `${extraMin} Min.` : "", extraCents?.cents != null && extraCents.kind !== "ohne" ? `${(extraCents.cents / 100).toFixed(2).replace(".", ",")} €` : ""].filter(Boolean).join(" · ");
  return (
    <div className="setup-card">
      <div className="setup-preview" role="img" aria-label={`Vorschau: Nach ${mainName} bietet das Buchungsfenster ${extraName} an.`}>
        <p className="setup-preview-tag">So sieht es der Gast</p>
        <ol className="setup-preview-steps" aria-hidden="true">
          {["Leistung", "Person", "Tag", "Dazu", "Uhrzeit"].map((n) => <li key={n} className={n === "Dazu" ? "on" : ""}>{n}</li>)}
        </ol>
        <div className="upsell-pitch" aria-hidden="true">
          <h2>{extraName} gleich mit?</h2>
          <p>{mainName.length <= 32 ? `Direkt nach ${mainName}, im selben Termin.` : "Im selben Termin, direkt im Anschluss."}</p>
          <div className="upsell-card">
            <span>
              <strong>{extraName}</strong>
              {detail ? <small>{detail}</small> : null}
            </span>
            <span className="setup-preview-btn">Dazunehmen</span>
          </div>
        </div>
        <p className="setup-preview-skip" aria-hidden="true">Ohne weiter</p>
      </div>
      <p className="setup-hint">Diese Zusätze werden angeboten.</p>
      <div className="setup-days">
        {extras.map((name) => <button key={name} type="button" aria-pressed={extraOn.includes(name)} onClick={() => toggle(extraOn, setExtraOn, name)}>{name}</button>)}
      </div>
      <p className="setup-hint">Bei diesen Leistungen (pro Leistung bis zu 3 Zusätze):</p>
      <div className="setup-days">
        {mains.map((name) => <button key={name} type="button" aria-pressed={mainOn.includes(name)} onClick={() => toggle(mainOn, setMainOn, name)}>{name}</button>)}
      </div>
      <button className="is-go" type="button" disabled={!extraOn.length || !mainOn.length} onClick={() => onCommit({ extras: extraOn, mains: mainOn })}>So anbieten</button>
      <button type="button" onClick={() => onCommit("no")}>Nein, danke</button>
    </div>
  );
}

function PhotoCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const names = photoNames(answers);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const any = names.some((name) => files[name]);
  return (
    <div className="setup-card">
      {names.map((name) => (
        <div className="setup-photo" key={name}>
          <p className="setup-hint">Bild von {name}. PNG, JPG oder WebP. Das geht auch später.</p>
          <label className="setup-drop">
            <input aria-label={`Bild von ${name}`} type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFiles((cur) => ({ ...cur, [name]: e.target.files?.[0] ?? null }))} />
            <strong>{files[name] ? files[name]?.name : "Bild auswählen"}</strong>
          </label>
        </div>
      ))}
      <button className="is-go" type="button" disabled={!any} onClick={() => onCommit({ rows: names.map((name) => ({ name, file: files[name] ?? null })) })}>Hochladen</button>
      <button type="button" onClick={() => onCommit("skip")}>Später</button>
    </div>
  );
}

function LogoCard({ onCommit }: { onCommit: (value: unknown) => void }) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="setup-card">
      <label className="setup-drop">
        <input aria-label="Logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <strong>{file ? file.name : "Logo auswählen"}</strong>
        <small>PNG, JPG oder WebP</small>
      </label>
      <button className="is-go" type="button" disabled={!file} onClick={() => file && onCommit(file)}>Logo speichern</button>
      <button type="button" onClick={() => onCommit("skip")}>Habe keins</button>
    </div>
  );
}

function ColorCard({ brand, onPreview, onCommit }: { brand: string; onPreview: (hex: string) => void; onCommit: (value: unknown) => void }) {
  const saved = useRef(brand);
  const stay = useRef(false);
  const [hex, setHex] = useState(brand);
  useEffect(() => () => { if (!stay.current) onPreview(saved.current); }, [onPreview]);
  function pick(next: string) {
    setHex(next);
    onPreview(next);
  }
  const known = STAFF_COLORS.some((c) => c.toLowerCase() === hex.toLowerCase());
  const customOn = !known && hex.toLowerCase() !== saved.current.toLowerCase();
  return (
    <div className="setup-card">
      <div className="setup-color-preview">
        <span className="setup-color-book" style={{ background: hex, boxShadow: `0 4px 14px -6px ${hex}` }}>Termin buchen</span>
        <p className="setup-hint">So sieht der Knopf bei deinen Kunden aus. Gespeichert wird die Farbe erst unten.</p>
      </div>
      <div className="setup-days">
        {STAFF_COLORS.map((c) => (
          <button key={c} className={"setup-swatch" + (hex.toLowerCase() === c.toLowerCase() ? " is-on" : "")} type="button" aria-pressed={hex.toLowerCase() === c.toLowerCase()} aria-label={`Farbe ${c}`} style={{ background: c }} onClick={() => pick(c)} />
        ))}
        <label className={"setup-swatch is-custom" + (customOn ? " is-on" : "")}>
          <input aria-label="Eigene Farbe" type="color" value={hex} onChange={(e) => pick(e.target.value)} />
        </label>
      </div>
      <button className="is-go" type="button" onClick={() => { stay.current = true; onCommit(hex); }}>Diese Farbe</button>
      <button type="button" onClick={() => { stay.current = true; onPreview(saved.current); onCommit("keep"); }}>So lassen</button>
    </div>
  );
}

function SummaryCard({ node, boot, answers, onCommit, onJump }: {
  node: Node;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  onCommit: (value: unknown) => void;
  onJump: (id: string) => void;
}) {
  const [edit, setEdit] = useState(false);
  const chapter = node.chapter as 1 | 2 | 3 | 4;
  const contact = answers.contact as { address?: string; email?: string } | undefined;
  const people = (answers.people as { name: string }[] | undefined) ?? [];
  const lines = chapter === 1
    ? [contact?.address, contact?.email, Array.isArray(answers.times) ? hoursLabel(answers.times as { weekday: number; startHm: string; endHm: string }[]) : hoursLabel(boot.hours)].filter(Boolean)
    : chapter === 2
      ? [people.map((p) => p.name).join(", ") || boot.staff.map((s) => s.name).join(", ")]
      : [`${((answers.picks as unknown[]) ?? []).length || boot.services.length} Leistungen`];
  return (
    <div className="setup-card">
      <ul className="setup-sum">{lines.map((line) => <li key={line}>{line}</li>)}</ul>
      <button className="is-go" type="button" onClick={() => onCommit("ok")}>Weiter</button>
      <button type="button" aria-pressed={edit} onClick={() => setEdit((v) => !v)}>Etwas ändern</button>
      {edit ? (
        <div className="setup-days setup-jump">
          {(CHAPTER_NODES[chapter] ?? []).map((id) => (
            <button key={id} type="button" onClick={() => onJump(id)}>{EDIT_LABEL[id] ?? id}</button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function SetupPage() {
  const { token = "" } = useParams();
  const api = useRef(setupApi(token));
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const [endLinks, setEndLinks] = useState<{ bookUrl?: string; loginUrl?: string }>({});
  const [resume, setResume] = useState<string | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [step, setStep] = useState<Step | null>(null);
  const [avatar, setAvatar] = useState<AvatarState>("idle");
  const [typing, setTyping] = useState(false);
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const [urls, setUrls] = useState<{ loginUrl: string; bookUrl: string } | null>(null);
  const [color, setColor] = useState("#006478");
  const [cheer, setCheer] = useState(false);
  const [party, setParty] = useState(false);
  const [yuhuu, setYuhuu] = useState(0);
  const [openFor, setOpenFor] = useState<string | null>(null);
  const [sure, setSure] = useState<Bubble | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const hop = useRef<HTMLDivElement>(null);
  const answers = useRef<Record<string, unknown>>({});
  const busy = useRef(false);
  const quiet = useRef(false);
  const partied = useRef(new Set<string>());
  const last = useRef<unknown>(undefined);
  const seq = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const bag = useRef({ info, boot });
  bag.current = { info, boot };

  useEffect(() => {
    // Nur der Chatverlauf scrollt, nie die ganze Seite.
    document.documentElement.classList.add("setup-lock");
    meta("robots", "noindex");
    meta("referrer", "no-referrer");
    let on = true;
    (async () => {
      try {
        const nextInfo = await api.current.info();
        const nextBoot = await api.current.app<Bootstrap>("GET", "/bootstrap");
        if (!on) return;
        setInfo(nextInfo);
        setBoot(nextBoot);
        setColor(nextInfo.tenant.brand || "#006478");
        document.title = `Einrichtung – ${nextInfo.tenant.name}`;
        const node = nextInfo.progress?.node;
        answers.current = { ...(nextInfo.progress?.answers ?? {}) };
        if (typeof node === "string" && node !== START && NODES[node]) setResume(node);
        else setStep({ id: START, n: 1 });
      } catch (e) {
        if (!on) return;
        const err = e as ApiErr;
        if (err.brand) setColor(err.brand);
        setEndLinks({ bookUrl: err.bookUrl, loginUrl: err.loginUrl });
        setGone(err.gone ? err.state || "gone" : "error");
      }
    })();
    return () => {
      on = false;
      document.documentElement.classList.remove("setup-lock");
    };
  }, [token]);

  useEffect(() => {
    const live = bag.current;
    if (!step || !live.info || !live.boot) return;
    let stop = false;
    const ctx = (): Ctx => ({
      info: bag.current.info!,
      boot: bag.current.boot!,
      answers: answers.current,
      app: api.current.app,
      reload: async () => {
        const next = await api.current.app<Bootstrap>("GET", "/bootstrap");
        setBoot(next);
        bag.current.boot = next;
        return next;
      },
      finish: () => api.current.finish(),
    });
    (async () => {
      // „Zurück“: Frage steht schon im Verlauf, nur die Eingabe wieder zeigen (nichts neu tippen).
      if (quiet.current) {
        quiet.current = false;
        const back = NODES[step.id];
        if (!back || stop) return;
        setShown(back.id);
        setOpenFor(null);
        setAvatar(back.ask ? "waiting" : "idle");
        return;
      }
      let node: Node | undefined = NODES[step.id];
      let hops = 0;
      while (node?.skip?.(ctx()) && hops++ < 30) node = NODES[node.next(ctx(), null)];
      if (!node || stop) return;
      if (node.id.startsWith("sum")) delete answers.current._back;
      setShown(node.id);
      setOpenFor(null);
      setAvatar("thinking");
      let lines = node.say(ctx());
      // Nach einer Änderung zurück bei der Frage, an der man war.
      if (answers.current._back === node.id) {
        delete answers.current._back;
        lines = ["Gespeichert. Weiter, wo wir waren:", ...lines];
      }
      const still = reduced();
      // Wie ein Mensch: erst lesen, dann tippen (Dauer nach Textlänge), bei langen Texten mal kurz absetzen.
      if (!still && step.n > 1) await wait(rand(350, 900));
      for (let i = 0; i < lines.length; i++) {
        if (stop) return;
        if (!still && i > 0) await wait(rand(250, 650));
        if (stop) return;
        setTyping(true);
        const total = still ? 0 : typeMs(lines[i]);
        if (!still && lines[i].length > 60 && Math.random() < 0.35) {
          const part = total * rand(0.35, 0.6);
          await wait(part);
          if (stop) return;
          setTyping(false);
          await wait(rand(350, 800));
          if (stop) return;
          setTyping(true);
          await wait(total - part);
        } else {
          await wait(total);
        }
        if (stop) return;
        setTyping(false);
        const text = lines[i];
        const ai = answers.current._ai;
        const photoQ = answers.current._photoQ;
        const mark: BubbleMark = {
          ...(typeof ai === "number" ? { ai } : {}),
          ...(Array.isArray(photoQ) ? { photoQ: [...photoQ] } : {}),
        };
        setBubbles((prev) => [...prev, { id: ++seq.current, who: "bot", text, node: node.id, at: step.n, mark }]);
        // Nur wenn ein Kapitel (Salon, Team, Leistungen, Design) neu abgeschlossen ist, und je Kapitel nur einmal
        // (nicht bei „Etwas ändern“-Schleifen oder wenn man zurückgeht und wieder vorwärts).
        const chapterDone = node.id.startsWith("sum") || (node.id === "fertig" && answers.current.color !== undefined);
        const party = chapterDone && i === 0 && !still && !partied.current.has(node.id);
        if (party) {
          partied.current.add(node.id);
          setParty(true);
          setYuhuu((n) => n + 1);
          setTimeout(() => setParty(false), 2700);
          playSfx("yay");
        } else playSfx("pop");
        bounce();
      }
      setAvatar(node.ask ? "waiting" : "idle");
    })();
    return () => { stop = true; };
  }, [step]);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: reduced() ? "auto" : "smooth" });
  }, [bubbles, typing]);

  useEffect(() => {
    if (avatar !== "waiting" || working) return;
    dock.current?.querySelector<HTMLElement>("button, input, textarea, select")?.focus({ preventScroll: true });
  }, [avatar, working, step, shown]);

  const card = shown && NODES[shown]?.ask?.kind === "card" ? (NODES[shown].ask as { card: string }).card : "";
  const big = SHEET[card];
  const openKey = shown && step ? `${shown}:${step.n}` : "";
  const sheet = openFor != null && openFor === openKey;

  function bounce() {
    const el = hop.current;
    if (!el || reduced()) return;
    el.classList.remove("is-hop");
    void el.offsetWidth;
    el.classList.add("is-hop");
  }

  const node = shown ? NODES[shown] : undefined;
  const chapter = node?.chapter && node.chapter < 5 ? node.chapter : resume ? (NODES[resume]?.chapter ?? 1) : 1;

  async function commit(value: unknown) {
    if (!node || !info || !boot || busy.current) return;
    busy.current = true;
    setOpenFor(null);
    last.current = value;
    const ctx: Ctx = {
      info,
      boot,
      answers: answers.current,
      app: api.current.app,
      reload: async () => {
        const next = await api.current.app<Bootstrap>("GET", "/bootstrap");
        setBoot(next);
        bag.current.boot = next;
        ctx.boot = next;
        return next;
      },
      finish: () => api.current.finish(),
    };
    const echo = node.echo?.(value, ctx) ?? "";
    const ai = answers.current._ai;
    const photoQ = answers.current._photoQ;
    const mark: BubbleMark = {
      ...(typeof ai === "number" ? { ai } : {}),
      ...(Array.isArray(photoQ) ? { photoQ: [...photoQ] } : {}),
    };
    if (echo) setBubbles((prev) => [...prev, { id: ++seq.current, who: "me", text: echo, node: node.id, at: step?.n, mark }]);
    setWorking(true);
    setFailed(false);
    setAvatar("working");
    try {
      if (node.ends) {
        const doneUrls = await ctx.finish();
        setUrls(doneUrls);
        setAvatar("done");
        setBubbles((prev) => [...prev, { id: ++seq.current, who: "bot", text: `Glückwunsch! ${info.tenant.name} ist startklar. 🎉` }]);
        playSfx("pop");
        return;
      }
      const before = ctx.answers[node.id];
      if (node.save) await node.save(ctx, value);
      const nextId = node.next(ctx, value);
      if (ctx.answers[node.id] === before) ctx.answers[node.id] = value;
      answers.current = { ...ctx.answers };
      if (node.id === "color" && typeof value === "string" && value.startsWith("#")) setColor(value);
      const next = NODES[nextId];
      const done = new Set<number>(info.progress?.done ?? []);
      if (node.chapter < 5) done.add(node.chapter);
      const progress: SetupProgress = {
        chapter: next?.chapter ?? node.chapter,
        node: nextId,
        answers: answers.current,
        done: [...done],
      };
      await api.current.progress(progress);
      if (node.save) setBubbles((prev) => prev.map((b, i) => (i === prev.length - 1 && b.who === "me" ? { ...b, saved: true } : b)));
      setAvatar("idle");
      if (node.save) {
        setCheer(true);
        setTimeout(() => setCheer(false), 1400);
      }
      setStep({ id: nextId, n: (step?.n ?? 0) + 1 });
    } catch (e) {
      const err = e as ApiErr;
      if (err.gone) setGone(err.state || "gone");
      else {
        setFailed(true);
        setAvatar("blocked");
        setBubbles((prev) => [...prev, { id: ++seq.current, who: "bot", text: "Das hat nicht geklappt." }]);
        playSfx("pop");
      }
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  // Eine Frage zurück: Antwort und alles danach blendet aus, die Frage davor steht wieder da und wartet auf eine neue Antwort.
  async function goBack(b: Bubble) {
    if (!b.node || !NODES[b.node] || busy.current || working || urls) return;
    const start = bubbles.findIndex((x) => x.id === b.id);
    if (start < 0) return;
    busy.current = true;
    const gone = new Set(bubbles.slice(start).map((x) => x.id));
    setFailed(false);
    setOpenFor(null);
    setBubbles((prev) => prev.map((x) => (gone.has(x.id) ? { ...x, leaving: true } : x)));
    if (!reduced()) await wait(260);
    if (typeof b.mark?.ai === "number") answers.current._ai = b.mark.ai;
    if (b.mark?.photoQ) answers.current._photoQ = [...b.mark.photoQ];
    delete answers.current._back;
    quiet.current = true;
    setBubbles((prev) => prev.filter((x) => !gone.has(x.id)));
    setTyping(false);
    setShown(b.node);
    setAvatar("waiting");
    void api.current.progress({
      chapter: NODES[b.node].chapter,
      node: b.node,
      answers: answers.current,
      done: info?.progress?.done ?? [],
    }).catch(() => {});
    setStep({ id: b.node, n: b.at ?? (step?.n ?? 0) + 1 });
    busy.current = false;
  }

  // Klick auf eine ältere Antwort: einzeln änderbare Fragen kommen unten noch einmal, danach geht es an der aktuellen Stelle weiter.
  // Weichen (Du/Sie, Team, Leistungen …) setzen wie bisher ab dort zurück.
  function edit(b: Bubble) {
    if (!b.node || !NODES[b.node] || b.edited || busy.current || working || urls) return;
    const here = shown ?? step?.id;
    if (!EDIT_IN_PLACE.has(b.node) || !here) return rewind(b);
    if (typeof answers.current._back !== "string") answers.current._back = here;
    setBubbles((prev) => [
      ...prev.map((x) => (x.node === b.node && x.at === b.at ? { ...x, edited: true } : x)),
      { id: ++seq.current, who: "bot", text: "Okay, das ändern wir." },
    ]);
    playSfx("pop");
    setOpenFor(null);
    setShown(null);
    setFailed(false);
    setAvatar("thinking");
    setStep({ id: b.node, n: (step?.n ?? 0) + 1 });
  }

  function rewind(b: Bubble) {
    if (!b.node || !NODES[b.node] || busy.current || working || urls) return;
    const start = bubbles.findIndex((x) => x.node === b.node && x.at === b.at);
    if (start < 0) return;
    if (typeof b.mark?.ai === "number") answers.current._ai = b.mark.ai;
    if (b.mark?.photoQ) answers.current._photoQ = [...b.mark.photoQ];
    delete answers.current._back;
    setBubbles(bubbles.slice(0, start));
    setTyping(false);
    setFailed(false);
    setOpenFor(null);
    setShown(null);
    setAvatar("thinking");
    const next = NODES[b.node];
    void api.current.progress({
      chapter: next.chapter,
      node: b.node,
      answers: answers.current,
      done: info?.progress?.done ?? [],
    }).catch(() => {});
    setStep({ id: b.node, n: (step?.n ?? 0) + 1 });
  }

  // Letzte eigene Antwort einer früheren Frage: dorthin führt „Zurück“ (wie ein Klick auf diese Blase).
  // Während einer Änderung gibt es kein „Zurück“: das würde den Rückweg zur alten Stelle verlieren.
  const prevAnswer = typeof answers.current._back === "string" ? undefined : [...bubbles].reverse().find((x) => x.who === "me" && x.node && x.at !== step?.n && !x.edited);
  const brand = color || "#006478";
  const vars = { "--brand": brand } as CSSProperties;
  const born = useRef(new Map<number, number>());
  if (gone) {
    const finished = gone === "finished";
    return (
      <div className="setup-page" style={vars}>
        <main className="setup setup-end">
          <Suspense fallback={<span className="setup-fallback" />}>
            <Bot state={finished ? "done" : "blocked"} color={brand} size={96} mood={finished ? "happy" : undefined} follow />
          </Suspense>
          <h1>{finished ? "Alles erledigt!" : "Link nicht mehr gültig"}</h1>
          <p>{finished ? "Deine Einrichtung ist fertig. Hier geht's zum Login." : "Melde dich bei uns, dann schicken wir dir einen neuen."}</p>
          {finished ? (
            <div className="setup-end-actions">
              {endLinks.bookUrl ? <a className="setup-btn" href={endLinks.bookUrl} target="_blank" rel="noreferrer">So sehen deine Kunden das</a> : null}
              <a className="is-go" href={endLinks.loginUrl || "/login"} target="_blank" rel="noreferrer">Zum Login</a>
            </div>
          ) : null}
        </main>
      </div>
    );
  }
  if (!info || !boot) {
    return (
      <div className="setup-page" style={vars}>
        <main className="setup" aria-busy="true"><div className="setup-loading"><i /><i /><i /></div></main>
      </div>
    );
  }

  const status = urls ? "Fertig 🎉" : working ? "speichert …" : typing ? "schreibt …" : failed ? "Hoppla" : "Dein Einrichtungs-Assistent";
  const look = typing ? { x: 0.6, y: -0.55 } : avatar === "working" ? { x: 0, y: 0.8 } : null;
  const done = info.progress?.done ?? [];
  const lastBot = (i: number) => bubbles[i].who === "bot" && (i === bubbles.length - 1 ? !typing : bubbles[i + 1].who !== "bot");
  // Die Einblend-Animation gilt nur für gerade neue Blasen: Wechselt eine ältere Blase ihr Element (Knopf <-> Text) und wird neu eingehängt, soll sie nicht erneut aufpoppen.
  const fresh = (id: number) => {
    const t = born.current.get(id);
    if (t === undefined) { born.current.set(id, Date.now()); return true; }
    return Date.now() - t < 700;
  };
  const firstOf = (i: number) => i === 0 || bubbles[i - 1].who !== bubbles[i].who;

  return (
    <div className="setup-page" style={vars}>
      <main className="setup">
        {party ? (
          <div key={yuhuu} className="setup-party" aria-hidden="true">
            <div className="setup-confetti">
              {CONFETTI.map((c, i) => <i key={i} style={c} />)}
            </div>
            <div className="setup-party-bot">
              <Suspense fallback={null}><Bot state="idle" color={brand} size={170} mood="happy" still /></Suspense>
            </div>
            <p>Yuhuu!</p>
          </div>
        ) : null}
        <header className="setup-top">
          <div className="setup-bot" ref={hop}>
            <Suspense fallback={<span className="setup-fallback" />}>
              <Bot state={avatar === "thinking" || avatar === "waiting" ? "idle" : avatar} color={brand} size={52} mood={avatar === "done" || cheer ? "happy" : undefined} follow lookAt={look} />
            </Suspense>
          </div>
          <div className="setup-who">
            <strong>Kalli <span className="setup-salon">· {info.tenant.name}</span></strong>
            <small className={working || typing ? "is-busy" : ""}>{status}</small>
          </div>
          <ol className="setup-steps" aria-label={`Kapitel ${chapter} von 4`}>
            {[1, 2, 3, 4].map((n) => (
              <li key={n} className={n === chapter && !urls ? "is-on" : done.includes(n) || urls || n < chapter ? "is-done" : ""}>
                <i />
                <span>{chapterName(n as 1 | 2 | 3 | 4)}</span>
              </li>
            ))}
          </ol>
        </header>
        <div className="setup-log" role="log" aria-live="polite" ref={log}>
          {resume && !step ? (
            <div className="setup-resume">
              <Suspense fallback={null}><Bot state="waiting" color={brand} size={72} follow /></Suspense>
              <h2>Willkommen zurück!</h2>
              <p>Du warst bei Kapitel {NODES[resume]?.chapter ?? 1}: {chapterName(NODES[resume]?.chapter ?? 1)}.</p>
              <div className="setup-replies is-center">
                <button className="is-go" type="button" onClick={() => setStep({ id: resume, n: 1 })}>Weitermachen</button>
                <button type="button" onClick={() => { setResume(null); setStep({ id: START, n: 1 }); }}>Von vorn anschauen</button>
              </div>
            </div>
          ) : null}
          {bubbles.map((b, i) => (
            <div key={b.id} className={"setup-row" + (b.who === "me" ? " is-me" : " is-bot") + (fresh(b.id) ? " is-new" : "") + (b.leaving ? " is-leaving" : "") + (b.edited ? " is-edited" : "") + (firstOf(i) ? " is-first" : "") + (lastBot(i) || (b.who === "me" && (i === bubbles.length - 1 || bubbles[i + 1].who !== "me")) ? " is-last" : "")}>
              {b.who === "bot" ? (
                <span className="setup-face">
                  {lastBot(i) ? <Suspense fallback={null}><Bot state="idle" color={brand} size={28} still /></Suspense> : null}
                </span>
              ) : null}
              <div className="setup-msg">
                {b.who === "me" && b.node && b.at !== step?.n && !b.edited && !working && !urls ? (
                  <button type="button" className="setup-bubble" onClick={() => setSure(b)}>
                    {b.text}
                    <span className="setup-back">{EDIT_IN_PLACE.has(b.node) ? "Ändern" : "Ab hier neu"}</span>
                  </button>
                ) : (
                  <p className="setup-bubble">{b.text}</p>
                )}
                {b.edited && b.who === "me" ? <small className="setup-edited">geändert ↓</small> : null}
                {b.saved && !b.edited ? (
                  <small className="setup-saved">
                    <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    Gespeichert
                  </small>
                ) : null}
              </div>
            </div>
          ))}
          {typing ? (
            <div className={"setup-row is-bot is-last" + (bubbles.length && bubbles[bubbles.length - 1].who === "bot" ? "" : " is-first")} aria-hidden="true">
              <span className="setup-face"><Suspense fallback={null}><Bot state="idle" color={brand} size={28} still /></Suspense></span>
              <p className="setup-bubble setup-typing"><i /><i /><i /></p>
            </div>
          ) : null}
          {failed ? (
            <div className="setup-replies is-start">
              <button className="setup-reply" type="button" onClick={() => commit(last.current)}>↻ Nochmal versuchen</button>
            </div>
          ) : null}
          <div ref={end} className="setup-end-anchor" />
        </div>
        <div className={"setup-dock" + (node && avatar === "waiting" && !working ? " is-open" : "") + (urls ? " is-open" : "") + (prevAnswer && node && avatar === "waiting" && !working && !urls ? " has-back" : "")} ref={dock}>
          {prevAnswer && node && avatar === "waiting" && !working && !urls ? (
            <button className="setup-prev" type="button" onClick={() => void goBack(prevAnswer)}>
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M10 3L5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
              Zurück
            </button>
          ) : null}
          {urls ? (
            <div className="setup-card setup-ask setup-finish">
              <p className="setup-hint">Deine Zugangsdaten bekommst du von uns.</p>
              <a className="setup-btn" href={urls.bookUrl} target="_blank" rel="noreferrer">So sehen deine Kunden das ↗</a>
              <a className="setup-btn is-go" href={urls.loginUrl} target="_blank" rel="noreferrer">Zum Login</a>
            </div>
          ) : node && avatar === "waiting" && !working && big ? (
            <div className="setup-ask" key={`${shown ?? ""}:${step?.n ?? 0}`}>
              <div className="setup-replies">
                <button className="setup-reply is-first" type="button" onClick={() => setOpenFor(openKey)}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M11 2.5l2.5 2.5L6 12.5H3.5V10z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /></svg>
                  {big.open}
                </button>
              </div>
            </div>
          ) : node && avatar === "waiting" && !working ? (
            <div className="setup-ask" key={`${shown ?? ""}:${step?.n ?? 0}`}>
              <Ask node={node} info={info} boot={boot} answers={answers.current} brand={brand} onPreview={setColor} onCommit={commit} onJump={(id) => {
                answers.current._back = node.id;
                if (id === "areas" || id === "picks") answers.current._ai = 0;
                setShown(null);
                setStep({ id, n: (step?.n ?? 0) + 1 });
              }} />
            </div>
          ) : null}
        </div>
        {sure ? (() => {
          const sie = answers.current.tone === "sie";
          const keep = !!sure.node && EDIT_IN_PLACE.has(sure.node);
          return (
            <Sheet title={sie ? "Sind Sie sicher?" : "Bist du sicher?"} onClose={() => setSure(null)}>
              <div className="setup-card">
                <p className="setup-hint">
                  {keep
                    ? sie
                      ? `Möchten Sie „${sure.text}“ ändern? Danach geht es hier weiter, der Rest bleibt.`
                      : `Möchtest du „${sure.text}“ ändern? Danach geht es hier weiter, der Rest bleibt.`
                    : sie
                      ? `Sind Sie sicher, dass Sie hierhin zurück wollen? Alles nach „${sure.text}“ wird neu gefragt.`
                      : `Bist du sicher, dass du hierhin zurück willst? Alles nach „${sure.text}“ wird neu gefragt.`}
                </p>
                <button type="button" onClick={() => setSure(null)}>Abbrechen</button>
                <button className="is-go" type="button" onClick={() => { const b = sure; setSure(null); edit(b); }}>{keep ? "Ja, ändern" : "Ja, zurück"}</button>
              </div>
            </Sheet>
          );
        })() : null}
        {sheet && big && node && avatar === "waiting" && !working ? (
          <Sheet title={big.title} onClose={() => setOpenFor(null)}>
            <Ask node={node} info={info} boot={boot} answers={answers.current} brand={brand} onPreview={setColor} onCommit={commit} onJump={() => {}} />
          </Sheet>
        ) : null}
      </main>
    </div>
  );
}
