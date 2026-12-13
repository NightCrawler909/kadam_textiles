import Decimal from "decimal.js";
const key = "kadam:prototype:v1";
export const demoEmail = "demo@kadam.example",
  demoPassword = "Kadam-Demo-2026";
export const inDemo = () => sessionStorage.getItem(key) !== null;
export const guest = {
  id: "demo",
  role: "employee",
  employee_name: "Demo Employee",
  username: "Demo Employee",
  active: true,
  csrf: "",
};
const now = () => new Date().toISOString();
const day = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
const dims = ["nos", "meter", "weight"];
const load = () => JSON.parse(sessionStorage.getItem(key)!);
function save(s: any) {
  sessionStorage.setItem(key, JSON.stringify(s));
  window.dispatchEvent(new Event("demo-update"));
}
export function startDemo() {
  save({ entries: [], passes: [], notifications: [], reads: [] });
  for (const [kind, party, name] of [
    ["weft", "Demo Lotus Mills", "Cotton yarn"],
    ["material", "Demo Sunrise Weaving", "Beam adaptor"],
  ]) {
    const e = demoRpc("save_outward", {
      payload: {
        outward_type: kind,
        date: day(),
        party_name: party,
        through: "Sample carrier",
        receiver_mobile: "",
        receiver_name: "",
        vehicle_number: "",
        items: [
          {
            description: name,
            nos: "10",
            meter: null,
            weight: "25",
            remarks: "",
          },
        ],
      },
    });
    if (kind === "material")
      void demoPass({
        action: "generate",
        entry_id: e.id,
        payload: {
          items: [
            {
              description: name,
              quantity: "10",
              return_type: "Return",
              remark: "",
              outward_item_id: 1,
            },
          ],
        },
      });
  }
  return guest;
}
export function exitDemo() {
  sessionStorage.removeItem(key);
}
function notify(s: any, e: any, title: string, pass?: any) {
  s.notifications.unshift({
    id: s.notifications.length + 1,
    title,
    description: e.party_name,
    category: e.outward_type,
    outward_id: e.id,
    gate_pass_id: pass?.id,
    created_at: now(),
    payload: pass || { record: e },
  });
  save(s);
}
export function demoRows(table: string) {
  const s = load();
  return (
    (
      {
        notifications: s.notifications,
        notification_reads: s.reads,
        gate_pass_details: s.passes,
      } as Record<string, any[]>
    )[table] || []
  );
}
export function demoDashboard() {
  const s = load(),
    count = (k: string) =>
      s.entries.filter((e: any) => e.outward_type === k).length,
    n = (...k: string[]) =>
      s.passes.filter((p: any) => k.includes(p.settlement_status)).length;
  return {
    material: count("material"),
    weft: count("weft"),
    gate_passes: s.passes.length,
    recent_entries: s.entries.slice(0, 5),
    recent_passes: s.passes.slice(0, 4),
    pending: n("Pending Return", "Partially Received"),
    completed: n("Completed"),
    overdue: n("Overdue"),
  };
}
export function demoRpc(name: string, a: any): any {
  const s = load(),
    v = a.payload;
  if (name === "read_notifications") {
    s.reads = s.notifications
      .filter(
        (n: any) =>
          !a.notification_arg ||
          n.id === a.notification_arg ||
          s.reads.some((r: any) => r.notification_id === n.id),
      )
      .map((n: any) => ({ notification_id: n.id }));
    save(s);
    return;
  }
  if (name === "query_entries") {
    const rows = s.entries.filter(
      (e: any) =>
        (!a.kind || e.outward_type === a.kind) &&
        (!a.from_date || e.date >= a.from_date) &&
        (!a.to_date || e.date <= a.to_date) &&
        JSON.stringify(e).toLowerCase().includes(a.search_text.toLowerCase()),
    );
    return (a.oldest ? rows.reverse() : rows).slice(
      a.page_offset,
      a.page_offset + a.page_size,
    );
  }
  if (name === "entry_document") {
    const e = s.entries.find((e: any) => e.id === a.entry);
    if (!e) throw Error("Demo entry not found.");
    return e;
  }
  if (name === "save_outward" && !a.entry_id_arg) {
    const id = s.entries.length + 1,
      e = {
        ...v,
        id,
        gp_number: "D-" + id,
        created_at: now(),
        updated_at: now(),
        items: v.items.map((i: any, j: number) => ({
          ...i,
          id: j + 1,
          serial_number: j + 1,
        })),
      };
    s.entries.unshift(e);
    notify(s, e, "Outward saved · " + e.gp_number);
    return e;
  }
  const p = s.passes.find((p: any) => p.id === a.pass_id);
  if (!p) throw Error("This action is unavailable in the public demo.");
  if (name === "settlement_document") return p;
  if (name === "record_inward") {
    if (
      !v.items.length ||
      v.inward_date < p.snapshot.date ||
      v.inward_date > day()
    )
      throw Error("Check the receipt date and items.");
    for (const i of v.items) {
      const b = p.balances.find((b: any) => b.id === i.gate_pass_item_id);
      if (!b || b.marked_received) throw Error("Invalid return item.");
      if (i.marked_received) {
        if (
          dims.some((d) => b["original_" + d] != null) ||
          !v.confirm_unmeasured
        )
          throw Error("Confirm physical receipt.");
        b.marked_received = true;
      }
      for (const d of dims) {
        const q = new Decimal(i["received_" + d] || 0);
        if (q.lt(0) || q.dp() > 3 || q.gt(b["remaining_" + d] || 0))
          throw Error("Check the remaining balance.");
        if (q.gt(0)) {
          b["remaining_" + d] = new Decimal(b["remaining_" + d])
            .minus(q)
            .toString();
          b["received_" + d] = new Decimal(b["received_" + d])
            .plus(q)
            .toString();
        }
      }
    }
    p.history.unshift({
      ...v,
      id: p.history.length + 1,
      employee: guest.username,
      items: v.items.map((i: any, j: number) => ({
        id: j + 1,
        received_nos: 0,
        received_meter: 0,
        received_weight: 0,
        ...i,
      })),
    });
    const done = p.balances.every(
      (b: any) =>
        b.marked_received ||
        (dims.some((d) => b["original_" + d] != null) &&
          dims.every((d) => !Number(b["remaining_" + d]))),
    );
    p.settlement_status = done ? "Completed" : "Partially Received";
    p.system_remark = done
      ? "Received – Completed"
      : "Partially Received – Balance Pending";
    notify(s, p.snapshot, p.system_remark, p);
    return p;
  }
  throw Error("This action is unavailable in the public demo.");
}
export async function demoPass(a: any) {
  const s = load(),
    e = s.entries.find((e: any) => e.id === a.entry_id);
  let p = s.passes.find((p: any) => p.id === a.pass_id);
  if (e) {
    const items = a.payload.items.map((i: any, j: number) => ({
        ...i,
        id: j + 1,
        serial_number: j + 1,
      })),
      balances = items
        .filter((i: any) => i.return_type === "Return")
        .map((i: any) => {
          const b = { ...i },
            o = e.items.find((o: any) => o.id === i.outward_item_id);
          for (const d of dims) {
            b["remaining_" + d] = b["original_" + d] = o[d] || null;
            b["received_" + d] = "0";
          }
          return b;
        });
    p = {
      id: s.passes.length + 1,
      entry_id: e.id,
      created_at: now(),
      snapshot: {
        ...e,
        demo: true,
        company: {
          name: "Kadam Group of Textiles",
          address: "Demonstration only",
          telephone: "",
          use_logo: true,
        },
      },
      items,
      balances,
      history: [],
      settlement_status: balances.length ? "Pending Return" : "Not Applicable",
    };
    if (a.action === "generate") {
      if (e.gate_pass_id) throw Error("Already issued.");
      e.gate_pass_id = p.id;
      s.passes.unshift(p);
      notify(s, e, "Gate pass issued · " + e.gp_number, p);
      return p;
    }
  }
  if (!p) throw Error("Demo pass not found.");
  const { renderGatePass } = await import("./demoPdf");
  return new Blob([new Uint8Array(await renderGatePass(p.snapshot, p.items))], {
    type: "application/pdf",
  });
}
