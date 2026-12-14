import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Package,
  Layers3,
  FileCheck2,
  Plus,
  Download,
  Clock3,
} from "lucide-react";
import { useRealtime } from "../hooks/useRealtime";
import { api, download } from "../services/api";
import type { Entry, GatePass } from "../types";
import {
  Badge,
  Loading,
  ErrorBox,
  Empty,
  formatDate,
  useToast,
} from "../components/ui";
export default function Dashboard() {
  const [data, setData] = useState<{
      pending: number;
      overdue: number;
      completed: number;
      material: number;
      weft: number;
      gate_passes: number;
      recent_entries: Entry[];
      recent_passes: GatePass[];
    } | null>(null),
    [error, setError] = useState("");
  const toast = useToast();
  const refresh = useCallback(() => {
    api("/dashboard")
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);
  useRealtime(["outward_entries", "gate_pass_details"], refresh);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR WORKSPACE AT A GLANCE</span>
          <h1>Home</h1>
          <p>Choose what you want to do.</p>
        </div>
        <span className="today">
          <Clock3 size={16} />
          {new Date().toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </span>
      </div>
      <section className="panel everyday-tasks"><h2>Everyday tasks</h2><div className="everyday-task-grid"><Link className="button primary" to="/material/new">Send material</Link><Link className="button primary" to="/weft/new">Send weft</Link><Link className="button" to="/inward">Receive material return</Link><Link className="button" to="/weft-inward">Receive weft return</Link><Link className="button" to="/gate-passes">Find party / Print statement</Link><Link className="button" to="/stock">View stock</Link></div></section>
      <div className="stats">
        {[
          {
            label: "Material outward",
            value: data.material,
            icon: Package,
            sub: "Entries in the material register",
            style: "red",
          },
          {
            label: "Weft outward",
            value: data.weft,
            icon: Layers3,
            sub: "Entries in the weft register",
            style: "blue",
          },
          {
            label: "Gate passes issued",
            value: data.gate_passes,
            icon: FileCheck2,
            sub: "Saved and ready to print",
            style: "green",
          },
        ].map((s) => (
          <div className="stat" key={s.label}>
            <div className={"stat-icon " + s.style}>
              <s.icon size={22} />
            </div>
            <span>{s.label}</span>
            <strong>{s.value.toLocaleString()}</strong>
            <small>{s.sub}</small>
          </div>
        ))}
      </div>
      <div className="stats">
        {[
          ["Pending / partial", data.pending],
          ["Overdue", data.overdue],
          ["Completed", data.completed],
        ].map(([label, value]) => (
          <Link className="stat" to="/inward" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
            <small>Returnable gate passes</small>
          </Link>
        ))}
      </div>
      <section className="quick-actions">
        <div>
          <h2>Ready for the next dispatch?</h2>
          <p>Start an outward entry and prepare its gate pass.</p>
        </div>
        <div className="actions">
          <Link className="primary button" to="/material/new">
            <Plus size={17} />
            Material Outward
          </Link>
          <Link className="button" to="/weft/new">
            <Plus size={17} />
            Weft Outward
          </Link>
        </div>
      </section>
      <section className="panel">
        <header>
          <div>
            <h2>Recent outward transactions</h2>
            <p>The latest entries across both registers</p>
          </div>
          <Link to="/records" className="text-link">
            View all records
          </Link>
        </header>
        {data.recent_entries.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>GATE PASS NO.</th>
                  <th>DATE</th>
                  <th>PARTY NAME</th>
                  <th>REGISTER</th>
                  <th>GATE PASS</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.recent_entries.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">#{e.gp_number}</td>
                    <td>{formatDate(e.date)}</td>
                    <td className="strong">{e.party_name}</td>
                    <td>
                      <Badge kind={e.outward_type} />
                    </td>
                    <td>
                      <span
                        className={"status " + (e.gate_pass_id ? "issued" : "")}
                      >
                        {e.gate_pass_id ? "Issued" : "Not generated"}
                      </span>
                    </td>
                    <td>
                      <Link to={"/records/" + e.id}>View</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="Your registers are ready">
            <p>
              Create your first Material or Weft Outward entry to get started.
            </p>
          </Empty>
        )}
      </section>
      <section className="panel">
        <header>
          <div>
            <h2>Recent gate passes</h2>
            <p>A saved copy of every issued document</p>
          </div>
          <Link to="/gate-passes" className="text-link">
            View gate pass history
          </Link>
        </header>
        {data.recent_passes.length ? (
          <div className="pass-cards">
            {data.recent_passes.map((p) => (
              <div key={p.id} className="pass-card">
                <FileCheck2 size={25} />
                <div>
                  <strong>Gate Pass #{p.snapshot.gp_number}</strong>
                  <p>{p.snapshot.party_name}</p>
                  <small>{formatDate(p.snapshot.date)}</small>
                </div>
                <button
                  aria-label={"Download gate pass " + p.snapshot.gp_number}
                  onClick={() =>
                    download(
                      "/gate-passes/" + p.id + "/pdf",
                      `GatePass_${p.snapshot.gp_number}_${p.snapshot.date}.pdf`,
                    ).catch((e) => toast(e.message, true))
                  }
                >
                  <Download size={18} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <Empty title="No gate passes issued yet">
            <p>
              Save an outward entry, review its details, then generate a gate
              pass.
            </p>
          </Empty>
        )}
      </section>
    </>
  );
}

