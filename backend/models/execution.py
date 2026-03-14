from pydantic import BaseModel
from typing import Optional, List
from enum import Enum


class StepStatus(str, Enum):
    NOT_STARTED = "NOT_STARTED"
    IN_PROGRESS = "IN_PROGRESS"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    SKIPPED = "SKIPPED"


class ExecutionStatus(str, Enum):
    PENDING = "PENDING"
    RUNNING = "RUNNING"
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"


class StepRunSummary(BaseModel):
    id: str
    step_id: str
    step_name: str
    phase_name: Optional[str] = None
    phase_order: Optional[int] = None
    step_order: Optional[int] = None
    owner: Optional[str] = None
    sla_days: Optional[int] = None
    status: StepStatus = StepStatus.NOT_STARTED
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    notes: Optional[str] = None
    assignee: Optional[str] = None


class ExecutionSummary(BaseModel):
    id: str
    process_id: str
    name: str
    description: Optional[str] = None
    status: ExecutionStatus = ExecutionStatus.PENDING
    total_steps: int = 0
    completed_steps: int = 0
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class ExecutionDetail(BaseModel):
    execution: ExecutionSummary
    step_runs: List[StepRunSummary]


class CreateExecutionRequest(BaseModel):
    process_id: str
    name: str
    description: Optional[str] = None


class UpdateStepRunRequest(BaseModel):
    status: StepStatus
    notes: Optional[str] = None
    assignee: Optional[str] = None
