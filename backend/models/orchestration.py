"""Pydantic models for the cross-process orchestration layer."""

from pydantic import BaseModel
from typing import Optional, List, Literal


LinkType = Literal["TRIGGERS", "WAITS_FOR", "SHARES_OUTPUT_WITH", "BLOCKS"]


class CrossProcessLink(BaseModel):
    from_process_id: str
    from_process_name: str = ""
    to_process_id: str
    to_process_name: str = ""
    link_type: LinkType
    from_step_id: Optional[str] = None
    from_step_name: Optional[str] = None
    to_step_id: Optional[str] = None
    to_step_name: Optional[str] = None
    description: str = ""
    condition: Optional[str] = None


class OrchestrationNode(BaseModel):
    id: str
    name: str
    description: str
    phases_count: int = 0
    steps_count: int = 0
    tasks_count: int = 0
    # Latest execution status across all executions for this process
    exec_status: Optional[str] = None   # NOT_STARTED | IN_PROGRESS | COMPLETED | FAILED | None
    link_count: int = 0


class OrchestrationGraph(BaseModel):
    processes: List[OrchestrationNode]
    links: List[CrossProcessLink]
