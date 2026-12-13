import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Package,
  Layers3,
  ClipboardList,
  FileCheck2,
  Settings as SettingsIcon,
  LogOut,
  ShieldCheck,
  Menu,
  X,
} from "lucide-react";
import { api, setCsrf } from "./services/api";
import { Loading, ErrorBox, useToast } from "./components/ui";
import Auth from "./pages/Auth";
export default function App() {
  const [username, setUsername] = useState(""),
    [loading, setLoading] = useState(true),
    [setup, setSetup] = useState(false),
    [tokenRequired, setTokenRequired] = useState(false),
    [demo, setDemo] = useState(false),
    [error, setError] = useState(""),
    [menu, setMenu] = useState(false);
  const nav = useNavigate(),
    toast = useToast();
  useEffect(() => {
    api("/auth/status")
      .then((s) => {
        setSetup(s.setup_required);
        setTokenRequired(s.setup_token_required);
        setDemo(s.demo);
        return api("/auth/me")
          .then((u) => {
            setUsername(u.username);
            setCsrf(u.csrf);
          })
          .catch(() => {});
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    const expired = () => {
      setUsername("");
      toast("Your session expired. Please sign in again.", true);
    };
    window.addEventListener("session-expired", expired);
    return () => window.removeEventListener("session-expired", expired);
  }, [toast]);
  if (loading) return <Loading />;
  if (error)
    return (
      <div className="fatal">
        <ErrorBox error={error} />
        <button onClick={() => window.location.reload()}>
          Retry connection
        </button>
      </div>
    );
  if (!username)
    return (
      <>
        <Auth
          setup={setup}
          tokenRequired={tokenRequired}
          onLogin={(name) => {
            setUsername(name);
            setSetup(false);
            nav("/");
          }}
        />
        {demo && (
          <div className="auth-demo">
            DISPOSABLE DEMO · Use fictional data only. Records may be lost on
            restart or deployment.
          </div>
        )}
      </>
    );
  const links = [
    ["/", "Dashboard", LayoutDashboard],
    ["/material", "Material Outward", Package],
    ["/weft", "Weft Outward", Layers3],
    ["/records", "All Outward Records", ClipboardList],
    ["/gate-passes", "Gate Pass History", FileCheck2],
    ["/settings", "Settings", SettingsIcon],
  ] as const;
  return (
    <div className="app-shell">
      <aside className={"sidebar no-print " + (menu ? "mobile-open" : "")}>
        <div className="brand">
          <img src="/logo.png" alt="Kadam Group of Textiles" />
          <button
            className="mobile-close"
            aria-label="Close navigation"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
        </div>
        <div className="workspace-label">
          OUTWARD MANAGEMENT<span>UNIT NO. II</span>
        </div>
        <nav>
          {links.map(([path, label, Icon]) => (
            <NavLink
              key={path}
              to={path}
              end={path === "/"}
              onClick={() => setMenu(false)}
              className={({ isActive }) => (isActive ? "active" : "")}
            >
              <Icon size={19} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="workspace-status">
            <ShieldCheck size={17} />
            <div>
              Company workspace<small>Single-user access</small>
            </div>
          </div>
          <button
            onClick={async () => {
              try {
                await api("/auth/logout", { method: "POST" });
                setUsername("");
                setCsrf("");
              } catch (e) {
                toast((e as Error).message, true);
              }
            }}
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar no-print">
          <div>
            <button
              className="mobile-menu"
              aria-label="Open navigation"
              onClick={() => setMenu(true)}
            >
              <Menu />
            </button>
            <span>Kadam Group of Textiles</span>
            <span className="topbar-divider">/</span>
            <span className="muted">Outward Management</span>
          </div>
          <div className="profile">
            <span className="avatar">{username.slice(0, 2).toUpperCase()}</span>
            <div>
              <strong>{username}</strong>
              <small>Administrator</small>
            </div>
          </div>
        </header>
        {demo && (
          <div className="demo-banner no-print">
            <strong>CLIENT REVIEW DEMO</strong>
            <span>
              Fictional data only. Records and server backups may be lost after
              a restart or deployment.
            </span>
          </div>
        )}
        <main className="content">
          <Outlet />
        </main>
        <footer className="app-footer no-print">
          <span>Kadam Group of Textiles · Unit No. II</span>
          <span>Outward records & gate passes</span>
        </footer>
      </div>
    </div>
  );
}
