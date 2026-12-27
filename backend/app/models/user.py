from datetime import datetime
from typing import List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field, field_validator

AllowedMode = Literal["Received", "Checked", "Approved"]
RoleType = Literal["Super Admin", "Received User", "Checked User", "Approved User", "Custom"]


class LoginRequest(BaseModel):
    identifier: str = Field(..., min_length=2, max_length=120, description="Username or email address")
    password: str = Field(..., min_length=1, max_length=128)


class ProfileUpdate(BaseModel):
    employee_name: str = Field(..., min_length=1, max_length=120)
    employee_id: str = Field(default="", max_length=60)
    designation: str = Field(default="", max_length=120)
    budget_code: str = Field(default="", max_length=60)
    account_no: str = Field(default="", max_length=80)
    bank_name_branch: str = Field(default="", max_length=180)
    signature_data: str = Field(default="", max_length=2_000_000)

    @field_validator("signature_data")
    @classmethod
    def validate_signature(cls, v: str) -> str:
        v = (v or "").strip()
        if not v:
            return ""
        if not (v.startswith("data:image/png;base64,") or v.startswith("data:image/jpeg;base64,") or v.startswith("data:image/jpg;base64,")):
            raise ValueError("Signature must be a valid PNG or JPG base64 data URL.")
        return v


class UserCreate(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    username: str = Field(..., min_length=3, max_length=60, pattern=r"^[a-zA-Z0-9_.-]+$")
    email: Optional[EmailStr] = None
    password: str = Field(..., min_length=6, max_length=128)
    role_type: RoleType = "Received User"
    allowed_modes: List[AllowedMode] = Field(default_factory=lambda: ["Received"])
    is_super_admin: bool = False
    is_dw_staff: bool = False
    is_active: bool = True

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip().lower()

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: object) -> object:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: Optional[EmailStr]) -> Optional[str]:
        return str(v).strip().lower() if v is not None else None


class UserUpdate(BaseModel):
    full_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    email: Optional[EmailStr] = None
    role_type: Optional[RoleType] = None
    allowed_modes: Optional[List[AllowedMode]] = None
    is_super_admin: Optional[bool] = None
    is_dw_staff: Optional[bool] = None
    is_active: Optional[bool] = None

    @field_validator("email", mode="before")
    @classmethod
    def empty_email_to_none(cls, v: object) -> object:
        if isinstance(v, str) and not v.strip():
            return None
        return v

    @field_validator("email")
    @classmethod
    def normalize_email(cls, v: Optional[EmailStr]) -> Optional[str]:
        return str(v).strip().lower() if v is not None else None


class PasswordResetRequest(BaseModel):
    new_password: str = Field(..., min_length=6, max_length=128)


class PasswordChangeRequest(BaseModel):
    old_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)
    confirm_password: str = Field(..., min_length=6, max_length=128)


class UserResponse(BaseModel):
    id: str
    full_name: str
    username: str
    email: str
    role_type: str
    is_super_admin: bool
    is_dw_staff: bool = False
    allowed_modes: List[str]
    is_active: bool
    employee_name: str
    employee_id: str
    designation: str
    budget_code: str
    account_no: str
    bank_name_branch: str
    signature_data: str
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse
