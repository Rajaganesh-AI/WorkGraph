"""Graph-grounded chat service: answers questions using Knowledge Graph + Process Graph context."""

from neo4j import Driver
from openai import OpenAI
from services.kg_neo4j import get_kg_entities_text


_CHAT_SYSTEM_PROMPT = """
You are a helpful process expert assistant for the WorkGraph application.
You help users understand business processes by answering questions based on the Knowledge Graph and Process Graph data provided.

Guidelines:
- Answer concisely and clearly based on the provided context.
- If the context contains relevant information, cite specific entities, steps, or relationships.
- If the context does not contain enough information to answer, say so honestly.
- Use bullet points for multi-part answers.
- Always stay grounded in the provided graph context — do not hallucinate details not in the context.
""".strip()


def _get_process_context(driver: Driver, process_id: str) -> str:
    """Fetch relevant process graph data as text for use as chat context."""
    lines = []
    with driver.session() as session:
        # Process overview
        proc = session.run(
            "MATCH (p:Process {id: $pid}) RETURN p.name AS name, p.description AS desc",
            pid=process_id,
        ).single()
        if proc:
            lines.append(f"=== Process: {proc['name']} ===")
            if proc["desc"]:
                lines.append(proc["desc"])

        # Phases
        phases = session.run(
            """
            MATCH (p:Process {id: $pid})-[:HAS_PHASE]->(ph:Phase)
            RETURN ph.name AS name, ph.description AS desc
            ORDER BY ph.order
            """,
            pid=process_id,
        ).data()
        if phases:
            lines.append("\n=== Phases ===")
            for ph in phases:
                lines.append(f"- {ph['name']}: {ph['desc'] or ''}")

        # Steps with owner and SLA
        steps = session.run(
            """
            MATCH (ph:Phase {process_id: $pid})-[:HAS_STEP]->(s:Step)
            OPTIONAL MATCH (s)-[:OWNED_BY]->(r:Role)
            RETURN s.name AS name, s.description AS desc,
                   s.sla_days AS sla, r.name AS owner,
                   ph.name AS phase
            ORDER BY s.order
            LIMIT 80
            """,
            pid=process_id,
        ).data()
        if steps:
            lines.append("\n=== Steps ===")
            for s in steps:
                owner = f" | Owner: {s['owner']}" if s["owner"] else ""
                sla = f" | SLA: {s['sla']} days" if s["sla"] else ""
                lines.append(f"[{s['phase']}] {s['name']}{owner}{sla}: {s['desc'] or ''}")

        # Decisions
        decisions = session.run(
            """
            MATCH (s:Step {process_id: $pid})-[:HAS_DECISION]->(d:Decision)-[:LEADS_TO]->(o:Outcome)
            RETURN s.name AS step, d.condition AS condition, o.label AS outcome, o.terminal AS terminal
            LIMIT 30
            """,
            pid=process_id,
        ).data()
        if decisions:
            lines.append("\n=== Decision Points ===")
            for d in decisions:
                terminal = " (Terminal)" if d["terminal"] else ""
                lines.append(f"[{d['step']}] If '{d['condition']}' → {d['outcome']}{terminal}")

    return "\n".join(lines)


def answer_question(
    driver: Driver,
    openai_client: OpenAI,
    process_id: str,
    question: str,
    history: list[dict],
) -> dict:
    """
    Answer a user question grounded in the Knowledge Graph and Process Graph.

    Returns: { "answer": str, "sources": [{"type": str, "name": str}] }
    """
    # Build context from both graphs
    kg_context = get_kg_entities_text(driver, process_id)
    process_context = _get_process_context(driver, process_id)

    combined_context = f"{process_context}\n\n{kg_context}" if kg_context else process_context

    # Build messages for OpenAI
    messages = [{"role": "system", "content": _CHAT_SYSTEM_PROMPT}]

    # Add context as a system message
    messages.append({
        "role": "system",
        "content": f"Here is the current graph context for this process:\n\n{combined_context}",
    })

    # Add conversation history (last 6 turns to stay within token limits)
    for h in history[-6:]:
        if h.get("role") in ("user", "assistant") and h.get("content"):
            messages.append({"role": h["role"], "content": h["content"]})

    # Add current question
    messages.append({"role": "user", "content": question})

    response = openai_client.chat.completions.create(
        model="gpt-4o",
        messages=messages,
        temperature=0.3,
        max_tokens=1500,
    )

    answer = response.choices[0].message.content or ""

    # Extract simple source citations from the context matching words in the answer
    sources = []
    answer_lower = answer.lower()
    with driver.session() as session:
        # KG entities mentioned in answer
        kg_entities = session.run(
            "MATCH (e:KGEntity {process_id: $pid}) RETURN e.name AS name, e.type AS type LIMIT 50",
            pid=process_id,
        ).data()
        for e in kg_entities:
            if e["name"] and e["name"].lower() in answer_lower:
                sources.append({"type": e["type"], "name": e["name"]})

        # Process steps mentioned in answer
        steps = session.run(
            "MATCH (s:Step {process_id: $pid}) RETURN s.name AS name LIMIT 50",
            pid=process_id,
        ).data()
        for s in steps:
            if s["name"] and s["name"].lower() in answer_lower:
                sources.append({"type": "Step", "name": s["name"]})

    # Deduplicate sources
    seen = set()
    unique_sources = []
    for src in sources:
        key = src["name"]
        if key not in seen:
            seen.add(key)
            unique_sources.append(src)

    return {"answer": answer, "sources": unique_sources[:8]}
