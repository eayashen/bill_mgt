import base64
import io
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import pdfplumber
from PIL import Image
from pypdf import PdfReader, PdfWriter
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph
from xml.sax.saxutils import escape

from app.config import settings
from app.services.number_to_words import amount_to_words

SLATE_900 = colors.HexColor("#0F172A")
SLATE_700 = colors.HexColor("#334155")
SLATE_500 = colors.HexColor("#64748B")
BLUE_700 = colors.HexColor("#1D4ED8")
RED_700 = colors.HexColor("#B91C1C")
GREEN_700 = colors.HexColor("#047857")

# Exact geometry measured from updated backend/templates/conveyance.pdf (595 x 842 pt)
PAGE_W = 595.0
PAGE_H = 842.0
MAX_ROWS_PER_PAGE = 22

# Exact (pdf_y_bottom, pdf_y_top) for the 22 data rows (Rows 2..23 in pdfplumber Table 0)
DATA_ROW_BOUNDS: List[Tuple[float, float]] = [
    (PAGE_H - 166.98, PAGE_H - 149.73),
    (PAGE_H - 184.46, PAGE_H - 166.98),
    (PAGE_H - 201.94, PAGE_H - 184.46),
    (PAGE_H - 219.42, PAGE_H - 201.94),
    (PAGE_H - 236.90, PAGE_H - 219.42),
    (PAGE_H - 254.38, PAGE_H - 236.90),
    (PAGE_H - 271.86, PAGE_H - 254.38),
    (PAGE_H - 289.34, PAGE_H - 271.86),
    (PAGE_H - 306.82, PAGE_H - 289.34),
    (PAGE_H - 324.30, PAGE_H - 306.82),
    (PAGE_H - 341.78, PAGE_H - 324.30),
    (PAGE_H - 359.26, PAGE_H - 341.78),
    (PAGE_H - 376.74, PAGE_H - 359.26),
    (PAGE_H - 394.22, PAGE_H - 376.74),
    (PAGE_H - 411.70, PAGE_H - 394.22),
    (PAGE_H - 429.18, PAGE_H - 411.70),
    (PAGE_H - 446.66, PAGE_H - 429.18),
    (PAGE_H - 464.14, PAGE_H - 446.66),
    (PAGE_H - 481.62, PAGE_H - 464.14),
    (PAGE_H - 499.10, PAGE_H - 481.62),
    (PAGE_H - 516.58, PAGE_H - 499.10),
    (PAGE_H - 533.91, PAGE_H - 516.58),
]

# Exact column X boundaries in updated conveyance.pdf
COLS = {
    "sl": (19.98, 42.55),
    "date": (42.55, 85.01),
    "from": (85.01, 181.47),
    "to": (181.47, 278.21),
    "purpose": (278.21, 436.31),
    "mode": (436.31, 509.83),
    "amount": (509.83, 574.74),
}

CONVEYANCE_LAYOUT_SPEC: Dict[str, Any] = {
    "template_name": "conveyance.pdf",
    "form_code": "icddr,b Local Conveyance",
    "page_size": "A4",
    "page_width_pt": PAGE_W,
    "page_height_pt": PAGE_H,
    "page_width_mm": 210.0,
    "page_height_mm": 297.0,
    "title": "Statement And Certification of Local Conveyance",
    "subtitle": "icddr,b Official Conveyance Bill Voucher",
    "rows_per_page": MAX_ROWS_PER_PAGE,
    "columns": [
        {"key": "sl", "label": "SL No", "width_pt": 22.6, "align": "center"},
        {"key": "date", "label": "Travel Date", "width_pt": 42.5, "align": "center"},
        {"key": "from_location", "label": "Destination: From", "width_pt": 96.5, "align": "left"},
        {"key": "to_location", "label": "Destination: To", "width_pt": 96.7, "align": "left"},
        {"key": "purpose", "label": "Purpose of Visit", "width_pt": 158.1, "align": "left"},
        {"key": "transport_mode", "label": "Transport Type", "width_pt": 73.5, "align": "center"},
        {"key": "amount", "label": "Amount", "width_pt": 64.9, "align": "right"},
    ],
    "claimant_fields": [
        "Employee Name",
        "Employee ID",
        "Designation",
        "Budget Code",
        "A/C No",
        "Bank Name & Branch",
    ],
    "signature_blocks": [
        {"key": "received", "label": "Received By"},
        {"key": "checked", "label": "Checked By"},
        {"key": "approved", "label": "Approved By"},
    ],
}


