from fastapi import APIRouter, HTTPException, Response
from fastapi.responses import FileResponse

from app.services.pdf_service import (
    ensure_conveyance_template,
    extract_template_logo,
    inspect_conveyance_template,
)

router = APIRouter(prefix="/api/templates", tags=["Templates"])


@router.get("/conveyance/preview")
async def preview_conveyance_template():
    """Serve the official conveyance.pdf base bill template for inspection and iframe preview."""
    path = ensure_conveyance_template()
    return FileResponse(
        path=str(path),
        media_type="application/pdf",
        filename="conveyance.pdf",
        headers={"Content-Disposition": 'inline; filename="conveyance.pdf"'},
    )


@router.get("/conveyance/schema")
async def get_conveyance_template_schema():
    """Inspect conveyance.pdf and return its dimensions, detected structure, and voucher column schema."""
    return inspect_conveyance_template()


@router.get("/conveyance/logo")
async def get_conveyance_template_logo():
    """Serve the official header logo extracted from conveyance.pdf for the live A4 preview."""
    extracted = extract_template_logo()
    if not extracted:
        raise HTTPException(status_code=404, detail="No logo found in conveyance.pdf")
    data, media_type = extracted
    return Response(
        content=data,
        media_type=media_type,
        headers={"Cache-Control": "public, max-age=86400"},
    )
