import { useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  Edit3,
  FileCheck2,
  Trash2,
  Download,
  Printer,
  RotateCcw,
} from "lucide-react";
import { api, download } from "../services/api";
import { useUser } from "../hooks/useUser";
import type { Entry } from "../types";
import {
  Badge,
  Loading,
  ErrorBox,
  Modal,
  formatDate,
  useToast,
} from "../components/ui";
export default function RecordDetail() {
  const user = useUser();
  const { id } = useParams(),
    nav = useNavigate(),
    toast = useToast();
  const [entry, setEntry] = useState<Entry | null>(null),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Entry>("/entries/" + id)
      .then(setEntry)
      .catch((e) => setError(e.message));
  }, [id]);
  async function remove() {
    setBusy(true);
    try {
      await api("/entries/" + id, { method: "DELETE" });
      toast("Record moved to deleted entries. Its history is preserved.");
      nav("/records");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirm(false);
    }
  }
  if (!entry) return error ? <ErrorBox error={error} /> : <Loading />;
  return (
    <>
      <div className="breadcrumbs no-print">
        <Link to="/records">All records</Link>
        <span>/</span>#{entry.gp_number}
      </div>
      <div className="page-heading no-print">
        <div>
          <h1>Outward #{entry.gp_number}</h1>
          <p>
            Created {formatDate(entry.created_at)} · Last updated{" "}
            {formatDate(entry.updated_at)}
          </p>
        </div>
        <div className="actions">
          <button onClick={() => window.print()}>
            <Printer size={16} />
            Print register
          </button>
          {user?.role === "admin" && !entry.deleted_at && (
            <Link className="button" to={`/${entry.outward_type}/${id}/edit`}>
              <Edit3 size={16} />
              Edit entry
            </Link>
          )}
          {entry.gate_pass_id ? (
            <button
              className="primary"
              onClick={() =>
                download(
                  "/gate-passes/" + entry.gate_pass_id + "/pdf",
                  `GatePass_${entry.gp_number}_${entry.date}.pdf`,
                ).catch((e) => toast(e.message, true))
              }
            >
              <Download size={16} />
              Download Gate Pass
            </button>
          ) : (
            !entry.deleted_at && (
              <Link className="button primary" to={`/records/${id}/gate-pass`}>
                <FileCheck2 size={16} />
                Generate Gate Pass
              </Link>
            )
          )}
        </div>
      </div>
      <ErrorBox error={error} />
      {entry.gate_pass_id && (
        <Link className="button" to={"/inward/" + entry.gate_pass_id}>
          View return balances / Record inward
        </Link>
      )}
      {user?.role === "admin" && entry.deleted_at && (
        <div className="notice no-print">
          This record is soft deleted. Its data and any issued gate pass remain
          available.
          <button
            onClick={() =>
              api<Entry>("/entries/" + id + "/restore", { method: "POST" })
                .then(setEntry)
                .catch((e) => toast(e.message, true))
            }
          >
            <RotateCcw size={16} />
            Restore record
          </button>
        </div>
      )}
      <section className="panel register print-register">
        <header>
          <div>
            <span className="eyebrow">
              KADAM GROUP OF TEXTILES – UNIT NO. II
            </span>
            <h2>
              {entry.outward_type === "material" ? "Material" : "Weft"} Outward
              Register
            </h2>
          </div>
          <Badge kind={entry.outward_type} />
        </header>
        <div className="detail-grid">
          {[
            ["Gate Pass No.", entry.gp_number],
            ["Date", formatDate(entry.date)],
            ["Party Name", entry.party_name],
            ["Through (Person / Carrier)", entry.through],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v || "—"}</strong>
            </div>
          ))}
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Sr. No.</th>
                <th>Description</th>
                <th>Nos.</th>
                <th>Meter</th>
                <th>Weight</th>
                <th>Remarks</th>
              </tr>
            </thead>
            <tbody>
              {entry.items.map((i, index) => (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>{i.description}</td>
                  <td>{i.nos ?? "—"}</td>
                  <td>{i.meter ?? "—"}</td>
                  <td>{i.weight ?? "—"}</td>
                  <td>{i.remarks || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="detail-grid three">
          {[
            ["Receiver Name", entry.receiver_name],
            ["Mobile No.", entry.receiver_mobile],
            ["Vehicle No.", entry.vehicle_number],
          ].map(([k, v]) => (
            <div key={k}>
              <small>{k}</small>
              <strong>{v || "—"}</strong>
            </div>
          ))}
        </div>
        <div className="signature-grid">
          <div>
            <span></span>Receiver’s Signature
          </div>
          <div>
            <span></span>Department Head
          </div>
          <div>
            <span></span>Manager
          </div>
        </div>
      </section>
      <div className="record-footer no-print">
        <small>
          Meter and Weight remain in this register even when omitted from the
          gate pass.
        </small>
        {user?.role === "admin" && !entry.deleted_at && (
          <button className="danger-text" onClick={() => setConfirm(true)}>
            <Trash2 size={16} />
            Delete entry
          </button>
        )}
      </div>
      {confirm && (
        <Modal
          title="Delete this outward entry?"
          onClose={() => setConfirm(false)}
        >
          <p>
            The entry will be hidden from active records. You can restore it
            later using “Include deleted entries”. Issued gate passes are
            preserved.
          </p>
          <div className="actions">
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button className="danger" disabled={busy} onClick={remove}>
              {busy ? "Deleting…" : "Delete entry"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
