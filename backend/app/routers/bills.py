from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Literal, Optional, Tuple
import uuid
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo import DESCENDING
from pymongo.errors import DuplicateKeyError

from app.config import settings
from app.database import get_database
from app.models.bill import (
    ApproveRequest,
    BillCreate,
    BillResponse,
    BillUpdate,
    BudgetCodeUpdateRequest,
    CheckConfirmRequest,
    PaginatedBillsResponse,
    RejectRequest,
)
from app.services.auth_service import assert_user_has_mode, get_current_user
from app.services.number_to_words import amount_to_words
from app.services.pdf_service import generate_bill_pdf

router = APIRouter(prefix="/api/bills", tags=["Bills"])


_BILL_LIST_PROJECTION: Dict[str, int] = {
    "claimant_snapshot.signature_data": 0,
    "checked_record.signature_data": 0,
    "approved_record.signature_data": 0,
    "history": 0,
}


def _snapshot_from_user(user_doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "employee_name": user_doc.get("employee_name") or user_doc.get("full_name", ""),
        "employee_id": user_doc.get("employee_id", ""),
        "designation": user_doc.get("designation", ""),
        "budget_code": user_doc.get("budget_code", ""),
        "account_no": user_doc.get("account_no", ""),
        "bank_name_branch": user_doc.get("bank_name_branch", ""),
        "signature_data": user_doc.get("signature_data", ""),
    }


def _normalize_items(items: List[Any]) -> List[Dict[str, Any]]:
    normalized = []
    for item in items:
        d = item.model_dump() if hasattr(item, "model_dump") else dict(item)
        if not d.get("id"):
            d["id"] = f"item-{uuid.uuid4().hex[:8]}"
        d["from_location"] = d["from_location"].strip()
        d["to_location"] = d["to_location"].strip()
        d["transport_mode"] = (d.get("transport_mode") or "Auto").strip()
        d["purpose"] = (d.get("purpose") or "").strip()
        d["amount"] = round(float(d["amount"]), 2)
        normalized.append(d)
    return normalized


def _resolve_budget_code(doc: Dict[str, Any]) -> str:
    if "budget_code" in doc and doc.get("budget_code") is not None:
        return str(doc.get("budget_code", "")).strip()
    return str((doc.get("claimant_snapshot") or {}).get("budget_code", "")).strip()


def _serialize_bill(doc: Dict[str, Any]) -> Dict[str, Any]:
    snap = dict(doc.get("claimant_snapshot", {}) or {})
    budget_code = _resolve_budget_code(doc)
    snap["budget_code"] = budget_code
    return {
        "id": str(doc["_id"]),
        "bill_no": doc["bill_no"],
        "submission_date": doc["submission_date"],
        "travel_month": doc["travel_month"],
        "budget_code": budget_code,
        "claimant_id": doc["claimant_id"],
        "claimant_snapshot": snap,
        "items": doc.get("items", []),
        "total_amount": round(float(doc.get("total_amount", 0.0)), 2),
        "amount_in_words": doc.get("amount_in_words", ""),
        "notes": doc.get("notes", ""),
        "status": doc["status"],
        "rejection": doc.get("rejection"),
        "checked_record": doc.get("checked_record"),
        "approved_record": doc.get("approved_record"),
        "history": doc.get("history", []),
        "pdf_metadata": doc.get("pdf_metadata", {}),
        "created_at": doc["created_at"],
        "updated_at": doc["updated_at"],
        "submitted_at": doc.get("submitted_at"),
    }


async def _generate_next_bill_no(db: AsyncIOMotorDatabase) -> str:
    prefix = f"CB-{datetime.now(timezone.utc).strftime('%Y%m')}-"
    count = await db.bills.count_documents({"bill_no": {"$regex": f"^{prefix}"}})
    seq = count + 1
    while True:
        candidate = f"{prefix}{seq:02d}"
        exists = await db.bills.find_one({"bill_no": candidate}, {"_id": 1})
        if not exists:
            return candidate
        seq += 1


