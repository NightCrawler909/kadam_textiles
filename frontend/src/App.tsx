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
import { UserContext, type UserProfile } from "./hooks/useUser";
import NotificationBell from "./components/NotificationBell";
import { supabase } from "./utils/supabase";
import Auth from "./pages/Auth";
sessionStorage.removeItem("kadam:prototype:v1");
const resetHash = new URLSearchParams(location.hash.slice(1)).get(
  "recovery_hash",
);
export default function App() {
  const [verified, setVerified] = useState(false);
  const [saving, setSaving] = useState(false);
  const [recover, setRecover] = useState(
      !!resetHash || window.location.hash.includes("type=recovery"),
    ),
    [newPassword, setNewPassword] = useState("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [username, setUsername] = useState(""),
    [loading, setLoading] = useState(true),
    [setup, setSetup] = useState(false),
    [tokenRequired, setTokenRequired] = useState(false),
    [error, setError] = useState(""),
    [menu, setMenu] = useState(false);
  const nav = useNavigate(),
    toast = useToast();
  useEffect(() => {
    api("/auth/status")
      .then((s) => {
        setSetup(s.setup_required);
        setTokenRequired(s.setup_token_required);

        return api("/auth/me")
          .then((u) => {
            setUsername(u.username);
            setUser(u);
            setCsrf(u.csrf);
          })
          .catch(() => {});
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setRecover(true);
      if (event === "SIGNED_OUT") {
        setUser(null);
        setUsername("");
      }
    });
    const expired = () => {
      setUsername("");
      toast("Your session expired. Please sign in again.", true);
    };
    window.addEventListener("session-expired", expired);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("session-expired", expired);
    };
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
  if (recover)
    return (
      <main className="auth-form">
        <form
          className="auth-inner"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving) return;
            setSaving(true);
            try {
              if (resetHash && !verified) {
                const { error } = await supabase.auth.verifyOtp({
                  type: "recovery",
                  token_hash: resetHash,
                });
                if (error)
                  return toast(
                    "This link expired. Request a new password reset email.",
                    true,
                  );
                setVerified(true);
                history.replaceState(null, "", "/");
              }
              const { error } = await supabase.auth.updateUser({
                password: newPassword,
              });
              if (error) return toast(error.message, true);
              setNewPassword("");
              setRecover(false);
              toast("Password updated.");
              await supabase.auth.signOut({ scope: "others" });
              window.location.replace("/");
            } catch (e) {
              toast((e as Error).message, true);
            } finally {
              setSaving(false);
            }
          }}
        >
          <h2>Choose a new password</h2>
          <input
            type="password"
            autoComplete="new-password"
            aria-label="New password"
            minLength={12}
            required
            placeholder="At least 12 characters"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
          <button className="primary" disabled={saving}>
            Save password
          </button>
          <a href="/">Return to sign in</a>
        </form>
      </main>
    );
  if (!username)
    return (
      <>
        <Auth
          setup={setup}
          tokenRequired={tokenRequired}
          onLogin={async (name) => {
            setUser(await api("/auth/me"));
            setUsername(name);
            setSetup(false);
            nav("/");
          }}
        />
      </>
    );
  const links = [
    ["/", "Dashboard", LayoutDashboard],
    ["/material", "Material Outward", Package],
    ["/weft", "Weft Outward", Layers3],
    ["/records", "All Outward Records", ClipboardList],
    ["/gate-passes", "Gate Pass History", FileCheck2],
    ["/inward", "Material Inward", Package],
    ["/weft-inward", "Weft Inward", Layers3],
    ["/stock", "Company Stock", Package],
    ["/notifications", "Notifications", ClipboardList],
    ...(user?.role === "admin"
      ? ([
          ["/employees", "Employees", ShieldCheck],
          ["/email-logs", "Email delivery", ClipboardList],
          ["/settings", "Settings", SettingsIcon],
        ] as const)
      : []),
  ] as const;
  return (
    <UserContext.Provider value={user}>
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
            {links.filter(([path])=>!["/employees","/email-logs","/settings","/notifications","/records"].includes(path)).map(([path, label, Icon]) => (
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
            <details className="more-menu"><summary>More options</summary>{links.filter(([path])=>["/employees","/email-logs","/settings","/notifications","/records"].includes(path)).map(([path,label,Icon])=><NavLink key={path} to={path} onClick={()=>setMenu(false)}><Icon size={19}/>{label}</NavLink>)}</details>
          </nav>
          <div className="sidebar-bottom">
            <div className="workspace-status">
              <ShieldCheck size={17} />
              <div>
                Company workspace<small>Employee workspace</small>
              </div>
            </div>
            <button
              onClick={async () => {
                try {
                  await api("/auth/logout", { method: "POST" });
                  setUsername("");
                  setUser(null);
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
            <NotificationBell />
            <div className="profile">
              <span className="avatar">
                {username.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <strong>{username}</strong>
                <small>
                  {user?.role === "admin" ? "Administrator" : "Employee"}
                </small>
              </div>
            </div>
          </header>
          <main className="content">
            <Outlet />
          </main>
          <footer className="app-footer no-print">
            <span>Kadam Group of Textiles · Unit No. II</span>
            <span>Outward records & gate passes</span>
          </footer>
        </div>
      </div>
    </UserContext.Provider>
  );
}

