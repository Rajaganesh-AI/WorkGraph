"""Neo4j Aura service: writes and reads process work graphs."""

from datetime import datetime, timezone
from neo4j import GraphDatabase, Driver
from models.schema import ProcessSchema, GraphData, GraphNode, GraphEdge, ProcessSummary


_NODE_COLORS = {
    "Process": "#6366f1",
    "Phase": "#3b82f6",
    "Step": "#22c55e",
    "Task": "#eab308",
    "Role": "#a855f7",
    "Decision": "#f97316",
    "Outcome": "#ef4444",
}


def get_driver(uri: str, username: str, password: str) -> Driver:
    return GraphDatabase.driver(uri, auth=(username, password))


def close_driver(driver: Driver) -> None:
    driver.close()


def create_constraints(driver: Driver) -> None:
    """Create uniqueness constraints for node IDs."""
    with driver.session() as session:
        constraints = [
            "CREATE CONSTRAINT process_id IF NOT EXISTS FOR (n:Process) REQUIRE n.id IS UNIQUE",
            "CREATE CONSTRAINT phase_id IF NOT EXISTS FOR (n:Phase) REQUIRE n.id IS UNIQUE",
            "CREATE CONSTRAINT step_id IF NOT EXISTS FOR (n:Step) REQUIRE n.id IS UNIQUE",
            "CREATE CONSTRAINT task_id IF NOT EXISTS FOR (n:Task) REQUIRE n.id IS UNIQUE",
            "CREATE CONSTRAINT role_id IF NOT EXISTS FOR (n:Role) REQUIRE n.id IS UNIQUE",
        ]
        for cypher in constraints:
            try:
                session.run(cypher)
            except Exception:
                pass


