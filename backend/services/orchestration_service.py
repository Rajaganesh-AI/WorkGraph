"""
Cross-process orchestration service.

Responsibilities:
  1. detect_cross_process_links  — GPT-4o analyses a newly uploaded process against
                                   all existing processes and returns structured links
  2. write_cross_process_links   — MERGE links as CROSS_PROCESS_LINK edges in Neo4j
  3. get_orchestration_graph     — query all Process nodes + cross-links + exec status
  4. get_process_links           — all links touching a specific process
  5. backfill_orchestration      — retroactively detect links for all existing processes
"""

import json
from neo4j import Driver
from openai import OpenAI

from models.schema import ProcessSchema
from models.orchestration import CrossProcessLink, OrchestrationGraph, OrchestrationNode


# ── Prompt ────────────────────────────────────────────────────────────────────

_DETECTION_SYSTEM_PROMPT = """
You are an expert healthcare workflow architect.
Your task is to identify dependencies between business processes.

Given:
- A NEWLY UPLOADED process (its name, description, and all steps with descriptions)
- EXISTING processes already in the system (name, description, step summaries)

Identify all cross-process dependencies. Look for:
- Steps in the new process that mention, require output from, or trigger another process
- Steps in any existing process that reference the new process by name or concept
- Shared handoff points, gate conditions, authorization/approval triggers

You MUST return a JSON object in EXACTLY this format:
{
  "links": [
    {
      "from_process_id": "<id of the process that initiates/triggers>",
      "from_process_name": "<name>",
      "to_process_id": "<id of the process being depended on or triggered>",
      "to_process_name": "<name>",
      "link_type": "<TRIGGERS|WAITS_FOR|SHARES_OUTPUT_WITH|BLOCKS>",
      "from_step_id": "<step id in from_process, or null>",
      "from_step_name": "<step name, or null>",
      "to_step_id": "<step id in to_process, or null>",
      "to_step_name": "<step name, or null>",
      "description": "<one sentence describing the dependency>",
      "condition": "<the condition under which this link fires, or null>"
    }
  ]
}

Link type guidelines:
- TRIGGERS: Process A completing a step starts/unblocks a step in Process B
- WAITS_FOR: Process A pauses at a step until Process B completes a step
- SHARES_OUTPUT_WITH: Process A produces data/artifacts consumed by Process B
- BLOCKS: Process B cannot proceed until Process A reaches a specific state

If no dependencies exist, return: {"links": []}
Always use exactly {"links": [...]} as the top-level key. No other format is accepted.
""".strip()


def _build_step_summary(steps: list) -> str:
    lines = []
    for s in steps[:30]:  # cap at 30 steps to manage token count
        desc = (s.description or "")[:120]
        lines.append(f"  - [{s.id}] {s.name}: {desc}")
    return "\n".join(lines)


def _build_process_summary(proc_id: str, proc_name: str, proc_desc: str,
                           steps_text: str) -> str:
    return (
        f"Process ID: {proc_id}\n"
        f"Name: {proc_name}\n"
        f"Description: {proc_desc}\n"
        f"Steps:\n{steps_text}"
    )


