import { supabase } from "../utils/supabase";
import type { Entry, GatePass } from "../types";
async function customerCopy(snapshot: GatePass["snapshot"], items: GatePass["items"]) {
  const { renderGatePass } = await import("../../../supabase/functions/_shared/pdf.ts");
  const bytes = await renderGatePass({
    ...snapshot,
    gp_number: String(snapshot.gp_number),
    company: { ...snapshot.company, use_logo: snapshot.company.use_logo ?? true },
  }, items);
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}

export function setCsrf(_value: string) {} // Compatibility for existing UI; Supabase uses JWTs.
export async function profile() {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Please sign in.");
  const { data, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  if (profileError || !data?.active) {
    await supabase.auth.signOut();
    throw new Error(
      "Your employee account is inactive or has not been provisioned.",
    );
  }
  return { ...data, email: user.email, username: data.employee_name, csrf: "" };
}
export async function rpc<T = any>(
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data as T;
}
export async function edge<T = any>(name: string, body: unknown): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, {
    body: body as Record<string, unknown>,
  });
  if (error) {
    let message = error.message;
    try {
      const info = await error.context.json();
      message = info.error || message;
    } catch {}
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data as T;
}
async function entries(params: URLSearchParams) {
  const rows: Entry[] = [];
  for (let offset = 0; ; offset += 500) {
    const page = await rpc<Entry[]>("query_entries", {
      search_text: params.get("q") || "",
      kind: params.get("outward_type") || "",
      from_date: params.get("date_from") || null,
      to_date: params.get("date_to") || null,
      oldest: params.get("sort") === "oldest",
      with_deleted: params.get("include_deleted") === "true",
      page_offset: offset,
      page_size: 500,
    });
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
export async function allRows(table: string, select = "*") {
  const result: any[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .order(table === "notification_reads" ? "notification_id" : "id")
      .range(offset, offset + 499);
    if (error) throw new Error(error.message);
    result.push(...data);
    if (data.length < 500) return result;
  }
}
function csvCell(v: unknown) {
  let s = String(v ?? "");
  if (/^[\s]*[=+\-@]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
export async function api<T = any>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const [pathname, search = ""] = path.split("?");
  const params = new URLSearchParams(search),
    method = options.method || "GET",
    body = typeof options.body === "string" ? JSON.parse(options.body) : {};
  let result: any;
  if (pathname === "/auth/status")
    return {
      setup_required: false,
      demo: false,
      setup_token_required: false,
    } as T;
  if (pathname === "/auth/recover")
    return (await edge("account-recovery", {
      email: body.email.trim().toLowerCase(),
    })) as T;
  if (pathname === "/auth/login") {
    body.username = body.username.trim().toLowerCase();
    const { error } = await supabase.auth.signInWithPassword({
      email: body.username,
      password: body.password,
    });
    if (error) throw new Error(error.message);
    return (await profile()) as T;
  }
  if (pathname === "/auth/me") return (await profile()) as T;
  if (pathname === "/auth/logout") {
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
    return { ok: true } as T;
  }
  if (pathname === "/auth/password") {
    const me = await profile();
    const { error } = await supabase.auth.signInWithPassword({
      email: me.email!,
      password: body.current_password,
    });
    if (error) throw new Error("Current password is incorrect.");
    const { error: updateError } = await supabase.auth.updateUser({
      password: body.new_password,
    });
    if (updateError) throw new Error(updateError.message);
    await supabase.auth.signOut({ scope: "others" });
    return { csrf: "" } as T;
  }
  if (pathname === "/settings")
    return (await rpc(
      method === "PUT" ? "save_settings" : "get_settings",
      method === "PUT" ? { payload: body } : {},
    )) as T;
  if (pathname === "/entries" && method === "GET")
    return (await entries(params)) as T;
  if (pathname === "/entries" && method === "POST")
    return (await rpc("save_outward", {
      payload: body,
      request_key: body.request_id,
      entry_id_arg: null,
    })) as T;
  if (pathname === "/entries/export") {
    const rows = await entries(params);
    const data = [
      [
        "GP No.",
        "Type",
        "Date",
        "Party Name",
        "Through",
        "Receiver Name",
        "Mobile",
        "Vehicle",
        "Sr. No.",
        "Description",
        "Nos.",
        "Meter",
        "Weight",
        "Remarks",
      ],
    ];
    for (const e of rows)
      for (const i of e.items)
        data.push([
          e.gp_number,
          e.outward_type,
          e.date,
          e.party_name,
          e.through,
          e.receiver_name,
          e.receiver_mobile,
          e.vehicle_number,
          String(i.serial_number),
          i.description,
          i.nos ?? "",
          i.meter ?? "",
          i.weight ?? "",
          i.remarks,
        ]);
    return new Blob(
      ["\ufeff" + data.map((r) => r.map(csvCell).join(",")).join("\r\n")],
      { type: "text/csv" },
    ) as T;
  }
  const record = pathname.match(/^\/entries\/(\d+)$/);
  if (record) {
    const id = Number(record[1]);
    if (method === "GET")
      return (await rpc("entry_document", { entry: id })) as T;
    if (method === "PUT")
      return (await rpc("save_outward", {
        payload: body,
        request_key: body.request_id,
        entry_id_arg: id,
      })) as T;
    if (method === "DELETE")
      return (await rpc("set_entry_deleted", {
        entry_arg: id,
        deleted: true,
      })) as T;
  }
  const restore = pathname.match(/^\/entries\/(\d+)\/restore$/);
  if (restore) {
    await rpc("set_entry_deleted", {
      entry_arg: Number(restore[1]),
      deleted: false,
    });
    return (await rpc("entry_document", { entry: Number(restore[1]) })) as T;
  }
  const generate = pathname.match(/^\/entries\/(\d+)\/gate-pass(\/preview)?$/);
  if (generate?.[2]) {
    // Keep issuer confirmation, item membership and revision checks on the server.
    // Older Edge deployments return a PDF instead of the requested render data.
    const preview = await edge<GatePass | Blob>("gate-pass", {
      action: "preview", entry_id: Number(generate[1]), payload: body, render_data: true,
    });
    if (!(preview instanceof Blob)) return await customerCopy(preview.snapshot, preview.items) as T;
    const [entry, issuer] = await Promise.all([
      rpc<Entry>("entry_document", { entry: Number(generate[1]) }),
      supabase.from("company_settings").select("name,address,telephone,use_logo,confirmed").eq("id", 1).single(),
    ]);
    if (issuer.error) throw new Error(issuer.error.message);
    if (entry.updated_at !== body.source_updated_at) throw new Error("Outward changed. Reload the preview.");
    return await customerCopy({ ...entry, company: issuer.data, demo: !issuer.data.confirmed, source_updated_at: entry.updated_at }, body.items) as T;
  }
  const copy = pathname.match(/^\/gate-passes\/(\d+)\/customer-copy$/);
  if (copy) {
    const pass = await rpc<GatePass>("gate_pass_document", { pass_id: Number(copy[1]) });
    if (!("receiver_name" in pass.snapshot)) {
      const entry = await rpc<Entry>("entry_document", { entry: pass.entry_id });
      if (entry.updated_at === pass.snapshot.source_updated_at)
        pass.snapshot.receiver_name = entry.receiver_name;
    }
    return await customerCopy(pass.snapshot, pass.items) as T;
  }
  if (generate)
    return (await edge("gate-pass", {
      action: "generate",
      entry_id: Number(generate[1]),
      payload: body,
      request_id: body.request_id,
    })) as T;
  const receipt = pathname.match(/^\/receipts\/(\d+)\/pdf$/);
  if (receipt)
    return (await edge("gate-pass", {
      action: "receipt",
      receipt_id: Number(receipt[1]),
    })) as T;
  const pdf = pathname.match(/^\/gate-passes\/(\d+)\/pdf$/);
  if (pdf)
    return (await edge("gate-pass", {
      action: "download",
      pass_id: Number(pdf[1]),
    })) as T;
  if (pathname === "/gate-passes") {
    result = await allRows("gate_pass_details", "*,items:gate_pass_items(*)");
    return result.sort((a: GatePass, b: GatePass) =>
      b.created_at.localeCompare(a.created_at),
    ) as T;
  }
  if (pathname === "/dashboard") {
    const counts = await Promise.all(
      ["material", "weft"].map((kind) =>
        supabase
          .from("outward_entries")
          .select("id", { count: "exact", head: true })
          .eq("outward_type", kind)
          .is("deleted_at", null),
      ),
    );
    const { count, error } = await supabase
      .from("gate_pass_details")
      .select("id", { count: "exact", head: true });
    if (error || counts.some((c) => c.error))
      throw new Error("Unable to load dashboard counts.");
    const recent = await rpc("query_entries", { page_size: 5 });
    const { data: passes } = await supabase
      .from("gate_pass_details")
      .select("*,items:gate_pass_items(*)")
      .order("created_at", { ascending: false })
      .limit(4);
    const statuses = await allRows("gate_pass_details", "id,settlement_status");
    return {
      material: counts[0].count,
      weft: counts[1].count,
      gate_passes: count,
      recent_entries: recent,
      recent_passes: passes || [],
      pending:
        statuses?.filter((x) =>
          ["Pending Return", "Partially Received"].includes(
            x.settlement_status,
          ),
        ).length || 0,
      overdue:
        statuses?.filter((x) => x.settlement_status === "Overdue").length || 0,
      completed:
        statuses?.filter((x) => x.settlement_status === "Completed").length ||
        0,
    } as T;
  }
  if (pathname === "/backup") {
    const me = await profile();
    if (me.role !== "admin")
      throw new Error("Administrator permission required.");
    const tables = [
      "profiles",
      "company_settings",
      "application_settings",
      "outward_entries",
      "outward_items",
      "gate_pass_details",
      "gate_pass_items",
      "inward_transactions",
      "inward_items",
      "notifications",
      "email_outbox",
      "email_delivery_logs",
      "audit_logs",
      "scheduler_runs",
    ];
    const data: Record<string, unknown> = {
      format: "kadam-supabase-export-v1",
      exported_at: new Date().toISOString(),
      note: "Business-data export. Auth identities, individual read states and private PDFs require separate backups.",
    };
    for (const table of tables) data[table] = await allRows(table);
    return new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    }) as T;
  }
  throw new Error(
    "This operation is not available in the Supabase application.",
  );
}
export async function download(path: string, filename: string) {
  const blob = await api<Blob>(path);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function openPdf(passId: number) {
  const win = window.open("about:blank", "_blank");
  try {
    const blob = await api<Blob>(`/gate-passes/${passId}/pdf`);
    const url = URL.createObjectURL(blob);
    if (win) {
      win.opener = null;
      win.location.href = url;
    } else {
      URL.revokeObjectURL(url);
      throw new Error("Allow pop-ups to open the PDF, or use Download.");
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    win?.close();
    throw e;
  }
}