async def _get_bill_or_404(db: AsyncIOMotorDatabase, bill_id: str) -> Dict[str, Any]:
    if not ObjectId.is_valid(bill_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid bill ID.")
    doc = await db.bills.find_one({"_id": ObjectId(bill_id)})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conveyance bill not found.")
    return doc


def _can_view_bill(user_doc: Dict[str, Any], bill_doc: Dict[str, Any]) -> bool:
    if user_doc.get("is_super_admin"):
        return True
    if bill_doc.get("claimant_id") == str(user_doc["_id"]):
        return True
    modes = user_doc.get("allowed_modes", [])
    if ("Checked" in modes or "Approved" in modes) and bill_doc.get("status") != "Draft":
        return True
    return False


@router.get("/next-number")
async def get_next_bill_number(
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    return {"bill_no": await _generate_next_bill_no(db)}


_PERIOD_DATE_FORMATS = ("%b %Y", "%B %Y", "%Y-%m", "%Y/%m")


def _parse_period_sort_key(period: str) -> Tuple[int, float, str]:
    trimmed = (period or "").strip()
    lower = trimmed.lower()
    for fmt in _PERIOD_DATE_FORMATS:
        try:
            dt = datetime.strptime(trimmed, fmt).replace(tzinfo=timezone.utc)
            return (0, dt.timestamp(), lower)
        except ValueError:
            continue
    return (1, 0.0, lower)


def _build_bills_query(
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


def _apply_bill_search(query: Dict[str, Any], search: Optional[str]) -> Dict[str, Any]:
    needle = (search or "").strip()
    if not needle:
        return query
    pattern = re.escape(needle)
    search_clause = {
        "$or": [
            {"bill_no": {"$regex": pattern, "$options": "i"}},
            {"claimant_snapshot.employee_name": {"$regex": pattern, "$options": "i"}},
            {"travel_month": {"$regex": pattern, "$options": "i"}},
        ]
    }
    if not query:
        return search_clause
    return {"$and": [query, search_clause]}


@router.get("/paged", response_model=PaginatedBillsResponse)
async def list_bills_paged(
    mode: Optional[str] = Query(default=None, description="Active dashboard mode: Received, Checked, or Approved"),
    status_filter: Optional[str] = Query(default=None, description="Optional queue/status filter"),
    search: Optional[str] = Query(default=None, description="Filter across Bill No, Claimant, and Period"),
    sort_field: Optional[Literal["claimant", "period"]] = Query(default=None),
    sort_order: Optional[Literal["asc", "desc"]] = Query(default=None),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    base_query = _build_bills_query(mode, status_filter, current_user)
    if base_query is None:
        return PaginatedBillsResponse(items=[], total=0, has_more=False, skip=skip, limit=limit)

    query = _apply_bill_search(base_query, search)

    if sort_field in ("claimant", "period"):
        projection = (
            {"_id": 1, "bill_no": 1, "claimant_snapshot.employee_name": 1}
            if sort_field == "claimant"
            else {"_id": 1, "bill_no": 1, "travel_month": 1}
        )
        meta_docs = await db.bills.find(query, projection).to_list(length=None)
        total = len(meta_docs)
        if total == 0 or skip >= total:
            return PaginatedBillsResponse(items=[], total=total, has_more=False, skip=skip, limit=limit)

        meta_docs.sort(key=lambda d: ((d.get("bill_no") or "").lower(), str(d["_id"])))
        reverse = sort_order == "desc"
        if sort_field == "claimant":
            meta_docs.sort(
                key=lambda d: ((d.get("claimant_snapshot") or {}).get("employee_name") or "").strip().lower(),
                reverse=reverse,
            )
        else:
            meta_docs.sort(
                key=lambda d: _parse_period_sort_key(d.get("travel_month") or ""),
                reverse=reverse,
            )

        page_ids = [d["_id"] for d in meta_docs[skip : skip + limit]]
        docs = await db.bills.find({"_id": {"$in": page_ids}}, _BILL_LIST_PROJECTION).to_list(length=len(page_ids))
        by_id = {d["_id"]: d for d in docs}
        ordered_docs = [by_id[oid] for oid in page_ids if oid in by_id]
        serialized = [_serialize_bill(d) for d in ordered_docs]
        return PaginatedBillsResponse(
            items=serialized,
            total=total,
            has_more=(skip + len(serialized)) < total,
            skip=skip,
            limit=limit,
        )

    total = await db.bills.count_documents(query)
    if total == 0 or skip >= total:
        return PaginatedBillsResponse(items=[], total=total, has_more=False, skip=skip, limit=limit)

    docs = (
        await db.bills.find(query, _BILL_LIST_PROJECTION)
        .sort([("updated_at", DESCENDING), ("_id", DESCENDING)])
        .skip(skip)
        .limit(limit)
        .to_list(length=limit)
    )
    serialized = [_serialize_bill(d) for d in docs]
    return PaginatedBillsResponse(
        items=serialized,
        total=total,
        has_more=(skip + len(serialized)) < total,
        skip=skip,
        limit=limit,
    )


@router.get("", response_model=List[BillResponse])
async def list_bills(
    mode: Optional[str] = Query(default=None, description="Active dashboard mode: Received, Checked, or Approved"),
    status_filter: Optional[str] = Query(default=None, description="Optional queue/status filter"),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    query = _build_bills_query(mode, status_filter, current_user)
    if query is None:
        return []

    docs = await db.bills.find(query, _BILL_LIST_PROJECTION).sort("updated_at", -1).to_list(length=300)
    return [_serialize_bill(d) for d in docs]


_TRAVEL_DATE_FORMATS = ("%Y-%m-%d", "%d-%m-%Y", "%d-%m-%y", "%Y/%m/%d", "%d/%m/%Y")


def _parse_travel_date(raw_date: str) -> Optional[datetime]:
    cleaned = (raw_date or "").strip()[:10]
    for fmt in _TRAVEL_DATE_FORMATS:
        try:
            return datetime.strptime(cleaned, fmt)
        except ValueError:
            continue
    return None


def _validate_chronological_travel_dates(items: List[Dict[str, Any]]) -> None:
    prev_dt: Optional[datetime] = None
    prev_label = ""
    prev_idx = 0
    for idx, item in enumerate(items, start=1):
        raw = str(item.get("date", "")).strip()
        dt = _parse_travel_date(raw)
        if dt is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Row {idx} has an invalid Travel Date ('{raw}').",
            )
        label = dt.strftime("%d-%m-%Y")
        if prev_dt is not None and dt < prev_dt:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Travel dates must be in chronological order: "
                    f"Row {idx} ({label}) cannot be earlier than Row {prev_idx} ({prev_label})."
                ),
            )
        prev_dt = dt
        prev_label = label
        prev_idx = idx


@router.post("", response_model=BillResponse, status_code=status.HTTP_201_CREATED)
async def create_bill(
    payload: BillCreate,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    now = datetime.now(timezone.utc)
    bill_no = (payload.bill_no or "").strip() or await _generate_next_bill_no(db)
    items = _normalize_items(payload.items)
    if payload.validate_dates:
        _validate_chronological_travel_dates(items)
    total = round(sum(i["amount"] for i in items), 2)
    words = amount_to_words(total, settings.CURRENCY_NAME, settings.CURRENCY_SUBUNIT)
    user_id = str(current_user["_id"])
    snap = _snapshot_from_user(current_user)
    budget_code = (
        payload.budget_code.strip()
        if payload.budget_code is not None
        else snap.get("budget_code", "")
    )
    snap["budget_code"] = budget_code

    doc = {
        "bill_no": bill_no,
        "submission_date": payload.submission_date.strip(),
        "travel_month": payload.travel_month.strip(),
        "budget_code": budget_code,
        "claimant_id": user_id,
        "claimant_snapshot": snap,
        "items": items,
        "total_amount": total,
        "amount_in_words": words,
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
                "comment": "Saved draft conveyance bill",
                "timestamp": now,
            }
        ],
        "pdf_metadata": {"template_name": "conveyance.pdf", "page_count": 1, "last_generated_at": None},
        "created_at": now,
        "updated_at": now,
        "submitted_at": None,
    }

    try:
        res = await db.bills.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bill No. '{bill_no}' already exists.",
        ) from exc

    created = await db.bills.find_one({"_id": res.inserted_id})
    return _serialize_bill(created)


