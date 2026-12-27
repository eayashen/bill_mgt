import calendar
import io
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from reportlab.lib import colors
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas

from app.services.pdf_service import (
    _decode_signature_image,
    _fit_text,
    extract_template_logo,
)

BLACK = colors.HexColor("#0F172A")
RED_700 = colors.HexColor("#B91C1C")
GREEN_700 = colors.HexColor("#047857")
FONT_REGULAR = "Times-Roman"
FONT_BOLD = "Times-Bold"

PAGE_W = 595.28
PAGE_H = 841.89
LEFT_X = 35.0
RIGHT_X = 560.28
CONTENT_W = RIGHT_X - LEFT_X  # 525.28 pt
MAX_ROWS_SINGLE_PAGE = 31

# Attendance table column X boundaries
COL_SL = (LEFT_X, 72.0)
COL_DATE = (72.0, 138.0)
COL_ARR = (138.0, 214.0)
COL_DEP = (214.0, 290.0)
COL_SIG = (290.0, 385.0)
COL_REM = (385.0, RIGHT_X)

FOOTER_SPLIT_X = 315.0
CHK_MID_X = 195.0
APP_MID_X = 445.0


def _fmt_dd_mm_yy(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%d-%m-%y")
    s = str(value).strip()
    if not s:
        return ""
    date_part = s[:10]
    for fmt in ("%Y-%m-%d", "%d-%m-%y", "%d-%m-%Y"):
        try:
            return datetime.strptime(date_part, fmt).strftime("%d-%m-%y")
        except ValueError:
            continue
    return s


def _draw_image_fit(
    c: canvas.Canvas,
    reader: Optional[ImageReader],
    box_x: float,
    box_y: float,
    box_w: float,
    box_h: float,
) -> None:
    if reader is None:
        return
    iw, ih = reader.getSize()
    ratio = min(box_w / max(iw, 1), box_h / max(ih, 1))
    w_draw = iw * ratio
    h_draw = ih * ratio
    dx = box_x + (box_w - w_draw) / 2.0
    dy = box_y + (box_h - h_draw) / 2.0
    c.drawImage(reader, dx, dy, width=w_draw, height=h_draw, mask="auto")


def _draw_timesheet_page(
    c: canvas.Canvas,
    doc: Dict[str, Any],
    entries: List[Dict[str, Any]],
    logo_reader: Optional[ImageReader],
    claimant_sig_reader: Optional[ImageReader],
    checked_sig_reader: Optional[ImageReader],
    approved_sig_reader: Optional[ImageReader],
) -> None:
    snap = doc.get("claimant_snapshot", {}) or {}
    month_num = int(doc.get("month", 1) or 1)
    month_label = doc.get("month_label") or (
        calendar.month_name[month_num] if 1 <= month_num <= 12 else ""
    )
    year_full = int(doc.get("year", 2026) or 2026)
    year_short = doc.get("year_short") or str(year_full)[-2:]

    c.setStrokeColor(BLACK)
    c.setFillColor(BLACK)
    c.setLineWidth(0.7)

    # 1. Top Header Box (y = 775..815, 40 pt)
    hdr_top = 815.0
    hdr_bot = 775.0
    hdr_split_x = 185.0
    c.rect(LEFT_X, hdr_bot, CONTENT_W, hdr_top - hdr_bot, stroke=1, fill=0)
    c.line(hdr_split_x, hdr_bot, hdr_split_x, hdr_top)

    if logo_reader is not None:
        _draw_image_fit(
            c,
            logo_reader,
            LEFT_X + 10.0,
            hdr_bot + 5.0,
            hdr_split_x - LEFT_X - 20.0,
            30.0,
        )

    title_center_x = (hdr_split_x + RIGHT_X) / 2.0
    c.setFont(FONT_BOLD, 9.5)
    c.drawCentredString(title_center_x, 798.5, "HR FORM 9B : DAILY WAGER ATTENDANCE SHEET")
    month_text = f"FOR THE MONTH OF   {month_label}   20{year_short}"
    c.drawCentredString(title_center_x, 783.5, month_text)

    # 2. Instructions Box (y = 747..769, 22 pt)
    inst_top = 769.0
    inst_bot = 747.0
    c.rect(LEFT_X, inst_bot, CONTENT_W, inst_top - inst_bot, stroke=1, fill=0)
    c.setFont(FONT_BOLD, 8.0)
    c.drawString(LEFT_X + 4.0, 759.5, "INSTRUCTIONS:")
    c.setFont(FONT_REGULAR, 8.0)
    c.drawString(LEFT_X + 16.0, 750.5, "1.  The form is to be filled by the Supervisor.")

    # 3. Employee Info Grid (y = 702..747, 3 rows x 15 pt)
    info_row_h = 15.0
    info_top = inst_bot
    info_bot = info_top - 3 * info_row_h  # 702.0
    info_split_x = 295.0
    c.rect(LEFT_X, info_bot, CONTENT_W, info_top - info_bot, stroke=1, fill=0)
    c.line(info_split_x, info_bot, info_split_x, info_top)
    c.line(LEFT_X, info_top - info_row_h, RIGHT_X, info_top - info_row_h)
    c.line(LEFT_X, info_top - 2 * info_row_h, RIGHT_X, info_top - 2 * info_row_h)

    budget_code = (doc.get("budget_code") or snap.get("budget_code") or "").strip()
    left_info_w = info_split_x - LEFT_X - 8.0
    right_info_w = RIGHT_X - info_split_x - 8.0

    info_rows = [
        (
            f"Employee No: {snap.get('employee_id', '')}",
            f"Employee Name : {snap.get('employee_name', '')}",
        ),
        (
            f"Designation: {snap.get('designation', '')}",
            f"Duty Station / Location: {doc.get('duty_station', '')}",
        ),
        (
            f"Center : {doc.get('center', 'HSPSD')}",
            f"Budget Code: {budget_code}",
        ),
    ]
    c.setFont(FONT_REGULAR, 8.0)
    for idx, (left_txt, right_txt) in enumerate(info_rows):
        y_txt = info_top - (idx + 1) * info_row_h + 4.3
        c.drawString(LEFT_X + 4.0, y_txt, _fit_text(left_txt, FONT_REGULAR, 8.0, left_info_w))
        c.drawString(
            info_split_x + 4.0, y_txt, _fit_text(right_txt, FONT_REGULAR, 8.0, right_info_w)
        )

    # 4. Attendance Table (31 rows fitted onto single A4 page)
    tbl_top = info_bot - 6.0  # 696.0
    tbl_hdr_h = 15.0
    data_row_h = 16.5
    data_top = tbl_top - tbl_hdr_h  # 681.0
    tbl_bot = data_top - MAX_ROWS_SINGLE_PAGE * data_row_h  # 169.5

    c.rect(LEFT_X, tbl_bot, CONTENT_W, tbl_top - tbl_bot, stroke=1, fill=0)
    c.line(LEFT_X, data_top, RIGHT_X, data_top)

    for col_x in (COL_DATE[0], COL_ARR[0], COL_DEP[0], COL_SIG[0], COL_REM[0]):
        c.line(col_x, data_top, col_x, tbl_top)

    headers = [
        (COL_SL, "Sl. No."),
        (COL_DATE, "Date"),
        (COL_ARR, "Arrival Time"),
        (COL_DEP, "Departure Time"),
        (COL_SIG, "Signature"),
        (COL_REM, "Remarks"),
    ]
    c.setFont(FONT_BOLD, 8.0)
    hdr_y = data_top + 4.5
    for (x0, x1), label in headers:
        c.drawCentredString((x0 + x1) / 2.0, hdr_y, label)

    # Dotted internal grid lines matching DW Time sheet.pdf
    c.saveState()
    c.setDash(1, 2)
    c.setLineWidth(0.45)
    for col_x in (COL_DATE[0], COL_ARR[0], COL_DEP[0], COL_SIG[0], COL_REM[0]):
        c.line(col_x, tbl_bot, col_x, data_top)
    for r in range(1, MAX_ROWS_SINGLE_PAGE):
        ry = data_top - r * data_row_h
        c.line(LEFT_X, ry, RIGHT_X, ry)
    c.restoreState()

    c.setFont(FONT_REGULAR, 7.8)
    c.setFillColor(BLACK)
    rem_max_w = COL_REM[1] - COL_REM[0] - 8.0
    for idx, entry in enumerate(entries[:MAX_ROWS_SINGLE_PAGE]):
        row_bot = data_top - (idx + 1) * data_row_h
        text_y = row_bot + 5.0

        sl_str = str(entry.get("sl_no", idx + 1))
        date_str = entry.get("display_date") or _fmt_dd_mm_yy(entry.get("date"))
        arr_str = str(entry.get("arrival_time", ""))
        dep_str = str(entry.get("departure_time", ""))
        remarks_str = str(entry.get("remarks", "")).strip()

        c.drawCentredString((COL_SL[0] + COL_SL[1]) / 2.0, text_y, sl_str)
        c.drawCentredString((COL_DATE[0] + COL_DATE[1]) / 2.0, text_y, date_str)
        c.drawCentredString((COL_ARR[0] + COL_ARR[1]) / 2.0, text_y, arr_str)
        c.drawCentredString((COL_DEP[0] + COL_DEP[1]) / 2.0, text_y, dep_str)
        if claimant_sig_reader is not None:
            _draw_image_fit(
                c,
                claimant_sig_reader,
                COL_SIG[0] + 6.0,
                row_bot + 1.75,
                COL_SIG[1] - COL_SIG[0] - 12.0,
                data_row_h - 3.5,
            )
        if remarks_str:
            c.drawString(COL_REM[0] + 4.0, text_y, _fit_text(remarks_str, FONT_REGULAR, 7.6, rem_max_w))

    # 5. Summary & Approval Footer (y = 53.5..169.5)
    sum_h = 16.0
    sum_bot = tbl_bot - sum_h  # 153.5
    c.rect(LEFT_X, sum_bot, CONTENT_W, sum_h, stroke=1, fill=0)
    c.line(FOOTER_SPLIT_X, sum_bot, FOOTER_SPLIT_X, tbl_bot)

    total_days = int(doc.get("total_working_days", len(entries)))
    transport_val = doc.get("transport", "No")
    c.setFont(FONT_BOLD, 8.0)
    c.drawString(LEFT_X + 4.0, sum_bot + 4.8, f"Total Working Days:  {total_days}")
    c.drawString(FOOTER_SPLIT_X + 4.0, sum_bot + 4.8, f"Transport (Yes/No):  {transport_val}")

    app_hdr_h = 16.0
    app_hdr_bot = sum_bot - app_hdr_h  # 137.5
    c.rect(LEFT_X, app_hdr_bot, CONTENT_W, app_hdr_h, stroke=1, fill=0)
    c.line(FOOTER_SPLIT_X, app_hdr_bot, FOOTER_SPLIT_X, sum_bot)
    c.setFont(FONT_BOLD, 8.5)
    c.drawCentredString((LEFT_X + FOOTER_SPLIT_X) / 2.0, app_hdr_bot + 4.8, "Checked by")
    c.drawCentredString((FOOTER_SPLIT_X + RIGHT_X) / 2.0, app_hdr_bot + 4.8, "Approved by P.I.")

    sig_row1_h = 52.0
    sig_row2_h = 32.0
    sig_mid_y = app_hdr_bot - sig_row1_h  # 85.5
    sig_bot = sig_mid_y - sig_row2_h  # 53.5
    c.rect(LEFT_X, sig_bot, CONTENT_W, sig_row1_h + sig_row2_h, stroke=1, fill=0)
    c.line(LEFT_X, sig_mid_y, RIGHT_X, sig_mid_y)
    for vx in (CHK_MID_X, FOOTER_SPLIT_X, APP_MID_X):
        c.line(vx, sig_bot, vx, app_hdr_bot)

    checked_rec = doc.get("checked_record") or {}
    approved_rec = doc.get("approved_record") or {}

    def _draw_reviewer_block(
        left_x: float,
        mid_x: float,
        right_x: float,
        rec: Dict[str, Any],
        sig_reader: Optional[ImageReader],
    ) -> None:
        name_val = (rec.get("employee_name") or "").strip()
        desig_val = (rec.get("designation") or "").strip()
        date_val = _fmt_dd_mm_yy(rec.get("acted_at"))

        c.setFont(FONT_BOLD, 8.0)
        c.drawString(left_x + 4.0, app_hdr_bot - 11.0, "Name:")
        c.drawString(mid_x + 4.0, app_hdr_bot - 11.0, "Signature")
        c.drawString(left_x + 4.0, sig_mid_y - 11.0, "Designation:")
        c.drawString(mid_x + 4.0, sig_mid_y - 11.0, "Date:")

        c.setFont(FONT_REGULAR, 7.9)
        if name_val:
            c.drawString(
                left_x + 4.0,
                app_hdr_bot - 24.0,
                _fit_text(name_val, FONT_REGULAR, 7.9, mid_x - left_x - 8.0),
            )
        if sig_reader is not None:
            _draw_image_fit(
                c,
                sig_reader,
                mid_x + 6.0,
                sig_mid_y + 4.0,
                right_x - mid_x - 12.0,
                sig_row1_h - 18.0,
            )
        if desig_val:
            c.drawString(
                left_x + 4.0,
                sig_mid_y - 23.0,
                _fit_text(desig_val, FONT_REGULAR, 7.9, mid_x - left_x - 8.0),
            )
        if date_val:
            c.drawString(
                mid_x + 28.0,
                sig_mid_y - 11.0,
                _fit_text(date_val, FONT_REGULAR, 7.9, right_x - mid_x - 32.0),
            )

    _draw_reviewer_block(LEFT_X, CHK_MID_X, FOOTER_SPLIT_X, checked_rec, checked_sig_reader)
    _draw_reviewer_block(FOOTER_SPLIT_X, APP_MID_X, RIGHT_X, approved_rec, approved_sig_reader)

    rejection = doc.get("rejection")
    app_remarks = (approved_rec.get("remarks") or "").strip()
    if rejection and doc.get("status") == "Rejected":
        c.setFont(FONT_BOLD, 7.4)
        c.setFillColor(RED_700)
        msg = f"Rejection Note ({rejection.get('rejected_by_role')} - {rejection.get('rejected_by_name')}): {rejection.get('comment')}"
        c.drawString(LEFT_X, sig_bot - 12.0, _fit_text(msg, FONT_BOLD, 7.4, CONTENT_W))
    elif app_remarks:
        c.setFont(FONT_BOLD, 7.4)
        c.setFillColor(GREEN_700)
        c.drawString(
            LEFT_X,
            sig_bot - 12.0,
            _fit_text(f"Approver Remarks: {app_remarks}", FONT_BOLD, 7.4, CONTENT_W),
        )


def generate_timesheet_pdf(doc: Dict[str, Any]) -> Tuple[bytes, int]:
    """Generate a single-page A4 HR FORM 9B DW Time Sheet PDF supporting up to 31 worked rows."""
    entries = list(doc.get("entries", []))[:MAX_ROWS_SINGLE_PAGE]

    logo_reader: Optional[ImageReader] = None
    logo = extract_template_logo()
    if logo is not None:
        logo_reader = ImageReader(io.BytesIO(logo[0]))

    snap = doc.get("claimant_snapshot", {}) or {}
    claimant_sig_reader = _decode_signature_image(snap.get("signature_data", ""))
    checked_sig_reader = _decode_signature_image(
        (doc.get("checked_record") or {}).get("signature_data", "")
    )
    approved_sig_reader = _decode_signature_image(
        (doc.get("approved_record") or {}).get("signature_data", "")
    )

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(PAGE_W, PAGE_H))
    c.setTitle(f"DW Time Sheet {doc.get('sheet_no', '')}")
    c.setAuthor(snap.get("employee_name", "icddr,b"))

    _draw_timesheet_page(
        c=c,
        doc=doc,
        entries=entries,
        logo_reader=logo_reader,
        claimant_sig_reader=claimant_sig_reader,
        checked_sig_reader=checked_sig_reader,
        approved_sig_reader=approved_sig_reader,
    )
    c.showPage()
    c.save()
    return buf.getvalue(), 1