def detect_cross_process_links(
    driver: Driver,
    openai_client: OpenAI,
    new_schema: ProcessSchema,
    new_process_id: str,
) -> list[CrossProcessLink]:
    """
    Use GPT-4o to detect cross-process dependencies between the newly uploaded
    process and all existing processes already stored in the system.
    Returns a (possibly empty) list of CrossProcessLink objects.
    """
    # Fetch existing processes from Neo4j (excluding the new one)
    with driver.session() as session:
        result = session.run(
            """
            MATCH (p:Process)
            WHERE p.id <> $new_id
            OPTIONAL MATCH (s:Step {process_id: p.id})
            WITH p, collect({id: s.id, name: s.name, description: s.description}) AS steps
            RETURN p.id          AS id,
                   p.name        AS name,
                   p.description AS description,
                   p.created_at  AS created_at,
                   steps
            ORDER BY created_at DESC
            """,
            new_id=new_process_id,
        )
        existing = result.data()

    if not existing:
        return []  # No other processes to compare against

    # Build new process summary
    new_steps_text = _build_step_summary(new_schema.steps)
    new_summary = _build_process_summary(
        new_process_id,
        new_schema.process.name,
        new_schema.process.description,
        new_steps_text,
    )

    # Build existing processes summaries
    existing_summaries = []
    for proc in existing:
        steps = [
            type("S", (), {"id": s.get("id", ""), "name": s.get("name", ""),
                           "description": s.get("description", "")})()
            for s in (proc["steps"] or []) if s.get("name")
        ]
        steps_text = _build_step_summary(steps)
        existing_summaries.append(
            _build_process_summary(
                proc["id"], proc["name"], proc["description"] or "", steps_text
            )
        )

    user_message = (
        "NEWLY UPLOADED PROCESS:\n"
        f"{new_summary}\n\n"
        "EXISTING PROCESSES:\n"
        + "\n\n---\n\n".join(existing_summaries)
    )

    response = openai_client.chat.completions.create(
        model="gpt-4o",
        messages=[
            {"role": "system", "content": _DETECTION_SYSTEM_PROMPT},
            {"role": "user", "content": user_message},
        ],
        temperature=0,
        response_format={"type": "json_object"},
    )

    raw = response.choices[0].message.content
    data = json.loads(raw)

    # Normalise to a list of dicts regardless of what GPT-4o chose to wrap things in.
    # Possible shapes:
    #   {"links": [...]}          ← preferred (matches new prompt)
    #   {"dependencies": [...]}   ← fallback key name
    #   [...]                     ← bare array (response_format doesn't allow this but be safe)
    #   {...link object...}       ← GPT-4o returned a single link as a flat object
    if isinstance(data, list):
        items = data
    elif isinstance(data, dict):
        if "links" in data:
            items = data["links"] if isinstance(data["links"], list) else [data["links"]]
        elif "dependencies" in data:
            items = data["dependencies"] if isinstance(data["dependencies"], list) else []
        elif "from_process_id" in data:
            # GPT-4o returned the link itself as the top-level object
            items = [data]
        else:
            # Try first list value as last resort
            first_val = next((v for v in data.values() if isinstance(v, list)), None)
            items = first_val if first_val is not None else []
    else:
        items = []

    links = []
    for item in items:
        if not isinstance(item, dict):
            continue
        # Normalise link_type to uppercase so minor casing differences don't fail validation
        if "link_type" in item:
            item["link_type"] = str(item["link_type"]).upper()
        try:
            links.append(CrossProcessLink(**item))
        except Exception as exc:
            # Log but don't crash — one bad item shouldn't kill the whole batch
            print(f"[orchestration] Skipping invalid link item: {exc} | item={item}")
            continue

    return links


def write_cross_process_links(driver: Driver, links: list[CrossProcessLink]) -> None:
    """Store cross-process links as CROSS_PROCESS_LINK relationships in Neo4j."""
    if not links:
        return

    rows = [
        {
            "from_id":         lnk.from_process_id,
            "to_id":           lnk.to_process_id,
            "link_type":       lnk.link_type,
            "from_step_id":    lnk.from_step_id,
            "from_step_name":  lnk.from_step_name,
            "to_step_id":      lnk.to_step_id,
            "to_step_name":    lnk.to_step_name,
            "description":     lnk.description,
            "condition":       lnk.condition,
        }
        for lnk in links
    ]

    with driver.session() as session:
        session.run(
            """
            UNWIND $rows AS row
            MATCH (from:Process {id: row.from_id})
            MATCH (to:Process   {id: row.to_id})
            MERGE (from)-[r:CROSS_PROCESS_LINK {
                from_step_id: coalesce(row.from_step_id, '__none__'),
                to_step_id:   coalesce(row.to_step_id,   '__none__')
            }]->(to)
            SET r.link_type      = row.link_type,
                r.from_step_name = row.from_step_name,
                r.to_step_name   = row.to_step_name,
                r.description    = row.description,
                r.condition      = row.condition
            """,
            rows=rows,
        )