@router.get("/{bill_id}", response_model=BillResponse)
async def get_bill(
    bill_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_bill_or_404(db, bill_id)
    if not _can_view_bill(current_user, doc):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this bill.")
    return _serialize_bill(doc)


@router.put("/{bill_id}", response_model=BillResponse)
async def update_bill(
    bill_id: str,
    payload: BillUpdate,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    doc = await _get_bill_or_404(db, bill_id)
    user_id = str(current_user["_id"])

    if doc["claimant_id"] != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only edit your own bills.")
    if doc["status"] not in ("Draft", "Rejected"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot edit bill while in '{doc['status']}' status.",
        )

    now = datetime.now(timezone.utc)
    items = _normalize_items(payload.items)
    if payload.validate_dates:
        _validate_chronological_travel_dates(items)
    total = round(sum(i["amount"] for i in items), 2)
    words = amount_to_words(total, settings.CURRENCY_NAME, settings.CURRENCY_SUBUNIT)
    snap = _snapshot_from_user(current_user)
    budget_code = (
        payload.budget_code.strip()
        if payload.budget_code is not None
        else _resolve_budget_code(doc)
    )
    snap["budget_code"] = budget_code

    history_event = {
        "action": "UPDATED_BILL",
        "actor_id": user_id,
        "actor_name": snap["employee_name"],
        "mode": "Received",
        "status_from": doc["status"],
        "status_to": doc["status"],
        "comment": "Updated bill details",
        "timestamp": now,
    }

    try:
        await db.bills.update_one(
            {"_id": doc["_id"]},
            {
                "$set": {
                    "bill_no": payload.bill_no.strip(),
                    "submission_date": payload.submission_date.strip(),
                    "travel_month": payload.travel_month.strip(),
                    "budget_code": budget_code,
                    "claimant_snapshot": snap,
                    "items": items,
                    "total_amount": total,
                    "amount_in_words": words,
                    "notes": payload.notes.strip(),
                    "updated_at": now,
                },
                "$push": {"history": history_event},
            },
        )
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bill No. '{payload.bill_no.strip()}' already exists.",
        ) from exc

    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.delete("/{bill_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft_bill(
    bill_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    doc = await _get_bill_or_404(db, bill_id)
    if doc["claimant_id"] != str(current_user["_id"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only delete your own drafts.")
    if doc["status"] != "Draft":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only Draft bills can be deleted.")
    await db.bills.delete_one({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{bill_id}/submit", response_model=BillResponse)
async def submit_bill(
    bill_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Received")
    doc = await _get_bill_or_404(db, bill_id)
    user_id = str(current_user["_id"])

    if doc["claimant_id"] != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You can only submit your own bills.")
    if doc["status"] not in ("Draft", "Rejected"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bill in '{doc['status']}' status cannot be submitted.",
        )
    if not doc.get("items"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Bill must include at least one travel item.")
    _validate_chronological_travel_dates(doc.get("items", []))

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
        "comment": "Submitted to Checked verification queue",
        "timestamp": now,
    }

    await db.bills.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "budget_code": snap["budget_code"],
                "claimant_snapshot": snap,
                "status": "In Review",
                "rejection": None,
                "checked_record": None,
                "approved_record": None,
                "submitted_at": now,
                "updated_at": now,
            },
            "$push": {"history": event},
        },
    )
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.patch("/{bill_id}/budget-code", response_model=BillResponse)
async def update_bill_budget_code(
    bill_id: str,
    payload: BudgetCodeUpdateRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_bill_or_404(db, bill_id)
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

    await db.bills.update_one(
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
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.post("/{bill_id}/check-confirm", response_model=BillResponse)
async def check_confirm_bill(
    bill_id: str,
    payload: Optional[CheckConfirmRequest] = None,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Checked")
    doc = await _get_bill_or_404(db, bill_id)

    if doc["status"] != "In Review":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only 'In Review' bills can be checked (current status: '{doc['status']}').",
        )

    now = datetime.now(timezone.utc)
    snap = _snapshot_from_user(current_user)
    checked_record = {
        "user_id": str(current_user["_id"]),
        "employee_name": snap["employee_name"],
        "designation": snap["designation"],
        "employee_id": snap["employee_id"],
        "signature_data": snap["signature_data"],
        "acted_at": now,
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
        "updated_at": now,
    }
    if payload and payload.budget_code is not None:
        new_code = payload.budget_code.strip()
        set_fields["budget_code"] = new_code
        set_fields["claimant_snapshot.budget_code"] = new_code

    await db.bills.update_one(
        {"_id": doc["_id"]},
        {
            "$set": set_fields,
            "$push": {"history": event},
        },
    )
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.post("/{bill_id}/forward", response_model=BillResponse)
async def forward_bill(
    bill_id: str,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Checked")
    doc = await _get_bill_or_404(db, bill_id)

    if doc["status"] != "Checked":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Bill must be in 'Checked' status before forwarding (current: '{doc['status']}').",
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

    await db.bills.update_one(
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
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.post("/{bill_id}/approve", response_model=BillResponse)
async def approve_bill(
    bill_id: str,
    payload: Optional[ApproveRequest] = None,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    assert_user_has_mode(current_user, "Approved")
    doc = await _get_bill_or_404(db, bill_id)

    if doc["status"] != "Pending Approval":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Only 'Pending Approval' bills can be approved (current status: '{doc['status']}').",
        )

    now = datetime.now(timezone.utc)
    snap = _snapshot_from_user(current_user)
    remarks = payload.remarks.strip() if payload and payload.remarks else ""
    approved_record = {
        "user_id": str(current_user["_id"]),
        "employee_name": snap["employee_name"],
        "designation": snap["designation"],
        "employee_id": snap["employee_id"],
        "signature_data": snap["signature_data"],
        "acted_at": now,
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
        "updated_at": now,
    }
    if payload and payload.budget_code is not None:
        new_code = payload.budget_code.strip()
        set_fields["budget_code"] = new_code
        set_fields["claimant_snapshot.budget_code"] = new_code

    await db.bills.update_one(
        {"_id": doc["_id"]},
        {
            "$set": set_fields,
            "$push": {"history": event},
        },
    )
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.post("/{bill_id}/reject", response_model=BillResponse)
async def reject_bill(
    bill_id: str,
    payload: RejectRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_bill_or_404(db, bill_id)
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
            detail=f"Bill in '{current_status}' status cannot be rejected.",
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

    await db.bills.update_one(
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
    updated = await db.bills.find_one({"_id": doc["_id"]})
    return _serialize_bill(updated)


@router.get("/{bill_id}/pdf")
async def download_bill_pdf(
    bill_id: str,
    disposition: str = Query(default="attachment", pattern="^(attachment|inline)$"),
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    doc = await _get_bill_or_404(db, bill_id)
    if not _can_view_bill(current_user, doc):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied to this bill PDF.")

    pdf_bytes, page_count = generate_bill_pdf(doc)
    now = datetime.now(timezone.utc)
    await db.bills.update_one(
        {"_id": doc["_id"]},
        {
            "$set": {
                "pdf_metadata": {
                    "template_name": "conveyance.pdf",
                    "page_count": page_count,
                    "last_generated_at": now,
                }
            }
        },
    )

    safe_filename = f"{doc['bill_no'].replace('/', '-')}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'{disposition}; filename="{safe_filename}"',
            "Cache-Control": "no-store",
        },
    )
