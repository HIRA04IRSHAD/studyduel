import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { TeamProvider, useTeam } from "./context/TeamContext";
import { FocusProvider } from "./context/FocusContext";
import AppShell from "./components/AppShell";
import { Skeleton, Button, Callout } from "./components/ui";
import Splash from "./components/Splash";
import Login from "./pages/Login";
import TeamSetup from "./pages/TeamSetup";
import VerifyEmail from "./pages/VerifyEmail";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Battle = lazy(() => import("./pages/Battle"));
const Tasks = lazy(() => import("./pages/Tasks"));
const Focus = lazy(() => import("./pages/Focus"));
const DSATracker = lazy(() => import("./pages/DSATracker"));
const GATETracker = lazy(() => import("./pages/GATETracker"));
const Revision = lazy(() => import("./pages/Revision"));
const Schedule = lazy(() => import("./pages/Schedule"));
const Resources = lazy(() => import("./pages/Resources"));
const Settings = lazy(() => import("./pages/Settings"));
const NotFound = lazy(() => import("./pages/NotFound"));

function PageSkeleton() {
  return (
    <div className="page">
      <Skeleton w={220} h={28} />
      <Skeleton w={320} h={14} style={{ marginTop: 10 }} />
      <div className="grid grid-4 mt-24">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} h={110} r={16} />
        ))}
      </div>
      <Skeleton h={280} r={16} style={{ marginTop: 16 }} />
    </div>
  );
}

function TeamGate({ children }) {
  const { loading, error } = useTeam();
  const { signOut, leaveTeam } = useAuth();
  if (error)
    return (
      <div className="splash" style={{ padding: 24 }}>
        <div style={{ maxWidth: 440 }} className="stack">
          <Callout tone="danger">
            Couldn't load your team data ({error.code || error.message}). If this keeps happening, check your Firebase Realtime Database
            rules — see <code>database.rules.json</code> in the project.
          </Callout>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            {/permission/i.test(`${error.code} ${error.message}`) && (
              <Button variant="primary" onClick={() => leaveTeam().catch(() => {})}>
                Choose another team
              </Button>
            )}
            <Button onClick={signOut}>Sign out</Button>
          </div>
        </div>
      </div>
    );
  if (loading) return <Splash />;
  return children;
}

function Protected() {
  const { user, loading, needsVerification, teamId } = useAuth();
  const location = useLocation();
  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (needsVerification) return <VerifyEmail />;
  if (!teamId) return <Navigate to="/team" replace />;
  return (
    <TeamProvider key={teamId}>
      <TeamGate>
        <FocusProvider>
          <AppShell>
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </AppShell>
        </FocusProvider>
      </TeamGate>
    </TeamProvider>
  );
}

/** /join/ABC123 — invite links. Remembers the code through login/sign-up. */
function JoinLink() {
  const { code } = useParams();
  useEffect(() => {
    if (code) sessionStorage.setItem("sd_join_code", code.toUpperCase());
  }, [code]);
  return <Navigate to="/team" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/team" element={<TeamSetup />} />
      <Route path="/team-setup" element={<Navigate to="/team" replace />} />
      <Route path="/join/:code" element={<JoinLink />} />
      <Route element={<Protected />}>
        <Route index element={<Dashboard />} />
        <Route path="battle" element={<Battle />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="focus" element={<Focus />} />
        <Route path="dsa" element={<DSATracker />} />
        <Route path="gate" element={<GATETracker />} />
        <Route path="revision" element={<Revision />} />
        <Route path="schedule" element={<Schedule />} />
        <Route path="resources" element={<Resources />} />
        <Route path="settings" element={<Settings />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
