from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

TransportMode = Literal[
    "Auto",
    "Rickshaw",
    "CNG",
    "Bus",
    "Local bus",
    "Car",
    "Uber",
    "Pathao",
]
BillStatus = Literal["Draft", "In Review", "Rejected", "Checked", "Pending Approval", "Approved"]


class BillItemInput(BaseModel):
    id: Optional[str] = None
    date: str = Field(..., min_length=4, max_length=32)
    from_location: str = Field(..., min_length=1, max_length=120)
    to_location: str = Field(..., min_length=1, max_length=120)
    transport_mode: str = Field(default="Auto", min_length=1, max_length=80)
    purpose: str = Field(default="Field Visit (Implementation)", max_length=240)
    amount: float = Field(..., ge=0, le=10_000_000)

    @field_validator("transport_mode")
    @classmethod
    def clean_transport_mode(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Transport Type is required.")
        return cleaned

    @field_validator("amount")
    @classmethod
    def round_amount(cls, v: float) -> float:
        return round(float(v), 2)


class BillCreate(BaseModel):
    bill_no: Optional[str] = Field(default=None, max_length=60)
    submission_date: str = Field(..., min_length=4, max_length=32)
    travel_month: str = Field(..., min_length=2, max_length=40)
    budget_code: Optional[str] = Field(default=None, max_length=60)
    items: List[BillItemInput] = Field(..., min_length=1)
    notes: str = Field(default="", max_length=500)
    validate_dates: bool = Field(default=True)


class BillUpdate(BaseModel):
    bill_no: str = Field(..., min_length=2, max_length=60)
    submission_date: str = Field(..., min_length=4, max_length=32)
    travel_month: str = Field(..., min_length=2, max_length=40)
    budget_code: Optional[str] = Field(default=None, max_length=60)
    items: List[BillItemInput] = Field(..., min_length=1)
    notes: str = Field(default="", max_length=500)
    validate_dates: bool = Field(default=True)


class BudgetCodeUpdateRequest(BaseModel):
    budget_code: str = Field(..., max_length=60)


class RejectRequest(BaseModel):
    comment: str = Field(..., min_length=3, max_length=500)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Rejection comment must be at least 3 characters.")
        return cleaned


class CheckConfirmRequest(BaseModel):
    budget_code: Optional[str] = Field(default=None, max_length=60)


class ApproveRequest(BaseModel):
    remarks: str = Field(default="", max_length=500)
    budget_code: Optional[str] = Field(default=None, max_length=60)


class ClaimantSnapshot(BaseModel):
    employee_name: str = ""
    employee_id: str = ""
    designation: str = ""
    budget_code: str = ""
    account_no: str = ""
    bank_name_branch: str = ""
    signature_data: str = ""


class ApprovalRecord(BaseModel):
    user_id: str
    employee_name: str
    designation: str = ""
    employee_id: str = ""
    signature_data: str = ""
    acted_at: datetime
    forwarded_at: Optional[datetime] = None
    remarks: str = ""


class RejectionRecord(BaseModel):
    rejected_by_id: str
    rejected_by_name: str
    rejected_by_role: str
    comment: str
    rejected_at: datetime


class BillHistoryEvent(BaseModel):
    action: str
    actor_id: str
    actor_name: str
    mode: str
    status_from: Optional[str] = None
    status_to: str
    comment: str = ""
    timestamp: datetime


class BillItemResponse(BaseModel):
    id: Optional[str] = None
    date: str
    from_location: str
    to_location: str
    transport_mode: str = "Auto"
    purpose: str = "Field Visit (Implementation)"
    amount: float


class BillResponse(BaseModel):
    id: str
    bill_no: str
    submission_date: str
    travel_month: str
    budget_code: str = ""
    claimant_id: str
    claimant_snapshot: ClaimantSnapshot
    items: List[BillItemResponse]
    total_amount: float
    amount_in_words: str
    notes: str = ""
    status: BillStatus
    rejection: Optional[RejectionRecord] = None
    checked_record: Optional[ApprovalRecord] = None
    approved_record: Optional[ApprovalRecord] = None
    history: List[BillHistoryEvent] = Field(default_factory=list)
    pdf_metadata: dict = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
    submitted_at: Optional[datetime] = None


class PaginatedBillsResponse(BaseModel):
    items: List[BillResponse]
    total: int
    has_more: bool
    skip: int
    limit: int
