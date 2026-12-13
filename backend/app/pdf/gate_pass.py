from io import BytesIO
from pathlib import Path
from html import escape
from datetime import date
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

STYLE = ParagraphStyle(
    "body", fontName="Helvetica", fontSize=10, leading=12, splitLongWords=True
)
BOLD = ParagraphStyle("bold", parent=STYLE, fontName="Helvetica-Bold")


def paragraph(value, width, bold=False):
    p = Paragraph(
        escape(str(value or "")).replace("\n", "<br/>"), BOLD if bold else STYLE
    )
    p.wrap(width, 2000)
    return p


def render_pdf(snapshot, items):
    """Vector A4 portrait, with reference proportions and repeated page furniture."""
    output = BytesIO()
    c = canvas.Canvas(output, pagesize=A4, invariant=1)
    c.setTitle("Gate Pass " + snapshot["gp_number"])
    left, right, top, bottom = 28, 567, 797, 42
    widths = [40, 205, 65, 95, 134]
    xs = [left]
    for w in widths:
        xs.append(xs[-1] + w)
    company = snapshot["company"]
    name = Paragraph(
        escape(company["name"].upper()),
        ParagraphStyle("issuer", parent=BOLD, fontSize=13, leading=15, alignment=2),
    )
    _, nh = name.wrap(365, 2000)
    address = paragraph(
        "Factory: " + (company["address"] or "Address pending confirmation"),
        right - left - 14,
    )
    _, ah = address.wrap(right - left - 14, 2000)
    address_top = top - max(nh + 15, 40)
    info_top = address_top - ah - 25
    party = paragraph(snapshot["party_name"], right - left - 125)
    _, ph = party.wrap(right - left - 125, 2000)
    table_top = info_top - max(66, ph + 42)
    capacity = table_top - 23 - 112
    pages = []
    rows = []
    used = 0
    for index, item in enumerate(items, 1):
        values = [
            str(index),
            item["description"],
            item.get("quantity") if item.get("quantity") is not None else "",
            item["return_type"],
            item.get("remark", ""),
        ]
        cells = [paragraph(v, w - 10) for v, w in zip(values, widths)]
        # Split oversized individual cells; never clip long descriptions/remarks.
        while any(cells):
            chunks = []
            remaining = []
            for p, w in zip(cells, widths):
                if p is None:
                    chunks.append(None)
                    remaining.append(None)
                    continue
                _, h = p.wrap(w - 10, 2000)
                if h <= 420:
                    chunks.append(p)
                    remaining.append(None)
                else:
                    split = p.split(w - 10, 420)
                    chunks.append(split[0])
                    remaining.append(split[1])
            height = (
                max(
                    [
                        p.wrap(w - 10, 2000)[1] if p else 0
                        for p, w in zip(chunks, widths)
                    ]
                )
                + 12
            )
            if used + height > capacity and rows:
                pages.append(rows)
                rows = []
                used = 0
            rows.append((chunks, height))
            used += height
            cells = remaining
    if rows:
        pages.append(rows)
    company = snapshot["company"]
    for page_num, rows in enumerate(pages, 1):
        c.setStrokeColorRGB(0, 0, 0)
        c.setLineWidth(0.8)
        c.rect(left, bottom, right - left, top - bottom)
        c.setFont("Helvetica", 9)
        c.drawRightString(right, 812, "Customer Copy")
        c.setFont("Helvetica-Bold", 15)
        c.drawString(left + 7, top - 20, "Gate Pass")
        name.drawOn(c, right - 372, top - 8 - nh)
        if company.get("use_logo"):
            c.drawImage(
                str(Path(__file__).resolve().parents[1] / "assets/logo.png"),
                135, top - 35, width=44, height=32,
                mask="auto", preserveAspectRatio=True,
            )
        address.drawOn(c, left + 7, address_top - ah)
        c.setFont("Helvetica", 9)
        c.drawRightString(
            right - 7, info_top + 8, "Tel. No. " + (company["telephone"] or "—")
        )
        c.line(left, info_top, right, info_top)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left + 8, info_top - 20, "GP No.")
        c.drawString(right - 168, info_top - 20, "Date")
        c.setFont("Helvetica", 10)
        c.drawString(left + 65, info_top - 20, snapshot["gp_number"])
        c.drawRightString(
            right - 8,
            info_top - 20,
            date.fromisoformat(snapshot["date"]).strftime("%d-%b-%Y"),
        )
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left + 8, info_top - 44, "Company Name")
        party.drawOn(c, left + 118, info_top - 35 - ph)
        tabletop = table_top
        c.line(left, tabletop, right, tabletop)
        for x, w, title in zip(
            xs, widths, ["Sr. No.", "Item Name", "Quantity", "Ret./NonRet.", "Remark"]
        ):
            c.setFont("Helvetica-Bold", 10)
            c.drawString(x + 5, tabletop - 16, title)
        y = tabletop - 23
        c.line(left, y, right, y)
        for cells, height in rows:
            for x, w, p in zip(xs, widths, cells):
                if p:
                    p.drawOn(c, x + 5, y - 6 - p.wrap(w - 10, 2000)[1])
            y -= height
        c.line(left, 98, right, 98)
        c.setFont("Helvetica", 10)
        c.drawString(left + 8, 84, "Remark")
        c.line(left, 73, right, 73)
        c.setFont("Helvetica-Bold", 10)
        c.drawString(left + 8, 55, "Receiver's Signature")
        c.drawString(right - 255, 55, "For")
        footer = paragraph(company["name"].upper(), 225, True)
        footer.drawOn(c, right - 232, 48)
        c.setFont("Helvetica", 8)
        c.drawRightString(right, 28, f"Page {page_num} of {len(pages)}")
        if snapshot.get("demo"):
            c.drawString(left, 28, "DEMONSTRATION • Fictional records only")
        c.showPage()
    c.save()
    return output.getvalue()
