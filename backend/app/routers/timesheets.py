import calendar
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Literal, Optional
import uuid
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError

from app.database import get_database
from app.models.timesheet import (
    PaginatedTimeSheetsResponse,
    TimeSheetApproveRequest,
    TimeSheetBudgetCodeUpdateRequest,
    TimeSheetCheckConfirmRequest,
    TimeSheetCreate,
    TimeSheetDatesUpdateRequest,
    TimeSheetRejectRequest,
    TimeSheetResponse,
    TimeSheetUpdate,
)
from app.routers.bills import _resolve_budget_code, _snapshot_from_user
from app.services.auth_service import assert_user_has_mode, get_current_user
from app.services.timesheet_pdf import generate_timesheet_pdf

router = APIRouter(prefix="/api/timesheets", tags=["DW Time Sheets"])

_TIMESHEET_LIST_PROJECTION: Dict[str, int] = {
    "claimant_snapshot.signature_data": 0,
    "checked_record.signature_data": 0,
    "approved_record.signature_data": 0,
    "history": 0,
}


def _assert_dw_staff(user_doc: Dict[str, Any]) -> None:
    if not user_doc.get("is_dw_staff") and not user_doc.get("is_super_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: DW Time Sheet requires an authorized DW Staff account.",
        )


def _format_display_date(iso_date: str) -> str:
    cleaned = iso_date.strip()[:10]
    for fmt in ("%Y-%m-%d", "%d-%m-%y", "%d-%m-%Y"):
        try:
            return datetime.strptime(cleaned, fmt).strftime("%d-%m-%y")
        except ValueError:
            continue
    return cleaned


def _normalize_entries(entries: List[Any]) -> List[Dict[str, Any]]:
    seen_dates = set()
    cleaned_list: List[Dict[str, Any]] = []
    for entry in entries:
        d = entry.model_dump() if hasattr(entry, "model_dump") else dict(entry)
        iso_date = str(d.get("date", "")).strip()[:10]
        if not iso_date or iso_date in seen_dates:
            continue
        seen_dates.add(iso_date)
        cleaned_list.append(
            {
                "id": d.get("id") or f"ts-{uuid.uuid4().hex[:8]}",
                "date": iso_date,
                "display_date": _format_display_date(iso_date),
                "arrival_time": str(d.get("arrival_time", "")).strip(),
                "departure_time": str(d.get("departure_time", "")).strip(),
                "remarks": str(d.get("remarks", "")).strip(),
            }
        )
    cleaned_list.sort(key=lambda item: item["date"])
    for idx, item in enumerate(cleaned_list, start=1):
        item["sl_no"] = idx
    return cleaned_list


def _parse_selected_date(date_str: Optional[str]) -> Optional[datetime]:
    cleaned = (date_str or "").strip()
    if not cleaned:
        return None
    date_part = cleaned[:10]
    try:
        return datetime.strptime(date_part, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid date format. Expected YYYY-MM-DD.",
        ) from exc


def _date_iso_from_value(value: Any) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d")
    s = str(value).strip()
    return s[:10] if len(s) >= 10 else None