def write_process_graph(driver: Driver, schema: ProcessSchema) -> str:
    """
    Write an entire ProcessSchema as a Neo4j graph using batched UNWIND queries.
    Returns the process id.
    """
    proc = schema.process
    created_at = datetime.now(timezone.utc).isoformat()
    step_id_map = {s.id: f"{proc.id}__{s.id}" for s in schema.steps}
    task_id_map = {t.id: f"{proc.id}__{t.id}" for t in schema.tasks}

    with driver.session() as session:
        # 1. Process node
        session.run(
            """
            MERGE (p:Process {id: $id})
            SET p.name=$name, p.description=$description, p.version=$version,
                p.phases_count=$phases_count, p.steps_count=$steps_count,
                p.tasks_count=$tasks_count, p.outcomes=$outcomes, p.created_at=$created_at
            """,
            id=proc.id, name=proc.name, description=proc.description,
            version=proc.version or "1.0",
            phases_count=len(schema.phases),
            steps_count=len(schema.steps),
            tasks_count=len(schema.tasks),
            outcomes=proc.outcomes, created_at=created_at,
        )

        # 2. Roles (batch)
        session.run(
            """
            UNWIND $rows AS r
            MERGE (n:Role {id: r.id})
            SET n.name=r.name, n.department=r.department, n.responsibilities=r.responsibilities
            """,
            rows=[{"id": r.id, "name": r.name, "department": r.department,
                   "responsibilities": r.responsibilities} for r in schema.roles],
        )

        # 3. Phase nodes + HAS_PHASE edges (batch)
        session.run(
            """
            UNWIND $rows AS ph
            MERGE (n:Phase {id: ph.id})
            SET n.name=ph.name, n.order=ph.order, n.description=ph.description,
                n.process_id=ph.process_id
            WITH n, ph
            MATCH (p:Process {id: ph.process_id})
            MERGE (p)-[:HAS_PHASE]->(n)
            """,
            rows=[{"id": f"{proc.id}__{ph.id}", "name": ph.name, "order": ph.order,
                   "description": ph.description, "process_id": proc.id}
                  for ph in schema.phases],
        )

        # 4a. Step nodes — always write the node with phase_id as a stored property
        session.run(
            """
            UNWIND $rows AS s
            MERGE (n:Step {id: s.id})
            SET n.name=s.name, n.order=s.order, n.description=s.description,
                n.owner=s.owner, n.sla_days=s.sla_days, n.type=s.type,
                n.parallel=s.parallel, n.join_point=s.join_point,
                n.process_id=s.process_id, n.terminal=s.terminal,
                n.phase_id=s.phase_id
            """,
            rows=[{"id": step_id_map[s.id], "name": s.name, "order": s.order,
                   "description": s.description, "owner": s.owner, "sla_days": s.sla_days,
                   "type": s.type, "parallel": s.parallel, "join_point": s.join_point,
                   "process_id": proc.id, "terminal": s.terminal,
                   "phase_id": f"{proc.id}__{s.phase_id}"}
                  for s in schema.steps],
        )

        # 4b. HAS_STEP edges — separate pass so a failed phase MATCH never orphans a step
        session.run(
            """
            UNWIND $rows AS s
            MATCH (n:Step {id: s.id})
            OPTIONAL MATCH (ph:Phase {id: s.phase_id})
            FOREACH (_ IN CASE WHEN ph IS NOT NULL THEN [1] ELSE [] END |
                MERGE (ph)-[:HAS_STEP]->(n)
            )
            """,
            rows=[{"id": step_id_map[s.id], "phase_id": f"{proc.id}__{s.phase_id}"}
                  for s in schema.steps],
        )

        # 5. Step OWNED_BY Role (batch)
        session.run(
            """
            UNWIND $rows AS r
            MATCH (s:Step {id: r.step_id})
            MATCH (role:Role {id: r.role_id})
            MERGE (s)-[:OWNED_BY]->(role)
            """,
            rows=[{"step_id": step_id_map[s.id], "role_id": s.owner}
                  for s in schema.steps if s.owner],
        )

        # 6. Step → Step NEXT / PARALLEL flow (batch)
        next_rows, parallel_rows, join_rows = [], [], []
        for step in schema.steps:
            sid = step_id_map[step.id]
            for nid in step.next_steps:
                if nid in step_id_map:
                    if step.parallel:
                        parallel_rows.append({"from": sid, "to": step_id_map[nid]})
                    else:
                        next_rows.append({"from": sid, "to": step_id_map[nid]})
            if step.join_point and step.join_from_steps:
                for fid in step.join_from_steps:
                    if fid in step_id_map:
                        join_rows.append({"from": step_id_map[fid], "to": sid})

        for rows, rel in [(next_rows, "NEXT"), (parallel_rows, "PARALLEL"), (join_rows, "JOIN")]:
            if rows:
                session.run(
                    f"""
                    UNWIND $rows AS r
                    MATCH (a:Step {{id: r.from}})
                    MATCH (b:Step {{id: r.to}})
                    MERGE (a)-[:{rel}]->(b)
                    """,
                    rows=rows,
                )

        # 7. Decision + Outcome nodes and edges (batch per step)
        dec_rows, out_rows, leads_rows, routes_rows = [], [], [], []
        for step in schema.steps:
            sid = step_id_map[step.id]
            for decision in step.decisions:
                did = f"{proc.id}__{decision.id}"
                dec_rows.append({"id": did, "condition": decision.condition,
                                 "process_id": proc.id, "step_id": sid})
                for outcome in decision.outcomes:
                    oid = f"{did}__{outcome.label}"
                    out_rows.append({"id": oid, "label": outcome.label,
                                     "terminal": outcome.terminal, "note": outcome.note,
                                     "process_id": proc.id, "dec_id": did})
                    if outcome.next_step and outcome.next_step in step_id_map:
                        routes_rows.append({"out_id": oid,
                                            "step_id": step_id_map[outcome.next_step]})

        if dec_rows:
            session.run(
                """
                UNWIND $rows AS d
                MERGE (n:Decision {id: d.id})
                SET n.condition=d.condition, n.process_id=d.process_id
                WITH n, d
                MATCH (s:Step {id: d.step_id})
                MERGE (s)-[:HAS_DECISION]->(n)
                """,
                rows=dec_rows,
            )
        if out_rows:
            session.run(
                """
                UNWIND $rows AS o
                MERGE (n:Outcome {id: o.id})
                SET n.label=o.label, n.terminal=o.terminal, n.note=o.note,
                    n.process_id=o.process_id
                WITH n, o
                MATCH (d:Decision {id: o.dec_id})
                MERGE (d)-[:LEADS_TO {outcome: o.label}]->(n)
                """,
                rows=out_rows,
            )
        if routes_rows:
            session.run(
                """
                UNWIND $rows AS r
                MATCH (o:Outcome {id: r.out_id})
                MATCH (s:Step {id: r.step_id})
                MERGE (o)-[:ROUTES_TO]->(s)
                """,
                rows=routes_rows,
            )

        # 8a. Task nodes — always write every task, storing step_id on the node
        all_task_rows = [
            {"id": task_id_map[task.id], "name": task.name,
             "type": task.type, "conditional": task.conditional,
             "condition": task.condition, "process_id": proc.id,
             "step_id": step_id_map.get(task.step_id)}
            for task in schema.tasks
        ]
        if all_task_rows:
            session.run(
                """
                UNWIND $rows AS t
                MERGE (n:Task {id: t.id})
                SET n.name=t.name, n.type=t.type, n.conditional=t.conditional,
                    n.condition=t.condition, n.process_id=t.process_id,
                    n.step_id=t.step_id
                """,
                rows=all_task_rows,
            )

        # 8b. HAS_TASK edges — separate pass so a failed step MATCH never orphans a task
        task_link_rows = [
            {"task_id": task_id_map[task.id], "step_id": step_id_map[task.step_id]}
            for task in schema.tasks
            if task.step_id in step_id_map
        ]
        if task_link_rows:
            session.run(
                """
                UNWIND $rows AS r
                MATCH (n:Task {id: r.task_id})
                OPTIONAL MATCH (s:Step {id: r.step_id})
                FOREACH (_ IN CASE WHEN s IS NOT NULL THEN [1] ELSE [] END |
                    MERGE (s)-[:HAS_TASK]->(n)
                )
                """,
                rows=task_link_rows,
            )

    return proc.id


def list_processes(driver: Driver) -> list[ProcessSummary]:
    """Return summary of all processes with counts computed from actual DB nodes."""
    with driver.session() as session:
        result = session.run(
            """
            MATCH (p:Process)
            OPTIONAL MATCH (ph:Phase {process_id: p.id})
            OPTIONAL MATCH (s:Step  {process_id: p.id})
            OPTIONAL MATCH (t:Task  {process_id: p.id})
            RETURN p.id          AS id,
                   p.name        AS name,
                   p.description AS description,
                   p.created_at  AS created_at,
                   count(DISTINCT ph) AS phases_count,
                   count(DISTINCT s)  AS steps_count,
                   count(DISTINCT t)  AS tasks_count
            ORDER BY p.created_at DESC
            """
        )
        rows = result.data()

    # Also patch the stored counts on each Process node so they stay consistent
    with driver.session() as session:
        for r in rows:
            session.run(
                """
                MATCH (p:Process {id: $id})
                SET p.phases_count = $phases_count,
                    p.steps_count  = $steps_count,
                    p.tasks_count  = $tasks_count
                """,
                id=r["id"],
                phases_count=r["phases_count"],
                steps_count=r["steps_count"],
                tasks_count=r["tasks_count"],
            )

    return [
        ProcessSummary(
            id=r["id"],
            name=r["name"],
            description=r["description"] or "",
            phases_count=r["phases_count"] or 0,
            steps_count=r["steps_count"] or 0,
            tasks_count=r["tasks_count"] or 0,
            created_at=r["created_at"],
        )
        for r in rows
    ]


def get_graph_data(driver: Driver, process_id: str) -> GraphData:
    """
    Return all nodes and edges for a given process as GraphData
    suitable for react-force-graph rendering.
    """
    nodes: list[GraphNode] = []
    edges: list[GraphEdge] = []
    seen_nodes: set[str] = set()

    def _add_node(label: str, props: dict) -> None:
        node_id = props.get("id", "")
        if node_id and node_id not in seen_nodes:
            seen_nodes.add(node_id)
            nodes.append(
                GraphNode(
                    id=node_id,
                    label=props.get("name") or props.get("label") or props.get("condition") or node_id,
                    type=label,
                    properties={k: v for k, v in props.items() if k != "id" and v is not None},
                )
            )

    with driver.session() as session:
        # 1. Process node itself
        result = session.run(
            "MATCH (p:Process {id: $id}) RETURN labels(p) AS labels, properties(p) AS props",
            id=process_id,
        )
        for r in result:
            _add_node(r["labels"][0], dict(r["props"]))

        # 2. All nodes that carry process_id (Phases, Steps, Tasks, Decisions, Outcomes)
        result = session.run(
            "MATCH (n) WHERE n.process_id = $pid RETURN labels(n) AS labels, properties(n) AS props",
            pid=process_id,
        )
        for r in result:
            _add_node(r["labels"][0] if r["labels"] else "Unknown", dict(r["props"]))

        # 3. Role nodes linked to steps of this process
        result = session.run(
            """
            MATCH (s:Step {process_id: $pid})-[:OWNED_BY]->(r:Role)
            WITH DISTINCT r
            RETURN labels(r) AS labels, properties(r) AS props
            """,
            pid=process_id,
        )
        for r in result:
            _add_node(r["labels"][0], dict(r["props"]))

        # 4. All edges where both ends are process nodes
        result = session.run(
            """
            MATCH (a)-[rel]->(b)
            WHERE a.process_id = $pid AND b.process_id = $pid
            RETURN a.id AS source, b.id AS target, type(rel) AS rel_type, properties(rel) AS props
            """,
            pid=process_id,
        )
        for r in result:
            if r["source"] and r["target"]:
                edges.append(GraphEdge(source=r["source"], target=r["target"],
                                       type=r["rel_type"], properties=dict(r["props"] or {})))

        # 5. Process → Phase edges
        result = session.run(
            """
            MATCH (p:Process {id: $pid})-[rel:HAS_PHASE]->(ph:Phase {process_id: $pid})
            RETURN p.id AS source, ph.id AS target, type(rel) AS rel_type, properties(rel) AS props
            """,
            pid=process_id,
        )
        for r in result:
            if r["source"] and r["target"]:
                edges.append(GraphEdge(source=r["source"], target=r["target"],
                                       type=r["rel_type"], properties=dict(r["props"] or {})))

        # 6. Step → Role (OWNED_BY) edges
        result = session.run(
            """
            MATCH (s:Step {process_id: $pid})-[rel:OWNED_BY]->(r:Role)
            RETURN s.id AS source, r.id AS target, type(rel) AS rel_type, properties(rel) AS props
            """,
            pid=process_id,
        )
        for r in result:
            if r["source"] and r["target"]:
                edges.append(GraphEdge(source=r["source"], target=r["target"],
                                       type=r["rel_type"], properties=dict(r["props"] or {})))

        # 7. Outcome → Step (ROUTES_TO) edges
        result = session.run(
            """
            MATCH (o:Outcome {process_id: $pid})-[rel:ROUTES_TO]->(s:Step {process_id: $pid})
            RETURN o.id AS source, s.id AS target, type(rel) AS rel_type, properties(rel) AS props
            """,
            pid=process_id,
        )
        for r in result:
            if r["source"] and r["target"]:
                edges.append(GraphEdge(source=r["source"], target=r["target"],
                                       type=r["rel_type"], properties=dict(r["props"] or {})))

    return GraphData(nodes=nodes, edges=edges)


