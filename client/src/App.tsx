import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import { api, rememberedActor, type Actor } from "./api";
import { AdminDashboard, AdminDetail, AdminList, AdminNew } from "./Admin";
import { BookPage, CancelPage } from "./Book";
import { CalendarPage } from "./Calendar";
import { DashboardPage } from "./Dashboard";
import { BookingsPage, HoursPage, ServicesPage, StaffPage, TimeOffPage } from "./Manage";
import { LegalPage, LoginPage, ResetPage } from "./Login";
import { GuestPrivacyPage, PublicPrivacyPage } from "./privacy";
import { Shell } from "./Shell";

const SetupPage = lazy(() => import("./Setup"));

export function App() {
  const loc = useLocation();
  const [actor, setActor] = useState<Actor | null>(() => rememberedActor());
  const [known, setKnown] = useState(false);

  useEffect(() => {
    api.me().then((r) => setActor(r.actor)).catch(() => setActor(null)).finally(() => setKnown(true));
  }, []);
  useEffect(() => {
    if (!known || !actor) return;
    api.prefetch(actor.role === "tenant_admin" ? "/app" : "/admin");
  }, [actor, known]);

  if (loc.hash.includes("type=recovery") && loc.pathname !== "/reset") {
    return <Navigate to={{ pathname: "/reset", hash: loc.hash }} replace />;
  }

  if (loc.pathname.startsWith("/einrichtung/")) {
    return (
      <Routes>
        <Route path="/einrichtung/:token" element={<Suspense fallback={null}><SetupPage /></Suspense>} />
      </Routes>
    );
  }

  const publicBook = loc.pathname.startsWith("/b/");
  if (publicBook) {
    return (
      <Routes>
        <Route path="/b/:slug/datenschutz" element={<GuestPrivacyPage />} />
        <Route path="/b/:slug/storno/:token" element={<CancelPage />} />
        <Route path="/b/:slug" element={<BookPage />} />
      </Routes>
    );
  }

  const kd = actor?.role === "tenant_admin";
  const flh = actor?.role === "platform_admin";

  return (
    <Routes>
      <Route path="/reset" element={<ResetPage />} />
      <Route path="/datenschutz" element={<PublicPrivacyPage />} />
      <Route path="/datenschutz-betriebe" element={<LegalPage />} />
      <Route path="/login" element={!known ? null : actor ? <Home actor={actor} /> : <LoginPage onLogin={(a) => { setActor(a); api.prefetch(a.role === "tenant_admin" ? "/app" : "/admin"); }} />} />
      <Route
        element={
          !known ? (
            <Hold />
          ) : actor ? (
            <Shell actor={actor} onLogout={() => api.logout().then(() => setActor(null))} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      >
        <Route element={kd ? <Outlet /> : <Navigate to="/admin" replace />}>
          <Route path="/app" element={<CalendarPage />} />
          <Route path="/app/dashboard" element={<DashboardPage />} />
          <Route path="/app/termine" element={<BookingsPage />} />
          <Route path="/app/mitarbeiter" element={<StaffPage />} />
          <Route path="/app/abwesenheit" element={<TimeOffPage />} />
          <Route path="/app/sperren" element={<Navigate to="/app/abwesenheit" replace />} />
          <Route path="/app/leistungen" element={<ServicesPage />} />
          <Route path="/app/zeiten" element={<HoursPage />} />
        </Route>
        <Route element={flh ? <Outlet /> : <Navigate to="/app" replace />}>
          <Route path="/admin/dashboard" element={<AdminDashboard />} />
          <Route path="/admin" element={<AdminList />} />
          <Route path="/admin/neu" element={<AdminNew />} />
          <Route path="/admin/:id" element={<AdminDetail />} />
        </Route>
      </Route>
      <Route path="*" element={!known ? null : <Home actor={actor} />} />
    </Routes>
  );
}

function Hold() {
  return null;
}

function Home({ actor }: { actor: Actor | null }) {
  if (!actor) return <Navigate to="/login" replace />;
  return <Navigate to={actor.role === "platform_admin" ? "/admin" : "/app"} replace />;
}
