import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Printer, Search } from "lucide-react";
import { api, download } from "../services/api";
import type { GatePass } from "../types";
import {
  Badge,
  Loading,
  Empty,
  ErrorBox,
  formatDate,
  useToast,
} from "../components/ui";
export default function GatePassHistory() {
  const [passes, setPasses] = useState<GatePass[] | null>(null),
    [query, setQuery] = useState(""),
    [error, setError] = useState("");
  const toast = useToast();
  useEffect(() => {
    api<GatePass[]>("/gate-passes")
      .then(setPasses)
      .catch((e) => setError(e.message));
  }, []);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">DOCUMENT ARCHIVE</span>
          <h1>Gate Pass History</h1>
          <p>Every issued customer copy, preserved exactly as generated.</p>
        </div>
      </div>
      <ErrorBox error={error} />
      <section className="panel">
        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              placeholder="Search gate pass no. or company"
              aria-label="Search gate passes"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        {!passes ? (
          <Loading />
        ) : passes.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>GP NO.</th>
                  <th>DATE</th>
                  <th>COMPANY NAME</th>
                  <th>REGISTER</th>
                  <th>ISSUER</th>
                  <th>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {passes
                  .filter((p) =>
                    (p.snapshot.gp_number + " " + p.snapshot.party_name)
                      .toLowerCase()
                      .includes(query.toLowerCase()),
                  )
                  .map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link to={"/records/" + p.entry_id + "/gate-pass"}>
                          #{p.snapshot.gp_number}
                        </Link>
                      </td>
                      <td>{formatDate(p.snapshot.date)}</td>
                      <td>{p.snapshot.party_name}</td>
                      <td>
                        <Badge kind={p.snapshot.outward_type} />
                      </td>
                      <td>{p.snapshot.company.name}</td>
                      <td>
                        <div className="actions">
                          <button
                            aria-label={`Print gate pass ${p.snapshot.gp_number}`}
                            onClick={() =>
                              window.open(
                                `/api/gate-passes/${p.id}/pdf?inline=true`,
                                "_blank",
                                "noopener",
                              )
                            }
                          >
                            <Printer size={16} />
                          </button>
                          <button
                            onClick={() =>
                              download(
                                "/gate-passes/" + p.id + "/pdf",
                                `GatePass_${p.snapshot.gp_number}_${p.snapshot.date}.pdf`,
                              ).catch((e) => toast(e.message, true))
                            }
                          >
                            <Download size={16} />
                            PDF
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No gate passes yet">
            <p>Generate a gate pass from a saved outward entry.</p>
            <Link to="/records">View outward records</Link>
          </Empty>
        )}
      </section>
    </>
  );
}
