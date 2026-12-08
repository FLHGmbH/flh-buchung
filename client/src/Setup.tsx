import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useParams } from "react-router-dom";
import { setupApi, type ApiErr, type Bootstrap, type SetupInfo, type SetupProgress } from "./api";
import type { Area, Tpl } from "./catalog";
import { reduced } from "./motion";
import { GuestPrivacy } from "./privacy";
import { extrasFor, hoursFrom, nudge, STAFF_COLORS } from "./setupFlow";
import { CHAPTER_NODES, DAYS, NODES, START, chapterName, choiceOptions, hoursLabel, suggestFor, type Ctx, type Node } from "./setupScript";
import "./setup.css";

const Bot = lazy(() => import("./BotAvatar"));
type AvatarState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";
type Bubble = { id: number; who: "bot" | "me"; text: string; saved?: boolean };
type Step = { id: string; n: number };

function wait(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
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
  areas: "Bereiche",
  picks: "Leistungen",
  prices: "Preise",
  whoDoes: "Wer macht was",
  cross: "Zusammen buchbar",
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

function Ask({ node, info, boot, answers, onCommit, onJump }: {
  node: Node;
  info: SetupInfo;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  onCommit: (value: unknown) => void;
  onJump: (id: string) => void;
}) {
  const ask = node.ask;
  if (!ask) return null;
  const ctx = { info, boot, answers } as Ctx;
  if (ask.kind === "choice") {
    return choiceOptions(node, ctx).map((o) => (
      <button key={o.value} className="is-go" type="button" onClick={() => onCommit(o.value)}>{o.label}</button>
    ));
  }
  if (ask.kind === "multi") return <MultiAsk ask={ask} answers={answers} nodeId={node.id} onCommit={onCommit} />;
  if (ask.kind === "text") return <TextAsk ask={ask} ctx={ctx} onCommit={onCommit} />;
  return <CardAsk card={ask.card} node={node} info={info} boot={boot} answers={answers} onCommit={onCommit} onJump={onJump} />;
}

function MultiAsk({ ask, answers, nodeId, onCommit }: {
  ask: { options: { label: string; value: string }[]; min?: number };
  answers: Record<string, unknown>;
  nodeId: string;
  onCommit: (value: unknown) => void;
}) {
  const prior = answers[nodeId];
  const [on, setOn] = useState<string[]>(Array.isArray(prior) ? prior.map(String) : []);
  const min = ask.min ?? 1;
  return (
    <div className="setup-card">
      <div className="setup-days">
        {ask.options.map((o) => {
          const day = DAYS.find((d) => String(d.v) === o.value);
          return (
            <button key={o.value} type="button" aria-pressed={on.includes(o.value)} aria-label={day?.long ?? o.label} onClick={() => setOn((cur) => cur.includes(o.value) ? cur.filter((x) => x !== o.value) : [...cur, o.value])}>{o.label}</button>
          );
        })}
      </div>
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
    <form className="setup-card" onSubmit={(e) => { e.preventDefault(); if (!blocked) onCommit(value.trim()); }}>
      <input value={value} placeholder={ask.placeholder} aria-label={ask.placeholder} onChange={(e) => setValue(e.target.value)} />
      <button className="is-go" type="submit" disabled={blocked}>Weiter</button>
    </form>
  );
}

function CardAsk({ card, node, info, boot, answers, onCommit, onJump }: {
  card: string;
  node: Node;
  info: SetupInfo;
  boot: Bootstrap;
  answers: Record<string, unknown>;
  onCommit: (value: unknown) => void;
  onJump: (id: string) => void;
}) {
  if (card === "contact") return <ContactCard info={info} answers={answers} onCommit={onCommit} />;
  if (card === "hours") return <HoursCard answers={answers} onCommit={onCommit} />;
  if (card === "privacyPreview") return <PrivacyCard info={info} onCommit={onCommit} />;
  if (card === "staffHours") return <StaffHoursCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "services") return <ServicesCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "prices") return <PricesCard answers={answers} onCommit={onCommit} />;
  if (card === "who") return <WhoCard boot={boot} answers={answers} onCommit={onCommit} />;
  if (card === "logo") return <LogoCard onCommit={onCommit} />;
  if (card === "color") return <ColorCard onCommit={onCommit} />;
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
  const saved = answers.contact as { address?: string; phone?: string; email?: string; website?: string } | undefined;
  const [address, setAddress] = useState(saved?.address ?? info.tenant.address ?? "");
  const [phone, setPhone] = useState(saved?.phone ?? info.tenant.phone ?? "");
  const [email, setEmail] = useState(saved?.email ?? info.tenant.contactEmail ?? "");
  const [website, setWebsite] = useState(saved?.website ?? info.tenant.website ?? "");
  const ready = address.trim().length > 0 && email.trim().length > 0;
  const known = !!(info.tenant.address && info.tenant.contactEmail);
  return (
    <form className="setup-card" onSubmit={(e) => { e.preventDefault(); if (ready) onCommit({ address: address.trim(), phone: phone.trim(), email: email.trim(), website: website.trim() }); }}>
      <input aria-label="Adresse" placeholder="Adresse" value={address} onChange={(e) => setAddress(e.target.value)} required />
      <input aria-label="Telefon" placeholder="Telefon" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <input aria-label="E-Mail" placeholder="E-Mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input aria-label="Website" placeholder="Website" value={website} onChange={(e) => setWebsite(e.target.value)} />
      <button className="is-go" type="submit" disabled={!ready}>{known ? "Passt" : "Weiter"}</button>
    </form>
  );
}

function HoursCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const days = ((answers.days as string[]) ?? []).map(Number);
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
        <div className="setup-days" key={d}>
          <span>{DAYS.find((x) => x.v === d)?.short}</span>
          <input aria-label={`${DAYS.find((x) => x.v === d)?.long} von`} type="time" value={per[d]?.start ?? "09:00"} onChange={(e) => setPer((cur) => ({ ...cur, [d]: { start: e.target.value, end: cur[d]?.end ?? "18:00" } }))} />
          <input aria-label={`${DAYS.find((x) => x.v === d)?.long} bis`} type="time" value={per[d]?.end ?? "18:00"} onChange={(e) => setPer((cur) => ({ ...cur, [d]: { start: cur[d]?.start ?? "09:00", end: e.target.value } }))} />
        </div>
      )) : (
        <>
          <input aria-label="Von" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
          <input aria-label="Bis" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
          <label className="setup-days"><input type="checkbox" checked={lunch} onChange={(e) => setLunch(e.target.checked)} /> Mittagspause</label>
          {lunch ? (
            <div className="setup-days">
              <input aria-label="Pause von" type="time" value={lunchStart} onChange={(e) => setLunchStart(e.target.value)} />
              <input aria-label="Pause bis" type="time" value={lunchEnd} onChange={(e) => setLunchEnd(e.target.value)} />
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
      <button type="button" aria-pressed={open} onClick={() => setOpen((v) => !v)}>Vorlage ansehen</button>
      {open ? <div className="setup-preview"><GuestPrivacy tenant={{ name: info.tenant.name, address: info.tenant.address, email: info.tenant.contactEmail, phone: info.tenant.phone, website: info.tenant.website }} /></div> : null}
      <button className="is-go" type="button" onClick={() => onCommit("template")}>Vorlage übernehmen</button>
      <button type="button" onClick={() => onCommit("own")}>Eigenen Text</button>
    </div>
  );
}

function StaffHoursCard({ boot, answers, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const people = (answers.people as { id: string; name: string }[] | undefined) ?? [];
  const openDays = [...new Set(boot.hours.map((h) => h.weekday))];
  const [rows, setRows] = useState(() => people.map((p) => ({ id: p.id, name: p.name, days: openDays, start: "09:00", end: "18:00", custom: false })));
  return (
    <form className="setup-card" onSubmit={(e) => { e.preventDefault(); onCommit(rows); }}>
      {rows.map((row, i) => (
        <fieldset key={row.id}>
          <legend>{row.name}</legend>
          <label><input type="checkbox" checked={row.custom} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, custom: e.target.checked } : r))} /> Eigene Zeiten</label>
          {row.custom ? (
            <>
              <div className="setup-days">
                {DAYS.map((d) => (
                  <button key={d.v} type="button" aria-pressed={row.days.includes(d.v)} aria-label={`${row.name} ${d.long}`} onClick={() => setRows((cur) => cur.map((r, j) => j === i ? { ...r, days: r.days.includes(d.v) ? r.days.filter((x) => x !== d.v) : [...r.days, d.v] } : r))}>{d.short}</button>
                ))}
              </div>
              <input aria-label={`${row.name} von`} type="time" value={row.start} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, start: e.target.value } : r))} />
              <input aria-label={`${row.name} bis`} type="time" value={row.end} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, end: e.target.value } : r))} />
            </>
          ) : null}
        </fieldset>
      ))}
      <button className="is-go" type="submit">Speichern</button>
    </form>
  );
}

