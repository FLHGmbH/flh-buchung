import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, useLocation, useSearchParams } from "react-router-dom";
import { api, type Actor } from "./api";
import { gsap, PageMotion, reduced, useGSAP } from "./motion";
import { Avatar, Modal } from "./ui";
import { GoogleSync, OutlookSync } from "./CalendarSync";
import { LiveBookings } from "./Live";
import { Mark } from "./Mark";
import { Tour } from "./Tour";
import { PrivacyPrompt } from "./privacy";
import { readTheme, saveTheme, type ThemeChoice } from "./theme";

function Ico({ children }: { children: ReactNode }) {
  return (
    <svg className="nav-ico" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      {children}
    </svg>
  );
}

const ICONS: Record<string, ReactNode> = {
  Dashboard: (
    <Ico>
      <line x1="6" x2="6" y1="20" y2="10" />
      <line x1="12" x2="12" y1="20" y2="4" />
      <line x1="18" x2="18" y1="20" y2="14" />
    </Ico>
  ),
  Kalender: (
    <Ico>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" x2="16" y1="2" y2="6" />
      <line x1="8" x2="8" y1="2" y2="6" />
      <line x1="3" x2="21" y1="10" y2="10" />
    </Ico>
  ),
  Termine: (
    <Ico>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </Ico>
  ),
  Mitarbeiter: (
    <Ico>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </Ico>
  ),
  Abwesenheit: (
    <Ico>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18M9.5 14.5l5 5M14.5 14.5l-5 5" />
    </Ico>
  ),
  Leistungen: (
    <Ico>
      <circle cx="6" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <line x1="20" x2="8.12" y1="4" y2="15.88" />
      <line x1="14.47" x2="20" y1="14.48" y2="20" />
      <line x1="8.12" x2="12" y1="8.12" y2="12" />
    </Ico>
  ),
  "Unternehmen": (
    <Ico>
      <rect x="4" y="10" width="16" height="11" rx="1" />
      <path d="M9 21v-5h6v5" />
      <path d="M4 10V8l8-5 8 5v2" />
    </Ico>
  ),
  Mandanten: (
    <Ico>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </Ico>
  ),
  Mehr: (
    <Ico>
      <circle cx="5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="19" cy="12" r="1.4" />
    </Ico>
  ),
  "Neuer Mandant": (
    <Ico>
      <path d="M12 5v14M5 12h14" />
    </Ico>
  ),
};

function link(to: string, label: string, tour?: string) {
  return (
    <NavLink to={to} end={to === "/app" || to === "/admin"} data-tour={tour} onMouseEnter={() => api.prefetch(to)} onFocus={() => api.prefetch(to)}>
      {ICONS[label]}
      <span>{label}</span>
    </NavLink>
  );
}

const THEMES: { id: ThemeChoice; label: string }[] = [
  { id: "system", label: "System" },
  { id: "light", label: "Hell" },
  { id: "dark", label: "Dunkel" },
];

