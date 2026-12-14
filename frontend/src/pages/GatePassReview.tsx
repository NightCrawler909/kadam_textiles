import { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { Eye, FileCheck2, Download, Printer } from "lucide-react";
import { api, download, openPdf } from "../services/api";
import type { Entry, PassItem, GatePass } from "../types";
import { Loading, ErrorBox, formatDate, useToast } from "../components/ui";
import { useUnsaved } from "../hooks/useUnsaved";
import { quantity } from "../modules/outward/schema";
export default function GatePassReview() {
  const requestId = useRef(crypto.randomUUID());
  const { id } = useParams(),
    toast = useToast();
  const [entry, setEntry] = useState<Entry | null>(null),
    [items, setItems] = useState<PassItem[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [url, setUrl] = useState(""),
    [pass, setPass] = useState<GatePass | null>(null),
    [dirty, setDirty] = useState(false);
  useUnsaved(dirty && !pass);
  useEffect(() => {
    api<Entry>("/entries/" + id)
      .then((e) => {
        setEntry(e);
        setItems(
          e.items.map((i) => ({
            outward_item_id: i.id,
            description: i.description,
            quantity: i.nos === null ? null : String(i.nos),
            return_type: "Non-Return",
            remark: i.remarks,
          })),
        );
        if (e.gate_pass_id)
          api<GatePass[]>("/gate-passes").then((ps) => {
            setPass(ps.find((p) => p.id === e.gate_pass_id) || null);
            api<Blob>("/gate-passes/" + e.gate_pass_id + "/pdf")
              .then((b) => setUrl(URL.createObjectURL(b)))
              .catch((e) => setError(e.message));
          });
      })
      .catch((e) => setError(e.message));
  }, [id]);
  useEffect(
    () => () => {
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    },
    [url],
  );
  function update(index: number, key: keyof PassItem, value: string) {
    setDirty(true);
    setUrl("");
    setItems((old) =>
      old.map((i, n) => (n === index ? { ...i, [key]: value } : i)),
    );
  }
  async function generate(preview: boolean) {
    setError("");
    setUrl("");
    if (
      items.some(
        (i) =>
          !quantity.safeParse(i.quantity || "").success ||
          !i.description.trim(),
      )
    ) {
      setError(
        "Every item needs a description and a valid quantity (up to 3 decimal places).",
      );
      return;
    }
    setBusy(true);
    try {
      const body = JSON.stringify({
        source_updated_at: entry!.updated_at,
        request_id: requestId.current,
        items: items.map((i) => ({ ...i, quantity: i.quantity || null })),
      });
      if (preview) {
        const blob = await api<Blob>(`/entries/${id}/gate-pass/preview`, {
          method: "POST",
          body,
        });
        setUrl(URL.createObjectURL(blob));
      } else {
        const p = await api<GatePass>(`/entries/${id}/gate-pass`, {
          method: "POST",
          body,
        });
        setPass(p);
        setDirty(false);
        const blob = await api<Blob>("/gate-passes/" + p.id + "/pdf");
        setUrl(URL.createObjectURL(blob));
        toast("Gate pass generated and saved to history.");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!entry) return error ? <ErrorBox error={error} /> : <Loading />;
  const weights = new Map(entry.items.map((item) => [item.id, item.weight]));
  const hasWeight = entry.items.some((item) => item.weight != null);
  return (
    <>
      <div className="breadcrumbs">
        <Link to={"/records/" + id}>Outward #{entry.gp_number}</Link>
        <span>/</span>Gate pass
      </div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">CUSTOMER COPY</span>
          <h1>{pass ? "Gate pass issued" : "Review gate pass"}</h1>
          <p>
            GP #{entry.gp_number} · {entry.party_name} ·{" "}
            {formatDate(entry.date)}
          </p>
        </div>
        {pass && (
          <div className="actions">
            <button
              onClick={() =>
                openPdf(pass.id).catch((e) => toast(e.message, true))
              }
            >
              <Printer size={16} />
              Open / Print PDF
            </button>
            <button
              className="primary"
              onClick={() =>
                download(
                  "/gate-passes/" + pass.id + "/pdf",
                  `GatePass_${pass.snapshot.gp_number}_${pass.snapshot.date}.pdf`,
                ).catch((e) => toast(e.message, true))
              }
            >
              <Download size={16} />
              Download PDF
            </button>
          </div>
        )}
      </div>
      <ErrorBox error={error} />
      {!pass && (
        <>
          <div className="notice">
            Review Quantity, Return / Non-Return and Remark before issuing.
            Recorded weight appears on the PDF. Issued documents are
            saved as a fixed copy.
          </div>
          <section className="panel">
            <header>
              <h2>Gate pass items</h2>
              <Link to="/settings">Review issuer settings</Link>
            </header>
            <div className="table-scroll">
              <table className="pass-edit">
                <thead>
                  <tr>
                    <th>SR. NO.</th>
                    <th>ITEM NAME</th>
                    <th>QUANTITY</th>
                    {hasWeight && <th>WEIGHT (KG)</th>}
                    <th>RET. / NONRET.</th>
                    <th>REMARK</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, i) => (
                    <tr key={i}>
                      <td>{i + 1}</td>
                      <td>
                        <textarea
                          aria-label={`Item name ${i + 1}`}
                          rows={2}
                          value={item.description}
                          maxLength={1000}
                          onChange={(e) =>
                            update(i, "description", e.target.value)
                          }
                        />
                      </td>
                      <td>
                        <input
                          aria-label={`Quantity ${i + 1}`}
                          inputMode="decimal"
                          value={item.quantity ?? ""}
                          onChange={(e) =>
                            update(i, "quantity", e.target.value)
                          }
                        />
                      </td>
                      {hasWeight && (
                        <td>{weights.get(item.outward_item_id) == null ? "—" : `${weights.get(item.outward_item_id)} kg`}</td>
                      )}
                      <td>
                        <select
                          aria-label={`Return type ${i + 1}`}
                          value={item.return_type}
                          onChange={(e) =>
                            update(i, "return_type", e.target.value)
                          }
                        >
                          <option>Return</option>
                          <option>Non-Return</option>
                        </select>
                      </td>
                      <td>
                        <textarea
                          aria-label={`Remark ${i + 1}`}
                          rows={2}
                          maxLength={1000}
                          value={item.remark}
                          onChange={(e) => update(i, "remark", e.target.value)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                Check all values before generating the final document.
              </span>
              <div className="actions">
                <button disabled={busy} onClick={() => generate(true)}>
                  <Eye size={16} />
                  {busy ? "Preparing…" : "Preview PDF"}
                </button>
                <button
                  className="primary"
                  disabled={busy || !url}
                  onClick={() => generate(false)}
                >
                  <FileCheck2 size={16} />
                  Generate Gate Pass
                </button>
              </div>
            </div>
          </section>
        </>
      )}
      {url && (
        <section className="panel pdf-panel">
          <header>
            <h2>{pass ? "Saved customer copy" : "Print preview"}</h2>
            <small>A4 portrait · Selectable text · Print at 100%</small>
          </header>
          <iframe key={url} title="Gate pass PDF preview" src={url} />
          {!pass && (
            <div className="table-footer">
              <a className="button" href={url} download={`GatePass_${entry.gp_number}_Preview.pdf`}>
                <Download size={16} /> Download preview PDF
              </a>
            </div>
          )}
          <p className="muted">
            Use the PDF viewer’s print control, or open the saved PDF in a new
            tab.
          </p>
        </section>
      )}
    </>
  );
}

