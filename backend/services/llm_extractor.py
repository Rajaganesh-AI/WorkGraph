"""Uses OpenAI to extract structured ProcessSchema JSON from raw document text."""

import json
import re
import uuid
from openai import OpenAI
from models.schema import ProcessSchema

_SYSTEM_PROMPT = """
You are an expert business process analyst. Your task is to analyze a process document and extract a structured JSON schema representing the work graph.

Return ONLY a valid JSON object (no markdown, no extra text) matching this exact schema:

{
  "process": {
    "id": "proc_<slug>_v1",
    "name": "<Process Name>",
    "description": "<Brief description>",
    "version": "1.0",
    "metrics": {"phases": <int>, "steps": <int>, "tasks": <int>},
    "outcomes": ["<terminal outcome labels>"]
  },
  "phases": [
    {
      "id": "phase_<n>",
      "name": "<Phase Name>",
      "order": <int>,
      "description": "<description>",
      "step_ids": ["step_<n>", ...]
    }
  ],
  "steps": [
    {
      "id": "step_<n>",
      "phase_id": "phase_<n>",
      "order": <int>,
      "name": "<Step Name>",
      "description": "<description>",
      "owner": "<role_id>",
      "sla_days": <int or null>,
      "type": "<Manual|Automated|Primary Source Verification|Committee Meeting>",
      "parallel": <bool>,
      "join_point": <bool>,
      "join_from_steps": ["step_<n>"] or null,
      "next_steps": ["step_<n>"],
      "decisions": [
        {
          "id": "dec_<n>_<m>",
          "condition": "<condition label>",
          "outcomes": [
            {"label": "<OUTCOME>", "next_step": "step_<n>" or null, "terminal": "<TERMINAL>" or null, "note": "<optional>"}
          ]
        }
      ],
      "task_ids": ["task_<n>_<m>"],
      "terminal": "<TERMINAL>" or null
    }
  ],
  "tasks": [
    {
      "id": "task_<n>_<m>",
      "step_id": "step_<n>",
      "name": "<Task Name>",
      "type": "<Manual|Automated|Primary Source Verification|Committee Meeting>",
      "conditional": <bool>,
      "condition": "<condition string>" or null
    }
  ],
  "roles": [
    {
      "id": "<role_id_snake_case>",
      "name": "<Role Name>",
      "department": "<Department>",
      "responsibilities": "<brief description>"
    }
  ],
  "terminal_nodes": [
    {"label": "<TERMINAL>", "meaning": "<what this means>"}
  ],
  "sla_highlights": [
    {"step_id": "step_<n>", "step_name": "<name>", "sla_days": <int>}
  ],
  "compliance": [
    {"rule": "<rule name>", "description": "<description>"}
  ],
  "cure_periods": [
    {"trigger": "<event>", "days": "<int or string>", "description": "<description>"}
  ]
}

Rules:
- Extract ALL phases, steps, and tasks mentioned in the document.
- Identify parallel steps (steps that run concurrently) and set parallel=true.
- Identify join points (where parallel branches re-converge) and set join_point=true.
- Map each step to a role using snake_case role IDs.
- Capture all decision points with their outcome branches and next steps.
- Include terminal nodes (end states) for denied, active, suspended outcomes.
- Assign realistic SLA days based on context clues in the document.
- Generate unique sequential IDs for all entities.
""".strip()


def extract_schema_from_text(text: str, client: OpenAI) -> ProcessSchema:
    """
    Send document text to OpenAI and parse the returned JSON into a ProcessSchema.
    """
    user_message = f"Extract the process schema from the following document:\n\n{text}"

    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": _SYSTEM_PROMPT},
            {"role": "user", "content": user_message},
        ],
        temperature=0,
        response_format={"type": "json_object"},
    )

    raw_json = response.choices[0].message.content
    data = json.loads(raw_json)

    # Ensure process has a unique ID if not provided properly
    if not data.get("process", {}).get("id"):
        slug = re.sub(r"\W+", "_", data["process"]["name"].lower())[:30]
        data["process"]["id"] = f"proc_{slug}_{uuid.uuid4().hex[:6]}"
    else:
        # Append a short unique suffix to avoid collisions on re-upload
        existing_id = data["process"]["id"]
        suffix = uuid.uuid4().hex[:6]
        data["process"]["id"] = f"{existing_id}_{suffix}"

    return ProcessSchema(**data)