def get_process_schema_data(driver: Driver, process_id: str) -> dict:
    """
    Return structured schema data for a process: phases, steps, tasks, roles.
    """
    with driver.session() as session:
        # Process metadata
        proc_result = session.run(
            "MATCH (p:Process {id: $id}) RETURN properties(p) AS props",
            id=process_id,
        ).single()
        if not proc_result:
            return {}
        process_props = dict(proc_result["props"])

        # Phases
        phases = session.run(
            """
            MATCH (p:Process {id: $process_id})-[:HAS_PHASE]->(ph:Phase)
            RETURN properties(ph) AS props ORDER BY ph.order
            """,
            process_id=process_id,
        ).data()

        # Steps — match directly by process_id so orphaned steps (no HAS_STEP) are included
        steps = session.run(
            """
            MATCH (s:Step {process_id: $process_id})
            OPTIONAL MATCH (ph:Phase)-[:HAS_STEP]->(s)
            OPTIONAL MATCH (s)-[:OWNED_BY]->(r:Role)
            RETURN properties(s) AS step_props,
                   coalesce(ph.id, s.phase_id) AS phase_id,
                   r.name AS role_name, r.department AS department
            ORDER BY s.order
            """,
            process_id=process_id,
        ).data()

        # Tasks — match directly by process_id so orphaned tasks (no HAS_TASK) are included
        tasks = session.run(
            """
            MATCH (t:Task {process_id: $process_id})
            OPTIONAL MATCH (s:Step)-[:HAS_TASK]->(t)
            RETURN properties(t) AS props,
                   coalesce(s.id, t.step_id) AS step_id,
                   s.name AS step_name
            ORDER BY t.id
            """,
            process_id=process_id,
        ).data()

        # Roles involved
        roles = session.run(
            """
            MATCH (s:Step {process_id: $process_id})-[:OWNED_BY]->(r:Role)
            WITH DISTINCT r
            RETURN properties(r) AS props
            ORDER BY r.name
            """,
            process_id=process_id,
        ).data()

        # Decisions
        decisions = session.run(
            """
            MATCH (s:Step {process_id: $process_id})-[:HAS_DECISION]->(d:Decision)-[:LEADS_TO]->(o:Outcome)
            RETURN s.name AS step_name, d.condition AS condition,
                   collect({label: o.label, terminal: o.terminal, note: o.note}) AS outcomes
            """,
            process_id=process_id,
        ).data()

    step_list = [
        {
            **r["step_props"],
            "phase_id":   r["phase_id"],
            "role_name":  r["role_name"],
            "department": r["department"],
        }
        for r in steps
    ]
    task_list = [
        {**r["props"], "step_id": r["step_id"], "step_name": r["step_name"]}
        for r in tasks
    ]

    # Override cached LLM counts with actual DB counts so the header is always accurate
    process_props["steps_count"] = len(step_list)
    process_props["tasks_count"] = len(task_list)
    process_props["phases_count"] = len(phases)

    return {
        "process": process_props,
        "phases": [r["props"] for r in phases],
        "steps": step_list,
        "tasks": task_list,
        "roles": [r["props"] for r in roles],
        "decisions": decisions,
    }


def delete_process(driver: Driver, process_id: str) -> None:
    """Remove all nodes and relationships for a process."""
    with driver.session() as session:
        session.run(
            """
            MATCH (n)
            WHERE n.process_id = $process_id OR n.id = $process_id
            DETACH DELETE n
            """,
            process_id=process_id,
        )
