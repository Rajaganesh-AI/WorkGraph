"""Execution routes: create and manage process execution instances and step status tracking."""

from fastapi import APIRouter, HTTPException, Request
from models.execution import (
    CreateExecutionRequest,
    UpdateStepRunRequest,
    ExecutionSummary,
    ExecutionDetail,
    StepRunSummary,
)
from services.execution_service import (
    create_execution,
    list_executions,
    get_execution_detail,
    update_step_run,
    delete_execution,
)
from typing import List

router = APIRouter(prefix="/api", tags=["executions"])


@router.post("/executions", response_model=ExecutionDetail)
async def create_new_execution(body: CreateExecutionRequest, request: Request):
    """Create a new execution instance for a process with auto-created step runs."""
    try:
        return create_execution(
            driver=request.app.state.neo4j_driver,
            process_id=body.process_id,
            name=body.name,
            description=body.description,
        )
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to create execution: {e}")


@router.get("/executions/process/{process_id}", response_model=List[ExecutionSummary])
async def get_executions_for_process(process_id: str, request: Request):
    """List all execution instances for a given process."""
    try:
        return list_executions(request.app.state.neo4j_driver, process_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list executions: {e}")


@router.get("/executions/{execution_id}", response_model=ExecutionDetail)
async def get_execution(execution_id: str, request: Request):
    """Get full execution detail including all step run statuses."""
    try:
        return get_execution_detail(request.app.state.neo4j_driver, execution_id)
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to get execution: {e}")


@router.patch("/executions/{execution_id}/steps/{step_id}", response_model=StepRunSummary)
async def update_step(
    execution_id: str,
    step_id: str,
    body: UpdateStepRunRequest,
    request: Request,
):
    """Update the status (and optional notes/assignee) of a step within an execution."""
    try:
        return update_step_run(
            driver=request.app.state.neo4j_driver,
            execution_id=execution_id,
            step_id=step_id,
            status=body.status,
            notes=body.notes,
            assignee=body.assignee,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to update step: {e}")


@router.delete("/executions/{execution_id}")
async def remove_execution(execution_id: str, request: Request):
    """Delete an execution and all its step runs."""
    try:
        delete_execution(request.app.state.neo4j_driver, execution_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete execution: {e}")
    return {"message": f"Execution {execution_id} deleted"}