def _serialize_timesheet(doc: Dict[str, Any]) -> Dict[str, Any]:
    snap = dict(doc.get("claimant_snapshot", {}) or {})
    budget_code = _resolve_budget_code(doc)
    snap["budget_code"] = budget_code
    month_num = int(doc.get("month", 1) or 1)
    year_num = int(doc.get("year", 2026) or 2026)
    month_label = doc.get("month_label") or (calendar.month_name[month_num] if 1 <= month_num <= 12 else "")
    year_short = doc.get("year_short") or str(year_num)[-2:]
    period_label = doc.get("period_label") or f"{month_label[:3]} {year_num}"
    entries = doc.get("entries", [])
    checked_rec = doc.get("checked_record")
    approved_rec = doc.get("approved_record")
    checked_date = doc.get("planned_checked_date") or _date_iso_from_value(
        (checked_rec or {}).get("acted_at")
    )
    approved_date = doc.get("planned_approved_date") or _date_iso_from_value(
        (approved_rec or {}).get("acted_at")
    )
    return {
        "id": str(doc["_id"]),
        "sheet_no": doc["sheet_no"],
        "month": month_num,
        "year": year_num,
        "month_label": month_label,
        "year_short": year_short,
        "period_label": period_label,
        "duty_station": doc.get("duty_station", ""),
        "center": doc.get("center", "HSPSD"),
        "budget_code": budget_code,
        "transport": doc.get("transport", "No"),
        "total_working_days": int(doc.get("total_working_days", len(entries))),
        "claimant_id": doc["claimant_id"],
        "claimant_snapshot": snap,
        "entries": entries,
        "notes": doc.get("notes", ""),
        "status": doc["status"],
        "rejection": doc.get("rejection"),
        "checked_record": checked_rec,
        "approved_record": approved_rec,
        "checked_date": checked_date,
        "approved_date": approved_date,
        "history": doc.get("history", []),
        "pdf_metadata": doc.get("pdf_metadata", {}),
        "created_at": doc["created_at"],
        "updated_at": doc["updated_at"],
        "submitted_at": doc.get("submitted_at"),
    }


async def _generate_next_sheet_no(db: AsyncIOMotorDatabase) -> str:
    prefix = f"DW-{datetime.now(timezone.utc).strftime('%Y%m')}-"
    count = await db.timesheets.count_documents({"sheet_no": {"$regex": f"^{prefix}"}})
    seq = count + 1
    while True:
        candidate = f"{prefix}{seq:02d}"
        exists = await db.timesheets.find_one({"sheet_no": candidate}, {"_id": 1})
        if not exists:
            return candidate
        seq += 1


async def _get_timesheet_or_404(db: AsyncIOMotorDatabase, sheet_id: str) -> Dict[str, Any]:
    if not ObjectId.is_valid(sheet_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid DW Time Sheet ID.")
    doc = await db.timesheets.find_one({"_id": ObjectId(sheet_id)})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="DW Time Sheet not found.")
    return doc


def _can_view_timesheet(user_doc: Dict[str, Any], ts_doc: Dict[str, Any]) -> bool:
    if user_doc.get("is_super_admin"):
        return True
    if ts_doc.get("claimant_id") == str(user_doc["_id"]):
        return True
    modes = user_doc.get("allowed_modes", [])
    if ("Checked" in modes or "Approved" in modes) and ts_doc.get("status") != "Draft":
        return True
    return False


def _build_timesheet_query(
    mode: Optional[str],
    status_filter: Optional[str],
    current_user: Dict[str, Any],
) -> Optional[Dict[str, Any]]:
    allowed = current_user.get("allowed_modes", [])
    if mode:
        if mode not in ("Received", "Checked", "Approved"):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid mode parameter.")
        assert_user_has_mode(current_user, mode)
        active_mode = mode
    elif current_user.get("is_super_admin") and not allowed:
        query: Dict[str, Any] = {}
        if status_filter and status_filter != "all":
            query["status"] = status_filter
        return query
    elif allowed:
        active_mode = next((m for m in ("Approved", "Checked", "Received") if m in allowed), allowed[0])
    else:
        return None

    query = {}
    if active_mode == "Received":
        _assert_dw_staff(current_user)
        query["claimant_id"] = str(current_user["_id"])
        if status_filter and status_filter != "all":
            query["status"] = status_filter
    elif active_mode == "Checked":
        if not status_filter or status_filter == "queue":
            query["status"] = {"$in": ["In Review", "Checked"]}
        elif status_filter == "all":
            query["status"] = {"$ne": "Draft"}
        else:
            query["status"] = status_filter
    elif active_mode == "Approved":
        if not status_filter or status_filter == "queue":
            query["status"] = "Pending Approval"
        elif status_filter == "all":
            query["status"] = {"$in": ["Pending Approval", "Approved", "Rejected"]}
        else:
            query["status"] = status_filter
    return query