def ensure_conveyance_template() -> Path:
    """Return path to the official conveyance.pdf template."""
    path = settings.TEMPLATE_PDF_PATH
    if not path.exists():
        raise FileNotFoundError(
            f"Official conveyance.pdf template not found at {path}."
        )
    return path


def extract_template_logo() -> Optional[Tuple[bytes, str]]:
    """Extract the embedded header logo image from conveyance.pdf for UI preview fidelity."""
    path = ensure_conveyance_template()
    reader = PdfReader(str(path))
    if reader.pages and reader.pages[0].images:
        img = reader.pages[0].images[0]
        ext = img.name.lower().rsplit(".", 1)[-1] if "." in img.name else "png"
        media_type = "image/png" if ext == "png" else "image/jpeg"
        return img.data, media_type
    return None


def inspect_conveyance_template() -> Dict[str, Any]:
    """Inspect conveyance.pdf using pypdf and pdfplumber to verify structure and layout metadata."""
    path = ensure_conveyance_template()
    reader = PdfReader(str(path))
    first_page = reader.pages[0]
    width_pt = float(first_page.mediabox.width)
    height_pt = float(first_page.mediabox.height)

    extracted_headings: List[str] = []
    detected_tables = 0
    with pdfplumber.open(str(path)) as pdf:
        if pdf.pages:
            p0 = pdf.pages[0]
            text = p0.extract_text() or ""
            extracted_headings = [line.strip() for line in text.splitlines() if line.strip()][:12]
            detected_tables = len(p0.find_tables())

    return {
        "template_path": str(path),
        "file_size_bytes": path.stat().st_size,
        "page_count": len(reader.pages),
        "page_width_pt": round(width_pt, 2),
        "page_height_pt": round(height_pt, 2),
        "detected_tables": detected_tables,
        "extracted_headings": extracted_headings,
        "layout": CONVEYANCE_LAYOUT_SPEC,
    }


def _decode_signature_image(signature_data: str) -> Optional[ImageReader]:
    """Decode a base64 data URL image onto a crisp white/transparent-friendly RGB PNG for PDF overlay."""
    if not signature_data or "," not in signature_data:
        return None
    try:
        _, encoded = signature_data.split(",", 1)
        raw = base64.b64decode(encoded)
        img = Image.open(io.BytesIO(raw))
        if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
            bg = Image.new("RGBA", img.size, (255, 255, 255, 255))
            rgba = img.convert("RGBA")
            bg.paste(rgba, mask=rgba.split()[3])
            img = bg.convert("RGB")
        else:
            img = img.convert("RGB")
        out = io.BytesIO()
        img.save(out, format="PNG")
        out.seek(0)
        return ImageReader(out)
    except Exception:
        return None


def _fit_text(text: str, font_name: str, font_size: float, max_width: float) -> str:
    """Truncate text with ellipsis if wider than max_width so single-line labels never collide."""
    s = (text or "").strip()
    if not s:
        return ""
    if stringWidth(s, font_name, font_size) <= max_width:
        return s
    ell = "…"
    while len(s) > 1 and stringWidth(s + ell, font_name, font_size) > max_width:
        s = s[:-1]
    return s + ell


def _draw_wrapped_cell(
    c: canvas.Canvas,
    text: str,
    x0: float,
    x1: float,
    y_bot: float,
    y_top: float,
    font_size: float = 7.2,
    alignment: int = 0,
) -> None:
    """Render wrapped text inside a cell box vertically centered, clipping cleanly if excessively long."""
    clean = (text or "").strip()
    if not clean:
        return
    pad_x = 3.0
    avail_w = max(x1 - x0 - 2 * pad_x, 10.0)
    avail_h = max(y_top - y_bot - 1.5, 9.0)

    style = ParagraphStyle(
        "cell",
        fontName="Helvetica",
        fontSize=font_size,
        leading=font_size + 1.3,
        textColor=SLATE_900,
        alignment=alignment,
    )

    p = Paragraph(escape(clean), style)
    _, h = p.wrap(avail_w, avail_h)
    if h > avail_h:
        style.fontSize = 6.2
        style.leading = 7.2
        p = Paragraph(escape(_fit_text(clean, "Helvetica", 6.2, avail_w * 1.9)), style)
        _, h = p.wrap(avail_w, avail_h)
        if h > avail_h:
            single = _fit_text(clean, "Helvetica", 6.6, avail_w)
            c.setFont("Helvetica", 6.6)
            c.setFillColor(SLATE_900)
            c.drawString(x0 + pad_x, (y_bot + y_top) / 2.0 - 2.3, single)
            return

    draw_y = y_bot + (y_top - y_bot - h) / 2.0
    p.drawOn(c, x0 + pad_x, draw_y)


