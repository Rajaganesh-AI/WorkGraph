"""Neo4j CRUD for Process Execution instances and per-step status tracking."""

import uuid
from datetime import datetime, timezone
from neo4j import Driver
from models.execution import (
    ExecutionSummary,
    ExecutionDetail,
    StepRunSummary,
    StepStatus,
    ExecutionStatus,
)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_constraints(driver: Driver) -> None:
    with driver.session() as session:
        session.run(
            "CREATE CONSTRAINT exec_id IF NOT EXISTS "
            "FOR (e:Execution) REQUIRE e.id IS UNIQUE"
        )
        session.run(
            "CREATE CONSTRAINT step_run_id IF NOT EXISTS "
            "FOR (s:StepRun) REQUIRE s.id IS UNIQUE"
        )


def create_execution(driver: Driver, process_id: str, name: str, description: str | None) -> ExecutionDetail:
    """
    Create a new Execution node and auto-create StepRun nodes for every Step in the process.
    """
    exec_id = f"exec_{uuid.uuid4().hex[:12]}"
    now = _now_iso()

    with driver.session() as session:
        # Verify process exists
        proc = session.run(
            "MATCH (p:Process {id: $pid}) RETURN p.id AS id LIMIT 1",
            pid=process_id,
        ).single()
        if not proc:
            raise ValueError(f"Process '{process_id}' not found")

        # Create Execution node
        session.run(
            """
            MERGE (e:Execution {id: $id})
            SET e.process_id = $process_id,
                e.name = $name,
                e.description = $description,
                e.status = $status,
                e.created_at = $now,
                e.updated_at = $now
            WITH e
            MATCH (p:Process {id: $process_id})
            MERGE (e)-[:RUNS]->(p)
            """,
            id=exec_id,
            process_id=process_id,
            name=name,
            description=description or "",
            status=ExecutionStatus.PENDING.value,
            now=now,
        )

        # Fetch all steps with their phase info, ordered
        steps = session.run(
            """
            MATCH (ph:Phase {process_id: $pid})-[:HAS_STEP]->(s:Step)
            OPTIONAL MATCH (s)-[:OWNED_BY]->(r:Role)
            RETURN s.id AS step_id, s.name AS step_name, s.order AS step_order,
                   s.sla_days AS sla_days,
                   ph.name AS phase_name, ph.order AS phase_order,
                   r.name AS owner
            ORDER BY ph.order, s.order
            """,
            pid=process_id,
        ).data()

        # Create StepRun nodes
        step_run_rows = []
        for s in steps:
            sr_id = f"sr_{uuid.uuid4().hex[:12]}"
            step_run_rows.append({
                "id": sr_id,
                "execution_id": exec_id,
                "step_id": s["step_id"],
                "step_name": s["step_name"] or "",
                "phase_name": s["phase_name"] or "",
                "phase_order": s["phase_order"] or 0,
                "step_order": s["step_order"] or 0,
                "owner": s["owner"] or "",
                "sla_days": s["sla_days"],
                "status": StepStatus.NOT_STARTED.value,
            })

        if step_run_rows:
            session.run(
                """
                UNWIND $rows AS row
                MERGE (sr:StepRun {id: row.id})
                SET sr.execution_id = row.execution_id,
                    sr.step_id = row.step_id,
                    sr.step_name = row.step_name,
                    sr.phase_name = row.phase_name,
                    sr.phase_order = row.phase_order,
                    sr.step_order = row.step_order,
                    sr.owner = row.owner,
                    sr.sla_days = row.sla_days,
                    sr.status = row.status
                WITH sr, row
                MATCH (e:Execution {id: row.execution_id})
                MERGE (e)-[:HAS_STEP_RUN]->(sr)
                WITH sr, row
                MATCH (s:Step {id: row.step_id})
                MERGE (sr)-[:EXECUTES]->(s)
                """,
                rows=step_run_rows,
            )

        # Update total_steps on execution
        session.run(
            "MATCH (e:Execution {id: $id}) SET e.total_steps = $total",
            id=exec_id,
            total=len(step_run_rows),
        )

    return get_execution_detail(driver, exec_id)


