import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { allRows, rpc } from "../services/api";
import { useRealtime } from "../hooks/useRealtime";
import { ErrorBox, Empty, useToast } from "../components/ui";
export default function Notifications() {
  const [rows, setRows] = useState<any[]>([]),
    [reads, setReads] = useState<Set<number>>(new Set()),
    [error, setError] = useState("");
  const toast = useToast();
  const refresh = useCallback(() => {
    Promise.all([allRows("notifications"), allRows("notification_reads")])
      .then(([n, r]) => {
        setRows(n.sort((a, b) => b.created_at.localeCompare(a.created_at)));
        setReads(new Set(r.map((x) => x.notification_id)));
      })
      .catch((e) => setError(e.message));
  }, []);
  useEffect(refresh, [refresh]);
  useRealtime(["notifications", "notification_reads"], refresh);
  async function mark(id: number | null) {
    try {
      await rpc("read_notifications", { notification_arg: id });
      refresh();
    } catch (e) {
      toast((e as Error).message, true);
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Notifications</h1>
          <p>
            Updates across all registers. Read status is personal to your
            account.
          </p>
        </div>
        <button onClick={() => mark(null)}>Mark All as Read</button>
      </div>
      <ErrorBox error={error} />
      <section className="panel">
        {!rows.length ? (
          <Empty title="No notifications yet" />
        ) : (
          rows.map((n) => (
            <article
              key={n.id}
              className={
                "notification-row " + (reads.has(n.id) ? "" : "unread")
              }
            >
              <div>
                <span className="badge">{n.category.replaceAll("_", " ")}</span>
                <h3>{n.title}</h3>
                <p>{n.description}</p>
                <small>
                  {new Date(n.created_at).toLocaleString("en-IN", {
                    timeZone: "Asia/Kolkata",
                  })}{" "}
                  IST · {reads.has(n.id) ? "Read" : "Unread"}
                </small>
                <details>
                  <summary>View details</summary>
                  <div>
                    {n.payload.employee && (
                      <p>Recorded by {n.payload.employee}</p>
                    )}
                    {n.payload.settlement_status && (
                      <p>{n.payload.settlement_status}</p>
                    )}
                    {n.payload.inward && (
                      <p>
                        Received from {n.payload.inward.received_from} by{" "}
                        {n.payload.inward.receiver_name} on{" "}
                        {n.payload.inward.inward_date}
                      </p>
                    )}
                    {(
                      n.payload.record?.items ||
                      n.payload.items ||
                      n.payload.balances ||
                      []
                    ).map((item: any) => (
                      <p key={item.id}>
                        {item.description} · {item.return_type || ""}{" "}
                        {item.quantity ?? item.nos ?? ""}{" "}
                        {item.remarks || item.remark}
                      </p>
                    ))}
                    {n.gate_pass_id && (
                      <Link to={"/inward/" + n.gate_pass_id}>
                        View settlement and receipts
                      </Link>
                    )}
                  </div>
                </details>
              </div>
              <div className="actions">
                {n.outward_id && (
                  <Link to={"/records/" + n.outward_id}>
                    Open Related Record
                  </Link>
                )}
                {!reads.has(n.id) && (
                  <button onClick={() => mark(n.id)}>Mark as Read</button>
                )}
              </div>
            </article>
          ))
        )}
      </section>
    </>
  );
}
