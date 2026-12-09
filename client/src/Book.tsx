import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useParams } from "react-router-dom";
import { api, type ApiErr, type Pub, type StornoView } from "./api";
import { guestVars } from "../../server/brand.ts";
import { guestMail, guestPhone } from "../../server/guest.ts";
import { Fold, gsap, reduced, StepPane, useGSAP } from "./motion";
import { euro, Modal, priceLabel, serviceLine } from "./ui";

// Spam-Schutz erst nach dem ersten Bild laden: <altcha-widget> wird aktiv, sobald das Skript da ist.
let altchaLoad: Promise<unknown> | null = null;
function loadAltcha() {
  altchaLoad ??= import("altcha").then(() => import("altcha/i18n/de")).catch((e) => {
    altchaLoad = null;
    throw e;
  });
  return altchaLoad;
}

function berlinDay(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Berlin", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

function plusMonths(key: string, months: number) {
  const [y, m, d] = key.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const z = (n: number) => String(n).padStart(2, "0");
  return `${first.getUTCFullYear()}-${z(first.getUTCMonth() + 1)}-${z(Math.min(d, last))}`;
}

function shiftKey(key: string, days: number) {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${z(dt.getUTCMonth() + 1)}-${z(dt.getUTCDate())}`;
}

function mondayOf(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return shiftKey(key, wd === 0 ? -6 : 1 - wd);
}

function isoWeek(key: string) {
  const mon = mondayOf(key);
  const year = Number(shiftKey(mon, 3).slice(0, 4));
  const start = mondayOf(`${year}-01-04`);
  const [y1, m1, d1] = start.split("-").map(Number);
  const [y2, m2, d2] = mon.split("-").map(Number);
  return 1 + Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000 / 7);
}

function monthEnd(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}

function dayLabel(key: string, opt: Intl.DateTimeFormatOptions) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("de-DE", { timeZone: "UTC", ...opt });
}

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

const STEPS = ["Leistung", "Person", "Tag", "Uhrzeit", "Angaben", "Fertig"];

export function BookPage() {
  const { slug = "" } = useParams();
  const [pub, setPub] = useState<Pub | null>(null);
  const [err, setErr] = useState("");
  const [loadTry, setLoadTry] = useState(0);
  const [block, setBlock] = useState<string | null>(null);
  function noteErr(ex: unknown) {
    const hit = ex as ApiErr;
    if (hit instanceof Error && hit.blocked) {
      setErr("");
      setBlock(hit.phone ?? "");
      return;
    }
    setErr(ex instanceof Error ? ex.message : "Buchung fehlgeschlagen.");
  }
  useEffect(() => {
    if (!slug) return;
    let on = true;
    api.pub(slug).then(
      (d) => { if (on) setPub(d); },
      (e) => { if (on) setErr(e instanceof Error ? e.message : "Buchung nicht geladen."); },
    );
    return () => { on = false; };
  }, [slug, loadTry]);
  const [catId, setCatId] = useState("");
  const [step, setStep] = useState(0);
  const [ids, setIds] = useState<string[]>([]);
  const serviceId = ids[0] ?? "";
  const extraKey = ids.slice(1).join(",");
  const [staffId, setStaffId] = useState("");
  const [slots, setSlots] = useState<{ start: string; end: string; staffId: string }[]>([]);
  const [day, setDay] = useState("");
  const [monthYm, setMonthYm] = useState("");
  const [slot, setSlot] = useState<{ start: string; end: string; staffId: string } | null>(null);
  const [guest, setGuest] = useState({ guestName: "", guestEmail: "", guestPhone: "", note: "" });
  const [done, setDone] = useState<{ id: string; startsAt: string } | null>(null);
  const [privacy, setPrivacy] = useState(false);
  const [proof, setProof] = useState("");
  const [checking, setChecking] = useState(false);
  const [asked, setAsked] = useState(false);
  const [pending, setPending] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const box = useRef<(HTMLElement & { reset?: () => void; verify?: () => void }) | null>(null);
  const noteOn = guest.note.trim() !== "";
  const nameOk = guest.guestName.trim() !== "";
  const mailOk = guest.guestEmail.trim() === "" || guestMail(guest.guestEmail);
  const phoneOk = guest.guestPhone.trim() !== "" && guestPhone(guest.guestPhone);

  useEffect(() => {
    const idle = window.setTimeout(() => void loadAltcha().catch(() => {}), 1500);
    return () => window.clearTimeout(idle);
  }, []);

  useEffect(() => {
    const parent = host.current;
    if (step !== 5 || !parent) return;
    void loadAltcha().catch(() => {});
    setProof("");
    setChecking(true);
    const el = document.createElement("altcha-widget") as HTMLElement & { reset?: () => void; verify?: () => void };
    el.setAttribute("challenge", `/api/public/${slug}/altcha`);
    el.setAttribute("language", "de");
    el.setAttribute("auto", "onload");
    parent.replaceChildren(el);
    box.current = el;
    const onVerified = (ev: Event) => {
      const payload = (ev as CustomEvent<{ payload?: string }>).detail?.payload;
      setProof(typeof payload === "string" ? payload : "");
    };
    const onState = (ev: Event) => {
      const state = (ev as CustomEvent<{ state?: string }>).detail?.state;
      setChecking(state === "verifying");
      if (state === "expired" || state === "error" || state === "unverified") setProof("");
    };
    el.addEventListener("verified", onVerified);
    el.addEventListener("statechange", onState);
    return () => {
      el.removeEventListener("verified", onVerified);
      el.removeEventListener("statechange", onState);
      box.current = null;
      parent.replaceChildren();
    };
  }, [step, slot?.start, slug]);

  useEffect(() => {
    if (!serviceId || !pub) return;
    let on = true;
    setPending(true);
    setSlots([]);
    api.slots(slug, serviceId, undefined, extraKey ? extraKey.split(",") : undefined)
      .then((r) => { if (on) setSlots(r.slots); })
      .catch((e) => { if (on) setErr(e.message); })
      .finally(() => { if (on) setPending(false); });
    return () => { on = false; };
  }, [slug, serviceId, extraKey, pub]);

  useEffect(() => {
    if (!pub || step !== 1 || pending || !slots.length) return;
    const service = pub.services.find((s) => s.id === serviceId);
    const fit = pub.staff.filter((s) => !service || service.staffIds.includes(s.id));
    const openIds = new Set(slots.map((s) => s.staffId));
    const free = fit.filter((s) => openIds.has(s.id));
    if (free.length !== 1) return;
    setStaffId(free[0].id);
    setStep(2);
  }, [pub, step, pending, slots, serviceId]);

  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current) {
      firstStep.current = false;
      return;
    }
    // Am Handy fließt die Seite: nach einem Schritt wieder oben anfangen, im iframe auch die Homepage.
    if (window.scrollY > 0) window.scrollTo({ top: 0 });
    if (window.parent !== window) window.parent.postMessage({ type: "flh-book-step", step }, "*");
  }, [step]);

  const openDays = useMemo(() => {
    const map = new Set<string>();
    for (const s of (staffId ? slots.filter((x) => x.staffId === staffId) : slots)) map.add(berlinDay(s.start));
    return map;
  }, [slots, staffId]);
  const todayKey = berlinDay(new Date().toISOString());
  const horizon = plusMonths(todayKey, 6);
  const month = monthYm || (day || todayKey).slice(0, 7);
  const months: string[] = [];
  for (let k = todayKey; k <= horizon; k = shiftKey(k, 1)) {
    const ym = k.slice(0, 7);
    if (!months.includes(ym)) months.push(ym);
  }
  const cells: string[] = [];
  const monthStop = shiftKey(mondayOf(monthEnd(month)), 6);
  for (let k = mondayOf(`${month}-01`); k <= monthStop; k = shiftKey(k, 1)) cells.push(k);
  const canPrev = months.indexOf(month) > 0;
  const canNext = months.indexOf(month) < months.length - 1;
  const calTitle = dayLabel(`${month}-01`, { month: "long", year: "numeric" });

  const mine = staffId ? slots.filter((s) => s.staffId === staffId) : slots;
  const daySlots = mine.filter((s) => berlinDay(s.start) === day).sort((a, b) => a.start.localeCompare(b.start));

  if (!pub) {
    return (
      <BookShell slug={slug}>
        {err ? (
          <>
            <p className="err" role="alert">{err}</p>
            <button className="btn" type="button" onClick={() => { setErr(""); setLoadTry((n) => n + 1); }}>Erneut versuchen</button>
          </>
        ) : <BookBones />}
      </BookShell>
    );
  }

  const service = pub.services.find((s) => s.id === serviceId);
  const staffForService = pub.staff.filter((s) => !service || service.staffIds.includes(s.id));
  const openIds = new Set(slots.map((s) => s.staffId));
  const offered = pending && !slots.length ? staffForService : staffForService.filter((s) => openIds.has(s.id));
  const cats = (pub.categories ?? []).filter((c) => pub.services.some((s) => s.categoryId === c.id));
  const loose = pub.services.filter((s) => !s.categoryId);
  const blocks = [
    ...cats.map((c) => ({ id: c.id, name: c.name, rows: pub.services.filter((s) => s.categoryId === c.id) })),
    ...(loose.length ? [{ id: "_", name: "Weitere Leistungen", rows: loose }] : []),
  ];
  function toggleService(id: string, keepStaff = false) {
    setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    if (!keepStaff) setStaffId("");
    setSlot(null);
  }
  function svcRow(s: NonNullable<typeof pub>["services"][number], keepStaff = false) {
    const on = ids.includes(s.id);
    return (
    <div key={s.id} className="svc-row">
      <div className={"choice svc-pick" + (on ? " on" : "")}>
        <button className="choice-hit" type="button" onClick={() => toggleService(s.id, keepStaff)}>{serviceLine(s)}</button>
        <button className={"choice-mark" + (on ? " is-minus" : "")} type="button" aria-label={on ? `${s.name} entfernen` : `${s.name} hinzufügen`} onClick={() => toggleService(s.id, keepStaff)}>
          <Mark minus={on} />
        </button>
      </div>
      {s.info?.trim() ? (
        <details className="svc-more">
          <summary>Weitere Infos</summary>
          <p>{s.info}</p>
        </details>
      ) : null}
    </div>
    );
  }
  const picked = ids.flatMap((id) => {
    const s = pub.services.find((x) => x.id === id);
    return s ? [s] : [];
  });
  const mins = picked.reduce((n, s) => n + s.durationMin, 0);
  const cents = picked.length && picked.every((s) => s.priceCents != null && s.priceMaxCents == null && !s.priceFrom)
    ? picked.reduce((n, s) => n + (s.priceCents ?? 0), 0)
    : null;
  const who = staffId ? pub.staff.find((s) => s.id === staffId)?.name ?? "Keine Präferenz" : "Keine Präferenz";
  const pickedDay = day && day >= todayKey && day <= horizon ? day : "";
  const offers = (service?.crossIds ?? []).slice(0, 3).flatMap((id) => {
    const row = id === service?.id ? undefined : pub.services.find((s) => s.id === id);
    return row ? [row] : [];
  });
  const offerIds = new Set(offers.map((s) => s.id));
  const withUpsell = offers.length > 0 && ids.every((id, i) => i === 0 || offerIds.has(id));
  const labels = withUpsell
    ? ["Leistung", "Person", "Tag", "Dazu", "Uhrzeit", "Angaben", "Fertig"]
    : STEPS;
  const at = (withUpsell || step < 3 ? step : step - 1) - (step >= 6 ? 1 : 0);
  const pickedNames = ids.map((id) => pub.services.find((s) => s.id === id)?.name).filter(Boolean).join(" + ");
  const recap = [
    pickedNames,
    step > 1 ? who : "",
    step > 2 && pickedDay ? dayLabel(pickedDay, { weekday: "short", day: "numeric", month: "short" }) : "",
    step > 4 && slot ? (ids.length > 1 ? chainClock(slot.start, ids, pub.services) : new Date(slot.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })) : "",
  ].filter(Boolean).join(" · ");
  // Nur die eigene Preisliste des Betriebs (Link vom Server), nie ein fremdes Schema.
  const listUrl = /^(https?:\/\/|\/api\/)/.test(pub.tenant.priceListUrl ?? "") ? pub.tenant.priceListUrl : "";
  const listLink = listUrl ? <a href={listUrl} target="_blank" rel="noopener noreferrer">hier klicken</a> : null;
  function cart(next: { go: () => void; on: boolean; label?: string }, lockMain = false, withList = false) {
    return (
      <aside className="book-cart" aria-label="Auswahl">
        <div className="book-cart-h">
          <strong>Auswahl</strong>
          {picked.length ? <span>{picked.length}</span> : null}
        </div>
        {picked.length ? (
          <ol>
            {picked.map((s, i) => (
              <li key={s.id}>
                <span className="book-cart-n">{i + 1}</span>
                <span className="book-cart-name">
                  <strong>{s.name}</strong>
                  <small>{s.durationMin} Min.{priceLabel(s) ? ` · ${priceLabel(s)}` : ""}</small>
                </span>
                {lockMain && s.id === serviceId ? null : (
                  <button className="choice-mark is-minus" type="button" aria-label={`${s.name} entfernen`} onClick={() => toggleService(s.id, lockMain)}>
                    <Mark minus />
                  </button>
                )}
              </li>
            ))}
          </ol>
        ) : <p>Noch keine Leistung.</p>}
        {picked.length ? <p className="book-cart-sum"><span className="book-cart-count">{picked.length} {picked.length === 1 ? "Leistung" : "Leistungen"} · </span>{mins} Min.{cents != null ? ` · ${euro(cents)}` : ""}</p> : null}
        {next.on ? <button className="btn" type="button" onClick={next.go}>{next.label ?? "Weiter"}</button> : null}
        {withList && listLink ? <p className="book-cart-list">Zur Preisliste: {listLink}</p> : null}
      </aside>
    );
  }

  const canBack = step > 0 && step < 6;
  function goBack() {
    if (step === 5) return setStep(4);
    setStep(step === 1 ? 0 : step === 2 ? (staffForService.length === 1 || (!pending && offered.length <= 1) ? 0 : 1) : step === 3 ? 2 : (withUpsell ? 3 : 2));
  }

  return (
    <BookShell slug={slug} brand={pub.tenant.brand}>
      {pub.tenant.logoUrl ? <img className={"book-logo" + (step > 0 ? " is-later" : "")} src={pub.tenant.logoUrl} alt="" /> : null}
      <h1>{pub.tenant.name}</h1>
      <p className={"lead" + (step > 0 ? " is-later" : "")}>Leistung, Zeit, dann die Bestätigung per Mail.</p>
      {err ? <p className="err" role="alert">{err}</p> : null}
      {block !== null ? (
        <Modal title="Online-Buchung nicht möglich" onClose={() => setBlock(null)}>
          <p className="ask-copy">Online-Buchung ist für diese E-Mail oder Telefonnummer nicht möglich. Bitte den Salon anrufen.</p>
          {block ? (
            <a className="ask-phone" href={`tel:${block.replace(/[^\d+]/g, "")}`}>{block}</a>
          ) : (
            <p className="ask-note">Im Salon ist noch keine Telefonnummer hinterlegt.</p>
          )}
          <div className="modal-foot">
            <button className="btn" type="button" onClick={() => setBlock(null)}>Schließen</button>
          </div>
        </Modal>
      ) : null}
      <div className="book-progress">
        <div className="book-progress-top">
          {canBack ? (
            <button className="book-up" type="button" aria-label="Zurück" onClick={goBack}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
          ) : null}
          <span>Schritt {at + 1} von {labels.length}</span>
          <strong>{labels[at]}</strong>
        </div>
        <div
          className="book-bar"
          role="progressbar"
          aria-valuenow={at + 1}
          aria-valuemin={1}
          aria-valuemax={labels.length}
          aria-label={labels[at]}
        >
          <i style={{ transform: `scaleX(${(at + 1) / labels.length})` }} />
        </div>
      </div>
      {step > 0 && step < 7 && recap ? <p className="book-recap">{recap}</p> : null}

      <StepPane id={step}>
      {step === 0 && (
        pub.services.length ? (
          <div className="book-pick">
            <div className="book-list">
              <p className="book-hint">{cats.length ? "Öffne eine Kategorie und wähle die Leistung, die zu dir passt." : "Wähle die Leistung, die zu dir passt."}</p>
              {cats.length ? blocks.map((b) => {
                const on = catId === b.id;
                const n = b.rows.filter((s) => ids.includes(s.id)).length;
                return (
                  <div key={b.id} className={"cat-fold" + (on ? " open" : "")}>
                    <button type="button" className="cat-fold-h" aria-expanded={on} onClick={() => setCatId(on ? "" : b.id)}>
                      <span>{b.name}</span>
                      {n && !on ? <span className="cat-n" aria-label={`${n} gewählt`}>{n}</span> : null}
                      <svg className="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    </button>
                    <Fold open={on}>
                      {b.rows.map((s) => svcRow(s))}
                    </Fold>
                  </div>
                );
              }) : pub.services.map((s) => svcRow(s))}
            </div>
            {cart({
              go: () => {
                if (staffForService.length === 1) {
                  setStaffId(staffForService[0].id);
                  setSlot(null);
                  setStep(2);
                  return;
                }
                setStep(1);
              },
              on: Boolean(serviceId),
            }, false, true)}
            {listLink ? <p className="book-list-narrow">Zur Preisliste: {listLink}</p> : null}
          </div>
        ) : (
          <p className="err">Noch keine Leistung angelegt. Im Mandanten-Konto unter Leistungen eine anlegen.</p>
        )
      )}

      {step === 1 && staffForService.length !== 1 && (pending || offered.length !== 1) && (
        <>
          {offered.map((s) => (
            <button key={s.id} className={"choice person" + (staffId === s.id ? " on" : "")} type="button" onClick={() => { setStaffId(s.id); setStep(2); }}>
              {s.photoUrl ? <img src={s.photoUrl} alt="" /> : <span className="ph">{s.name.slice(0, 1)}</span>}
              {s.name}
            </button>
          ))}
          {offered.length > 1 ? (
            <>
              <p className="book-or">oder</p>
              <button className="choice person is-any" type="button" onClick={() => { setStaffId(""); setStep(2); }}>
                <span className="ph" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
                <span>Keine Präferenz<small>Der Salon teilt eine freie Person zu.</small></span>
              </button>
            </>
          ) : null}
          {!pending && !offered.length ? <p>In den nächsten 6 Monaten ist niemand frei.</p> : null}
        </>
      )}

      {step === 2 && (
        <div className="book-step is-cal">
          {pending && !slots.length ? <DayBones /> : (
            <BookMonth month={month}>
              <div className="book-cal-bar">
                <button
                  type="button"
                  aria-label="Vorheriger Monat"
                  disabled={!canPrev}
                  onClick={() => setMonthYm(months[months.indexOf(month) - 1] ?? month)}
                >
                  ‹
                </button>
                <strong>{calTitle}</strong>
                <button
                  type="button"
                  aria-label="Nächster Monat"
                  disabled={!canNext}
                  onClick={() => setMonthYm(months[months.indexOf(month) + 1] ?? month)}
                >
                  ›
                </button>
              </div>
              <div className="book-cal-wd" aria-hidden="true">
                <span className="book-kw">KW</span>
                {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
              </div>
              <div className="days">
                {cells.flatMap((key, i) => {
                  const inRange = key >= todayKey && key <= horizon;
                  const open = inRange && openDays.has(key);
                  const outside = key.slice(0, 7) !== month;
                  const week = isoWeek(key);
                  const btn = (
                    <button
                      key={key}
                      type="button"
                      disabled={!open}
                      className={[day === key ? "on" : "", key === todayKey ? "is-today" : "", outside ? "is-out" : ""].filter(Boolean).join(" ")}
                      aria-pressed={day === key}
                      aria-label={dayLabel(key, { weekday: "long", day: "numeric", month: "long" })}
                      onClick={() => {
                        setDay(key);
                        setMonthYm(key.slice(0, 7));
                        setStep(ids.length === 1 && offers.length ? 3 : 4);
                      }}
                    >
                      <strong>{Number(key.slice(8))}</strong>
                      {key === todayKey ? <small>Heute</small> : null}
                    </button>
                  );
                  return i % 7 === 0 ? [<span key={`kw-${key}`} className="book-kw" aria-label={`Kalenderwoche ${week}`}>{week}</span>, btn] : [btn];
                })}
              </div>
              {day ? <p className="book-cal-pick">{dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}</p> : null}
            </BookMonth>
          )}
          {!pending && !slots.length ? <p>In den nächsten 6 Monaten kein freier Slot.</p> : null}
        </div>
      )}

      {step === 3 && offers.length ? (
        <>
          <div className="book-pick upsell">
            {offers.map((item) => (
              <UpsellOffer
                key={item.id}
                name={item.name}
                detail={item.durationMin + " Min." + (priceLabel(item) ? ` · ${priceLabel(item)}` : "")}
                line={service && service.name.length <= 32 ? `Direkt nach ${service.name}, im selben Termin.` : "Im selben Termin, direkt im Anschluss."}
                on={ids.includes(item.id)}
                onToggle={() => toggleService(item.id, true)}
              />
            ))}
            {cart({ go: () => setStep(4), on: true, label: ids.some((id) => offerIds.has(id)) ? "Weiter" : "Ohne weiter" }, true)}
          </div>
        </>
      ) : null}

      {step === 4 && (
        <>
          {pending ? <SlotBones /> : null}
          <div className="slots">
            {uniqueStarts(daySlots).map((s) => (
              <button
                key={s.start}
                className={"choice" + (slot?.start === s.start ? " amber" : "")}
                type="button"
                onClick={() => { setSlot(s); setStep(5); }}
              >
                {new Date(s.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
              </button>
            ))}
          </div>
          {!pending && !daySlots.length ? <p>An dem Tag ist dafür nichts frei.</p> : null}
        </>
      )}

      {step === 5 && slot && (
        <form
          className="book-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            const filed = new FormData(e.currentTarget).get("altcha");
            const altcha = typeof filed === "string" && filed ? filed : proof;
            if (!nameOk || !mailOk || !phoneOk || (noteOn && !privacy) || !altcha) {
              setAsked(true);
              return;
            }
            setErr("");
            setPending(true);
            api.book(slug, {
              serviceId,
              extraIds: ids.slice(1),
              staffId: slot.staffId,
              start: slot.start,
              ...guest,
              noteConsent: noteOn && privacy,
              altcha,
            })
              .then((r) => {
                setErr("");
                setDone((r as { booking: { id: string; startsAt: string } }).booking);
                setStep(7);
              })
              .catch((ex) => {
                noteErr(ex);
                setProof("");
                setChecking(true);
                box.current?.reset?.();
                box.current?.verify?.();
              })
              .finally(() => setPending(false));
          }}
        >
          <label className="field">
            <span>Name</span>
            <input aria-invalid={asked && !nameOk} value={guest.guestName} onChange={(e) => setGuest({ ...guest, guestName: e.target.value })} placeholder="Max Mustermann" />
            {asked && !nameOk ? <small className="err">Bitte einen Namen angeben.</small> : null}
          </label>
          <div className="book-form-row">
            <label className="field">
              <span>Telefon</span>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                aria-invalid={(asked || guest.guestPhone.trim() !== "") && !phoneOk}
                value={guest.guestPhone}
                onChange={(e) => setGuest({ ...guest, guestPhone: e.target.value })}
                placeholder="0151 12345678"
              />
              {(asked || guest.guestPhone.trim() !== "") && !phoneOk ? <small className="err">Bitte eine gültige Telefonnummer, zum Beispiel 0151 12345678.</small> : null}
            </label>
            <label className="field">
              <span>E-Mail</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                aria-invalid={guest.guestEmail.trim() !== "" && !mailOk}
                value={guest.guestEmail}
                onChange={(e) => setGuest({ ...guest, guestEmail: e.target.value })}
                placeholder="max@mustermann.de"
              />
              {guest.guestEmail.trim() !== "" && !mailOk ? <small className="err">Bitte eine gültige E-Mail, zum Beispiel max@mustermann.de.</small> : null}
            </label>
          </div>
          <label className="field book-note-field">
            <span>Notiz (freiwillig)</span>
            <textarea value={guest.note} maxLength={500} aria-describedby="note-hint" onChange={(e) => setGuest({ ...guest, note: e.target.value })} placeholder="Zum Beispiel: ich komme zehn Minuten später" />
            <small id="note-hint">Bitte keine Gesundheitsangaben, zum Beispiel Allergie, Schwangerschaft oder Haut.</small>
          </label>
          <div className={"book-consent" + (noteOn ? " is-need" : "") + (asked && noteOn && !privacy ? " is-miss" : "")}>
            <label className={"check agree" + (asked && noteOn && !privacy ? " is-miss" : "")}>
              <input type="checkbox" checked={privacy} required={noteOn} onChange={(e) => setPrivacy(e.target.checked)} />
              <span>
                Ich willige ein, dass meine Angaben im Notizfeld nach Maßgabe der <a href={`/b/${slug}/datenschutz`} target="_blank" rel="noreferrer">Datenschutzerklärung</a> verarbeitet werden.
              </span>
            </label>
            {asked && noteOn && !privacy ? <small className="err">Bitte die Einwilligung für die Notiz bestätigen.</small> : null}
          </div>
          <p className="legal-note">Unverbindlicher Termin. Genannte Preise können abweichen und dienen nur zur Orientierung.</p>
          <div className="book-submit">
            <div className="book-altcha">
              <div ref={host} className={asked && !proof ? "altcha-host is-miss" : "altcha-host"} />
              {asked && !proof ? <small className="err">{checking ? "Die Sicherheitsprüfung läuft noch." : "Die Sicherheitsprüfung fehlt noch."}</small> : null}
            </div>
            <div className="book-form-actions">
              <button className="btn outline book-back-form" type="button" onClick={goBack}>Zurück</button>
              <button className="btn" disabled={pending} type="submit">{pending ? "Wird gebucht…" : "Termin buchen"}</button>
            </div>
          </div>
        </form>
      )}

      {step === 7 && done && (
        <div className="book-done">
          <span className="book-check" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          <h2>Gebucht</h2>
          <p>{new Date(done.startsAt).toLocaleString("de-DE", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
          <p>{guest.guestEmail.trim() ? "Die Bestätigung ist unterwegs an deine E-Mail und als SMS. Die Kalenderdatei termin.ics hängt an der E-Mail." : "Die Bestätigung ist unterwegs als SMS."}</p>
          <p className="book-code">{done.id.slice(0, 8).toUpperCase()}</p>
        </div>
      )}
      </StepPane>

      {step > 0 && step < 5 ? (
        <button
          className="btn outline book-back"
          type="button"
          onClick={goBack}
        >
          Zurück
        </button>
      ) : null}

      <footer className="book-foot">
        Powered by FLH DIGITAL
        {" · "}
        <a href="https://www.flh-digital.de/impressum" target="_blank" rel="noreferrer">Impressum</a>
        {" · "}
        <a href={`/b/${slug}/datenschutz`}>Datenschutzerklärung-Buchungssystem</a>
      </footer>
    </BookShell>
  );
}

const COOKIE_KEY = "flh-book-ok";

function CookieBar({ onOk, privacyHref }: { onOk: () => void; privacyHref: string }) {
  return (
    <div className="cookie-bar" role="dialog" aria-label="Cookies">
      <p>
        Nur technisch nötige Daten für die Buchung. Keine Werbe-Cookies.{" "}
        <a href={privacyHref} target="_blank" rel="noreferrer">Datenschutzerklärung</a>
      </p>
      <button
        className="btn"
        type="button"
        onClick={() => {
          try {
            localStorage.setItem(COOKIE_KEY, "1");
          } catch {
            /* storage blocked in the iframe */
          }
          onOk();
        }}
      >
        Verstanden
      </button>
    </div>
  );
}

function BookShell({ children, slug, brand }: { children: ReactNode; slug: string; brand?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cookies, setCookies] = useState(() => {
    try {
      return localStorage.getItem(COOKIE_KEY) !== "1";
    } catch {
      return true;
    }
  });
  useGSAP(() => {
    if (reduced() || !ref.current) return;
    gsap.fromTo(ref.current, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" });
  }, { scope: ref });
  const page = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = page.current;
    if (!el || window.parent === window || typeof ResizeObserver !== "function") return;
    // Nur die Höhe geht an die Homepage, keine Daten. Das Snippet setzt damit die iframe-Höhe.
    let last = 0;
    const send = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h === last) return;
      last = h;
      window.parent.postMessage({ type: "flh-book-height", h }, "*");
    };
    const ro = new ResizeObserver(send);
    ro.observe(el);
    send();
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={page} className={"book-page book-fit" + (brand ? " guest" : "") + (cookies ? " has-cookie" : "")} style={guestVars(brand) as CSSProperties}>
      <div className="book" ref={ref}>{children}</div>
      {cookies ? <CookieBar privacyHref={`/b/${slug}/datenschutz`} onOk={() => setCookies(false)} /> : null}
    </div>
  );
}

function siteLabel(url: string) {
  try {
    const u = new URL(url);
    const path = u.pathname === "/" ? "" : u.pathname.replace(/\/$/, "");
    return `${u.host.replace(/^www\./, "")}${path}`;
  } catch {
    return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  }
}

function MoveCal({ slug, token, onMoved }: { slug: string; token: string; onMoved: (row: StornoView) => void }) {
  const [slots, setSlots] = useState<{ start: string; end: string; staffId: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [day, setDay] = useState("");
  const [monthYm, setMonthYm] = useState("");
  const [pick, setPick] = useState("");
  const [pending, setPending] = useState(false);
  useEffect(() => {
    api.stornoSlots(slug, token)
      .then((r) => setSlots(r.slots))
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [slug, token]);
  const todayKey = berlinDay(new Date().toISOString());
  const horizon = plusMonths(todayKey, 6);
  const month = monthYm || todayKey.slice(0, 7);
  const months: string[] = [];
  for (let k = todayKey; k <= horizon; k = shiftKey(k, 1)) {
    const ym = k.slice(0, 7);
    if (!months.includes(ym)) months.push(ym);
  }
  const cells: string[] = [];
  const monthStop = shiftKey(mondayOf(monthEnd(month)), 6);
  for (let k = mondayOf(`${month}-01`); k <= monthStop; k = shiftKey(k, 1)) cells.push(k);
  const openDays = new Set(slots.map((s) => berlinDay(s.start)));
  const daySlots = uniqueStarts(slots.filter((s) => berlinDay(s.start) === day));
  return (
    <div className="storno-move">
      {err ? <p className="err" role="alert">{err}</p> : null}
      {loading ? <DayBones /> : (
        <div className="storno-cal">
          {day ? (
            <>
              <button className="btn outline book-back" type="button" onClick={() => { setDay(""); setPick(""); }}>Zurück</button>
              <p className="storno-day">{dayLabel(day, { weekday: "long", day: "numeric", month: "long" })}</p>
              <div className="slots">
                {daySlots.map((s) => (
                  <button key={s.start} className={"choice" + (pick === s.start ? " amber" : "")} type="button" onClick={() => setPick(s.start)}>
                    {new Date(s.start).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}
                  </button>
                ))}
              </div>
              {pick ? (
                <button
                  className="btn"
                  type="button"
                  disabled={pending}
                  onClick={() => {
                    setPending(true);
                    setErr("");
                    api.moveStorno(slug, token, pick)
                      .then(onMoved)
                      .catch((e: Error) => setErr(e.message))
                      .finally(() => setPending(false));
                  }}
                >
                  {pending ? "Wird verschoben…" : `Auf ${new Date(pick).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr verschieben`}
                </button>
              ) : null}
            </>
          ) : (
          <BookMonth month={month}>
            <div className="book-cal-bar">
              <button type="button" aria-label="Vorheriger Monat" disabled={months.indexOf(month) <= 0} onClick={() => setMonthYm(months[months.indexOf(month) - 1] ?? month)}>‹</button>
              <strong>{dayLabel(`${month}-01`, { month: "long", year: "numeric" })}</strong>
              <button type="button" aria-label="Nächster Monat" disabled={months.indexOf(month) >= months.length - 1} onClick={() => setMonthYm(months[months.indexOf(month) + 1] ?? month)}>›</button>
            </div>
            <div className="book-cal-wd" aria-hidden="true">
              <span className="book-kw">KW</span>
              {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
            </div>
            <div className="days">
              {cells.flatMap((key, i) => {
                const open = key >= todayKey && key <= horizon && openDays.has(key);
                const btn = (
                  <button
                    key={key}
                    type="button"
                    disabled={!open}
                    className={[day === key ? "on" : "", key === todayKey ? "is-today" : "", key.slice(0, 7) !== month ? "is-out" : ""].filter(Boolean).join(" ")}
                    aria-pressed={day === key}
                    onClick={() => { setDay(key); setPick(""); setMonthYm(key.slice(0, 7)); }}
                  >
                    <strong>{Number(key.slice(8))}</strong>
                    {key === todayKey ? <small>Heute</small> : null}
                  </button>
                );
                return i % 7 === 0 ? [<span key={`kw-${key}`} className="book-kw">{isoWeek(key)}</span>, btn] : [btn];
              })}
            </div>
          </BookMonth>
          )}
          {!day && !slots.length ? <p>In den nächsten 6 Monaten ist nichts frei.</p> : null}
        </div>
      )}
    </div>
  );
}

export function CancelPage() {
  const { slug = "", token = "" } = useParams();
  const [row, setRow] = useState<StornoView | null>(null);
  const [err, setErr] = useState("");
  const [pending, setPending] = useState(false);
  const [moved, setMoved] = useState(false);
  const [askDrop, setAskDrop] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.storno(slug, token).then(setRow).catch((e: Error) => setErr(e.message));
  }, [slug, token]);

  useGSAP(() => {
    if (reduced() || !box.current) return;
    gsap.fromTo(box.current, { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.42, ease: "power3.out" });
  }, { scope: box });

  const multi = (row?.lines?.length ?? 0) > 1;
  const title = !row && err
    ? "Link ungültig"
    : row?.state === "gone"
      ? "Termin abgesagt"
      : row?.state === "closed"
        ? "Absagen nicht möglich"
        : multi ? "Termine ändern?" : "Termin ändern?";
  const lead = !row && err
    ? err
    : row?.state === "gone"
      ? `Bei ${row.salon} ist der Platz wieder frei.`
      : row?.state === "closed"
        ? "Dieser Termin ist vorbei oder schon abgeschlossen."
        : row
          ? moved
            ? `Neuer Termin bei ${row.salon}. Die Mail ist unterwegs.`
            : `Bei ${row.salon}`
          : "Einen Moment.";

  return (
    <div className={"login" + (row?.brand ? " guest" : "")} style={guestVars(row?.brand) as CSSProperties}>
      <div className="storno-stack" ref={box}>
      <div className="panel storno-card">
        {row?.logoUrl ? <img className="book-logo" src={row.logoUrl} alt={row.salon} /> : null}
        <h1>{title}</h1>
        <p className={err && !row ? "err" : undefined}>{lead}</p>
        {row ? (
          <div className="storno-when">
            {row.lines && row.lines.length > 1 ? (
              <>
                <span>{row.when}</span>
                <ul className="storno-lines">
                  {row.lines.map((l, i) => <li key={i}><strong>{l.service}</strong> <span>{l.when}</span></li>)}
                </ul>
              </>
            ) : (
              <>
                <strong>{row.service}</strong>
                <span>{row.when}</span>
              </>
            )}
          </div>
        ) : null}
        {err && row ? <p className="err" role="alert">{err}</p> : null}
        {row && row.state === "open" ? (
          <div className="storno-split">
            <section className="storno-block" aria-labelledby="move-title">
              <h2 id="move-title">{multi ? "Termine verschieben" : "Termin verschieben"}</h2>
              <p>{multi ? "Tag und Uhrzeit neu wählen. Es werden nur Zeiten gezeigt, zu denen alle Leistungen nacheinander passen." : "Tag und Uhrzeit neu wählen. Leistung und Person bleiben."}</p>
              <MoveCal key={row.when} slug={slug} token={token} onMoved={(next) => { setRow(next); setMoved(true); }} />
            </section>
            <section className="storno-block is-stop" aria-labelledby="stop-title">
              <h2 id="stop-title">{multi ? "Termine absagen" : "Termin absagen"}</h2>
              <p>{askDrop ? "Wirklich absagen? Das lässt sich nicht rückgängig machen." : "Der Platz wird sofort frei."}</p>
              {askDrop ? (
                <div className="storno-confirm">
                  <button className="btn outline" type="button" disabled={pending} onClick={() => setAskDrop(false)}>Behalten</button>
                  <button
                    className="btn danger"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setPending(true);
                      setErr("");
                      api.dropStorno(slug, token)
                        .then(setRow)
                        .catch((e: Error) => setErr(e.message))
                        .finally(() => setPending(false));
                    }}
                  >
                    {pending ? "Wird abgesagt…" : "Ja, absagen"}
                  </button>
                </div>
              ) : (
                <button className="btn danger-line" type="button" onClick={() => setAskDrop(true)}>{multi ? "Alle Termine absagen" : "Termin absagen"}</button>
              )}
            </section>
          </div>
        ) : null}
        {row && (row.website || row.address || row.phone || row.email) ? (
          <div className="storno-foot">
            {row.website ? (
              <p className="storno-site">
                Unsere Homepage
                <a href={row.website} target="_blank" rel="noreferrer">{siteLabel(row.website)}</a>
              </p>
            ) : null}
            {row.address ? <p className="storno-addr">{row.address}</p> : null}
            {row.phone ? <p><a href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}>{row.phone}</a></p> : null}
            {row.email ? <p><a href={`mailto:${row.email}`}>{row.email}</a></p> : null}
          </div>
        ) : null}
      </div>
      <a className="flh-credit" href="https://www.flh-digital.de/" target="_blank" rel="noreferrer">
        <img src="/kalendaa.svg" alt="" width={28} height={31} />
        Powered by FLH - Kalender
      </a>
      </div>
    </div>
  );
}

function UpsellOffer({ name, detail, line, on, onToggle }: { name: string; detail: string; line: string; on: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const btn = ref.current?.querySelector(".upsell-add");
    if (!btn || reduced() || on) return;
    gsap.fromTo(btn, { scale: 1 }, { scale: 1.04, duration: 0.5, ease: "sine.inOut", yoyo: true, repeat: 3, transformOrigin: "center", onComplete: () => gsap.set(btn, { clearProps: "transform" }) });
  }, { scope: ref });
  return (
    <div className="upsell-pitch" ref={ref}>
      <h2>{name} gleich mit?</h2>
      <p>{line}</p>
      <div className={"upsell-card" + (on ? " on" : "")}>
        <span>
          <strong>{name}</strong>
          <small>{detail}</small>
        </span>
        <button className={on ? "btn outline upsell-add" : "btn upsell-add"} type="button" onClick={onToggle}>
          {on ? "Doch nicht" : "Dazunehmen"}
        </button>
      </div>
    </div>
  );
}

function BookBones() {
  return (
    <div className="book-bones" role="status" aria-label="Laden">
      <span className="bone bone-logo" />
      <span className="bone bone-h" />
      <span className="bone bone-lead" />
      <div className="book-pick">
        <div className="book-list">
          <span className="bone bone-choice" />
          <span className="bone bone-choice" />
          <span className="bone bone-choice" />
          <span className="bone bone-choice" />
        </div>
        <aside className="book-cart" aria-hidden="true">
          <span className="bone bone-line" />
          <span className="bone bone-line" />
          <span className="bone bone-btn" />
        </aside>
      </div>
    </div>
  );
}

function BookMonth({ month, children }: { month: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useRef(false);
  useGSAP(() => {
    const root = ref.current;
    if (!root) return;
    if (!seen.current) {
      seen.current = true;
      return;
    }
    if (reduced()) return;
    const items = root.querySelectorAll(".book-cal-bar, .book-cal-wd span, .book-kw, .days button");
    if (!items.length) return;
    gsap.fromTo(items, { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.32, stagger: 0.03, ease: "power2.out", clearProps: "transform" });
  }, { dependencies: [month], scope: ref });
  return <div className="book-cal" ref={ref}>{children}</div>;
}

function DayBones() {
  return (
    <div className="days" role="status" aria-label="Termine werden geladen">
      {Array.from({ length: 7 }, (_, i) => <span key={i} className="bone bone-day" />)}
    </div>
  );
}

function SlotBones() {
  return (
    <div className="slots" role="status" aria-label="Termine werden geladen">
      {Array.from({ length: 8 }, (_, i) => <span key={i} className="bone bone-slot" />)}
    </div>
  );
}

function Mark({ minus }: { minus?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      {minus ? <path d="M5 12h14" /> : <path d="M12 5v14M5 12h14" />}
    </svg>
  );
}

function chainClock(start: string, ids: string[], services: { id: string; name: string; durationMin: number; bufferMin?: number }[]) {
  let t = new Date(start).getTime();
  return ids.map((id) => {
    const s = services.find((x) => x.id === id);
    const label = `${new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} ${s?.name ?? "Termin"}`;
    t += ((s?.durationMin ?? 0) + (s?.bufferMin ?? 0)) * 60000;
    return label;
  }).join(" · ");
}

function uniqueStarts(slots: { start: string; end: string; staffId: string }[]) {
  const seen = new Set<string>();
  return slots.filter((s) => {
    if (seen.has(s.start)) return false;
    seen.add(s.start);
    return true;
  });
}
