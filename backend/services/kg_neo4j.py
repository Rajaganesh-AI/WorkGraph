"""Neo4j read/write operations for the Knowledge Graph (KG entities and relationships)."""

from neo4j import Driver
from models.kg_schema import KnowledgeGraphSchema
from models.schema import GraphData, GraphNode, GraphEdge


def write_knowledge_graph(driver: Driver, kg: KnowledgeGraphSchema, process_id: str) -> None:
    """
    Write knowledge graph entities and relationships to Neo4j using batched UNWIND queries.
    All nodes and relationships are scoped to process_id.
    """
    with driver.session() as session:
        # Ensure uniqueness constraint exists
        session.run(
            "CREATE CONSTRAINT kg_entity_id IF NOT EXISTS "
            "FOR (e:KGEntity) REQUIRE e.id IS UNIQUE"
        )

        # Build scoped entity IDs to avoid cross-process collisions
        entity_rows = [
            {
                "id": f"{process_id}_{e.id}",
                "name": e.name,
                "type": e.type,
                "description": e.description or "",
                "process_id": process_id,
            }
            for e in kg.entities
        ]

        if entity_rows:
            session.run(
                """
                UNWIND $rows AS row
                MERGE (e:KGEntity {id: row.id})
                SET e.name = row.name,
                    e.type = row.type,
                    e.description = row.description,
                    e.process_id = row.process_id
                """,
                rows=entity_rows,
            )

        # Build entity id lookup for scoped IDs
        id_map = {e.id: f"{process_id}_{e.id}" for e in kg.entities}

        rel_rows = [
            {
                "from_id": id_map.get(r.from_id, f"{process_id}_{r.from_id}"),
                "to_id": id_map.get(r.to_id, f"{process_id}_{r.to_id}"),
                "rel_type": r.rel_type,
                "description": r.description or "",
                "process_id": process_id,
            }
            for r in kg.relationships
            if r.from_id in id_map and r.to_id in id_map
        ]

        if rel_rows:
            session.run(
                """
                UNWIND $rows AS row
                MATCH (from:KGEntity {id: row.from_id})
                MATCH (to:KGEntity {id: row.to_id})
                MERGE (from)-[r:KG_RELATION {
                    rel_type: row.rel_type,
                    process_id: row.process_id
                }]->(to)
                SET r.description = row.description
                """,
                rows=rel_rows,
            )


def get_kg_graph_data(driver: Driver, process_id: str) -> GraphData:
    """
    Fetch all KGEntity nodes and KG_RELATION edges for a given process.
    Returns a GraphData object (same format as process graph for frontend reuse).
    """
    nodes: list[GraphNode] = []
    edges: list[GraphEdge] = []

    with driver.session() as session:
        # Fetch entities
        result = session.run(
            """
            MATCH (e:KGEntity {process_id: $pid})
            RETURN e.id AS id, e.name AS name, e.type AS type,
                   e.description AS description
            ORDER BY e.type, e.name
            """,
            pid=process_id,
        )
        for record in result:
            nodes.append(
                GraphNode(
                    id=record["id"],
                    label=record["name"],
                    type=record["type"],
                    properties={
                        "name": record["name"],
                        "type": record["type"],
                        "description": record["description"] or "",
                    },
                )
            )

        # Fetch relationships
        result = session.run(
            """
            MATCH (from:KGEntity {process_id: $pid})-[r:KG_RELATION]->(to:KGEntity {process_id: $pid})
            RETURN from.id AS source, to.id AS target,
                   r.rel_type AS rel_type, r.description AS description
            """,
            pid=process_id,
        )
        for record in result:
            edges.append(
                GraphEdge(
                    source=record["source"],
                    target=record["target"],
                    type=record["rel_type"],
                    properties={"description": record["description"] or ""},
                )
            )

    return GraphData(nodes=nodes, edges=edges)


def get_kg_entities_text(driver: Driver, process_id: str) -> str:
    """
    Return a human-readable text summary of KG entities and relationships for chat context.
    """
    lines = []
    with driver.session() as session:
        result = session.run(
            """
            MATCH (e:KGEntity {process_id: $pid})
            RETURN e.name AS name, e.type AS type, e.description AS desc
            ORDER BY e.type, e.name
            """,
            pid=process_id,
        )
        entity_rows = list(result)
        if entity_rows:
            lines.append("=== Knowledge Graph Entities ===")
            for r in entity_rows:
                lines.append(f"[{r['type']}] {r['name']}: {r['desc']}")

        result = session.run(
            """
            MATCH (from:KGEntity {process_id: $pid})-[r:KG_RELATION]->(to:KGEntity {process_id: $pid})
            RETURN from.name AS from_name, r.rel_type AS rel, to.name AS to_name,
                   r.description AS desc
            LIMIT 60
            """,
            pid=process_id,
        )
        rel_rows = list(result)
        if rel_rows:
            lines.append("\n=== Knowledge Graph Relationships ===")
            for r in rel_rows:
                desc = f" ({r['desc']})" if r["desc"] else ""
                lines.append(f"{r['from_name']} --[{r['rel']}]--> {r['to_name']}{desc}")

    return "\n".join(lines)
