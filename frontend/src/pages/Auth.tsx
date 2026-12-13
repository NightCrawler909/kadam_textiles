import { useState } from "react";
import { LockKeyhole, ShieldCheck, PackageCheck } from "lucide-react";
import { api, setCsrf } from "../services/api";
import { ErrorBox, Field, PasswordInput } from "../components/ui";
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
  const [notice, setNotice] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api("/auth/" + (setup ? "setup" : "login"), {
        method: "POST",
        body: JSON.stringify({
          username,
          password,
          setup_token: token,
        }),
      });
      setCsrf(r.csrf);
      await onLogin(r.username);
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
            <Field label="Email">
              <input
                autoFocus
                type="email"
                autoComplete="email"
                required
                minLength={3}
                maxLength={254}

                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </Field>
            <Field label="Password">
              <PasswordInput
                autoComplete={setup ? "new-password" : "current-password"}
                required
                minLength={setup ? 12 : 1}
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
          {!setup && (
            <button
              type="button"
              className="text-link"
              disabled={busy}
              onClick={async () => {
                setError("");
                setNotice("");
                if (!username.trim())
                  return setError(
                    "Enter your employee email to reset your password.",
                  );
                setBusy(true);
                try {
                  await api("/auth/recover", {
                    method: "POST",
                    body: JSON.stringify({ email: username.trim() }),
                  });
                  setNotice("Check your inbox for a password reset link.");
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Forgot password?
            </button>
          )}
          {notice && <p role="status">{notice}</p>}
          <div className="auth-secure">
            <ShieldCheck size={16} /> Secure company workspace
          </div>
        </div>
      </main>
    </div>
  );
}