def list_executions(driver: Driver, process_id: str) -> list[ExecutionSummary]:
    with driver.session() as session:
        rows = session.run(
            """
            MATCH (e:Execution {process_id: $pid})
            RETURN e.id AS id, e.process_id AS process_id, e.name AS name,
                   e.description AS description, e.status AS status,
                   e.total_steps AS total_steps, e.created_at AS created_at,
                   e.updated_at AS updated_at
            ORDER BY e.created_at DESC
            """,
            pid=process_id,
        ).data()

        result = []
        for r in rows:
            # Count completed steps
            completed = session.run(
                """
                MATCH (e:Execution {id: $id})-[:HAS_STEP_RUN]->(sr:StepRun)
                WHERE sr.status = 'COMPLETED'
                RETURN count(sr) AS cnt
                """,
                id=r["id"],
            ).single()
            completed_count = completed["cnt"] if completed else 0

            result.append(ExecutionSummary(
                id=r["id"],
                process_id=r["process_id"],
                name=r["name"],
                description=r["description"],
                status=r["status"] or ExecutionStatus.PENDING.value,
                total_steps=r["total_steps"] or 0,
                completed_steps=completed_count,
                created_at=r["created_at"],
                updated_at=r["updated_at"],
            ))
        return result


def get_execution_detail(driver: Driver, execution_id: str) -> ExecutionDetail:
    with driver.session() as session:
        exec_row = session.run(
            """
            MATCH (e:Execution {id: $id})
            RETURN e.id AS id, e.process_id AS process_id, e.name AS name,
                   e.description AS description, e.status AS status,
                   e.total_steps AS total_steps, e.created_at AS created_at,
                   e.updated_at AS updated_at
            """,
            id=execution_id,
        ).single()

        if not exec_row:
            raise ValueError(f"Execution '{execution_id}' not found")

        completed = session.run(
            """
            MATCH (e:Execution {id: $id})-[:HAS_STEP_RUN]->(sr:StepRun)
            WHERE sr.status = 'COMPLETED'
            RETURN count(sr) AS cnt
            """,
            id=execution_id,
        ).single()
        completed_count = completed["cnt"] if completed else 0

        execution = ExecutionSummary(
            id=exec_row["id"],
            process_id=exec_row["process_id"],
            name=exec_row["name"],
            description=exec_row["description"],
            status=exec_row["status"] or ExecutionStatus.PENDING.value,
            total_steps=exec_row["total_steps"] or 0,
            completed_steps=completed_count,
            created_at=exec_row["created_at"],
            updated_at=exec_row["updated_at"],
        )

        step_rows = session.run(
            """
            MATCH (e:Execution {id: $id})-[:HAS_STEP_RUN]->(sr:StepRun)
            RETURN sr.id AS id, sr.step_id AS step_id, sr.step_name AS step_name,
                   sr.phase_name AS phase_name, sr.phase_order AS phase_order,
                   sr.step_order AS step_order, sr.owner AS owner,
                   sr.sla_days AS sla_days, sr.status AS status,
                   sr.started_at AS started_at, sr.completed_at AS completed_at,
                   sr.notes AS notes, sr.assignee AS assignee
            ORDER BY sr.phase_order, sr.step_order
            """,
            id=execution_id,
        ).data()

        step_runs = [
            StepRunSummary(
                id=r["id"],
                step_id=r["step_id"],
                step_name=r["step_name"] or "",
                phase_name=r["phase_name"] or "",
                phase_order=r["phase_order"] or 0,
                step_order=r["step_order"] or 0,
                owner=r["owner"] or "",
                sla_days=r["sla_days"],
                status=r["status"] or StepStatus.NOT_STARTED.value,
                started_at=r["started_at"],
                completed_at=r["completed_at"],
                notes=r["notes"],
                assignee=r["assignee"],
            )
            for r in step_rows
        ]

    return ExecutionDetail(execution=execution, step_runs=step_runs)