def get_orchestration_graph(driver: Driver) -> OrchestrationGraph:
    """
    Return all Process nodes with their cross-process links and latest execution status.
    """
    with driver.session() as session:
        # Processes with exec status — two separate WITH clauses to avoid
        # Neo4j "aggregation variable declared before WITH" error
        proc_result = session.run(
            """
            MATCH (p:Process)
            OPTIONAL MATCH (e:Execution {process_id: p.id})
            WITH p, collect(e.status) AS exec_statuses
            OPTIONAL MATCH (p)-[lnk:CROSS_PROCESS_LINK]-()
            WITH p, exec_statuses, count(lnk) AS link_count
            RETURN p.id           AS id,
                   p.name         AS name,
                   p.description  AS description,
                   p.phases_count AS phases_count,
                   p.steps_count  AS steps_count,
                   p.tasks_count  AS tasks_count,
                   exec_statuses,
                   link_count
            """
        )
        proc_rows = proc_result.data()

        # Links
        link_result = session.run(
            """
            MATCH (from:Process)-[r:CROSS_PROCESS_LINK]->(to:Process)
            RETURN from.id   AS from_id,
                   from.name AS from_name,
                   to.id     AS to_id,
                   to.name   AS to_name,
                   r.link_type      AS link_type,
                   r.from_step_id   AS from_step_id,
                   r.from_step_name AS from_step_name,
                   r.to_step_id     AS to_step_id,
                   r.to_step_name   AS to_step_name,
                   r.description    AS description,
                   r.condition      AS condition
            """
        )
        link_rows = link_result.data()

    def _derive_status(statuses: list) -> str | None:
        """Map Neo4j Execution.status values to frontend display labels."""
        if not statuses:
            return None
        s = [x for x in statuses if x]
        if not s:
            return None
        if "FAILED" in s:
            return "FAILED"
        # RUNNING is the live Neo4j value — surface as IN_PROGRESS for the frontend
        if "RUNNING" in s or "IN_PROGRESS" in s:
            return "IN_PROGRESS"
        if all(x == "COMPLETED" for x in s):
            return "COMPLETED"
        # PENDING / anything else → NOT_STARTED
        return "NOT_STARTED"

    processes = [
        OrchestrationNode(
            id=r["id"],
            name=r["name"] or "",
            description=r["description"] or "",
            phases_count=r["phases_count"] or 0,
            steps_count=r["steps_count"] or 0,
            tasks_count=r["tasks_count"] or 0,
            exec_status=_derive_status(r["exec_statuses"]),
            link_count=r["link_count"] or 0,
        )
        for r in proc_rows
    ]

    links = []
    for r in link_rows:
        lt = r["link_type"]
        if lt not in ("TRIGGERS", "WAITS_FOR", "SHARES_OUTPUT_WITH", "BLOCKS"):
            lt = "TRIGGERS"
        links.append(
            CrossProcessLink(
                from_process_id=r["from_id"],
                from_process_name=r["from_name"] or "",
                to_process_id=r["to_id"],
                to_process_name=r["to_name"] or "",
                link_type=lt,
                from_step_id=r["from_step_id"],
                from_step_name=r["from_step_name"],
                to_step_id=r["to_step_id"],
                to_step_name=r["to_step_name"],
                description=r["description"] or "",
                condition=r["condition"],
            )
        )

    return OrchestrationGraph(processes=processes, links=links)


def get_process_links(driver: Driver, process_id: str) -> list[CrossProcessLink]:
    """Return all cross-process links where this process is source or target."""
    with driver.session() as session:
        result = session.run(
            """
            MATCH (from:Process)-[r:CROSS_PROCESS_LINK]->(to:Process)
            WHERE from.id = $pid OR to.id = $pid
            RETURN from.id   AS from_id,
                   from.name AS from_name,
                   to.id     AS to_id,
                   to.name   AS to_name,
                   r.link_type      AS link_type,
                   r.from_step_id   AS from_step_id,
                   r.from_step_name AS from_step_name,
                   r.to_step_id     AS to_step_id,
                   r.to_step_name   AS to_step_name,
                   r.description    AS description,
                   r.condition      AS condition
            """,
            pid=process_id,
        )
        rows = result.data()

    links = []
    for r in rows:
        lt = r["link_type"]
        if lt not in ("TRIGGERS", "WAITS_FOR", "SHARES_OUTPUT_WITH", "BLOCKS"):
            lt = "TRIGGERS"
        links.append(
            CrossProcessLink(
                from_process_id=r["from_id"],
                from_process_name=r["from_name"] or "",
                to_process_id=r["to_id"],
                to_process_name=r["to_name"] or "",
                link_type=lt,
                from_step_id=r["from_step_id"],
                from_step_name=r["from_step_name"],
                to_step_id=r["to_step_id"],
                to_step_name=r["to_step_name"],
                description=r["description"] or "",
                condition=r["condition"],
            )
        )
    return links


