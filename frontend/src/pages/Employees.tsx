import { useEffect, useState } from "react";
import { edge, allRows } from "../services/api";
import { Field, ErrorBox, useToast, PasswordInput } from "../components/ui";
import { useUser } from "../hooks/useUser";
export default function Employees() {
  const user = useUser(),
    toast = useToast();
  const [rows, setRows] = useState<any[]>([]),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [role, setRole] = useState("employee"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const refresh = () =>
    allRows("profiles")
      .then(setRows)
      .catch((e) => setError(e.message));
  useEffect(() => {
    void refresh();
  }, []);
  if (user?.role !== "admin")
    return <ErrorBox error="Administrator permission required." />;
  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await edge("manage-employees", {
        action: "create",
        employee_name: name,
        email,
        password,
        role,
        active: true,
      });
      setName("");
      setEmail("");
      setPassword("");
      toast("Employee created. Share their credentials privately.");
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function update(row: any) {
    setBusy(true);
    try {
      await edge("manage-employees", {
        action: "update",
        id: row.id,
        employee_name: row.employee_name,
        role: row.role,
        active: !row.active,
      });
      await refresh();
    } catch (e) {
      toast((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Employees</h1>
          <p>Authorized company users. Public registration is disabled.</p>
        </div>
      </div>
      <ErrorBox error={error} />
      <section className="panel">
        <header>
          <h2>Create employee account</h2>
        </header>
        <form onSubmit={create}>
          <div className="form-grid">
            <Field label="Employee name">
              <input
                required
                value={name}
                maxLength={150}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <Field label="Email">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field label="Initial password (12+ characters)">
              <PasswordInput
                autoComplete="new-password"
                required
                minLength={12}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <Field label="Role">
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="employee">Employee</option>
                <option value="admin">Administrator</option>
              </select>
            </Field>
          </div>
          <div className="table-footer">
            <button className="primary" disabled={busy}>
              Create employee
            </button>
          </div>
        </form>
      </section>
      <section className="panel">
        <table>
          <thead>
            <tr>
              <th>EMPLOYEE</th>
              <th>ROLE</th>
              <th>STATUS</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.employee_name}</td>
                <td>{r.role}</td>
                <td>{r.active ? "Active" : "Inactive"}</td>
                <td>
                  <button
                    disabled={busy || r.id === user.id}
                    onClick={() => update(r)}
                  >
                    {r.active ? "Deactivate" : "Activate"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
