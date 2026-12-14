import { useEffect, useState, useRef } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useForm, useFieldArray } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2, Save, FileCheck2, RotateCcw } from "lucide-react";
import { api, rpc } from "../../services/api";
import type { Entry, Kind } from "../../types";
import { Field, Loading, ErrorBox, useToast } from "../../components/ui";
import { useUnsaved } from "../../hooks/useUnsaved";
import { formSchema, blankItem, localDate, type FormValues } from "./schema";

export default function OutwardForm({ kind }: { kind: Kind }) {
  const { id } = useParams();
  const [products,setProducts]=useState<any[]>([]);
  useEffect(()=>{rpc("company_stock").then(setProducts).catch(e=>setError("Could not load stock products: "+e.message));},[]);
  const requestId = useRef(crypto.randomUUID());
  const nav = useNavigate(),
    toast = useToast();
  const [entry, setEntry] = useState<Entry | null>(null),
    [loading, setLoading] = useState(!!id),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [saved, setSaved] = useState(false);
  const defaults = () => ({
    date: localDate(),
    party_name: "",
    through: "",
    receiver_name: "",
    receiver_mobile: "",
    vehicle_number: "",
    items: [blankItem()],
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    getValues,
    setValue,
    formState: { errors, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: defaults(),
  });
  const { fields, append, remove } = useFieldArray({ control, name: "items" });
  const allowNavigation = useUnsaved(isDirty && !saved);
  useEffect(() => {
    if (id)
      api<Entry>("/entries/" + id)
        .then((e) => {
          setEntry(e);
          reset({
            ...e,
            items: e.items.map((i) => ({
              stock_product_id: String((i as any).stock_product_id || ""),
              description: i.description,
              nos: i.nos === null ? "" : String(i.nos),
              meter: i.meter === null ? "" : String(i.meter),
              weight: i.weight === null ? "" : String(i.weight),
              remarks: i.remarks,
            })),
          });
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
  }, [id, reset]);
  async function save(generate: boolean) {
    // The printed register has five lines; entirely empty lines are not records.
    const items = getValues("items").filter((i) =>
      Object.values(i).some((v) => String(v ?? "").trim() !== ""),
    );
    setValue("items", items.length ? items : [blankItem()], {
      shouldDirty: true,
    });
    await handleSubmit(async (data) => {
      setBusy(true);
      setError("");
      try {
        const result = await api<Entry>("/entries" + (id ? "/" + id : ""), {
          method: id ? "PUT" : "POST",
          body: JSON.stringify({
            ...data,
            outward_type: entry?.outward_type || kind,
            request_id: requestId.current,
            combined_intent: generate,
            updated_at: entry?.updated_at,
            items: data.items.map((i) => ({
              ...i,
              nos: i.nos || null,
              meter: i.meter || null,
              weight: i.weight || null,
            })),
          }),
        });
        allowNavigation();
        reset(data);
        setSaved(true);
        toast("Outward entry saved.");
        setTimeout(
          () => nav("/records/" + result.id + (generate ? "/gate-pass" : "")),
          0,
        );
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    })();
  }
  if (loading) return <Loading />;
  const title =
    (entry?.outward_type || kind) === "material" ? "Material" : "Weft";
  return (
    <>
      <div className="breadcrumbs">
        <Link to={"/" + kind}>{title} Outward</Link>
        <span>/</span>
        {id ? "Edit entry" : "New entry"}
      </div>
      <div className="page-heading">
        <div>
          <h1>
            {id ? "Edit" : "New"} {title} Outward
          </h1>
          <p>Record the details of material leaving the factory.</p>
        </div>
        <span className="register-label">{title.toUpperCase()} REGISTER</span>
      </div>
      <ErrorBox error={error} />
      {entry?.gate_pass_id && (
        <div className="notice">
          This entry has an issued gate pass. Editing the register does not
          change the saved PDF.
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save(false);
        }}
      >
        <section className="panel register">
          <header>
            <div>
              <span className="eyebrow">
                KADAM GROUP OF TEXTILES – UNIT NO. II
              </span>
              <h2>{title} Outward Register</h2>
            </div>
            <span className="muted">All fields in English</span>
          </header>
          <div className="form-grid">
            <Field label="Gate Pass No.">
              <input
                value={entry?.gp_number || "Assigned automatically on save"}
                readOnly
                className="readonly"
              />
            </Field>
            <Field label="Date *" error={errors.date?.message}>
              <input type="date" {...register("date")} />
            </Field>
            <Field label="Party Name *" error={errors.party_name?.message}>
              <input
                placeholder="Enter the receiving company or party"
                {...register("party_name")}
              />
            </Field>
            <Field
              label="Through (Person / Carrier)"
              error={errors.through?.message}
            >
              <input
                placeholder="Person or carrier handling the dispatch"
                {...register("through")}
              />
            </Field>
          </div>
          <div className="section-title">
            <h3>Item details</h3>
            <span>Nos., Meter and Weight accept up to 3 decimal places.</span>
          </div>
          <div className="table-scroll">
            <table className="item-table">
              <thead>
                <tr>
                  <th>SR. NO.</th>
                  <th>DESCRIPTION *</th>
                  <th>NOS.</th>
                  <th>METER</th>
                  <th>WEIGHT</th>
                  <th>REMARKS</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fields.map((field, index) => (
                  <tr key={field.id}>
                    <td className="row-number">
                      {String(index + 1).padStart(2, "0")}
                    </td>
                    {(
                      [
                        "description",
                        "nos",
                        "meter",
                        "weight",
                        "remarks",
                      ] as const
                    ).map((key) => (
                      <td key={key}>
                        {key === "description" && <select aria-label={`Stock product row ${index+1}`} {...register(`items.${index}.stock_product_id`)} onChange={e=>{setValue(`items.${index}.stock_product_id`,e.target.value,{shouldDirty:true});const p=products.find(p=>String(p.id)===e.target.value);if(p)setValue(`items.${index}.description`,p.name,{shouldDirty:true});}}><option value="">Manual item (not stock tracked)</option>{products.filter(p=>p.kind===kind).map(p=><option key={p.id} value={p.id}>{p.name} · {p.available} {p.unit} available</option>)}</select>}
                        {key === "description" || key === "remarks" ? (
                          <textarea
                            rows={2}
                            aria-label={`${key} row ${index + 1}`}
                            {...register(`items.${index}.${key}`)}
                          />
                        ) : (
                          <input
                            inputMode="decimal"
                            aria-label={`${key} row ${index + 1}`}
                            {...register(`items.${index}.${key}`)}
                          />
                        )}
                        {errors.items?.[index]?.[key] && (
                          <small className="field-error">
                            {errors.items[index]?.[key]?.message}
                          </small>
                        )}
                      </td>
                    ))}
                    <td>
                      <button
                        type="button"
                        className="icon-button danger-text"
                        aria-label={`Remove row ${index + 1}`}
                        disabled={fields.length === 1}
                        onClick={() => remove(index)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <button
              type="button"
              disabled={fields.length >= 200}
              onClick={() => append(blankItem())}
            >
              <Plus size={16} />
              Add item row
            </button>
            <small>
              {fields.length} rows · Empty rows are skipped when saving
            </small>
          </div>
          <div className="section-title">
            <h3>Receiver & transport</h3>
            <span>Details carried over from the original register</span>
          </div>
          <div className="form-grid three">
            <Field label="Receiver Name" error={errors.receiver_name?.message}>
              <input {...register("receiver_name")} />
            </Field>
            <Field label="Mobile No." error={errors.receiver_mobile?.message}>
              <input type="tel" {...register("receiver_mobile")} />
            </Field>
            <Field label="Vehicle No." error={errors.vehicle_number?.message}>
              <input
                placeholder="e.g. MH 09 AB 1234"
                {...register("vehicle_number")}
              />
            </Field>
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
          <p className="signature-note">
            Signatures are completed by hand on the printed register.
          </p>
        </section>
        <div className="form-actions">
          <div className="actions">
            <Link className="button" to={id ? "/records/" + id : "/" + kind}>
              Cancel
            </Link>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Clear all entered values?"))
                  reset(defaults());
              }}
            >
              <RotateCcw size={16} />
              Clear form
            </button>
          </div>
          <div className="actions">
            <button type="submit" disabled={busy}>
              <Save size={16} />
              {busy ? "Saving…" : "Save Entry"}
            </button>
            <button
              className="primary"
              type="button"
              disabled={busy || !!entry?.gate_pass_id}
              onClick={() => save(true)}
            >
              <FileCheck2 size={17} />
              Save & Generate Gate Pass
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

