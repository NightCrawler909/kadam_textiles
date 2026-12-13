import { useState } from "react";
import { LockKeyhole, ShieldCheck, PackageCheck } from "lucide-react";
import { api, setCsrf } from "../services/api";
import { ErrorBox, Field } from "../components/ui";
export default function Auth({
  setup,
  tokenRequired,
  onLogin,
}: {
  setup: boolean;
  tokenRequired: boolean;
  onLogin: (name: string) => void;
}) {
  const [username, setUsername] = useState(""),
    [password, setPassword] = useState(""),
    [token, setToken] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api("/auth/" + (setup ? "setup" : "login"), {
        method: "POST",
        body: JSON.stringify({ username, password, setup_token: token }),
      });
      setCsrf(r.csrf);
      onLogin(r.username);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <aside className="auth-brand">
        <img src="/logo.png" alt="Kadam Group of Textiles" />
        <div>
          <span className="eyebrow">KADAM GROUP OF TEXTILES</span>
          <h1>
            Every outward.
            <br />
            Accounted for.
          </h1>
          <p>
            A clear record of what leaves your factory.
            <br />
            From the register to the gate.
          </p>
          <div className="auth-feature">
            <PackageCheck size={22} />
            <span>Material & weft outward management</span>
          </div>
        </div>
        <small>UNIT NO. II · OUTWARD MANAGEMENT</small>
      </aside>
      <main className="auth-form">
        <div className="auth-inner">
          <div className="icon-tile">
            <LockKeyhole />
          </div>
          <h2>{setup ? "Set up your workspace" : "Welcome back"}</h2>
          <p>
            {setup
              ? "Create the company’s single administrator account."
              : "Sign in to manage outward records and gate passes."}
          </p>
          <ErrorBox error={error} />
          <form onSubmit={submit}>
            <Field label="Username">
              <input
                autoFocus
                autoComplete="username"
                required
                minLength={3}
                maxLength={60}
                pattern="[a-zA-Z0-9_.\-]+"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </Field>
            <Field label="Password">
              <input
                type="password"
                autoComplete={setup ? "new-password" : "current-password"}
                required
                minLength={12}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            {setup && <small>Use at least 12 characters.</small>}
            {setup && tokenRequired && (
              <Field label="Setup token">
                <input
                  type="password"
                  autoComplete="off"
                  required
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                />
              </Field>
            )}
            <button className="primary full" disabled={busy}>
              {busy
                ? "Please wait…"
                : setup
                  ? "Create administrator account"
                  : "Sign in"}
            </button>
          </form>
          <div className="auth-secure">
            <ShieldCheck size={16} /> Secure company workspace
          </div>
        </div>
      </main>
    </div>
  );
}