function ServicesCard({ boot, answers, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const area = ((answers.areas as Area[]) ?? [])[(answers._ai as number) ?? 0];
  const names = [...boot.services.map((s) => s.name), ...((answers.picks as { name: string }[] | undefined) ?? []).map((p) => p.name)];
  const suggested = area ? suggestFor({ boot, answers } as Ctx, area) : [];
  const extras = area ? extrasFor([area], names) : [];
  const [picked, setPicked] = useState<Tpl[]>([]);
  const [custom, setCustom] = useState("");
  const [mins, setMins] = useState(30);
  function toggle(tpl: Tpl) {
    setPicked((cur) => cur.some((p) => p.name === tpl.name) ? cur.filter((p) => p.name !== tpl.name) : [...cur, tpl]);
  }
  return (
    <div className="setup-card">
      <div className="setup-days">
        {[...suggested, ...extras].map((tpl) => (
          <button key={tpl.name} type="button" aria-pressed={picked.some((p) => p.name === tpl.name)} onClick={() => toggle(tpl)}>{tpl.name}</button>
        ))}
      </div>
      <input aria-label="Eigene Leistung" placeholder="Eigene Leistung" value={custom} onChange={(e) => setCustom(e.target.value)} />
      <input aria-label="Dauer in Minuten" type="number" min={5} max={480} value={mins} onChange={(e) => setMins(Number(e.target.value) || 30)} />
      <button type="button" disabled={!custom.trim() || !area} onClick={() => { toggle({ group: "Eigene", name: custom.trim(), min: mins, buffer: 0, apply: 0, process: 0, area: area ? [area] : [] }); setCustom(""); }}>Dazu</button>
      <button className="is-go" type="button" disabled={!picked.length} onClick={() => onCommit(picked)}>Weiter</button>
    </div>
  );
}

function PricesCard({ answers, onCommit }: { answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const picks = (answers.picks as { name: string; min: number }[] | undefined) ?? [];
  const names = [...new Map(picks.map((p) => [p.name, p])).values()];
  const [rows, setRows] = useState(() => names.map((p) => ({ name: p.name, min: p.min, kind: "fest", cents: null as number | null, max: null as number | null, euro: "", euroMax: "" })));
  function euros(raw: string) {
    if (!raw.trim()) return null;
    const n = Number(raw.trim().replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
  }
  return (
    <form className="setup-card" onSubmit={(e) => {
      e.preventDefault();
      onCommit(rows.map((r) => ({ name: r.name, min: r.min, kind: r.kind, cents: r.kind === "ohne" ? null : euros(r.euro), max: r.kind === "span" ? euros(r.euroMax) : null })));
    }}>
      {rows.map((row, i) => (
        <fieldset key={row.name}>
          <legend>{row.name}</legend>
          <div className="setup-days">
            <button type="button" onClick={() => setRows((cur) => cur.map((r, j) => j === i ? { ...r, min: nudge(r.min, -5) } : r))}>−5</button>
            <span>{row.min} Min.</span>
            <button type="button" onClick={() => setRows((cur) => cur.map((r, j) => j === i ? { ...r, min: nudge(r.min, 5) } : r))}>+5</button>
          </div>
          <select aria-label={`Preisart ${row.name}`} value={row.kind} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, kind: e.target.value } : r))}>
            <option value="fest">Festpreis</option>
            <option value="ab">ab</option>
            <option value="span">von–bis</option>
            <option value="ohne">ohne Preis</option>
          </select>
          {row.kind === "ohne" ? null : <input aria-label={`Preis ${row.name}`} inputMode="decimal" placeholder={row.kind === "ab" ? "ab" : "Preis"} value={row.euro} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, euro: e.target.value } : r))} />}
          {row.kind === "span" ? <input aria-label={`Preis bis ${row.name}`} inputMode="decimal" placeholder="bis" value={row.euroMax} onChange={(e) => setRows((cur) => cur.map((r, j) => j === i ? { ...r, euroMax: e.target.value } : r))} /> : null}
        </fieldset>
      ))}
      <button className="is-go" type="submit">Speichern</button>
    </form>
  );
}

