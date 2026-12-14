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
  original_weight?: string | number | null;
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
// Same A4 coordinates, column widths, fonts and signature/footer positions as ReportLab.
export const WEIGHT_LAYOUT = "Gate pass with item weights in kg";
const left = 28,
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
  const showWeight = items.some((item) => item.original_weight != null);
  const widths = showWeight ? [40, 140, 65, 80, 84, 130] : [40, 205, 65, 95, 134];
  if (showWeight) doc.setSubject(WEIGHT_LAYOUT);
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
  const nameLines = wrap(s.company.name.toUpperCase(), bold, 17, 365),
    nh = nameLines.length * 20;
  const addressLines = wrap(
      "Factory: " + (s.company.address || "Address pending confirmation"),
      regular,
      10,
      525,
    ),
    ah = addressLines.length * 12;
  const addressTop = top - Math.max(nh + 15, 40),
    infoTop = addressTop - ah - 25;
  const partyLines = wrap(s.party_name, regular, 10, 414),
    tableTop = infoTop - Math.max(66, partyLines.length * 12 + 42),
    bodyTop = tableTop - 23,
    capacity = bodyTop - 112;
  type Row = { cells: string[][]; height: number };
  const pages: Row[][] = [];
  let rows: Row[] = [],
    used = 0;
  items.forEach((item, n) => {
    const values = [
      String(n + 1),
      item.description,
      item.quantity === null ? "" : String(item.quantity),
      ...(showWeight ? [item.original_weight == null ? "" : `${item.original_weight} kg`] : []),
      item.return_type,
      item.remark,
    ];
    let cells = values.map((v, i) => wrap(v, regular, 10, widths[i] - 10));
    while (cells.some((x) => x.length)) {
      const chunks = cells.map((x) =>
        x.slice(0, Math.floor(Math.min(420, capacity - 12) / 12)),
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
  if (rows.length) pages.push(rows);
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
    rightText(p, "Customer Copy", right, 812, 9);
    text(p, "Gate Pass", left + 7, top - 20, 15, bold);
    nameLines.forEach((line, i) =>
      rightText(p, line, right - 7, top - 8 - 17 - i * 20, 17, bold),
    );
    if (logo) p.drawImage(logo, { x: 135, y: top - 35, width: 44, height: 32 });
    addressLines.forEach((line, i) =>
      text(p, line, left + 7, addressTop - 10 - i * 12),
    );
    rightText(
      p,
      "Tel. No. " + (s.company.telephone || "—"),
      right - 7,
      infoTop + 8,
      9,
    );
    line(infoTop);
    text(p, "GP No.", left + 8, infoTop - 20, 10, bold);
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
    text(p, "Company Name", left + 8, infoTop - 44, 10, bold);
    partyLines.forEach((line, i) =>
      text(p, line, left + 118, infoTop - 45 - i * 12),
    );
    line(tableTop);
    line(bodyTop);
    let x = left;
    ["Sr. No.", "Item Name", "Quantity", ...(showWeight ? ["Weight (kg)"] : []), "Ret./NonRet.", "Remark"].forEach(
      (label, i) => {
        text(p, label, x + 5, tableTop - 16, 10, bold);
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
    });
    line(98);
    text(p, "Remark", left + 8, 84);
    line(73);
    text(p, "Receiver's Signature", left + 8, 55, 10, bold);
    text(p, "For", right - 255, 55, 10, bold);
    const footer = wrap(s.company.name.toUpperCase(), bold, 10, 225);
    footer.forEach((line, i) =>
      text(p, line, right - 232, 48 + (footer.length - 1 - i) * 12, 10, bold),
    );
    rightText(p, `Page ${index + 1} of ${pages.length}`, right, 28, 8);
    if (s.demo) text(p, "DEMONSTRATION • Fictional records only", left, 28, 8);
  });
  return doc.save();
}

