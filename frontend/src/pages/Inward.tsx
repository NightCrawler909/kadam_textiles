import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import Decimal from "decimal.js";
import { allRows, rpc, download } from "../services/api";
import { useRealtime } from "../hooks/useRealtime";
import { useUser } from "../hooks/useUser";
import { ErrorBox, Field, Modal, useToast } from "../components/ui";
const dimensions = ["nos", "meter", "weight"] as const;
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
export default function Inward({kind="material"}:{kind?:"material"|"weft"}) {
  const base=kind==="weft"?"/weft-inward":"/inward";
  const label=kind==="weft"?"Weft Inward":"Material Inward";
  const { id } = useParams(),
    user = useUser(),
    toast = useToast();
  const [rows, setRows] = useState<any[]>([]),
    [doc, setDoc] = useState<any>(null),
    [error, setError] = useState(""),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [busy, setBusy] = useState(false),
    [confirm, setConfirm] = useState(false),
    [reason, setReason] = useState(""),
    [cancel, setCancel] = useState(false);
  const [form, setForm] = useState({
      inward_date: today(),
      received_from: "",
      receiver_name: "",
      receiver_mobile: "",
      vehicle_number: "",
      remarks: "",
    }),
    [values, setValues] = useState<Record<number, any>>({});
  const requestId = useRef(crypto.randomUUID());
  const refresh = useCallback(() => {
    (id
      ? rpc("settlement_document", { pass_id: Number(id) })
      : allRows("gate_pass_details")
    )
      .then((d) => {
        if (id) setDoc(d);
        else
          setRows(
            d.sort((a: any, b: any) =>
              b.created_at.localeCompare(a.created_at),
            ),
          );
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(() => {
    setDoc(null);
    setConfirm(false);
    setCancel(false);
    setError("");
    setForm({
      inward_date: today(),
      received_from: "",
      receiver_name: "",
      receiver_mobile: "",
      vehicle_number: "",
      remarks: "",
    });
    setValues({});
    requestId.current = crypto.randomUUID();
    refresh();
  }, [refresh]);
  useRealtime(["gate_pass_details", "inward_transactions"], refresh);
  function change(item: number, key: string, value: unknown) {
    setValues((v) => ({ ...v, [item]: { ...v[item], [key]: value } }));
  }
  function selected() {
    return Object.entries(values)
      .map(([key, v]) => ({ gate_pass_item_id: Number(key), ...v }))
      .filter(
        (v) =>
          v.marked_received ||
          dimensions.some((d) => new Decimal(v["received_" + d] || 0).gt(0)),
      );
  }
  function receipt(id: number) {
    return download("/receipts/" + id + "/pdf", "Inward_" + id + ".pdf").catch(
      () => toast("Receipt saved. Retry the PDF from receipt history.", true),
    );
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      const updated = await rpc("record_inward", {
        pass_id: Number(id),
        request_key: requestId.current,
        payload: { ...form, items: selected(), confirm_unmeasured: true },
      });
      setDoc(updated);
      setValues({});
      requestId.current = crypto.randomUUID();
      setConfirm(false);
      toast("Receipt saved. Return balances updated.");
      await receipt(updated.inward.id);
    } catch (e) {
      setError((e as Error).message);
      setConfirm(false);
      refresh();
    } finally {
      setBusy(false);
    }
  }
  if (!id)
    return (
      <>
        <div className="page-heading">
          <div>
            <h1>{label}</h1>
            <p>Receive returnable material against its original gate pass.</p>
          </div>
        </div>
        <ErrorBox error={error} />
        <div className="filters">
          <input
            aria-label="Search gate passes"
            placeholder="Search GP number or party"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            aria-label="Settlement status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "Pending Return",
              "Partially Received",
              "Overdue",
              "Completed",
              "Cancelled",
              "Not Applicable",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        <section className="panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>GP No.</th>
                <th>Date</th>
                <th>Party</th>
                <th>Status</th>
                <th>System remark</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows
                .filter(
                  (r) =>
                    r.snapshot.outward_type === kind &&
                    (!status || r.settlement_status === status) &&
                    `${r.snapshot.gp_number} ${r.snapshot.party_name}`
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                )
                .map((r) => (
                  <tr key={r.id}>
                    <td>{r.snapshot.gp_number}</td>
                    <td>{r.snapshot.date}</td>
                    <td>{r.snapshot.party_name}</td>
                    <td>{r.settlement_status}</td>
                    <td>{r.system_remark}</td>
                    <td>
                      <Link to={base + "/" + r.id}>View / Receive</Link>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
      </>
    );
  if (!doc) return <ErrorBox error={error || "Loading gate pass…"} />;
  const editable = !["Completed", "Cancelled", "Not Applicable"].includes(
    doc.settlement_status,
  );
  return (
    <>
      <Link to={base}>← {label}</Link>
      <div className="page-heading">
        <div>
          <h1>Gate Pass #{doc.snapshot.gp_number}</h1>
          <p>
            {doc.snapshot.party_name} · {doc.snapshot.date} ·{" "}
            {doc.settlement_status}
          </p>
        </div>
        <Link to={"/records/" + doc.entry_id}>Original outward</Link>
      </div>
      <ErrorBox error={error} />
      <p className="notice">
        {doc.system_remark || "No return receipt recorded."}
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          try {
            if (!selected().length)
              throw new Error(
                "Enter a received quantity or mark an unmeasured item as received.",
              );
            setConfirm(true);
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        <section className="panel table-scroll">
          <table>
            <thead>
              <tr>
                <th>Item / Measurement</th>
                <th>Original</th>
                <th>Previously received</th>
                <th>Remaining</th>
                <th>Receive now</th>
              </tr>
            </thead>
            <tbody>
              {doc.balances.map((b: any) => (
                <ReceiptRows
                  key={b.id}
                  b={b}
                  value={values[b.id] || {}}
                  editable={editable}
                  change={(key, value) => change(b.id, key, value)}
                />
              ))}
            </tbody>
          </table>
          {!doc.balances.length && (
            <p>No returnable items on this gate pass.</p>
          )}
        </section>
        {editable && (
          <section className="panel settings-body">
            <h2>Receipt details</h2>
            <div className="form-grid">
              {Object.entries(form).map(([key, value]) => (
                <Field
                  key={key}
                  label={
                    key.replaceAll("_", " ") +
                    (key === "inward_date" ||
                    key === "received_from" ||
                    key === "receiver_name" ||
                    key === "receiver_mobile"
                      ? " *"
                      : "")
                  }
                >
                  <input
                    type={key === "inward_date" ? "date" : "text"}
                    required={[
                      "inward_date",
                      "received_from",
                      "receiver_name",
                      "receiver_mobile",
                    ].includes(key)}
                    min={key === "inward_date" ? doc.snapshot.date : undefined}
                    max={key === "inward_date" ? today() : undefined}
                    pattern={
                      key === "receiver_mobile" ? "[0-9+ ]{5,30}" : undefined
                    }
                    maxLength={key === "remarks" ? 1000 : 150}
                    value={value}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, [key]: e.target.value }))
                    }
                  />
                </Field>
              ))}
            </div>
            <button className="primary" disabled={busy}>
              Review receipt
            </button>
          </section>
        )}
      </form>
      <section className="panel settings-body">
        <h2>Receipt history</h2>
        {!doc.history.length && <p>No receipts yet.</p>}
        {doc.history.map((h: any) => (
          <article key={h.id} className="notification-row">
            <div>
              <h3>
                {h.inward_date} · {h.employee} · IN-{h.id}{" "}
                <button type="button" onClick={() => receipt(h.id)}>
                  Download receipt PDF
                </button>
              </h3>
              <p>
                From {h.received_from} · Received by {h.receiver_name} ·{" "}
                {h.receiver_mobile} · {h.vehicle_number}
              </p>
              <p>{h.remarks}</p>
              {h.items.map((i: any) => (
                <p key={i.id}>
                  {
                    doc.balances.find((b: any) => b.id === i.gate_pass_item_id)
                      ?.description
                  }
                  :{" "}
                  {i.marked_received
                    ? "Marked as received"
                    : dimensions
                        .map((d) => `${d}: ${i["received_" + d]}`)
                        .join(" · ")}
                </p>
              ))}
            </div>
          </article>
        ))}
      </section>
      {user?.role === "admin" && doc.settlement_status !== "Cancelled" && (
        <button className="danger-text" onClick={() => setCancel(true)}>
          Cancel gate pass
        </button>
      )}
      {confirm && (
        <Modal
          title="Confirm material receipt"
          onClose={() => !busy && setConfirm(false)}
        >
          <p>
            Check the quantities below. Saved receipts remain in the audit
            history.
          </p>
          {selected().map((i) => (
            <p key={i.gate_pass_item_id}>
              <strong>
                {
                  doc.balances.find((b: any) => b.id === i.gate_pass_item_id)
                    ?.description
                }
              </strong>
              :{" "}
              {i.marked_received
                ? "Confirm this unmeasured item has been physically received."
                : dimensions
                    .map((d) => `${d}: ${i["received_" + d] || 0}`)
                    .join(" · ")}
            </p>
          ))}
          <div className="actions">
            <button disabled={busy} onClick={() => setConfirm(false)}>
              Back
            </button>
            <button className="primary" disabled={busy} onClick={save}>
              {busy ? "Saving…" : "Confirm & save receipt"}
            </button>
          </div>
        </Modal>
      )}
      {cancel && (
        <Modal title="Cancel gate pass" onClose={() => setCancel(false)}>
          <p>Original documents and receipt history are preserved.</p>
          <Field label="Reason (required)">
            <textarea
              value={reason}
              minLength={5}
              maxLength={1000}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <button
            disabled={busy || reason.trim().length < 5}
            onClick={async () => {
              setBusy(true);
              try {
                await rpc("cancel_gate_pass", { pass_id: Number(id), reason });
                setCancel(false);
                refresh();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            Confirm cancellation
          </button>
        </Modal>
      )}
    </>
  );
}
function ReceiptRows({
  b,
  value,
  editable,
  change,
}: {
  b: any;
  value: any;
  editable: boolean;
  change: (key: string, value: unknown) => void;
}) {
  const applicable = dimensions.filter((d) => b["original_" + d] !== null);
  if (!applicable.length)
    return (
      <tr>
        <td>{b.description} · No measurements</td>
        <td>—</td>
        <td>{b.marked_received ? "Received" : "—"}</td>
        <td>{b.marked_received ? "Complete" : "Awaiting receipt"}</td>
        <td>
          {editable && !b.marked_received && (
            <label>
              <input
                type="checkbox"
                checked={!!value.marked_received}
                onChange={(e) => change("marked_received", e.target.checked)}
              />{" "}
              Mark as Received
            </label>
          )}
        </td>
      </tr>
    );
  return (
    <>
      {applicable.map((d) => (
        <tr key={d}>
          <td>
            {b.description} · {d}
          </td>
          <td>{b["original_" + d]}</td>
          <td>{b["received_" + d]}</td>
          <td>{b["remaining_" + d]}</td>
          <td>
            {editable && new Decimal(b["remaining_" + d]).gt(0) ? (
              <input
                aria-label={b.description + " receive " + d}
                type="number"
                step="0.001"
                min="0"
                max={b["remaining_" + d]}
                value={value["received_" + d] || ""}
                onChange={(e) => change("received_" + d, e.target.value)}
              />
            ) : (
              "—"
            )}
          </td>
        </tr>
      ))}
    </>
  );
}