def backfill_orchestration(driver: Driver, openai_client: OpenAI) -> int:
    """
    Retroactively detect and store cross-process links for all existing processes.
    Processes are loaded from Neo4j, then each is analysed against all others.
    Returns the total number of links stored.
    """
    from pathlib import Path
    import json as _json

    # Fetch all process schemas from the Schema/ JSON files via Neo4j process list
    with driver.session() as session:
        result = session.run(
            """
            MATCH (p:Process)
            RETURN p.id AS id, p.name AS name, p.description AS description
            """
        )
        all_procs = result.data()

    if len(all_procs) < 2:
        return 0

    # Load each schema from the Schema/ JSON files on disk
    # (the schemas were saved during upload)
    schema_root = Path(__file__).parent.parent.parent / "Schema"
    loaded: list[tuple[str, ProcessSchema]] = []
    for proc in all_procs:
        pid = proc["id"]
        jpath = schema_root / f"{pid}.json"
        if not jpath.exists():
            continue
        try:
            data = _json.loads(jpath.read_text(encoding="utf-8"))
            schema = ProcessSchema(**data)
            loaded.append((pid, schema))
        except Exception:
            continue

    if len(loaded) < 2:
        return 0

    all_links: list[CrossProcessLink] = []
    seen_pairs: set[tuple[str, str]] = set()

    for pid, schema in loaded:
        links = detect_cross_process_links(driver, openai_client, schema, pid)
        for lnk in links:
            pair = (lnk.from_process_id, lnk.to_process_id,
                    lnk.from_step_id or "", lnk.to_step_id or "")
            if pair not in seen_pairs:
                seen_pairs.add(pair)
                all_links.append(lnk)

    write_cross_process_links(driver, all_links)
    return len(all_links)


def get_activity_log(driver: Driver, limit: int = 50) -> list[dict]:
    """
    Return a unified, time-sorted activity feed from Execution and StepRun nodes.
    Each entry has: type, process_id, process_name, description, status, timestamp.
    """
    with driver.session() as session:
        # Recent executions
        exec_rows = session.run(
            """
            MATCH (e:Execution)
            OPTIONAL MATCH (p:Process {id: e.process_id})
            RETURN 'execution'        AS type,
                   e.process_id      AS process_id,
                   coalesce(p.name, e.process_id) AS process_name,
                   e.name            AS label,
                   e.status          AS status,
                   e.updated_at      AS ts
            ORDER BY e.updated_at DESC
            LIMIT $limit
            """,
            limit=limit,
        ).data()

        # Recent step run updates (only non-pending ones to reduce noise)
        step_rows = session.run(
            """
            MATCH (sr:StepRun)
            WHERE sr.status <> 'NOT_STARTED'
            OPTIONAL MATCH (e:Execution {id: sr.execution_id})
            OPTIONAL MATCH (p:Process {id: e.process_id})
            RETURN 'step_run'         AS type,
                   e.process_id       AS process_id,
                   coalesce(p.name, e.process_id) AS process_name,
                   sr.step_name       AS label,
                   sr.status          AS status,
                   coalesce(sr.completed_at, sr.started_at, e.updated_at) AS ts
            ORDER BY ts DESC
            LIMIT $limit
            """,
            limit=limit,
        ).data()

        # Recent cross-process links (from relationship properties — no timestamp, use synthetic)
        link_rows = session.run(
            """
            MATCH (from:Process)-[r:CROSS_PROCESS_LINK]->(to:Process)
            RETURN 'link'        AS type,
                   from.id       AS process_id,
                   from.name     AS process_name,
                   to.name       AS to_name,
                   r.link_type   AS status,
                   r.description AS label,
                   null          AS ts
            LIMIT $limit
            """,
            limit=limit // 2,
        ).data()

    # Merge and sort — None timestamps go to the bottom
    all_events: list[dict] = []
    for r in exec_rows:
        all_events.append({
            "type":         r["type"],
            "process_id":   r["process_id"] or "",
            "process_name": r["process_name"] or "",
            "label":        r["label"] or "Execution",
            "status":       r["status"] or "PENDING",
            "timestamp":    r["ts"] or "",
        })
    for r in step_rows:
        all_events.append({
            "type":         r["type"],
            "process_id":   r["process_id"] or "",
            "process_name": r["process_name"] or "",
            "label":        r["label"] or "Step",
            "status":       r["status"] or "NOT_STARTED",
            "timestamp":    r["ts"] or "",
        })
    for r in link_rows:
        all_events.append({
            "type":         r["type"],
            "process_id":   r["process_id"] or "",
            "process_name": r["process_name"] or "",
            "label":        f"→ {r['to_name']}: {r['label'] or r['status']}",
            "status":       r["status"] or "TRIGGERS",
            "timestamp":    "",
        })

    all_events.sort(key=lambda x: x["timestamp"] or "0", reverse=True)
    return all_events[:limit]