def _fmt_date_short(dt: Any) -> str:
    if not dt:
        return ""
    if isinstance(dt, datetime):
        return dt.strftime("%d-%m-%Y")
    s = str(dt).strip()[:10]
    if len(s) == 10 and s[4] == "-" and s[7] == "-":
        return f"{s[8:10]}-{s[5:7]}-{s[0:4]}"
    return s


def _render_overlay_page(
    bill_doc: Dict[str, Any],
    chunk_items: List[Dict[str, Any]],
    start_sl: int,
    page_num: int,
    total_pages: int,
    bf_amount: float = 0.0,
    page_total: float = 0.0,
) -> bytes:
    """Create a transparent PDF overlay page matching the exact coordinates of templates/conveyance.pdf."""
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(PAGE_W, PAGE_H))

    snap = bill_doc.get("claimant_snapshot", {}) or {}
    status_label = bill_doc.get("status", "Draft")
    bill_no = bill_doc.get("bill_no", "")
    sub_date = _fmt_date_short(bill_doc.get("submission_date", ""))
    travel_month = bill_doc.get("travel_month", "")

    # 2. Claimant Header Fields aligned exactly next to template labels
    c.setFillColor(SLATE_900)
    c.setFont("Helvetica-Bold", 8.2)
    c.drawString(104.0, 753.0, _fit_text(snap.get("employee_name", ""), "Helvetica-Bold", 8.2, 114.0))
    c.drawString(286.0, 753.0, _fit_text(snap.get("designation", ""), "Helvetica-Bold", 8.2, 148.0))
    c.drawString(480.5, 752.5, _fit_text(snap.get("account_no", ""), "Helvetica-Bold", 8.2, 95.0))

    budget_code = (
        bill_doc.get("budget_code")
        if "budget_code" in bill_doc and bill_doc.get("budget_code") is not None
        else snap.get("budget_code", "")
    )
    c.setFont("Helvetica", 8.2)
    c.drawString(90.0, 739.2, _fit_text(snap.get("employee_id", ""), "Helvetica", 8.2, 128.0))
    c.drawString(291.0, 739.2, _fit_text(str(budget_code), "Helvetica", 8.2, 143.0))

    bank_text = (snap.get("bank_name_branch", "") or "").strip()
    if bank_text:
        c.setFont("Helvetica", 7.5)

        max_width = 575 - 400.0  # Available space on the left

        fitted_text = _fit_text(
            bank_text,
            "Helvetica",
            7.5,
            max_width
        )

        c.drawRightString(575, 728.0, fitted_text)

    # 3. Itemized Rows (up to 22 rows on page; Page 2+ reserves row 0 for B/F)
    row_offset = 1 if page_num > 1 else 0
    if page_num > 1:
        bf_y_bot, bf_y_top = DATA_ROW_BOUNDS[0]
        bf_y_mid = (bf_y_bot + bf_y_top) / 2.0 - 2.4
        c.setFont("Helvetica-Bold", 7.2)
        c.setFillColor(SLATE_900)
        c.drawString(COLS["from"][0] + 3.0, bf_y_mid, "B/F")
        c.setFont("Helvetica-Bold", 7.8)
        c.drawRightString(COLS["amount"][1] - 4.0, bf_y_mid, f"{bf_amount:,.2f}")

    for idx, item in enumerate(chunk_items):
        row_idx = row_offset + idx
        if row_idx >= MAX_ROWS_PER_PAGE:
            break
        y_bot, y_top = DATA_ROW_BOUNDS[row_idx]
        y_mid = (y_bot + y_top) / 2.0 - 2.4

        # SL No
        c.setFont("Helvetica", 7.5)
        c.setFillColor(SLATE_700)
        c.drawCentredString((COLS["sl"][0] + COLS["sl"][1]) / 2.0, y_mid, str(start_sl + idx))

        # Travel Date (6.6pt fits DD-MM-YYYY cleanly inside 42.46pt column)
        c.setFont("Helvetica", 6.6)
        c.setFillColor(SLATE_900)
        c.drawCentredString(
            (COLS["date"][0] + COLS["date"][1]) / 2.0,
            y_mid,
            _fit_text(_fmt_date_short(item.get("date", "")), "Helvetica", 6.6, 39.5),
        )

        # From, To, Purpose (wrapped cleanly inside each cell)
        _draw_wrapped_cell(c, item.get("from_location", ""), COLS["from"][0], COLS["from"][1], y_bot, y_top, 7.2)
        _draw_wrapped_cell(c, item.get("to_location", ""), COLS["to"][0], COLS["to"][1], y_bot, y_top, 7.2)
        _draw_wrapped_cell(c, item.get("purpose", ""), COLS["purpose"][0], COLS["purpose"][1], y_bot, y_top, 7.2)

        # Transport Type
        mode_text = (item.get("transport_mode", "") or "").strip()
        if stringWidth(mode_text, "Helvetica", 7.3) <= 68.0:
            c.setFont("Helvetica", 7.3)
            c.setFillColor(SLATE_900)
            c.drawCentredString((COLS["mode"][0] + COLS["mode"][1]) / 2.0, y_mid, mode_text)
        else:
            _draw_wrapped_cell(c, mode_text, COLS["mode"][0], COLS["mode"][1], y_bot, y_top, 6.8, alignment=1)

        # Amount
        amt = float(item.get("amount", 0.0))
        c.setFont("Helvetica", 7.8)
        c.drawRightString(COLS["amount"][1] - 4.0, y_mid, f"{amt:,.2f}")

    # 4. Total Row (Row 24: top=533.91, bot=551.39 -> pdf_y_mid = 299.35)
    # Page 1 shows its items total; Page 2+ shows B/F + current page items cumulative total.
    total_y_mid = PAGE_H - 542.65 - 2.6
    page_words = amount_to_words(page_total, settings.CURRENCY_NAME, settings.CURRENCY_SUBUNIT)

    c.setFont("Helvetica-Bold", 8.2)
    c.setFillColor(SLATE_900)
    c.drawRightString(COLS["amount"][1] - 4.0, total_y_mid, f"{page_total:,.2f}")

    if page_words:
        c.setFont("Helvetica-BoldOblique", 7.4)
        c.setFillColor(SLATE_700)
        c.drawString(86.0, total_y_mid, _fit_text(f"In Words: {page_words}", "Helvetica-BoldOblique", 7.4, 418.0))

    # 5. Three Signature Blocks on Every Page (exact coordinates in updated conveyance.pdf Row 25)
    checked_rec = bill_doc.get("checked_record")
    approved_rec = bill_doc.get("approved_record")

    def _draw_sig_block(
        sig_x: float,
        sig_max_w: float,
        name_x: float,
        desig_x: float,
        date_x: float,
        col_right: float,
        name_id: str,
        employee_id: str,
        desig: str,
        date_str: str,
        sig_data: str,
    ) -> None:
        if sig_data:
            reader = _decode_signature_image(sig_data)
            if reader is not None:
                iw, ih = reader.getSize()
                ratio = min(sig_max_w / max(iw, 1), 20.0 / max(ih, 1))
                w_draw = iw * ratio
                h_draw = ih * ratio
                c.drawImage(reader, sig_x, 179.0, width=w_draw, height=h_draw, mask="auto")

        c.setFont("Helvetica", 7.2)
        c.setFillColor(SLATE_900)

        # Employee Name
        c.drawString(name_x, 170.5, _fit_text(name_id, "Helvetica", 7.2, col_right - name_x))

        # Employee ID - separate line
        if employee_id:
            c.setFont("Helvetica", 7.0)
            c.drawString(name_x, 161.8, _fit_text(f"({employee_id})", "Helvetica", 7.0, col_right - name_x))
            c.setFont("Helvetica", 7.2)

        c.drawString(desig_x, 153.5, _fit_text(desig, "Helvetica", 7.2, col_right - desig_x))
        c.drawString(date_x, 142.5, _fit_text(date_str, "Helvetica", 7.2, col_right - date_x))

    # Received By:-
    recv_name = snap.get("employee_name", "")
    recv_employee_id = snap.get("employee_id", "")
    _draw_sig_block(
        sig_x=73.0,
        sig_max_w=108.0,
        name_x=86.0,
        desig_x=81.5,
        date_x=53.0,
        col_right=184.0,
        name_id=recv_name,
        employee_id=recv_employee_id,
        desig=snap.get("designation", ""),
        date_str=sub_date,
        sig_data=snap.get("signature_data", ""),
    )

    # Checked By
    if checked_rec:
        chk_name = checked_rec.get("employee_name", "")
        chk_employee_id = checked_rec.get("employee_id", "")
        _draw_sig_block(
            sig_x=240.0,
            sig_max_w=104.0,
            name_x=253.5,
            desig_x=249.0,
            date_x=220.5,
            col_right=347.0,
            name_id=chk_name,
            employee_id=chk_employee_id,
            desig=checked_rec.get("designation", ""),
            date_str=_fmt_date_short(checked_rec.get("acted_at")),
            sig_data=checked_rec.get("signature_data", ""),
        )

    # Approved By
    if approved_rec:
        app_name = approved_rec.get("employee_name", "")
        app_employee_id = approved_rec.get("employee_id", "")
        _draw_sig_block(
            sig_x=403.0,
            sig_max_w=145.0,
            name_x=416.5,
            desig_x=412.0,
            date_x=383.5,
            col_right=568.0,
            name_id=app_name,
            employee_id=app_employee_id,
            desig=approved_rec.get("designation", ""),
            date_str=_fmt_date_short(approved_rec.get("acted_at")),
            sig_data=approved_rec.get("signature_data", ""),
        )

    # 6. Optional Rejection / Notes strip cleanly in bottom margin below Row 25 (y=139.58)
    rejection = bill_doc.get("rejection")
    notes = (bill_doc.get("notes") or "").strip()
    app_remarks = (bill_doc.get("approved_record") or {}).get("remarks", "")
    y_note = 124.0
    if rejection and status_label == "Rejected":
        c.setFont("Helvetica-Bold", 7.6)
        c.setFillColor(RED_700)
        msg = f"Rejection Note ({rejection.get('rejected_by_role')} - {rejection.get('rejected_by_name')}): {rejection.get('comment')}"
        c.drawString(20.0, y_note, _fit_text(msg, "Helvetica-Bold", 7.6, 554.0))
        y_note -= 11.5
    elif app_remarks:
        c.setFont("Helvetica-Bold", 7.6)
        c.setFillColor(GREEN_700)
        c.drawString(20.0, y_note, _fit_text(f"Approver Remarks: {app_remarks}", "Helvetica-Bold", 7.6, 554.0))
        y_note -= 11.5

    if notes:
        c.setFont("Helvetica", 7.2)
        c.setFillColor(SLATE_700)
        c.drawString(20.0, y_note, _fit_text(f"Claimant Notes: {notes}", "Helvetica", 7.2, 554.0))

    c.showPage()
    c.save()
    return buf.getvalue()


