import {
  PDFDocument,
  StandardFonts,
  PDFFont,
  PDFPage,
  rgb,
} from "npm:pdf-lib@1.17.1";
import { logoBase64 } from "./logo.ts";
type Item = {
  description: string;
  quantity: string | number | null;
  return_type: string;
  remark: string;
};
type Snapshot = {
  gp_number: string;
  date: string;
  party_name: string;
  company: {
    name: string;
    address: string;
    telephone: string;
    use_logo: boolean;
  };
  demo?: boolean;
};
// Keep the A4 layout aligned with the legacy ReportLab renderer.
const widths = [48, 196, 70, 85, 140],
  left = 28,
  right = 567,
  top = 797,
  bottom = 42;
function supported(text: string) {
  return text
    .replace(/\u202f/g, " ")
    .replace(
      /[^\u0020-\u007e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\n]/g,
      "?",
    );
}
export function wrap(
  text: string,
  font: PDFFont,
  size: number,
  width: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of supported(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      let parts = [word];
      if (font.widthOfTextAtSize(word, size) > width) {
        parts = [];
        let part = "";
        for (const char of word) {
          if (font.widthOfTextAtSize(part + char, size) > width) {
            parts.push(part);
            part = "";
          }
          part += char;
        }
        if (part) parts.push(part);
      }
      for (const part of parts) {
        const next = line ? line + " " + part : part;
        if (line && font.widthOfTextAtSize(next, size) > width) {
          lines.push(line);
          line = part;
        } else line = next;
      }
    }
    lines.push(line);
  }
  return lines;
}
export async function renderGatePass(
  s: Snapshot,
  items: Item[],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle("Gate Pass " + s.gp_number);
  doc.setCreationDate(new Date(s.date + "T00:00:00Z"));
  doc.setModificationDate(new Date(s.date + "T00:00:00Z"));
  const regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = s.company.use_logo
    ? await doc.embedPng(
        Uint8Array.from(atob(logoBase64), (c) => c.charCodeAt(0)),
      )
    : null;
  const nameLines = wrap(s.company.name.toUpperCase(), bold, 14, 400);
  const addressLines = wrap(
      "Factory: " + (s.company.address || "Address pending confirmation"),
      regular,
      10,
      525,
    ),
    ah = addressLines.length * 12;
  const addressTop = top - Math.max(58 + nameLines.length * 17, logo ? 96 : 0) - 8;
  const phoneLines = s.company.telephone
    ? wrap("Tel. No. " + s.company.telephone, regular, 10, 515)
    : [];
  const infoTop = addressTop - ah - phoneLines.length * 12 - 12;
  const partyLines = wrap(s.party_name, regular, 10, 414),
    tableTop = infoTop - Math.max(66, partyLines.length * 12 + 42),
    bodyTop = tableTop - 26,
    issuerLines = wrap("For " + s.company.name.toUpperCase(), bold, 10, 246),
    signatureTop = Math.max(83, 60 + issuerLines.length * 12),
    remarkTop = signatureTop + 28,
    capacity = bodyTop - remarkTop - 8;
  type Row = { cells: string[][]; height: number };
  const pages: Row[][] = [];
  let rows: Row[] = [],
    used = 0;
  const linesPerChunk = Math.max(1, Math.floor(Math.min(420, capacity - 12) / 12));
  items.forEach((item, n) => {
    const values = [
      String(n + 1),
      item.description,
      item.quantity === null ? "" : String(item.quantity),
      item.return_type,
      item.remark,
    ];
    let cells = values.map((v, i) => wrap(v, regular, 10, widths[i] - 10));
    while (cells.some((x) => x.length)) {
      const chunks = cells.map((x) =>
        x.slice(0, linesPerChunk),
      );
      const height = Math.max(...chunks.map((x) => x.length)) * 12 + 12;
      if (used + height > capacity && rows.length) {
        pages.push(rows);
        rows = [];
        used = 0;
      }
      rows.push({ cells: chunks, height });
      used += height;
      cells = cells.map((x, i) => x.slice(chunks[i].length));
    }
  });
  if (rows.length || !pages.length) pages.push(rows);
  const text = (
    p: PDFPage,
    value: string,
    x: number,
    y: number,
    size = 10,
    font = regular,
  ) => p.drawText(supported(value), { x, y, size, font, color: rgb(0, 0, 0) });
  const rightText = (
    p: PDFPage,
    value: string,
    x: number,
    y: number,
    size = 10,
    font = regular,
  ) =>
    text(
      p,
      value,
      x - font.widthOfTextAtSize(supported(value), size),
      y,
      size,
      font,
    );
  pages.forEach((pageRows, index) => {
    const p = doc.addPage([595.2756, 841.8898]);
    p.drawRectangle({
      x: left,
      y: bottom,
      width: right - left,
      height: top - bottom,
      borderWidth: 0.8,
      borderColor: rgb(0, 0, 0),
    });
    const line = (y: number) =>
      p.drawLine({
        start: { x: left, y },
        end: { x: right, y },
        thickness: 0.8,
        color: rgb(0, 0, 0),
      });
    rightText(p, "Customer Copy", right - 12, top - 18, 10, bold);
    rightText(p, "Gate Pass", right - 12, top - 44, 24, bold);
    nameLines.forEach((line, i) =>
      rightText(p, line, right - 12, top - 64 - i * 17, 14, bold),
    );
    if (logo) {
      const size = logo.scaleToFit(86, 86);
      p.drawImage(logo, { x: left + 12, y: top - 7 - size.height, ...size });
    }
    addressLines.forEach((line, i) =>
      text(p, line, left + 12, addressTop - 10 - i * 12),
    );
    phoneLines.forEach((line, i) =>
      text(p, line, left + 12, addressTop - ah - 10 - i * 12),
    );
    line(infoTop);
    text(p, "GP No.", left + 12, infoTop - 20, 10, bold);
    text(p, s.gp_number, left + 65, infoTop - 20);
    text(p, "Date", right - 168, infoTop - 20, 10, bold);
    const date = new Date(s.date + "T12:00:00Z");
    const dateText =
      String(date.getUTCDate()).padStart(2, "0") +
      "-" +
      [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ][date.getUTCMonth()] +
      "-" +
      date.getUTCFullYear();
    rightText(p, dateText, right - 8, infoTop - 20);
    text(p, "Company Name", left + 12, infoTop - 44, 10, bold);
    partyLines.forEach((line, i) =>
      text(p, line, left + 118, infoTop - 45 - i * 12),
    );
    p.drawRectangle({
      x: left + 0.4,
      y: bodyTop,
      width: right - left - 0.8,
      height: tableTop - bodyTop,
      color: rgb(0.94, 0.95, 0.96),
    });
    line(tableTop);
    line(bodyTop);
    let x = left;
    ["Sr. No.", "Item Name", "Quantity", "Ret./NonRet.", "Remark"].forEach(
      (label, i) => {
        text(p, label, x + 5, tableTop - 17, 10, bold);
        x += widths[i];
      },
    );
    let y = bodyTop;
    pageRows.forEach((row) => {
      let x = left;
      row.cells.forEach((cell, i) => {
        cell.forEach((line, n) => text(p, line, x + 5, y - 16 - n * 12));
        x += widths[i];
      });
      y -= row.height;
      p.drawLine({
        start: { x: left + 5, y },
        end: { x: right - 5, y },
        thickness: 0.4,
        color: rgb(0.84, 0.86, 0.88),
      });
    });
    line(remarkTop);
    text(p, "Remark", left + 12, remarkTop - 17, 10, bold);
    line(signatureTop);
    text(p, "Receiver's Signature", left + 12, 54, 10, bold);
    issuerLines.forEach((line, i) =>
      rightText(p, line, right - 12, 54 + (issuerLines.length - 1 - i) * 12, 10, bold),
    );
    rightText(p, `Page ${index + 1} of ${pages.length}`, right, 28, 8);
    if (s.demo) text(p, "DEMONSTRATION • Fictional records only", left, 28, 8);
  });
  return doc.save();
}
