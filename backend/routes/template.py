"""Routes for process document template download and document conversion."""

import asyncio
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import Response, StreamingResponse

from services.docx_parser import extract_text_from_bytes
from services.doc_converter import convert_document, build_converted_docx

router = APIRouter(prefix="/api", tags=["template"])

_TEMPLATE_FILENAME = "Process_Document_Template.docx"


def _get_template_path(request: Request) -> Path:
    """Resolve the template file path from app state or fallback."""
    templates_dir = getattr(request.app.state, "templates_dir", None)
    if templates_dir:
        return Path(templates_dir) / _TEMPLATE_FILENAME
    # Fallback: Templates/ is two levels up from this file (backend/routes → backend → root)
    return Path(__file__).parent.parent.parent / "Templates" / _TEMPLATE_FILENAME


@router.get("/template/download")
async def download_template(request: Request):
    """
    Serve the Process_Document_Template.docx file for download.
    """
    path = _get_template_path(request)
    if not path.exists():
        raise HTTPException(
            status_code=404,
            detail="Template file not found. Please contact the administrator.",
        )

    content = await asyncio.to_thread(path.read_bytes)
    return Response(
        content=content,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="{_TEMPLATE_FILENAME}"',
        },
    )


@router.post("/convert")
async def convert_process_document(request: Request, file: UploadFile = File(...)):
    """
    Accept any .docx process document, reformat it to the WorkGraph template
    structure using GPT-4o, and return the converted .docx for download.
    """
    if not file.filename or not file.filename.lower().endswith(".docx"):
        raise HTTPException(status_code=400, detail="Only .docx files are supported")

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    # Extract text from the uploaded document
    try:
        text = await asyncio.to_thread(extract_text_from_bytes, content, file.filename)
    except Exception as e:
        raise HTTPException(status_code=422, detail=f"Failed to read document: {e}")

    if not text.strip():
        raise HTTPException(status_code=422, detail="Document contains no extractable text")

    # Call GPT-4o to convert to template structure
    openai_client = request.app.state.openai_client
    try:
        structured = await asyncio.to_thread(convert_document, text, openai_client)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI conversion failed: {e}")

    # Build the output .docx
    try:
        docx_bytes = await asyncio.to_thread(build_converted_docx, structured)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate converted document: {e}")

    stem = Path(file.filename).stem
    out_name = f"{stem}_workgraph_template.docx"

    return Response(
        content=docx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={
            "Content-Disposition": f'attachment; filename="{out_name}"',
        },
    )