def generate_bill_pdf(bill_doc: Dict[str, Any]) -> Tuple[bytes, int]:
    """
    Overlay dynamic claimant fields, itemized rows, totals, notes, and signatures directly onto
    a fresh copy of templates/conveyance.pdf (supporting multi-page continuation if >22 rows).
    Page 2+ reserves row 0 for the Brought Forward (B/F) balance from the previous page.
    """
    template_path = ensure_conveyance_template()
    items = bill_doc.get("items", []) or []
    if not items:
        chunks: List[List[Dict[str, Any]]] = [[]]
    else:
        chunks = [items[:MAX_ROWS_PER_PAGE]]
        rest = items[MAX_ROWS_PER_PAGE:]
        per_cont_page = MAX_ROWS_PER_PAGE - 1
        for i in range(0, len(rest), per_cont_page):
            chunks.append(rest[i : i + per_cont_page])
    total_pages = len(chunks)

    writer = PdfWriter()
    start_sl = 1
    running_total = 0.0
    for page_idx, chunk in enumerate(chunks, start=1):
        bf_amount = running_total if page_idx > 1 else 0.0
        if chunk:
            page_items_total = round(sum(float(i.get("amount", 0.0)) for i in chunk), 2)
        elif total_pages == 1:
            page_items_total = float(bill_doc.get("total_amount", 0.0))
        else:
            page_items_total = 0.0
        page_total = round(bf_amount + page_items_total, 2)
        running_total = page_total

        base_reader = PdfReader(str(template_path))
        attached_page = writer.add_page(base_reader.pages[0])

        overlay_bytes = _render_overlay_page(
            bill_doc=bill_doc,
            chunk_items=chunk,
            start_sl=start_sl,
            page_num=page_idx,
            total_pages=total_pages,
            bf_amount=bf_amount,
            page_total=page_total,
        )
        overlay_reader = PdfReader(io.BytesIO(overlay_bytes))
        attached_page.merge_page(overlay_reader.pages[0])
        start_sl += len(chunk)

    out = io.BytesIO()
    writer.write(out)
    return out.getvalue(), total_pages
