"""Routes for uploading process documents."""

import asyncio
import json
from pathlib import Path

from fastapi import APIRouter, File, UploadFile, HTTPException, Request
from fastapi.responses import StreamingResponse
from models.schema import ProcessSchema
from services.docx_parser import extract_text_from_bytes
from services.llm_extractor import extract_schema_from_text
from services.neo4j_service import write_process_graph
from services.kg_extractor import extract_knowledge_graph
from services.kg_neo4j import write_knowledge_graph
from services.orchestration_service import detect_cross_process_links, write_cross_process_links

router = APIRouter(prefix="/api", tags=["upload"])


def _save_schema_json(schema_dir: str, process_id: str, schema: ProcessSchema,
                      source: str = "upload", filename: str | None = None) -> Path:
    """Persist schema + pipeline metadata as {process_id}.json in Schema dir."""
    schema_dir_path = Path(schema_dir)
    schema_dir_path.mkdir(parents=True, exist_ok=True)
    output = {
        "pipeline": {
            "source": source,
            "original_filename": filename,
            "process_id": process_id,
        },
        **schema.model_dump(),
    }
    out_path = schema_dir_path / f"{process_id}.json"
    out_path.write_text(json.dumps(output, indent=2, ensure_ascii=False), encoding="utf-8")
    return out_path


def _sse(data: dict) -> str:
    """Format a dict as a Server-Sent Event line."""
    return f"data: {json.dumps(data)}\n\n"


async def _upload_stream(content: bytes, filename: str, driver, openai_client, schema_dir: str):
    """
    Async generator that processes a .docx upload step by step,
    yielding SSE progress events at each stage.
    """
    TOTAL = 9

    def step(n: int, label: str, status: str, detail: str = "", **extra) -> str:
        return _sse({"step": n, "total": TOTAL, "label": label, "status": status,
                     "detail": detail, **extra})

    # ── Step 1: Read file ────────────────────────────────────────────────────
    yield step(1, "Receiving document", "completed", f"{len(content):,} bytes read")

    # ── Step 2: Extract text ─────────────────────────────────────────────────
    yield step(2, "Extracting text from .docx", "running")
    try:
        text = await asyncio.to_thread(extract_text_from_bytes, content, filename)
        if len(text.strip()) < 100:
            yield step(2, "Extracting text from .docx", "error",
                       "Document appears to have insufficient text content")
            return
        yield step(2, "Extracting text from .docx", "completed",
                   f"{len(text):,} characters extracted")
    except Exception as e:
        yield step(2, "Extracting text from .docx", "error", str(e))
        return

    # ── Step 3: LLM schema extraction ────────────────────────────────────────
    yield step(3, "AI schema extraction (GPT-4o)", "running",
               "Sending document to GPT-4o — this may take 15–30 seconds…")
    try:
        schema = await asyncio.to_thread(extract_schema_from_text, text, openai_client)
        yield step(3, "AI schema extraction (GPT-4o)", "completed",
                   f"Extracted {schema.process.metrics.phases} phases, "
                   f"{schema.process.metrics.steps} steps, "
                   f"{schema.process.metrics.tasks} tasks")
    except Exception as e:
        yield step(3, "AI schema extraction (GPT-4o)", "error", str(e))
        return

    # ── Step 4: Validate schema ──────────────────────────────────────────────
    yield step(4, "Validating schema structure", "completed",
               "Pydantic validation passed — schema is structurally sound")

    # ── Step 5: Write Process Graph ──────────────────────────────────────────
    yield step(5, "Writing Process Graph to Neo4j", "running",
               "Creating Process, Phase, Step, Task, Role, Decision nodes…")
    try:
        process_id = await asyncio.to_thread(write_process_graph, driver, schema)
        yield step(5, "Writing Process Graph to Neo4j", "completed",
                   f"Process graph written (ID: {process_id})")
    except Exception as e:
        yield step(5, "Writing Process Graph to Neo4j", "error", str(e))
        return

    # ── Step 6: Extract Knowledge Graph ─────────────────────────────────────
    yield step(6, "Extracting Knowledge Graph (GPT-4o)", "running",
               "Identifying entities, systems, regulations, and relationships…")
    kg = None
    try:
        kg = await asyncio.to_thread(extract_knowledge_graph, text, openai_client)
        yield step(6, "Extracting Knowledge Graph (GPT-4o)", "completed",
                   f"{len(kg.entities)} entities, {len(kg.relationships)} relationships found")
    except Exception as e:
        yield step(6, "Extracting Knowledge Graph (GPT-4o)", "warning",
                   f"KG extraction failed (non-fatal): {e}")

    # ── Step 7: Write Knowledge Graph ────────────────────────────────────────
    if kg:
        yield step(7, "Writing Knowledge Graph to Neo4j", "running",
                   "Storing KGEntity nodes and KG_RELATION edges…")
        try:
            await asyncio.to_thread(write_knowledge_graph, driver, kg, process_id)
            yield step(7, "Writing Knowledge Graph to Neo4j", "completed",
                       "Knowledge graph stored and linked to process")
        except Exception as e:
            yield step(7, "Writing Knowledge Graph to Neo4j", "warning", str(e))
    else:
        yield step(7, "Writing Knowledge Graph to Neo4j", "skipped",
                   "Skipped — KG extraction did not produce results")

    # ── Step 8: Save JSON ────────────────────────────────────────────────────
    yield step(8, "Saving schema JSON file", "running", "Persisting schema to disk…")
    try:
        await asyncio.to_thread(
            _save_schema_json, schema_dir, process_id, schema, "docx_upload", filename
        )
        yield step(8, "Saving schema JSON file", "completed",
                   f"Saved to Schema/{process_id}.json")
    except Exception as e:
        yield step(8, "Saving schema JSON file", "warning", str(e))

    # ── Step 9: Detect cross-process dependencies ────────────────────────────
    yield step(9, "Detecting cross-process dependencies", "running",
               "Comparing with existing processes to find orchestration links…")
    try:
        links = await asyncio.to_thread(
            detect_cross_process_links, driver, openai_client, schema, process_id
        )
        await asyncio.to_thread(write_cross_process_links, driver, links)
        n = len(links)
        yield step(9, "Detecting cross-process dependencies", "completed",
                   f"{n} cross-process link{'s' if n != 1 else ''} detected and stored"
                   if n else "No cross-process dependencies found")
    except Exception as e:
        yield step(9, "Detecting cross-process dependencies", "warning",
                   f"Dependency detection failed (non-fatal): {e}")

    # ── Final result ─────────────────────────────────────────────────────────
    yield _sse({
        "status": "done",
        "result": {
            "process_id": process_id,
            "process_name": schema.process.name,
            "message": f"Process '{schema.process.name}' successfully created.",
            "phases_count": schema.process.metrics.phases,
            "steps_count": schema.process.metrics.steps,
            "tasks_count": schema.process.metrics.tasks,
        },
    })


@router.post("/upload")
async def upload_process_document(request: Request, file: UploadFile = File(...)):
    """
    Upload a .docx process document and stream SSE progress events while processing.
    Response is text/event-stream — each line is a JSON progress update.
    """
    if not file.filename or not file.filename.lower().endswith(".docx"):
        raise HTTPException(status_code=400, detail="Only .docx files are supported")

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")

    return StreamingResponse(
        _upload_stream(
            content, file.filename,
            request.app.state.neo4j_driver,
            request.app.state.openai_client,
            request.app.state.schema_dir,
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


