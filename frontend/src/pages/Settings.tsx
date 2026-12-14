import { useEffect, useState } from "react";
import {
  Save,
  Download,
  ShieldCheck,
  Database,
  Building2,
  Hash,
  LockKeyhole,
} from "lucide-react";
import { api, download, setCsrf } from "../services/api";
import type { Settings as SettingsType } from "../types";
import {
  Field,
  Loading,
  ErrorBox,
  PasswordInput,
  useToast,
} from "../components/ui";
import { useUser } from "../hooks/useUser";
import { useUnsaved } from "../hooks/useUnsaved";
export default function Settings() {
  const user = useUser();
  const [settings, setSettings] = useState<SettingsType | null>(null),
    [dirty, setDirty] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [current, setCurrent] = useState(""),
    [password, setPassword] = useState("");
  const toast = useToast();
  useUnsaved(dirty);
  useEffect(() => {
    api<SettingsType>("/settings")
      .then(setSettings)
      .catch((e) => setError(e.message));
  }, []);
  function update(group: "company" | "preferences", key: string, value: any) {
    setDirty(true);
    setSettings((s) =>
      s ? { ...s, [group]: { ...s[group], [key]: value } } : null,
    );
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const s = await api<SettingsType>("/settings", {
        method: "PUT",
        body: JSON.stringify({
          company: settings!.company,
          preferences: settings!.preferences,
        }),
      });
      setSettings(s);
      setDirty(false);
      toast("Settings saved.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api("/auth/password", {
        method: "POST",
        body: JSON.stringify({
          current_password: current,
          new_password: password,
        }),
      });
      setCsrf(r.csrf);
      setCurrent("");
      setPassword("");
      toast("Password changed. Other sessions have been signed out.");
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  if (user?.role !== "admin")
    return <ErrorBox error="Administrator permission required." />;
  if (!settings) return error ? <ErrorBox error={error} /> : <Loading />;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">WORKSPACE PREFERENCES</span>
          <h1>Settings</h1>
          <p>Company details, document numbering and data protection.</p>
        </div>
      </div>
      <ErrorBox error={error} />
      <form onSubmit={save}>
        <section className="panel">
          <header>
            <div className="title-icon">
              <Building2 size={21} />
              <div>
                <h2>Issuing company</h2>
                <p>
                  These details appear on new gate passes. Saved copies stay
                  unchanged.
                </p>
              </div>
            </div>
          </header>
          <div className="settings-body">
            <div className="form-grid">
              <Field label="Company Name *">
                <input
                  required
                  maxLength={150}
                  value={settings.company.name}
                  onChange={(e) => update("company", "name", e.target.value)}
                />
              </Field>
              <Field label="Telephone (optional)">
                <input
                  maxLength={50}
                  value={settings.company.telephone}
                  onChange={(e) =>
                    update("company", "telephone", e.target.value)
                  }
                />
              </Field>
              <Field label="Factory Address (required for confirmation)">
                <textarea
                  required={settings.company.confirmed}
                  maxLength={400}
                  rows={3}
                  value={settings.company.address}
                  onChange={(e) => update("company", "address", e.target.value)}
                />
              </Field>
              <div className="logo-setting">
                <img src="/logo.png" alt="Supplied Kadam logo" />
                <label className="checkbox">
                  <input
                    type="checkbox"
                    checked={settings.company.use_logo}
                    onChange={(e) =>
                      update("company", "use_logo", e.target.checked)
                    }
                  />{" "}
                  Include supplied logo on gate passes
                </label>
              </div>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.company.confirmed}
                onChange={(e) =>
                  update("company", "confirmed", e.target.checked)
                }
              />{" "}
              I confirm the issuer name and factory address are correct.
            </label>
            {!settings.company.confirmed && (
              <p className="muted">
                Confirm the company name and factory address, then save settings.
                Telephone is optional.
              </p>
            )}
          </div>
        </section>
        <section className="panel">
          <header>
            <div className="title-icon">
              <Hash size={21} />
              <div>
                <h2>Gate pass numbering</h2>
                <p>Numbers are assigned when an outward entry is saved.</p>
              </div>
            </div>
          </header>
          <div className="settings-body">
            <label className="checkbox">
              <input
                type="checkbox"
                checked={settings.preferences.shared_numbering}
                onChange={(e) =>
                  update("preferences", "shared_numbering", e.target.checked)
                }
              />{" "}
              Share one numbering sequence across Material and Weft
            </label>
            <div className="form-grid three">
              {(settings.preferences.shared_numbering
                ? ["next_shared"]
                : ["next_material", "next_weft"]
              ).map((key) => (
                <Field
                  key={key}
                  label={
                    key === "next_shared"
                      ? "Next shared number"
                      : key === "next_material"
                        ? "Next Material number (M-)"
                        : "Next Weft number (W-)"
                  }
                >
                  <input
                    type="number"
                    required
                    min={1}
                    max={999999999}
                    value={
                      settings.preferences[
                        key as keyof typeof settings.preferences
                      ] as number
                    }
                    onChange={(e) =>
                      update("preferences", key, Number(e.target.value))
                    }
                  />
                </Field>
              ))}
            </div>
            <p className="muted">
              Existing numbers are never reused. Separate registers use M- and
              W- prefixes to keep every gate pass number unique.
            </p>
          </div>
        </section>
        <section className="panel">
          <header>
            <div className="title-icon">
              <ShieldCheck size={21} />
              <div>
                <h2>Record retention</h2>
                <p>No records are automatically deleted.</p>
              </div>
            </div>
          </header>
          <div className="settings-body">
            <Field label="Notification recipient email">
              <input
                type="email"
                required
                value={settings.preferences.admin_notification_email}
                onChange={(e) =>
                  update(
                    "preferences",
                    "admin_notification_email",
                    e.target.value,
                  )
                }
              />
            </Field>
            {(["notification_email_2", "notification_email_3"] as const).map((key, index) => (
              <Field key={key} label={`Notification recipient ${index + 2} email (optional)`}>
                <input type="email" value={settings.preferences[key] ?? ""}
                  onChange={(event) => update("preferences", key, event.target.value)} />
              </Field>
            ))}
            <Field label="Minimum retention period">
              <select
                value={settings.preferences.retention_months}
                onChange={(e) =>
                  update(
                    "preferences",
                    "retention_months",
                    Number(e.target.value),
                  )
                }
              >
                <option value={24}>24 months (recommended)</option>
                <option value={12}>12 months</option>
              </select>
            </Field>
            <p className="muted">
              {settings.retention_review_count} records are older than this
              period. They remain available for review and export.
            </p>
          </div>
        </section>
        <div className="settings-save">
          <button className="primary" disabled={busy || !dirty}>
            <Save size={16} />
            {busy ? "Saving…" : "Save settings"}
          </button>
        </div>
      </form>
      <section className="panel">
        <header>
          <div className="title-icon">
            <Database size={21} />
            <div>
              <h2>Business data export</h2>
              <p>Download the workspace records as JSON.</p>
            </div>
          </div>
        </header>
        <div className="settings-body">
          <p>
            This export excludes Auth accounts and private PDFs. Keep separate
            database and Storage backups through Supabase. The preserved SQLite
            database is not modified.
          </p>
          <button
            onClick={() =>
              download(
                "/backup",
                "Kadam_Export_" +
                  new Date().toISOString().slice(0, 10) +
                  ".json",
              ).catch((e) => toast(e.message, true))
            }
          >
            <Download size={17} /> Download business data
          </button>
        </div>
      </section>
      <section className="panel">
        <header>
          <div className="title-icon">
            <LockKeyhole size={21} />
            <h2>Change password</h2>
          </div>
        </header>
        <form className="settings-body" onSubmit={changePassword}>
          <div className="form-grid">
            <Field label="Current password">
              <PasswordInput
                autoComplete="current-password"
                required
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </Field>
            <Field label="New password (at least 12 characters)">
              <PasswordInput
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
          </div>
          <button disabled={busy}>Change password</button>
        </form>
      </section>
    </>
  );
}

