"""Routes for the cross-process orchestration layer."""

import asyncio
from fastapi import APIRouter, HTTPException, Request

from models.orchestration import OrchestrationGraph, CrossProcessLink
from services.orchestration_service import (
    get_orchestration_graph,
    get_process_links,
    backfill_orchestration,
    get_activity_log,
)

router = APIRouter(prefix="/api", tags=["orchestration"])


@router.get("/orchestration", response_model=OrchestrationGraph)
async def get_orchestration(request: Request):
    """
    Return the full orchestration graph: all Process nodes with execution status
    and all CROSS_PROCESS_LINK edges between them.
    """
    try:
        return await asyncio.to_thread(
            get_orchestration_graph, request.app.state.neo4j_driver
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch orchestration graph: {e}")


@router.get("/orchestration/{process_id}/links", response_model=list[CrossProcessLink])
async def get_links_for_process(process_id: str, request: Request):
    """Return all cross-process links where the given process is source or target."""
    try:
        return await asyncio.to_thread(
            get_process_links, request.app.state.neo4j_driver, process_id
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch process links: {e}")


@router.get("/orchestration/activity")
async def get_activity(request: Request, limit: int = 50):
    """Return a unified activity feed across all executions and step runs."""
    try:
        events = await asyncio.to_thread(
            get_activity_log, request.app.state.neo4j_driver, limit
        )
        return events
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch activity log: {e}")


@router.post("/orchestration/backfill")
async def backfill(request: Request):
    """
    Retroactively detect and store cross-process links for all existing processes.
    Useful after first deployment or after multiple processes were loaded without
    the orchestration step in the upload pipeline.
    This is an expensive operation (multiple GPT-4o calls) — call it once manually.
    """
    try:
        total = await asyncio.to_thread(
            backfill_orchestration,
            request.app.state.neo4j_driver,
            request.app.state.openai_client,
        )
        return {"message": f"Backfill complete — {total} cross-process link(s) detected and stored."}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Backfill failed: {e}")
