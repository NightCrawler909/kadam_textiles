import { PDFDocument, StandardFonts, PDFFont, PDFPage, rgb } from "pdf-lib";
export const logoBase64 =
  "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";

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
// Same A4 coordinates, column widths, fonts and signature/footer positions as ReportLab.
const widths = [40, 205, 65, 95, 134],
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
    ["Sr. No.", "Item Name", "Quantity", "Ret./NonRet.", "Remark"].forEach(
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
