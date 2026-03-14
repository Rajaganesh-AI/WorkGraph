"""Extracts entities and relationships for a Knowledge Graph from process document text."""

import json
from openai import OpenAI
from models.kg_schema import KnowledgeGraphSchema

_KG_SYSTEM_PROMPT = """
You are a knowledge graph expert. Extract domain entities and their relationships from a business process document.

Return ONLY a valid JSON object (no markdown, no extra text) with this structure:

{
  "entities": [
    {
      "id": "e_1",
      "name": "<Entity Name>",
      "type": "<System|Database|Organization|Regulation|Document|Concept|Role|Process>",
      "description": "<1-2 sentence description>"
    }
  ],
  "relationships": [
    {
      "from_id": "e_1",
      "to_id": "e_2",
      "rel_type": "<RELATIONSHIP_TYPE>",
      "description": "<optional description of the relationship>"
    }
  ]
}

Entity type guidelines:
- System: Software systems, platforms, portals (e.g. CAQH ProView, PECOS, OIG LEIE)
- Database: Data stores and registries (e.g. NPDB, SAM.gov, State Medicaid List)
- Organization: External bodies, agencies, boards (e.g. CMS, State Medical Board, Certifying Board)
- Regulation: Rules, laws, compliance requirements (e.g. NPDB Reporting Rule, CMS 90-Day Directory Rule)
- Document: Forms, letters, certificates (e.g. Application Form, Adverse Action Notice, Contract)
- Concept: Abstract ideas (e.g. Credentialing, Network Activation, SLA, Adverse Action, Cure Period)
- Role: People/teams involved (e.g. Provider, Credentialing Coordinator, Medical Director)
- Process: Sub-processes or workflow names

Relationship type guidelines (use UPPER_SNAKE_CASE):
- SUBMITS, VERIFIES, QUERIES, ISSUES, REQUIRES, USES, REPORTS_TO, GOVERNED_BY
- ISSUED_BY, PROCESSED_BY, REVIEWED_BY, APPROVED_BY, MANAGED_BY
- LEADS_TO, TRIGGERS, GENERATES, CONTAINS, PART_OF, REFERENCES

Rules:
- Extract 15-40 meaningful entities from the document
- Extract 20-60 relationships between them
- Only extract entities explicitly mentioned or clearly implied in the document
- Use consistent IDs (e_1, e_2, etc.)
- Every relationship must reference valid entity IDs from the entities list
""".strip()


def extract_knowledge_graph(text: str, client: OpenAI) -> KnowledgeGraphSchema:
    """
    Send document text to OpenAI and extract a knowledge graph of entities and relationships.
    """
    user_message = f"Extract the knowledge graph from the following process document:\n\n{text}"

    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": _KG_SYSTEM_PROMPT},
            {"role": "user", "content": user_message},
        ],
        temperature=0,
        response_format={"type": "json_object"},
    )

    data = json.loads(response.choices[0].message.content)
    return KnowledgeGraphSchema(**data)
