import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import { wrap } from "./pdf.ts";
import { logoBase64 } from "./logo.ts";
import type { adminClient } from "./auth.ts";
type Row = Record<string, any>;
export async function receiptPdf(doc: Row) {
  const r = doc.inward,
    s = doc.snapshot,
    transaction = doc.history.find((h: Row) => h.id === r.id);
  if (!transaction?.items?.length) throw Error("Receipt items missing");
  const pdf = await PDFDocument.create(),
    regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(
    Uint8Array.from(atob(logoBase64), (c) => c.charCodeAt(0)),
  );
  pdf.setTitle("Material Inward IN-" + r.id);
  const ink = rgb(0.14, 0.16, 0.21),
    accent = rgb(0.62, 0.12, 0.18);
  let page = pdf.addPage([595, 842]),
    y = 0;
  function start() {
    const logoSize = logo.scaleToFit(56, 56);
    page.drawImage(logo, { x: 36, y: 762, ...logoSize });
    page.drawText("KADAM GROUP OF TEXTILES", {
      x: 107,
      y: 793,
      font: bold,
      size: 15,
      color: ink,
    });
    page.drawText(s.outward_type === "weft" ? "WEFT INWARD RECEIPT" : "MATERIAL INWARD RECEIPT", {
      x: 107,
      y: 773,
      font: bold,
      size: 11,
      color: accent,
    });
    page.drawText("IN-" + r.id, {
      x: 460,
      y: 788,
      font: bold,
      size: 13,
      color: accent,
    });
    page.drawLine({
      start: { x: 36, y: 757 },
      end: { x: 559, y: 757 },
      color: accent,
      thickness: 1.5,
    });
    y = 736;
  }
  function space(h: number) {
    if (y - h < 62) {
      page = pdf.addPage([595, 842]);
      start();
    }
  }
  function line(value: string, strong = false) {
    const font = strong ? bold : regular;
    for (const text of wrap(value, font, 10, 519)) {
      space(15);
      page.drawText(text, {
        x: 38,
        y,
        font,
        size: 10,
        color: strong ? accent : ink,
      });
      y -= 15;
    }
  }
  start();
  line(
    "Gate pass " +
      s.gp_number +
      "     |     Outward " +
      s.date +
      "     |     Inward " +
      r.inward_date,
    true,
  );
  line("Party: " + s.party_name);
  line("Received from: " + r.received_from);
  line(
    "Receiver: " + r.receiver_name + "     |     Mobile: " + r.receiver_mobile,
  );
  line(
    "Vehicle: " +
      (r.vehicle_number || "-") +
      "     |     Recorded by: " +
      doc.employee,
  );
  line("Status after receipt: " + doc.settlement_status, true);
  if (r.remarks) line("Remarks: " + r.remarks);
  for (const i of transaction.items) {
    const b = doc.balances.find((v: Row) => v.id === i.gate_pass_item_id);
    space(118);
    y -= 10;
    line(b.serial_number + ". " + b.description, true);
    if (i.marked_received)
      line("Physically received - no recorded measurements");
    else {
      const table = (cells: string[], heading = false) => {
        space(18);
        if (heading)
          page.drawRectangle({
            x: 36,
            y: y - 4,
            width: 523,
            height: 17,
            color: rgb(0.94, 0.94, 0.95),
          });
        cells.forEach((v, k) =>
          page.drawText(v, {
            x: [41, 119, 219, 337, 450][k],
            y,
            font: heading ? bold : regular,
            size: 9,
            color: ink,
          }),
        );
        y -= 18;
      };
      table(
        ["Measure", "Original", "This receipt", "Total received", "Remaining"],
        true,
      );
      for (const d of ["nos", "meter", "weight"])
        if (b["original_" + d] != null)
          table([
            d === "nos" ? "Nos." : d === "meter" ? "Meter" : "Weight",
            b["original_" + d],
            String(i["received_" + d]),
            b["received_" + d],
            b["remaining_" + d],
          ]);
    }
    if (i.remarks) line("Item remarks: " + i.remarks);
  }
  space(77);
  y -= 49;
  line(
    "Receiver signature ____________________                     Authorized signature ____________________",
  );
  pdf
    .getPages()
    .forEach((p, n) =>
      p.drawText(
        "IN-" +
          r.id +
          "     /     GP " +
          s.gp_number +
          "                                                     Page " +
          (n + 1) +
          " of " +
          pdf.getPageCount(),
        { x: 38, y: 31, font: regular, size: 9, color: ink },
      ),
    );
  return pdf.save();
}
export async function ensureReceipt(
  admin: ReturnType<typeof adminClient>,
  id: number,
) {
  if (!Number.isSafeInteger(id) || id < 1) throw Error("Invalid receipt");
  const { data, error } = await admin
    .from("inward_transactions")
    .select("result_snapshot")
    .eq("id", id)
    .single();
  if (error || !data?.result_snapshot) throw Error("Receipt not found");
  const bucket = admin.storage.from("gate-passes"),
    path = "inward/" + id + ".pdf";
  const existing = await bucket.download(path);
  if (existing.data) return new Uint8Array(await existing.data.arrayBuffer());
  const bytes = await receiptPdf(data.result_snapshot);
  const write = await bucket.upload(path, bytes, {
    contentType: "application/pdf",
    upsert: false,
  });
  if (!write.error) return bytes;
  const concurrent = await bucket.download(path);
  if (!concurrent.data) throw Error("Receipt storage unavailable");
  return new Uint8Array(await concurrent.data.arrayBuffer());
}