def _apply_timesheet_search(query: Dict[str, Any], search: Optional[str]) -> Dict[str, Any]:
    needle = (search or "").strip()
    if not needle:
        return query
    pattern = re.escape(needle)
    search_clause = {
        "$or": [
            {"sheet_no": {"$regex": pattern, "$options": "i"}},
            {"claimant_snapshot.employee_name": {"$regex": pattern, "$options": "i"}},
            {"month_label": {"$regex": pattern, "$options": "i"}},
            {"period_label": {"$regex": pattern, "$options": "i"}},
        ]
    }
    if not query:
        return search_clause
    return {"$and": [query, search_clause]}


@router.get("/next-number")
async def get_next_timesheet_number(
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    _assert_dw_staff(current_user)
    return {"sheet_no": await _generate_next_sheet_no(db)}


@router.get("/paged", response_model=PaginatedTimeSheetsResponse)
async def list_timesheets_paged(
    mode: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    sort_field: Optional[Literal["claimant", "period"]] = Query(default=None),
    sort_order: Optional[Literal["asc", "desc"]] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    base_query = _build_timesheet_query(mode, status_filter, current_user)
    if base_query is None:
        return PaginatedTimeSheetsResponse(items=[], total=0, has_more=False, skip=skip, limit=limit)

    query = _apply_timesheet_search(base_query, search)

    if sort_field in ("claimant", "period"):
        projection = (
            {"_id": 1, "sheet_no": 1, "claimant_snapshot.employee_name": 1}
            if sort_field == "claimant"
            else {"_id": 1, "sheet_no": 1, "year": 1, "month": 1}
        )
        meta_docs = await db.timesheets.find(query, projection).to_list(length=None)
        total = len(meta_docs)
        if total == 0 or skip >= total:
            return PaginatedTimeSheetsResponse(items=[], total=total, has_more=False, skip=skip, limit=limit)

        meta_docs.sort(key=lambda d: ((d.get("sheet_no") or "").lower(), str(d["_id"])))
        reverse = sort_order == "desc"
        if sort_field == "claimant":
            meta_docs.sort(
                key=lambda d: ((d.get("claimant_snapshot") or {}).get("employee_name") or "").strip().lower(),
                reverse=reverse,
            )
        else:
            meta_docs.sort(
                key=lambda d: (int(d.get("year", 0)), int(d.get("month", 0))),
                reverse=reverse,
            )

        page_ids = [d["_id"] for d in meta_docs[skip : skip + limit]]
        docs = await db.timesheets.find({"_id": {"$in": page_ids}}, _TIMESHEET_LIST_PROJECTION).to_list(length=len(page_ids))
        by_id = {d["_id"]: d for d in docs}
        ordered_docs = [by_id[oid] for oid in page_ids if oid in by_id]
        serialized = [_serialize_timesheet(d) for d in ordered_docs]
        return PaginatedTimeSheetsResponse(
            items=serialized,
            total=total,
            has_more=(skip + len(serialized)) < total,
            skip=skip,
            limit=limit,
        )

    total = await db.timesheets.count_documents(query)
    if total == 0 or skip >= total:
        return PaginatedTimeSheetsResponse(items=[], total=total, has_more=False, skip=skip, limit=limit)

    docs = (
        await db.timesheets.find(query, _TIMESHEET_LIST_PROJECTION)
        .sort([("updated_at", DESCENDING), ("_id", DESCENDING)])
        .skip(skip)
        .limit(limit)
        .to_list(length=limit)
    )
    serialized = [_serialize_timesheet(d) for d in docs]
    return PaginatedTimeSheetsResponse(
        items=serialized,
        total=total,
        has_more=(skip + len(serialized)) < total,
        skip=skip,
        limit=limit,
    )


@router.get("", response_model=List[TimeSheetResponse])
async def list_timesheets(
    mode: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    query = _build_timesheet_query(mode, status_filter, current_user)
    if query is None:
        return []
    docs = (
        await db.timesheets.find(query, _TIMESHEET_LIST_PROJECTION)
        .sort([("updated_at", DESCENDING), ("_id", DESCENDING)])
        .to_list(length=300)
    )
    return [_serialize_timesheet(d) for d in docs]


@router.post("", response_model=TimeSheetResponse, status_code=status.HTTP_201_CREATED)
async def create_timesheet(
    payload: TimeSheetCreate,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    _assert_dw_staff(current_user)

    now = datetime.now(timezone.utc)
    sheet_no = (payload.sheet_no or "").strip() or await _generate_next_sheet_no(db)
    entries = _normalize_entries(payload.entries)
    if not entries:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please mark at least one worked date.")

    user_id = str(current_user["_id"])
    snap = _snapshot_from_user(current_user)
    budget_code = payload.budget_code.strip() if payload.budget_code is not None else snap.get("budget_code", "")
    snap["budget_code"] = budget_code
    month_label = calendar.month_name[payload.month]
    year_short = str(payload.year)[-2:]
    period_label = f"{month_label[:3]} {payload.year}"

    doc = {
        "sheet_no": sheet_no,
        "month": payload.month,
        "year": payload.year,
        "month_label": month_label,
        "year_short": year_short,
        "period_label": period_label,
        "duty_station": payload.duty_station,
        "center": "HSPSD",
        "budget_code": budget_code,
        "transport": payload.transport,
        "total_working_days": len(entries),
        "claimant_id": user_id,
        "claimant_snapshot": snap,
        "entries": entries,
        "notes": payload.notes.strip(),
        "status": "Draft",
        "rejection": None,
        "checked_record": None,
        "approved_record": None,
        "history": [
            {
                "action": "CREATED_DRAFT",
                "actor_id": user_id,
                "actor_name": snap["employee_name"],
                "mode": "Received",
                "status_from": None,
                "status_to": "Draft",
                "comment": "DW Time Sheet draft created",
                "timestamp": now,
            }
        ],
        "pdf_metadata": {"template_name": "HR FORM 9B", "page_count": 1, "last_generated_at": None},
        "created_at": now,
        "updated_at": now,
        "submitted_at": None,
    }

    try:
        res = await db.timesheets.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Time Sheet No. '{sheet_no}' already exists.",
        ) from exc

    created = await db.timesheets.find_one({"_id": res.inserted_id})
    return _serialize_timesheet(created)


@router.get("/{sheet_id}", response_model=TimeSheetResponse)
async def get_timesheet(
    sheet_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_timesheet_or_404(db, sheet_id)
    if not _can_view_timesheet(current_user, doc):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this DW Time Sheet.")
    return _serialize_timesheet(doc)


@router.put("/{sheet_id}", response_model=TimeSheetResponse)
async def update_timesheet(
    sheet_id: str,
    payload: TimeSheetUpdate,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    _assert_dw_staff(current_user)
    doc = await _get_timesheet_or_404(db, sheet_id)
    user_id = str(current_user["_id"])

    if doc["claimant_id"] != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only edit your own DW Time Sheets.")
    if doc["status"] not in ("Draft", "Rejected"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot edit DW Time Sheet while in '{doc['status']}' status.",
        )

    entries = _normalize_entries(payload.entries)
    if not entries:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please mark at least one worked date.")

    now = datetime.now(timezone.utc)
    snap = _snapshot_from_user(current_user)
    budget_code = payload.budget_code.strip() if payload.budget_code is not None else _resolve_budget_code(doc)
    snap["budget_code"] = budget_code
    month_label = calendar.month_name[payload.month]
    year_short = str(payload.year)[-2:]
    period_label = f"{month_label[:3]} {payload.year}"

    history_event = {
        "action": "UPDATED_TIMESHEET",
        "actor_id": user_id,
        "actor_name": snap["employee_name"],
        "mode": "Received",
        "status_from": doc["status"],
        "status_to": doc["status"],
        "comment": "Updated DW Time Sheet details",
        "timestamp": now,
    }

    try:
        await db.timesheets.update_one(
            {"_id": doc["_id"]},
            {
                "$set": {
                    "sheet_no": payload.sheet_no.strip(),
                    "month": payload.month,
                    "year": payload.year,
                    "month_label": month_label,
                    "year_short": year_short,
                    "period_label": period_label,
                    "duty_station": payload.duty_station,
                    "center": "HSPSD",
                    "budget_code": budget_code,
                    "transport": payload.transport,
                    "total_working_days": len(entries),
                    "claimant_snapshot": snap,
                    "entries": entries,
                    "notes": payload.notes.strip(),
                    "updated_at": now,
                },
                "$push": {"history": history_event},
            },
        )
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Time Sheet No. '{payload.sheet_no.strip()}' already exists.",
        ) from exc

    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.delete("/{sheet_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft_timesheet(
    sheet_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    _assert_dw_staff(current_user)
    doc = await _get_timesheet_or_404(db, sheet_id)
    if doc["claimant_id"] != str(current_user["_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own drafts.")
    if doc["status"] != "Draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only Draft DW Time Sheets can be deleted.")
    await db.timesheets.delete_one({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{sheet_id}/submit", response_model=TimeSheetResponse)
async def submit_timesheet(
    sheet_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    _assert_dw_staff(current_user)
    doc = await _get_timesheet_or_404(db, sheet_id)
    user_id = str(current_user["_id"])

    if doc["claimant_id"] != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only submit your own DW Time Sheets.")
    if doc["status"] not in ("Draft", "Rejected"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"DW Time Sheet in '{doc['status']}' status cannot be submitted.",
        )
    if not doc.get("entries"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Time sheet must include at least one worked day.")

    snap = _snapshot_from_user(current_user)
    if not snap["employee_name"].strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete your Employee Name in the Profile tab before submitting.",
        )

    existing_budget_code = _resolve_budget_code(doc)
    if existing_budget_code or "budget_code" in doc:
        snap["budget_code"] = existing_budget_code

    now = datetime.now(timezone.utc)
    prev_status = doc["status"]
    event = {
        "action": "RESUBMITTED" if prev_status == "Rejected" else "FINAL_SUBMITTED",
        "actor_id": user_id,
        "actor_name": snap["employee_name"],
        "mode": "Received",
        "status_from": prev_status,
        "status_to": "In Review",
        "comment": "Submitted DW Time Sheet to Checked verification queue",
        "timestamp": now,
    }

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "budget_code": snap["budget_code"],
                "claimant_snapshot": snap,
                "status": "In Review",
                "rejection": None,
                "checked_record": None,
                "approved_record": None,
                "planned_checked_date": None,
                "planned_approved_date": None,
                "submitted_at": now,
                "updated_at": now,
            },
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.patch("/{sheet_id}/budget-code", response_model=TimeSheetResponse)
async def update_timesheet_budget_code(
    sheet_id: str,
    payload: TimeSheetBudgetCodeUpdateRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_timesheet_or_404(db, sheet_id)
    current_status = doc["status"]

    if current_status in ("In Review", "Checked"):
        assert_user_has_mode(current_user, "Checked")
        actor_mode = "Checked"
    elif current_status in ("Pending Approval", "Approved"):
        assert_user_has_mode(current_user, "Approved")
        actor_mode = "Approved"
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Budget Code can only be updated during Checked/Approved review (current status: '{current_status}').",
        )

    new_code = payload.budget_code.strip()
    old_code = _resolve_budget_code(doc)
    now = datetime.now(timezone.utc)
    actor_name = current_user.get("employee_name") or current_user.get("full_name", "")
    event = {
        "action": "UPDATED_BUDGET_CODE",
        "actor_id": str(current_user["_id"]),
        "actor_name": actor_name,
        "mode": actor_mode,
        "status_from": current_status,
        "status_to": current_status,
        "comment": f"Updated Budget Code from '{old_code or '-'}' to '{new_code or '-'}'",
        "timestamp": now,
    }

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "budget_code": new_code,
                "claimant_snapshot.budget_code": new_code,
                "updated_at": now,
            },
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.patch("/{sheet_id}/dates", response_model=TimeSheetResponse)
async def update_timesheet_dates(
    sheet_id: str,
    payload: TimeSheetDatesUpdateRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_timesheet_or_404(db, sheet_id)
    current_status = doc["status"]

    if current_status in ("In Review", "Checked"):
        assert_user_has_mode(current_user, "Checked")
    elif current_status in ("Pending Approval", "Approved"):
        assert_user_has_mode(current_user, "Approved")
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Dates can only be updated during Checked/Approved review (current status: '{current_status}').",
        )

    now = datetime.now(timezone.utc)
    set_fields: Dict[str, Any] = {"updated_at": now}

    if current_status in ("In Review", "Checked") and "checked_date" in payload.model_fields_set:
        parsed_chk = _parse_selected_date(payload.checked_date)
        chk_iso = parsed_chk.strftime("%Y-%m-%d") if parsed_chk else None
        set_fields["planned_checked_date"] = chk_iso
        if doc.get("checked_record") and parsed_chk is not None:
            set_fields["checked_record.acted_at"] = parsed_chk

    if "approved_date" in payload.model_fields_set:
        parsed_app = _parse_selected_date(payload.approved_date)
        app_iso = parsed_app.strftime("%Y-%m-%d") if parsed_app else None
        set_fields["planned_approved_date"] = app_iso
        if doc.get("approved_record") and parsed_app is not None:
            set_fields["approved_record.acted_at"] = parsed_app

    await db.timesheets.update_one({"_id": doc["_id"]}, {"$set": set_fields})
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.post("/{sheet_id}/check-confirm", response_model=TimeSheetResponse)
async def check_confirm_timesheet(
    sheet_id: str,
    payload: Optional[TimeSheetCheckConfirmRequest] = None,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Checked")
    doc = await _get_timesheet_or_404(db, sheet_id)

    if doc["status"] != "In Review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only 'In Review' DW Time Sheets can be checked (current status: '{doc['status']}').",
        )

    now = datetime.now(timezone.utc)
    selected_checked_dt = _parse_selected_date(
        payload.checked_date if payload and payload.checked_date else doc.get("planned_checked_date")
    )
    if selected_checked_dt is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select Checked by Date before confirming.",
        )

    snap = _snapshot_from_user(current_user)
    checked_record = {
        "user_id": str(current_user["_id"]),
        "employee_name": snap["employee_name"],
        "designation": snap["designation"],
        "employee_id": snap["employee_id"],
        "signature_data": snap["signature_data"],
        "acted_at": selected_checked_dt,
        "forwarded_at": None,
        "remarks": "Verified in Checked mode",
    }
    event = {
        "action": "CHECKED_CONFIRM",
        "actor_id": str(current_user["_id"]),
        "actor_name": snap["employee_name"],
        "mode": "Checked",
        "status_from": "In Review",
        "status_to": "Checked",
        "comment": "Checked confirmation attached",
        "timestamp": now,
    }

    set_fields: Dict[str, Any] = {
        "status": "Checked",
        "checked_record": checked_record,
        "planned_checked_date": selected_checked_dt.strftime("%Y-%m-%d"),
        "updated_at": now,
    }
    if payload and "approved_date" in payload.model_fields_set:
        parsed_app = _parse_selected_date(payload.approved_date)
        set_fields["planned_approved_date"] = parsed_app.strftime("%Y-%m-%d") if parsed_app else None
    if payload and payload.budget_code is not None:
        new_code = payload.budget_code.strip()
        set_fields["budget_code"] = new_code
        set_fields["claimant_snapshot.budget_code"] = new_code

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": set_fields,
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.post("/{sheet_id}/forward", response_model=TimeSheetResponse)
async def forward_timesheet(
    sheet_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Checked")
    doc = await _get_timesheet_or_404(db, sheet_id)

    if doc["status"] != "Checked":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"DW Time Sheet must be in 'Checked' status before forwarding (current: '{doc['status']}').",
        )

    now = datetime.now(timezone.utc)
    snap = _snapshot_from_user(current_user)
    event = {
        "action": "FORWARDED_TO_APPROVER",
        "actor_id": str(current_user["_id"]),
        "actor_name": snap["employee_name"],
        "mode": "Checked",
        "status_from": "Checked",
        "status_to": "Pending Approval",
        "comment": "Forwarded to Approved queue",
        "timestamp": now,
    }

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "status": "Pending Approval",
                "checked_record.forwarded_at": now,
                "updated_at": now,
            },
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.post("/{sheet_id}/approve", response_model=TimeSheetResponse)
async def approve_timesheet(
    sheet_id: str,
    payload: Optional[TimeSheetApproveRequest] = None,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Approved")
    doc = await _get_timesheet_or_404(db, sheet_id)

    if doc["status"] != "Pending Approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only 'Pending Approval' DW Time Sheets can be approved (current status: '{doc['status']}').",
        )

    now = datetime.now(timezone.utc)
    selected_approved_dt = _parse_selected_date(
        payload.approved_date if payload and payload.approved_date else doc.get("planned_approved_date")
    )
    if selected_approved_dt is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select Approved by Date before confirming.",
        )

    snap = _snapshot_from_user(current_user)
    remarks = payload.remarks.strip() if payload and payload.remarks else ""
    approved_record = {
        "user_id": str(current_user["_id"]),
        "employee_name": snap["employee_name"],
        "designation": snap["designation"],
        "employee_id": snap["employee_id"],
        "signature_data": snap["signature_data"],
        "acted_at": selected_approved_dt,
        "forwarded_at": None,
        "remarks": remarks,
    }
    event = {
        "action": "APPROVED",
        "actor_id": str(current_user["_id"]),
        "actor_name": snap["employee_name"],
        "mode": "Approved",
        "status_from": "Pending Approval",
        "status_to": "Approved",
        "comment": remarks or "Final approval granted",
        "timestamp": now,
    }

    set_fields: Dict[str, Any] = {
        "status": "Approved",
        "approved_record": approved_record,
        "planned_approved_date": selected_approved_dt.strftime("%Y-%m-%d"),
        "updated_at": now,
    }
    if payload and payload.budget_code is not None:
        new_code = payload.budget_code.strip()
        set_fields["budget_code"] = new_code
        set_fields["claimant_snapshot.budget_code"] = new_code

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": set_fields,
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.post("/{sheet_id}/reject", response_model=TimeSheetResponse)
async def reject_timesheet(
    sheet_id: str,
    payload: TimeSheetRejectRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_timesheet_or_404(db, sheet_id)
    current_status = doc["status"]

    if current_status in ("In Review", "Checked"):
        assert_user_has_mode(current_user, "Checked")
        actor_mode = "Checked"
    elif current_status == "Pending Approval":
        assert_user_has_mode(current_user, "Approved")
        actor_mode = "Approved"
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"DW Time Sheet in '{current_status}' status cannot be rejected.",
        )

    now = datetime.now(timezone.utc)
    actor_name = current_user.get("employee_name") or current_user.get("full_name", "")
    rejection = {
        "rejected_by_id": str(current_user["_id"]),
        "rejected_by_name": actor_name,
        "rejected_by_role": actor_mode,
        "comment": payload.comment,
        "rejected_at": now,
    }
    event = {
        "action": "REJECTED",
        "actor_id": str(current_user["_id"]),
        "actor_name": actor_name,
        "mode": actor_mode,
        "status_from": current_status,
        "status_to": "Rejected",
        "comment": payload.comment,
        "timestamp": now,
    }

    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "status": "Rejected",
                "rejection": rejection,
                "updated_at": now,
            },
            "$push": {"history": event},
        },
    )
    updated = await db.timesheets.find_one({"_id": doc["_id"]})
    return _serialize_timesheet(updated)


@router.get("/{sheet_id}/pdf")
async def download_timesheet_pdf(
    sheet_id: str,
    disposition: str = Query(default="attachment", pattern="^(attachment|inline)$"),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_timesheet_or_404(db, sheet_id)
    if not _can_view_timesheet(current_user, doc):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this DW Time Sheet PDF.")

    pdf_bytes, page_count = generate_timesheet_pdf(doc)
    now = datetime.now(timezone.utc)
    await db.timesheets.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "pdf_metadata": {
                    "template_name": "HR FORM 9B",
                    "page_count": page_count,
                    "last_generated_at": now,
                }
            }
        },
    )

    safe_filename = f"{doc['sheet_no'].replace('/', '-')}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{safe_filename}"',
            "Cache-Control": "no-store",
        },
    )