function WhoCard({ boot, answers, onCommit }: { boot: Bootstrap; answers: Record<string, unknown>; onCommit: (value: unknown) => void }) {
  const areas = (answers.areas as string[]) ?? [];
  const [map, setMap] = useState<Record<string, string[]>>(() => Object.fromEntries(areas.map((a) => [a, boot.staff.map((s) => s.id)])));
  return (
    <div className="setup-card">
      <button className="is-go" type="button" onClick={() => onCommit("all")}>Ja, alle</button>
      {areas.map((area) => (
        <div key={area}>
          <strong>{area}</strong>
          <div className="setup-days">
            {boot.staff.map((s) => (
              <button key={s.id} type="button" aria-pressed={(map[area] ?? []).includes(s.id)} onClick={() => setMap((cur) => {
                const has = (cur[area] ?? []).includes(s.id);
                return { ...cur, [area]: has ? (cur[area] ?? []).filter((id) => id !== s.id) : [...(cur[area] ?? []), s.id] };
              })}>{s.name}</button>
            ))}
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onCommit(map)}>Nach Bereich</button>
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
  return (
    <div className="setup-card">
      <div className="setup-days">
        {extras.map((name) => <button key={name} type="button" aria-pressed={extraOn.includes(name)} onClick={() => toggle(extraOn, setExtraOn, name)}>{name}</button>)}
      </div>
      <div className="setup-days">
        {mains.map((name) => <button key={name} type="button" aria-pressed={mainOn.includes(name)} onClick={() => toggle(mainOn, setMainOn, name)}>{name}</button>)}
      </div>
      <button className="is-go" type="button" disabled={!extraOn.length || !mainOn.length} onClick={() => onCommit({ extras: extraOn, mains: mainOn })}>Zusammen buchbar</button>
      <button type="button" onClick={() => onCommit("no")}>Nein, danke</button>
    </div>
  );
}

function LogoCard({ onCommit }: { onCommit: (value: unknown) => void }) {
  const [file, setFile] = useState<File | null>(null);
  return (
    <div className="setup-card">
      <input aria-label="Logo" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <button className="is-go" type="button" disabled={!file} onClick={() => file && onCommit(file)}>Logo speichern</button>
      <button type="button" onClick={() => onCommit("skip")}>Habe keins</button>
    </div>
  );
}

function ColorCard({ onCommit }: { onCommit: (value: unknown) => void }) {
  const [hex, setHex] = useState("#006478");
  return (
    <div className="setup-card">
      <div className="setup-days">
        {STAFF_COLORS.map((c) => <button key={c} type="button" aria-label={c} style={{ background: c }} onClick={() => onCommit(c)} />)}
      </div>
      <input aria-label="Eigene Farbe" type="color" value={hex} onChange={(e) => setHex(e.target.value)} />
      <button type="button" onClick={() => onCommit(hex)}>Diese Farbe</button>
      <button type="button" onClick={() => onCommit("keep")}>So lassen</button>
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
      {lines.map((line) => <p key={line}>{line}</p>)}
      <button className="is-go" type="button" onClick={() => onCommit("ok")}>Weiter</button>
      <button type="button" aria-pressed={edit} onClick={() => setEdit((v) => !v)}>Etwas ändern</button>
      {edit ? (CHAPTER_NODES[chapter] ?? []).map((id) => (
        <button key={id} type="button" onClick={() => onJump(id)}>{EDIT_LABEL[id] ?? id}</button>
      )) : null}
    </div>
  );
}

export default function SetupPage() {
  const { token = "" } = useParams();
  const api = useRef(setupApi(token));
  const [info, setInfo] = useState<SetupInfo | null>(null);
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [gone, setGone] = useState<string | null>(null);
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
  const answers = useRef<Record<string, unknown>>({});
  const busy = useRef(false);
  const last = useRef<unknown>(undefined);
  const seq = useRef(0);
  const end = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const bag = useRef({ info, boot });
  bag.current = { info, boot };

  useEffect(() => {
    meta("robots", "noindex");
    meta("referrer", "no-referrer");
    let on = true;
    Promise.all([api.current.info(), api.current.app<Bootstrap>("GET", "/bootstrap")])
      .then(([nextInfo, nextBoot]) => {
        if (!on) return;
        setInfo(nextInfo);
        setBoot(nextBoot);
        setColor(nextInfo.tenant.brand || "#006478");
        document.title = `Einrichtung – ${nextInfo.tenant.name}`;
        const node = nextInfo.progress?.node;
        answers.current = { ...(nextInfo.progress?.answers ?? {}) };
        if (typeof node === "string" && node !== START && NODES[node]) setResume(node);
        else setStep({ id: START, n: 1 });
      })
      .catch((e: ApiErr) => {
        if (on) setGone(e.gone ? e.state || "gone" : "error");
      });
    return () => { on = false; };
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
      let node: Node | undefined = NODES[step.id];
      let hops = 0;
      while (node?.skip?.(ctx()) && hops++ < 30) node = NODES[node.next(ctx(), null)];
      if (!node || stop) return;
      if (node.id.startsWith("sum")) delete answers.current._back;
      setShown(node.id);
      setAvatar("thinking");
      setTyping(true);
      await wait(reduced() ? 0 : 400 + Math.floor(Math.random() * 301));
      if (stop) return;
      setTyping(false);
      const lines = node.say(ctx());
      setBubbles((prev) => [...prev, ...lines.map((text) => ({ id: ++seq.current, who: "bot" as const, text }))]);
      setAvatar(node.ask ? "waiting" : "idle");
    })();
    return () => { stop = true; };
  }, [step]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end", behavior: reduced() ? "auto" : "smooth" });
  }, [bubbles, typing]);

  useEffect(() => {
    if (avatar !== "waiting" || working) return;
    dock.current?.querySelector<HTMLElement>("button, input, textarea, select")?.focus();
  }, [avatar, working, step, shown]);

  const node = shown ? NODES[shown] : undefined;
  const chapter = node?.chapter && node.chapter < 5 ? node.chapter : resume ? (NODES[resume]?.chapter ?? 1) : 1;

  async function commit(value: unknown) {
    if (!node || !info || !boot || busy.current) return;
    busy.current = true;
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
    if (echo) setBubbles((prev) => [...prev, { id: ++seq.current, who: "me", text: echo }]);
    setWorking(true);
    setFailed(false);
    setAvatar("working");
    try {
      if (node.ends) {
        const doneUrls = await ctx.finish();
        setUrls(doneUrls);
        setAvatar("done");
        setBubbles((prev) => [...prev, { id: ++seq.current, who: "bot", text: `Glückwunsch! ${info.tenant.name} ist startklar. 🎉` }]);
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
      setBubbles((prev) => prev.map((b, i) => (i === prev.length - 1 && b.who === "me" ? { ...b, saved: true } : b)));
      setAvatar("idle");
      setStep({ id: nextId, n: (step?.n ?? 0) + 1 });
    } catch (e) {
      const err = e as ApiErr;
      if (err.gone) setGone(err.state || "gone");
      else {
        setFailed(true);
        setAvatar("blocked");
        setBubbles((prev) => [...prev, { id: ++seq.current, who: "bot", text: "Das hat nicht geklappt." }]);
      }
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  const brand = color || "#006478";
  if (gone) {
    const finished = gone === "finished";
    return (
      <main className="setup">
        <div className="setup-end">
          <p>{finished ? "Deine Einrichtung ist fertig. Hier geht's zum Login." : "Dieser Link ist nicht mehr gültig. Melde dich bei uns, dann schicken wir dir einen neuen."}</p>
          {finished ? <a className="is-go" href="/login">Zum Login</a> : null}
        </div>
      </main>
    );
  }
  if (!info || !boot) return <main className="setup" aria-busy="true" />;

  return (
    <main className="setup">
      <header className="setup-top">
        <Suspense fallback={<span className="setup-fallback" style={{ background: brand }} />}>
          <Bot state={avatar} color={brand} size={56} mood={avatar === "done" ? "happy" : undefined} />
        </Suspense>
        <div>
          <strong>Kalli</strong>
          <small>{info.tenant.name}</small>
        </div>
        <div className="setup-dots" aria-hidden="true">
          {[1, 2, 3, 4].map((n) => (
            <i key={n} className={n === chapter ? "is-on" : (info.progress?.done ?? []).includes(n) ? "is-done" : ""} />
          ))}
        </div>
      </header>
      <div className="setup-log" role="log" aria-live="polite">
        {resume && !step ? (
          <div className="setup-resume">
            <p>Willkommen zurück! Du warst bei Kapitel {NODES[resume]?.chapter ?? 1}: {chapterName(NODES[resume]?.chapter ?? 1)}.</p>
            <button className="is-go" type="button" onClick={() => setStep({ id: resume, n: 1 })}>Weitermachen</button>
            <button type="button" onClick={() => { setResume(null); setStep({ id: START, n: 1 }); }}>Von vorn anschauen</button>
          </div>
        ) : null}
        {bubbles.map((b) => (
          <div key={b.id} className={"setup-row" + (b.who === "me" ? " is-me" : "")}>
            {b.who === "bot" ? (
              <Suspense fallback={null}>
                <Bot state="idle" color={brand} size={24} />
              </Suspense>
            ) : null}
            <p className="setup-bubble">
              {b.text}
              {b.saved ? <small className="setup-saved">Gespeichert ✓</small> : null}
            </p>
          </div>
        ))}
        {typing ? <p className="setup-bubble setup-typing" aria-hidden="true">···</p> : null}
        {failed ? <button type="button" onClick={() => commit(last.current)}>Nochmal</button> : null}
        <div ref={end} />
      </div>
      <div className="setup-dock" ref={dock}>
        {urls ? (
          <div className="setup-card">
            <a className="is-go" href={urls.bookUrl} target="_blank" rel="noreferrer">So sehen deine Kunden das</a>
            <a href={urls.loginUrl}>Zum Login</a>
            <p>Deine Zugangsdaten bekommst du von uns.</p>
          </div>
        ) : node && avatar === "waiting" && !working ? (
          <Ask node={node} info={info} boot={boot} answers={answers.current} onCommit={commit} onJump={(id) => {
            answers.current._back = node.id;
            if (id === "areas" || id === "picks") answers.current._ai = 0;
            setShown(null);
            setStep({ id, n: (step?.n ?? 0) + 1 });
          }} />
        ) : null}
      </div>
    </main>
  );
}
