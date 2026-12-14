export function escapeHtml(value: unknown): string {

  return String(value ?? "").replace(

    /[&<>"']/g,

    (c) =>

      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[

        c

      ]!,

  );

}

type Row = Record<string, any>;

const present = (v: unknown) => v !== null && v !== undefined && v !== "";

function quantity(item: Row, prefix = "") {

  return [["nos", "nos"], ["meter", "m"], ["weight", "kg"]]

    .filter(([key]) => present(item[prefix + key]))

    .map(([key, unit]) => `${Number(item[prefix + key])} ${unit}`).join(" / ");

}

function details(rows: [string, unknown][]) {

  return rows.filter(([,v]) => present(v)).map(([label,value]) =>

    `<p style="margin:7px 0"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`).join("");

}

function items(rows: Row[], inward = false, overdue = false) {

  if (!rows?.length) return "";

  return '<ul style="padding-left:20px">' + rows.map(i => {

    const original = quantity(i, inward || overdue ? "original_" : "");

    const remaining = Object.fromEntries(["nos","meter","weight"].filter(k => present(i["original_"+k])).map(k => [k,i["remaining_"+k]]));

    const received = Object.fromEntries(["nos","meter","weight"].filter(k => present(i["original_"+k])).map(k => [k,i["received_"+k]]));

    const summary = inward ? `Received total: ${quantity(received) || (i.marked_received ? "Received" : "Pending")}; remaining: ${quantity(remaining) || (i.marked_received ? "None" : "Pending")}`

      : overdue ? `Pending: ${quantity(remaining) || "Physical return pending"}`

      : original || (present(i.quantity) ? String(Number(i.quantity)) : "");

    return `<li style="margin:8px 0">${escapeHtml(i.description)}${summary ? " — " + escapeHtml(summary) : ""}${!inward && !overdue && i.return_type ? " ("+escapeHtml(i.return_type)+")" : ""}</li>`;

  }).join("") + '</ul>';

}

export function emailHtml(subject: string, payload: unknown, eventKey = "") {

  const p = (payload || {}) as Row;

  const doc = p.after || p.record || p.gate_pass || p;

  const s = doc.snapshot || p.snapshot || p.before || doc;

  let body = details([["Party",s.party_name],["Outward date",s.date]]);

  if (eventKey.startsWith("inward:")) {

    body += details([["Receipt", "IN-"+p.inward.id],["Received on",p.inward.inward_date],["Received by",p.inward.receiver_name],["Status",p.settlement_status]]);

    body += items(p.balances, true) + `<p>${s.outward_type === 'weft' ? 'Weft' : 'Material'} inward receipt PDF attached.</p>`;

  } else if (eventKey.startsWith("overdue15:")) {

    body += details([["Days pending",p.days_pending]]) + items((p.balances || []).filter((i: Row) => !i.marked_received && (["nos","meter","weight"].some(k => Number(i["remaining_"+k]) > 0) || ["nos","meter","weight"].every(k => !present(i["original_"+k])))),false,true);

    body += '<p>Please arrange return of the outstanding material.</p>';

  } else if (eventKey.startsWith("cancelled:")) {

    body += details([["Status","Cancelled"],["Reason",doc.cancellation_reason],["Cancelled by",p.employee]]);

  } else if (eventKey.startsWith("visibility:")) {

    body += details([["Action",p.deleted ? "Record removed from active list" : "Record restored"]]);

  } else {

    body += items(doc.items || p.items || []);

    body += details([["Recorded by",p.employee || doc.employee]]);

    if (eventKey.startsWith("gate-pass:")) body += '<p>Gate pass PDF attached.</p>';

    else if (eventKey.startsWith("updated:")) body += '<p>The outward record has been updated. Current details are shown above.</p>';

  }

  return `<html><body style="font:14px Arial,sans-serif;color:#252831;max-width:640px;margin:20px auto"><h1 style="font-size:20px;color:#a72532">Kadam Group of Textiles</h1><h2 style="font-size:17px">${escapeHtml(subject)}</h2>${body}</body></html>`;

}

export function base64(bytes: Uint8Array) {

  let binary = "";

  for (let i = 0; i < bytes.length; i += 8192)

    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));

  return btoa(binary);

}


