from datetime import datetime
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator

from app.models.bill import ApprovalRecord, BillHistoryEvent, ClaimantSnapshot, RejectionRecord

TimeSheetStatus = Literal[
    "Draft",
    "In Review",
    "Rejected",
    "Checked",
    "Pending Approval",
    "Approved",
]
TransportChoice = Literal["Yes", "No"]


class TimeSheetEntryInput(BaseModel):
    id: Optional[str] = None
    date: str = Field(..., min_length=8, max_length=16, description="ISO date YYYY-MM-DD")
    display_date: Optional[str] = Field(default=None, max_length=16)
    arrival_time: str = Field(..., min_length=3, max_length=24)
    departure_time: str = Field(..., min_length=3, max_length=24)
    remarks: str = Field(default="", max_length=200)


class TimeSheetEntryResponse(BaseModel):
    id: Optional[str] = None
    sl_no: int
    date: str
    display_date: str
    arrival_time: str
    departure_time: str
    remarks: str = ""


class TimeSheetCreate(BaseModel):
    sheet_no: Optional[str] = Field(default=None, max_length=40)
    month: int = Field(..., ge=1, le=12)
    year: int = Field(..., ge=2000, le=2100)
    duty_station: str = Field(..., min_length=1, max_length=160)
    budget_code: Optional[str] = Field(default=None, max_length=60)
    transport: TransportChoice = "No"
    entries: List[TimeSheetEntryInput] = Field(..., min_length=1, max_length=31)
    notes: str = Field(default="", max_length=600)

    @field_validator("duty_station")
    @classmethod
    def clean_duty_station(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Duty Station / Location is required.")
        return cleaned


class TimeSheetUpdate(BaseModel):
    sheet_no: str = Field(..., min_length=2, max_length=40)
    month: int = Field(..., ge=1, le=12)
    year: int = Field(..., ge=2000, le=2100)
    duty_station: str = Field(..., min_length=1, max_length=160)
    budget_code: Optional[str] = Field(default=None, max_length=60)
    transport: TransportChoice = "No"
    entries: List[TimeSheetEntryInput] = Field(..., min_length=1, max_length=31)
    notes: str = Field(default="", max_length=600)

    @field_validator("duty_station")
    @classmethod
    def clean_duty_station(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Duty Station / Location is required.")
        return cleaned


class TimeSheetBudgetCodeUpdateRequest(BaseModel):
    budget_code: str = Field(default="", max_length=60)


class TimeSheetCheckConfirmRequest(BaseModel):
    budget_code: Optional[str] = Field(default=None, max_length=60)
    checked_date: Optional[str] = Field(default=None, max_length=32)
    approved_date: Optional[str] = Field(default=None, max_length=32)


class TimeSheetDatesUpdateRequest(BaseModel):
    checked_date: Optional[str] = Field(default=None, max_length=32)
    approved_date: Optional[str] = Field(default=None, max_length=32)


class TimeSheetApproveRequest(BaseModel):
    remarks: str = Field(default="", max_length=400)
    budget_code: Optional[str] = Field(default=None, max_length=60)
    approved_date: Optional[str] = Field(default=None, max_length=32)


class TimeSheetRejectRequest(BaseModel):
    comment: str = Field(..., min_length=3, max_length=600)

    @field_validator("comment")
    @classmethod
    def clean_comment(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 3:
            raise ValueError("Rejection comment must be at least 3 characters.")
        return cleaned


class TimeSheetResponse(BaseModel):
    id: str
    sheet_no: str
    month: int
    year: int
    month_label: str
    year_short: str
    period_label: str
    duty_station: str
    center: str = "HSPSD"
    budget_code: str = ""
    transport: TransportChoice = "No"
    total_working_days: int
    claimant_id: str
    claimant_snapshot: ClaimantSnapshot
    entries: List[TimeSheetEntryResponse]
    notes: str = ""
    status: TimeSheetStatus
    rejection: Optional[RejectionRecord] = None
    checked_record: Optional[ApprovalRecord] = None
    approved_record: Optional[ApprovalRecord] = None
    checked_date: Optional[str] = None
    approved_date: Optional[str] = None
    history: List[BillHistoryEvent] = Field(default_factory=list)
    pdf_metadata: Dict[str, object] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
    submitted_at: Optional[datetime] = None


class PaginatedTimeSheetsResponse(BaseModel):
    items: List[TimeSheetResponse]
    total: int
    has_more: bool
    skip: int
    limit: int
