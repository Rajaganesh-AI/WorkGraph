from pydantic import BaseModel
from typing import Optional, List


class KGEntity(BaseModel):
    id: str
    name: str
    type: str  # System, Database, Organization, Regulation, Document, Concept, Role
    description: Optional[str] = None


class KGRelationship(BaseModel):
    from_id: str
    to_id: str
    rel_type: str  # REQUIRES, USES, ISSUES, REPORTS_TO, GOVERNED_BY, VERIFIES, SUBMITS, etc.
    description: Optional[str] = None


class KnowledgeGraphSchema(BaseModel):
    entities: List[KGEntity]
    relationships: List[KGRelationship]
