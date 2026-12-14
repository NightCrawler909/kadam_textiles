import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Plus, Download, Filter } from "lucide-react";
import { api, download } from "../services/api";
import type { Entry, Kind } from "../types";
import {
  Badge,
  Loading,
  ErrorBox,
  Empty,
  formatDate,
  useToast,
} from "../components/ui";
import PartyStatement from "../components/PartyStatement";
export default function Records({ kind }: { kind?: Kind }) {
  const [records, setRecords] = useState<Entry[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(""),
    [q, setQ] = useState(""),
    [type, setType] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [sort, setSort] = useState("newest"),
    [deleted, setDeleted] = useState(false);
  const toast = useToast();
  const params = new URLSearchParams({
    q,
    outward_type: kind || type,
    sort,
    include_deleted: String(deleted),
    ...(from ? { date_from: from } : {}),
    ...(to ? { date_to: to } : {}),
  }).toString();
  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = setTimeout(
      () =>
        api<Entry[]>("/entries?" + params)
          .then((r) => {
            if (active) {
              setRecords(r);
              setError("");
            }
          })
          .catch((e) => active && setError(e.message))
          .finally(() => active && setLoading(false)),
      200,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [params]);
  const title = kind
    ? `${kind === "material" ? "Material" : "Weft"} Outward`
    : "All Outward Records";
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            {kind ? "OUTWARD REGISTER" : "RECORDS & HISTORY"}
          </span>
          <h1>{title}</h1>
          <p>
            {kind
              ? "Every dispatch, clearly recorded."
              : "Search and review entries from both outward registers."}
          </p>
        </div>
        <div className="actions">
          <button
            onClick={() => {
              const p = new URLSearchParams(params);
              p.delete("include_deleted");
              download("/entries/export?" + p, "Outward_Records.csv").catch(
                (e) => toast(e.message, true),
              );
            }}
          >
            <Download size={16} />
            Export CSV
          </button>
          <Link
            className="button primary"
            to={"/" + (kind || "material") + "/new"}
          >
            <Plus size={17} />
            New {kind === "weft" ? "Weft" : "Material"} Outward
          </Link>
        </div>
      </div>
      {q.trim() && <PartyStatement search={q} kind={kind || type} from={from} to={to} />}
      <section className="panel">
        <div className="filters">
          <label className="search">
            <Search size={18} />
            <input
              aria-label="Search records"
              placeholder="Search gate pass no. or party name"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {!kind && (
            <select
              aria-label="Register type"
              value={type}
              onChange={(e) => setType(e.target.value)}
            >
              <option value="">All registers</option>
              <option value="material">Material</option>
              <option value="weft">Weft</option>
            </select>
          )}
          <label className="date-filter">
            From
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className="date-filter">
            To
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <select
            aria-label="Sort records"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
        <div className="results-bar">
          <span>
            <Filter size={14} />
            {records.length} records
          </span>
          <label>
            <input
              type="checkbox"
              checked={deleted}
              onChange={(e) => setDeleted(e.target.checked)}
            />{" "}
            Include deleted entries
          </label>
        </div>
        <ErrorBox error={error} />
        {loading ? (
          <Loading />
        ) : records.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>GATE PASS NO.</th>
                  <th>DATE</th>
                  <th>PARTY NAME</th>
                  <th>REGISTER</th>
                  <th>ITEMS</th>
                  <th>STATUS</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {records.map((e) => (
                  <tr key={e.id}>
                    <td className="mono">#{e.gp_number}</td>
                    <td>{formatDate(e.date)}</td>
                    <td>
                      <strong>{e.party_name}</strong>
                      <small className="subcell">{e.through || "—"}</small>
                    </td>
                    <td>
                      <Badge kind={e.outward_type} />
                    </td>
                    <td>{e.items.length}</td>
                    <td>
                      <span
                        className={"status " + (e.gate_pass_id ? "issued" : "")}
                      >
                        {e.deleted_at
                          ? "Deleted"
                          : e.gate_pass_id
                            ? "Gate pass issued"
                            : "Entry saved"}
                      </span>
                    </td>
                    <td>
                      <Link to={"/records/" + e.id}>View record</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty title="No records found">
            <p>
              {q || from || to
                ? "Try changing your search or date filters."
                : "Create an outward entry to start your register."}
            </p>
          </Empty>
        )}
      </section>
    </>
  );
}

