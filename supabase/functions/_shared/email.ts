export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}
const labels: Record<string, string> = {
  gp_number: "Gate Pass No.",
  outward_type: "Outward Type",
  party_name: "Party Name",
  through: "Through / Person",
  date: "Outward Date",
  receiver_name: "Receiver Name",
  receiver_mobile: "Receiver Mobile",
  vehicle_number: "Vehicle Number",
  received_from: "Received From",
  inward_date: "Inward Date",
  employee: "Employee",
  settlement_status: "Settlement Status",
  system_remark: "System Remark",
  days_pending: "Days Pending",
  description: "Item Description",
  nos: "Nos.",
  meter: "Meter",
  weight: "Weight",
  original_nos: "Original Nos.",
  original_meter: "Original Meter",
  original_weight: "Original Weight",
  received_nos: "Received Nos.",
  received_meter: "Received Meter",
  received_weight: "Received Weight",
  remaining_nos: "Remaining Nos.",
  remaining_meter: "Remaining Meter",
  remaining_weight: "Remaining Weight",
  remarks: "Remarks",
  remark: "Remark",
  quantity: "Printed Quantity",
  return_type: "Return / Non-Return",
};
const excluded = new Set([
  "request_payload",
  "request_id",
  "result_snapshot",
  "password",
  "id",
  "created_by",
  "updated_by",
  "outward_item_id",
  "entry_id",
  "original_outward_item_id",
  "gate_pass_item_id",
  "inward_transaction_id",
  "gate_pass_id",
  "outward_id",
  "company",
  "source_updated_at",
  "pdf_storage_path",
  "history",
]);
function section(value: unknown, depth = 0): string {
  if (depth > 6 || value === null || value === undefined) return "";
  if (Array.isArray(value))
    return value
      .map((v, i) => `<h4>Item ${i + 1}</h4>${section(v, depth + 1)}`)
      .join("");
  if (typeof value === "object")
    return (
      '<table style="border-collapse:collapse;width:100%">' +
      Object.entries(value as Record<string, unknown>)
        .filter(([k]) => !excluded.has(k))
        .map(([k, v]) =>
          typeof v === "object"
            ? `<tr><td colspan="2"><h3>${escapeHtml(labels[k] || k.replaceAll("_", " "))}</h3>${section(v, depth + 1)}</td></tr>`
            : `<tr><th style="text-align:left;padding:6px;border-bottom:1px solid #eee;width:40%">${escapeHtml(labels[k] || k.replaceAll("_", " "))}</th><td style="padding:6px;border-bottom:1px solid #eee">${escapeHtml(v)}</td></tr>`,
        )
        .join("") +
      "</table>"
    );
  return escapeHtml(value);
}
export function emailHtml(subject: string, payload: unknown) {
  return `<html><body style="font:14px Arial,sans-serif;color:#252831;max-width:800px;margin:20px auto"><h1 style="font-size:22px;color:#a72532">Kadam Group of Textiles</h1><h2 style="font-size:18px">${escapeHtml(subject)}</h2>${section(payload)}<p style="color:#777">This message records a committed business event. Do not reply with passwords or other account credentials.</p></body></html>`;
}
export function base64(bytes: Uint8Array) {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
