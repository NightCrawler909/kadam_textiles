from io import BytesIO
from pathlib import Path
from html import escape
from datetime import date
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph

STYLE = ParagraphStyle(
    "body", fontName="Helvetica", fontSize=12, leading=15, splitLongWords=True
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
    widths = [48, 196, 70, 85, 140]
    xs = [left]
    for w in widths:
        xs.append(xs[-1] + w)
    company = snapshot["company"]
    name = Paragraph(
        escape(company["name"].upper()),
        ParagraphStyle("issuer", parent=BOLD, fontSize=16, leading=20, alignment=2),
    )
    _, nh = name.wrap(400, 2000)
    address = paragraph(
        "Factory: " + (company["address"] or "Address pending confirmation"),
        right - left - 24,
    )
    _, ah = address.wrap(right - left - 24, 2000)
    address_top = top - max(58 + nh, 96 if company.get("use_logo") else 0) - 8
    phone = paragraph("Tel. No. " + company["telephone"], 515) if company.get("telephone") else None
    phone_height = phone.wrap(515, 2000)[1] if phone else 0
    info_top = address_top - ah - phone_height - 12
    party = paragraph(snapshot["party_name"], right - left - 125)
    _, ph = party.wrap(right - left - 125, 2000)
    receiver = paragraph(snapshot.get("receiver_name") or "—", right - left - 125)
    _, rh = receiver.wrap(right - left - 125, 2000)
    receiver_y = info_top - 44 - ph - 8
    table_top = receiver_y - rh - 8
    issuer = Paragraph(
        escape("For " + company["name"].upper()),
        ParagraphStyle("signature", parent=BOLD, alignment=2),
    )
    _, issuer_height = issuer.wrap(246, 2000)
    signature_top = max(83, 60 + issuer_height)
    remark_top = signature_top + 28
    capacity = table_top - 26 - remark_top - 8
    chunk_height = max(12, min(420, capacity - 12))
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
                if h <= chunk_height:
                    chunks.append(p)
                    remaining.append(None)
                else:
                    split = p.split(w - 10, chunk_height)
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
            if any(cells[1:]):
                cells[0] = paragraph(str(index), widths[0] - 10)
    if rows or not pages:
        pages.append(rows)
    for page_num, rows in enumerate(pages, 1):
        c.setStrokeColorRGB(0, 0, 0)
        c.setLineWidth(0.8)
        c.rect(left, bottom, right - left, top - bottom)
        c.setFont("Helvetica-Bold", 12)
        c.drawRightString(right - 12, top - 18, "Customer Copy")
        c.setFont("Helvetica-Bold", 26)
        c.drawRightString(right - 12, top - 44, "Gate Pass")
        name.drawOn(c, right - 412, top - 51 - nh)
        if company.get("use_logo"):
            c.drawImage(
                str(Path(__file__).resolve().parents[1] / "assets/logo.png"),
                left + 12, top - 93, width=86, height=86,
                mask="auto", preserveAspectRatio=True,
            )
        address.drawOn(c, left + 12, address_top - ah)
        if phone:
            phone.drawOn(c, left + 12, address_top - ah - phone_height)
        c.line(left, info_top, right, info_top)
        c.setFont("Helvetica-Bold", 12)
        c.drawString(left + 12, info_top - 20, "GP No.")
        c.drawString(right - 168, info_top - 20, "Date")
        c.setFont("Helvetica", 12)
        c.drawString(left + 65, info_top - 20, snapshot["gp_number"])
        c.drawRightString(
            right - 8,
            info_top - 20,
            date.fromisoformat(snapshot["date"]).strftime("%d-%b-%Y"),
        )
        c.setFont("Helvetica-Bold", 12)
        c.drawString(left + 12, info_top - 44, "Company Name")
        party.drawOn(c, left + 118, info_top - 35 - ph)
        c.drawString(left + 12, receiver_y, "Receiver Name")
        receiver.drawOn(c, left + 118, receiver_y + 11 - rh)
        tabletop = table_top
        c.setFillColorRGB(0.94, 0.95, 0.96)
        c.rect(left + 0.4, tabletop - 26, right - left - 0.8, 26, stroke=0, fill=1)
        c.setFillColorRGB(0, 0, 0)
        c.line(left, tabletop, right, tabletop)
        for x, w, title in zip(
            xs, widths, ["Sr. No.", "Item Name", "Quantity", "Ret./NonRet.", "Remark"]
        ):
            c.setFont("Helvetica-Bold", 12)
            c.drawString(x + 5, tabletop - 17, title)
        y = tabletop - 26
        c.line(left, y, right, y)
        for cells, height in rows:
            for x, w, p in zip(xs, widths, cells):
                if p:
                    p.drawOn(c, x + 5, y - 6 - p.wrap(w - 10, 2000)[1])
            y -= height
            c.setStrokeColorRGB(0.84, 0.86, 0.88)
            c.setLineWidth(0.4)
            c.line(left + 5, y, right - 5, y)
        c.setStrokeColorRGB(0, 0, 0)
        c.setLineWidth(0.8)
        c.line(left, remark_top, right, remark_top)
        c.setFont("Helvetica-Bold", 12)
        c.drawString(left + 12, remark_top - 17, "Remark")
        c.line(left, signature_top, right, signature_top)
        c.drawString(left + 12, 54, "Receiver's Signature")
        issuer.drawOn(c, right - 258, 52)
        c.setFont("Helvetica", 8)
        c.drawRightString(right, 28, f"Page {page_num} of {len(pages)}")
        if snapshot.get("demo"):
            c.drawString(left, 28, "DEMONSTRATION • Fictional records only")
        c.showPage()
    c.save()
    return output.getvalue()
