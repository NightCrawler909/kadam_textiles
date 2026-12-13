import { useEffect, useState } from "react";
import { allRows, rpc, edge } from "../services/api";
import { ErrorBox, Modal, useToast, Loading } from "../components/ui";
import { useUser } from "../hooks/useUser";
export default function EmailLogs() {
  const user = useUser(),
    toast = useToast(),
    [rows, setRows] = useState<any[] | null>(null),
    [runs, setRuns] = useState<any[]>([]),
    [logs, setLogs] = useState<any[]>([]),
    [error, setError] = useState(""),
    [retry, setRetry] = useState<any>(null),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false);
  async function refresh() {
    try {
      const [r, s, l] = await Promise.all([
        allRows("email_outbox"),
        allRows("scheduler_runs"),
        allRows("email_delivery_logs"),
      ]);
      setRows(r.sort((a, b) => b.created_at.localeCompare(a.created_at)));
      setRuns(s.sort((a, b) => b.started_at.localeCompare(a.started_at)));
      setLogs(l);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  if (user?.role !== "admin")
    return <ErrorBox error="Administrator permission required." />;
  async function retryJob() {
    setBusy(true);
    try {
      await rpc("retry_failed_email", {
        job_id: retry.id,
        confirmed_not_delivered: confirmed,
      });
      setRetry(null);
      setConfirmed(false);
      await refresh();
      toast("Email queued for retry.");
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
          <h1>Email Delivery Logs</h1>
          <p>
            Administrator notifications sent through Brevo Transactional Email.
          </p>
        </div>
        <div className="actions">
          <button onClick={refresh}>Refresh</button>
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await edge("email-worker", {});
                toast(
                  `Processed ${r.processed}: ${r.sent} sent, ${r.failed} failed.`,
                );
                await refresh();
              } catch (e) {
                toast((e as Error).message, true);
              } finally {
                setBusy(false);
              }
            }}
          >
            Process pending emails
          </button>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="notice">
        Last successful overdue check:{" "}
        {runs.find(
          (r) => r.job_name === "daily_overdue" && r.status === "Succeeded",
        )?.finished_at || "Not yet run"}
        . Daily schedule: 09:00 IST. Email queue: every five minutes.
      </div>
      <section className="panel">
        {!rows ? (
          <Loading />
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>EVENT / SUBJECT</th>
                  <th>RECIPIENT</th>
                  <th>STATUS</th>
                  <th>ATTEMPTS</th>
                  <th>CREATED / SENT</th>
                  <th>DETAILS</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.subject}
                      <small className="subcell">{r.event_type}</small>
                    </td>
                    <td>{r.recipient}</td>
                    <td>
                      {r.status}
                      {r.ambiguous && (
                        <small className="subcell">Delivery uncertain</small>
                      )}
                    </td>
                    <td>{r.attempt_count}</td>
                    <td>
                      {new Date(r.created_at).toLocaleString("en-IN")}
                      <small className="subcell">
                        {r.sent_at
                          ? new Date(r.sent_at).toLocaleString("en-IN")
                          : "Not sent"}
                      </small>
                    </td>
                    <td>
                      {r.last_error || r.provider_message_id || "—"}
                      <details>
                        <summary>Attempt history</summary>
                        {logs
                          .filter((l) => l.outbox_id === r.id)
                          .map((l) => (
                            <p key={l.id}>
                              #{l.attempt} {l.status} ·{" "}
                              {l.detail || l.provider_message_id}
                            </p>
                          ))}
                      </details>
                    </td>
                    <td>
                      {r.status === "Failed" && (
                        <button onClick={() => setRetry(r)}>
                          Retry Failed Email
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {retry && (
        <Modal title="Retry failed email" onClose={() => setRetry(null)}>
          <p>
            {retry.ambiguous
              ? "The provider may already have delivered this email. Review Brevo logs before retrying."
              : "Retry this failed job after correcting the reported problem."}
          </p>
          {retry.ambiguous && (
            <label className="checkbox">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              I checked Brevo and confirmed this email was not delivered.
            </label>
          )}
          <button
            className="primary"
            disabled={busy || (retry.ambiguous && !confirmed)}
            onClick={retryJob}
          >
            Queue retry
          </button>
        </Modal>
      )}
    </>
  );
}