def update_step_run(
    driver: Driver,
    execution_id: str,
    step_id: str,
    status: StepStatus,
    notes: str | None,
    assignee: str | None,
) -> StepRunSummary:
    now = _now_iso()

    with driver.session() as session:
        # Determine timestamps based on status transition
        set_started = status in (StepStatus.IN_PROGRESS, StepStatus.COMPLETED, StepStatus.FAILED)
        set_completed = status in (StepStatus.COMPLETED, StepStatus.FAILED, StepStatus.SKIPPED)

        set_clauses = ["sr.status = $status", "sr.notes = $notes", "sr.assignee = $assignee"]
        params: dict = {
            "exec_id": execution_id,
            "step_id": step_id,
            "status": status.value,
            "notes": notes or "",
            "assignee": assignee or "",
            "now": now,
        }

        if set_started:
            set_clauses.append("sr.started_at = CASE WHEN sr.started_at IS NULL THEN $now ELSE sr.started_at END")
        if set_completed:
            set_clauses.append("sr.completed_at = $now")

        session.run(
            f"""
            MATCH (e:Execution {{id: $exec_id}})-[:HAS_STEP_RUN]->(sr:StepRun {{step_id: $step_id}})
            SET {', '.join(set_clauses)}
            """,
            **params,
        )

        # Recalculate execution status
        all_steps = session.run(
            """
            MATCH (e:Execution {id: $id})-[:HAS_STEP_RUN]->(sr:StepRun)
            RETURN sr.status AS status
            """,
            id=execution_id,
        ).data()

        statuses = [r["status"] for r in all_steps]
        if all(s in (StepStatus.COMPLETED.value, StepStatus.SKIPPED.value) for s in statuses):
            new_exec_status = ExecutionStatus.COMPLETED.value
        elif any(s == StepStatus.FAILED.value for s in statuses):
            new_exec_status = ExecutionStatus.FAILED.value
        elif any(s == StepStatus.IN_PROGRESS.value for s in statuses):
            new_exec_status = ExecutionStatus.RUNNING.value
        elif any(s != StepStatus.NOT_STARTED.value for s in statuses):
            new_exec_status = ExecutionStatus.RUNNING.value
        else:
            new_exec_status = ExecutionStatus.PENDING.value

        session.run(
            "MATCH (e:Execution {id: $id}) SET e.status = $status, e.updated_at = $now",
            id=execution_id,
            status=new_exec_status,
            now=now,
        )

        # Return updated step run
        row = session.run(
            """
            MATCH (e:Execution {id: $exec_id})-[:HAS_STEP_RUN]->(sr:StepRun {step_id: $step_id})
            RETURN sr.id AS id, sr.step_id AS step_id, sr.step_name AS step_name,
                   sr.phase_name AS phase_name, sr.phase_order AS phase_order,
                   sr.step_order AS step_order, sr.owner AS owner,
                   sr.sla_days AS sla_days, sr.status AS status,
                   sr.started_at AS started_at, sr.completed_at AS completed_at,
                   sr.notes AS notes, sr.assignee AS assignee
            """,
            exec_id=execution_id,
            step_id=step_id,
        ).single()

    return StepRunSummary(
        id=row["id"],
        step_id=row["step_id"],
        step_name=row["step_name"] or "",
        phase_name=row["phase_name"] or "",
        phase_order=row["phase_order"] or 0,
        step_order=row["step_order"] or 0,
        owner=row["owner"] or "",
        sla_days=row["sla_days"],
        status=row["status"] or StepStatus.NOT_STARTED.value,
        started_at=row["started_at"],
        completed_at=row["completed_at"],
        notes=row["notes"],
        assignee=row["assignee"],
    )


def delete_execution(driver: Driver, execution_id: str) -> None:
    with driver.session() as session:
        session.run(
            """
            MATCH (e:Execution {id: $id})
            OPTIONAL MATCH (e)-[:HAS_STEP_RUN]->(sr:StepRun)
            DETACH DELETE e, sr
            """,
            id=execution_id,
        )