const GEAR = (
  <svg className="who-gear" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

function UserChip({ name, sub, className, onOpen }: { name: string; sub: string; className: string; onOpen: () => void }) {
  return (
    <button type="button" className={className} aria-haspopup="dialog" aria-label={`${name}: Einstellungen öffnen`} onClick={onOpen}>
      <Avatar name={name} size={40} />
      <div>
        <strong>{name}</strong>
        <span>{sub}</span>
      </div>
      {GEAR}
    </button>
  );
}

function SettingsModal({ calendars, onClose }: { calendars: boolean; onClose: () => void }) {
  const [choice, setChoice] = useState<ThemeChoice>(readTheme);
  return (
    <Modal title="Einstellungen" onClose={onClose}>
      <div className="settings">
        <section>
          <h3>Darstellung</h3>
          <div className="settings-theme" role="radiogroup" aria-label="Darstellung">
            {THEMES.map((t) => (
              <label key={t.id} className={choice === t.id ? "on" : ""}>
                <input type="radio" name="flh-theme" checked={choice === t.id} onChange={() => { setChoice(t.id); saveTheme(t.id); }} />
                {t.label}
              </label>
            ))}
          </div>
          <p className="hint-line">System folgt der Einstellung deines Geräts.</p>
        </section>
        {calendars ? (
          <>
            <section>
              <h3>Google Kalender</h3>
              <GoogleSync />
            </section>
            <section>
              <h3>Outlook Kalender</h3>
              <OutlookSync />
            </section>
          </>
        ) : null}
      </div>
    </Modal>
  );
}

export function Shell({ actor, onLogout }: { actor: Actor; onLogout: () => void }) {
  const kd = actor.role === "tenant_admin";
  const [tour, setTour] = useState(0);
  const [nav, setNav] = useState(false);
  const [narrow, setNarrow] = useState(false);
  const [more, setMore] = useState(false);
  const loc = useLocation();
  const [params, setParams] = useSearchParams();
  // Rückkehr von der Google-/Outlook-Anmeldung (?google=… / ?outlook=…) öffnet die Einstellungen.
  const [settings, setSettings] = useState(() => params.has("google") || params.has("outlook"));
  const openSettings = () => { setMore(false); setNav(false); setSettings(true); };
  const closeSettings = () => {
    setSettings(false);
    if (params.has("google") || params.has("outlook")) {
      const next = new URLSearchParams(params);
      next.delete("google");
      next.delete("outlook");
      setParams(next, { replace: true });
    }
  };
  const side = useRef<HTMLElement>(null);
  useEffect(() => { api.prefetch(kd ? "/app" : "/admin"); }, [kd]);
  useLayoutEffect(() => {
    document.body.dataset.app = kd ? "tenant" : "admin";
    return () => { delete document.body.dataset.app; };
  }, [kd]);
  useEffect(() => { setNav(false); setMore(false); }, [loc.pathname]);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 52rem)");
    const go = () => setNarrow(q.matches);
    go();
    q.addEventListener("change", go);
    return () => q.removeEventListener("change", go);
  }, []);
  useEffect(() => {
    if (!kd) return;
    const root = document.querySelector(".main");
    if (!root) return;
    let raf = 0;
    const label = () => {
      raf = 0;
      root.querySelectorAll<HTMLTableElement>("table.table").forEach((t) => {
        const heads = Array.from(t.querySelectorAll("thead th"), (h) => h.getAttribute("data-label") || h.textContent?.trim() || "");
        t.querySelectorAll("tbody tr:not(.group)").forEach((tr) => {
          Array.from(tr.children).forEach((td, i) => {
            if (heads[i] && td.getAttribute("data-label") !== heads[i]) td.setAttribute("data-label", heads[i]);
          });
        });
      });
    };
    const mo = new MutationObserver(() => { if (!raf) raf = requestAnimationFrame(label); });
    mo.observe(root, { childList: true, subtree: true });
    label();
    return () => { mo.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, [kd]);
  useEffect(() => {
    if (!nav) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setNav(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [nav]);
  useEffect(() => {
    const on = (e: Event) => setMore(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener("flh-more", on);
    return () => window.removeEventListener("flh-more", on);
  }, []);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMore(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [more]);
  useGSAP(() => {
    if (reduced() || !side.current) return;
    gsap.from("a, .who, .tour-launch, .ghost", { x: -10, opacity: 0, duration: 0.4, stagger: 0.045, ease: "power3.out" });
  }, { scope: side });
  const mobile = kd && narrow;
  const moreOn = ["/app/mitarbeiter", "/app/abwesenheit", "/app/leistungen", "/app/zeiten"].some((p) => loc.pathname.startsWith(p));
  const onDash = loc.pathname === "/app/dashboard";
  const tourTitle = onDash ? "Kompletten Rundgang starten" : "Hilfe für diese Seite";
  const startTour = () => {
    api.bootstrap();
    api.bookings();
    setNav(false);
    setMore(false);
    setTour((n) => n + 1);
  };
  return (
    <div className={kd ? "app tenant" : "app"}>
      {kd && nav ? <button type="button" className="nav-scrim" aria-label="Menü schließen" onClick={() => setNav(false)} /> : null}
      {mobile ? null : <aside className={nav ? "sidebar is-open" : "sidebar"} id="app-nav" ref={side} inert={narrow && !nav ? true : undefined}>
        <div className="brand">
          <Mark />
        </div>
        <nav>
          {kd ? (
            <>
              {link("/app/dashboard", "Dashboard", "nav-dashboard")}
              {link("/app", "Kalender", "nav-calendar")}
              {link("/app/termine", "Termine")}
              {link("/app/mitarbeiter", "Mitarbeiter", "nav-staff")}
              {link("/app/abwesenheit", "Abwesenheit")}
              {link("/app/leistungen", "Leistungen", "nav-services")}
              {link("/app/zeiten", "Unternehmen", "nav-firm")}
            </>
          ) : (
            <>
              {link("/admin/dashboard", "Dashboard")}
              {link("/admin", "Mandanten")}
              {link("/admin/neu", "Neuer Mandant")}
            </>
          )}
        </nav>
        <div className="grow" />
        <UserChip className="who" name={actor.name} sub={actor.tenantName || "FLH DIGITAL"} onOpen={openSettings} />
        {kd ? (
          <button type="button" className="tour-launch" onClick={startTour} title={tourTitle}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9.5" />
              <path d="M9.5 9.2a2.6 2.6 0 0 1 5 1c0 1.8-2.5 2.1-2.5 3.8" />
              <path d="M12 17.3h.01" />
            </svg>
            <span>Rundgang</span>
          </button>
        ) : null}
        <button className="ghost" type="button" onClick={onLogout} aria-label="Abmelden">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" x2="9" y1="12" y2="12" />
          </svg>
          Abmelden
        </button>
      </aside>}
      <div className="main">
        {mobile ? (
          <div className="topbar">
            <Avatar name={actor.tenantName || actor.name} size={32} />
            <strong>{actor.tenantName || "Kalender"}</strong>
          </div>
        ) : kd ? (
          <div className="topbar">
            <button type="button" className="nav-toggle" aria-expanded={nav} aria-controls="app-nav" aria-label={nav ? "Menü schließen" : "Menü öffnen"} onClick={() => setNav((v) => !v)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                {nav ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
            <strong>{actor.tenantName || "Menü"}</strong>
          </div>
        ) : null}
        <PageMotion />
      </div>
      {mobile ? (
        <>
          <nav className="tabbar" aria-label="Hauptnavigation">
            <NavLink to="/app" end data-tour="nav-calendar" onFocus={() => api.prefetch("/app")}>{ICONS.Kalender}<span>Kalender</span></NavLink>
            <NavLink to="/app/termine" onFocus={() => api.prefetch("/app/termine")}>{ICONS.Termine}<span>Termine</span></NavLink>
            <NavLink to="/app/dashboard" data-tour="nav-dashboard" onFocus={() => api.prefetch("/app/dashboard")}>{ICONS.Dashboard}<span>Dashboard</span></NavLink>
            <button type="button" className={moreOn || more ? "active" : ""} aria-expanded={more} aria-controls="more-sheet" onClick={() => setMore((v) => !v)}>{ICONS.Mehr}<span>Mehr</span></button>
          </nav>
          {more ? (
            <>
              <button type="button" className={"more-scrim" + (tour ? " is-tour" : "")} aria-label="Menü schließen" onClick={() => setMore(false)} />
              <div className="more-sheet" id="more-sheet" role="dialog" aria-label="Mehr">
                <UserChip className="more-who" name={actor.name} sub={actor.tenantName || "FLH DIGITAL"} onOpen={openSettings} />
                <nav>
                  {link("/app/mitarbeiter", "Mitarbeiter", "nav-staff")}
                  {link("/app/abwesenheit", "Abwesenheit")}
                  {link("/app/leistungen", "Leistungen", "nav-services")}
                  {link("/app/zeiten", "Unternehmen", "nav-firm")}
                </nav>
                <div className="more-foot">
                  <button type="button" onClick={startTour}>Rundgang</button>
                  <button type="button" onClick={onLogout}>Abmelden</button>
                </div>
              </div>
            </>
          ) : null}
        </>
      ) : null}
      {settings ? <SettingsModal calendars={kd} onClose={closeSettings} /> : null}
      {kd ? <LiveBookings /> : null}
      {kd ? <PrivacyPrompt /> : null}
      {tour ? <Tour key={tour} onClose={() => setTour(0)} /> : null}
    </div>
  );
}
