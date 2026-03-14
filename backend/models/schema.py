from pydantic import BaseModel, Field, field_validator
from typing import Optional, List, Any
from datetime import datetime


# ── Shared coercion helper ────────────────────────────────────────────────────

def _coerce_int_days(v) -> Optional[int]:
    """
    Accept any numeric value for *_days fields from LLM responses.
    Floats like 0.5 or 0.25 are rounded up to 1 (minimum 1 day).
    None / 0 / negative → None (no SLA).
    """
    if v is None:
        return None
    try:
        f = float(v)
        if f <= 0:
            return None
        return max(1, round(f))
    except (TypeError, ValueError):
        return None


# ── Models ────────────────────────────────────────────────────────────────────

class DecisionOutcome(BaseModel):
    label: str
    next_step: Optional[str] = None
    terminal: Optional[str] = None
    note: Optional[str] = None


class Decision(BaseModel):
    id: str
    condition: str
    outcomes: List[DecisionOutcome]


class Task(BaseModel):
    id: str
    step_id: str
    name: str
    type: str
    conditional: bool = False
    condition: Optional[str] = None


class Step(BaseModel):
    id: str
    phase_id: str
    order: int
    name: str
    description: str
    owner: str
    sla_days: Optional[int] = None
    type: str
    parallel: bool = False
    join_point: bool = False
    join_from_steps: Optional[List[str]] = None
    next_steps: List[str] = []
    decisions: List[Decision] = []
    task_ids: List[str] = []
    terminal: Optional[str] = None

    @field_validator("sla_days", mode="before")
    @classmethod
    def coerce_sla_days(cls, v):
        return _coerce_int_days(v)


class Phase(BaseModel):
    id: str
    name: str
    order: int
    description: str
    step_ids: List[str]


class Role(BaseModel):
    id: str
    name: str
    department: str
    responsibilities: str


class TerminalNode(BaseModel):
    label: str
    meaning: str


class SlaHighlight(BaseModel):
    step_id: str
    step_name: str
    sla_days: int

    @field_validator("sla_days", mode="before")
    @classmethod
    def coerce_sla_days(cls, v):
        result = _coerce_int_days(v)
        return result if result is not None else 1


class ComplianceRule(BaseModel):
    rule: str
    description: str


class ProcessMetrics(BaseModel):
    phases: int
    steps: int
    tasks: int

    @field_validator("phases", "steps", "tasks", mode="before")
    @classmethod
    def coerce_metrics(cls, v):
        try:
            return max(0, round(float(v)))
        except (TypeError, ValueError):
            return 0


class ProcessInfo(BaseModel):
    id: str
    name: str
    description: str
    version: Optional[str] = "1.0"
    metrics: ProcessMetrics
    outcomes: List[str] = []


class ProcessSchema(BaseModel):
    process: ProcessInfo
    phases: List[Phase]
    steps: List[Step]
    tasks: List[Task]
    roles: List[Role]
    terminal_nodes: List[TerminalNode] = []
    sla_highlights: List[SlaHighlight] = []
    compliance: List[ComplianceRule] = []


class ProcessSummary(BaseModel):
    id: str
    name: str
    description: str
    phases_count: int
    steps_count: int
    tasks_count: int
    created_at: Optional[str] = None


class GraphNode(BaseModel):
    id: str
    label: str
    type: str
    properties: dict = {}


class GraphEdge(BaseModel):
    source: str
    target: str
    type: str
    properties: dict = {}


class GraphData(BaseModel):
    nodes: List[GraphNode]
    edges: List[GraphEdge]


class UploadResponse(BaseModel):
    process_id: str
    process_name: str
    message: str
    phases_count: int
    steps_count: int
    tasks_count: int
