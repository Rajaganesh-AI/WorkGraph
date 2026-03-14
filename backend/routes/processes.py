"""Routes for querying process graphs, knowledge graphs, and schema details."""

import json
from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from models.schema import GraphData, ProcessSummary
from services.neo4j_service import (
    list_processes,
    get_graph_data,
    get_process_schema_data,
    delete_process,
)
from services.kg_neo4j import get_kg_graph_data
from typing import List

router = APIRouter(prefix="/api", tags=["processes"])

PIPELINE_STEPS = {
    "docx_upload": [
        {
            "step": 1,
            "title": "Document Upload",
            "detail": "User uploads a .docx file via the dashboard",
            "icon": "upload",
        },
        {
            "step": 2,
            "title": "Text Extraction",
            "detail": "Backend reads word/document.xml from the .docx zip and extracts all paragraph text using services/docx_parser.py",
            "icon": "file-text",
        },
        {
            "step": 3,
            "title": "LLM Schema Extraction",
            "detail": "Extracted text is sent to OpenAI GPT-4o with a structured system prompt. The model returns a JSON object with phases, steps, tasks, roles, decisions, and SLAs",
            "icon": "cpu",
        },
        {
            "step": 4,
            "title": "Pydantic Validation",
            "detail": "The JSON response is parsed and validated against the ProcessSchema Pydantic model in models/schema.py. Invalid structures are rejected.",
            "icon": "check-circle",
        },
        {
            "step": 5,
            "title": "JSON Schema Saved",
            "detail": "The validated schema is saved as Schema/{process_id}.json for reference and audit trail",
            "icon": "save",
        },
        {
            "step": 6,
            "title": "Neo4j Graph Written",
            "detail": "services/neo4j_service.py creates Process, Phase, Step, Task, Role, Decision, and Outcome nodes with MERGE, then creates all relationships: HAS_PHASE, HAS_STEP, NEXT, PARALLEL, JOIN, HAS_TASK, OWNED_BY, HAS_DECISION, LEADS_TO, ROUTES_TO",
            "icon": "git-branch",
        },
    ],
}


@router.get("/processes", response_model=List[ProcessSummary])
async def get_processes(request: Request):
    """List all processes stored in the graph database."""
    try:
        return list_processes(request.app.state.neo4j_driver)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch processes: {e}")


@router.get("/graph/{process_id}", response_model=GraphData)
async def get_graph(process_id: str, request: Request):
    """
    Return the full graph (nodes + edges) for a process,
    formatted for react-force-graph rendering.
    """
    try:
        data = get_graph_data(request.app.state.neo4j_driver, process_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch graph data: {e}")

    if not data.nodes:
        raise HTTPException(
            status_code=404,
            detail=f"No graph found for process ID: {process_id}",
        )
    return data


@router.get("/schema/{process_id}")
async def get_schema(process_id: str, request: Request):
    """
    Return structured schema details for a process:
    phases, steps (with roles/SLAs), tasks, decisions.
    """
    try:
        data = get_process_schema_data(request.app.state.neo4j_driver, process_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch schema: {e}")

    if not data:
        raise HTTPException(
            status_code=404,
            detail=f"No schema found for process ID: {process_id}",
        )
    return data


@router.get("/json/{process_id}")
async def get_process_json(process_id: str, request: Request):
    """
    Return the saved JSON schema file for a process plus pipeline step metadata.
    The JSON file is stored at Schema/{process_id}.json on upload.
    """
    schema_dir = Path(request.app.state.schema_dir)
    json_path = schema_dir / f"{process_id}.json"

    if not json_path.exists():
        raise HTTPException(
            status_code=404,
            detail=f"No schema JSON file found for process '{process_id}'. Try re-uploading the document.",
        )

    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to read schema file: {e}")

    source = data.get("pipeline", {}).get("source", "docx_upload")
    steps = PIPELINE_STEPS.get(source, PIPELINE_STEPS["docx_upload"])

    return {
        "pipeline": data.get("pipeline", {}),
        "pipeline_steps": steps,
        "schema": data,
        "json_path": str(json_path),
    }


@router.get("/kg/{process_id}", response_model=GraphData)
async def get_knowledge_graph(process_id: str, request: Request):
    """
    Return the Knowledge Graph (entities + relationships) for a process,
    formatted for react-force-graph rendering.
    """
    try:
        data = get_kg_graph_data(request.app.state.neo4j_driver, process_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch knowledge graph: {e}")

    if not data.nodes:
        raise HTTPException(
            status_code=404,
            detail=f"No knowledge graph found for process ID: {process_id}. Try re-uploading the document.",
        )
    return data


@router.delete("/processes/{process_id}")
async def remove_process(process_id: str, request: Request):
    """Delete a process, its Neo4j nodes, and its saved schema JSON file."""
    try:
        delete_process(request.app.state.neo4j_driver, process_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete process: {e}")

    # Remove the corresponding Schema/{process_id}.json if it exists
    schema_json = Path(request.app.state.schema_dir) / f"{process_id}.json"
    if schema_json.exists():
        try:
            schema_json.unlink()
        except Exception:
            pass  # Non-fatal — graph is already deleted

    return {"message": f"Process {process_id} deleted successfully"}
