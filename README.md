# WorkGraph — Process Intelligence Platform

Upload any business process document (`.docx`), automatically extract it as a structured work graph using GPT-4o, persist it in Neo4j, and visualize, run, chat with, and orchestrate your processes in a modern React dashboard.

---

## Features

- **Process Graph** — Phases, steps, tasks, roles, and decisions extracted from `.docx` files via GPT-4o and stored as a Neo4j graph.
- **Knowledge Graph** — Parallel domain entity extraction (providers, systems, regulations, departments) with relationship mapping.
- **Chat** — Ask natural language questions grounded in both the process graph and knowledge graph.
- **Process Runner** — Track execution status of each step (Not Started → In Progress → Completed / Failed / Skipped).
- **Orchestration Dashboard** — Auto-detects cross-process dependencies (TRIGGERS, WAITS_FOR, SHARES_OUTPUT_WITH, BLOCKS) and visualises them as a live inter-process graph with an activity feed.
- **Document Tools** — View/download the canonical process document template, or convert any existing `.docx` to the template format before uploading.
- **Real-time upload progress** — Server-Sent Events stream each pipeline step (text extraction → GPT-4o → Neo4j write → KG → orchestration) to the browser.

---

## Quick Start

### 1. Start Neo4j (local Docker)

```powershell
docker-compose up -d
```

Neo4j is available at `bolt://localhost:7687` (credentials: `neo4j / workgraph123`).
Neo4j Browser: http://localhost:7475

### 2. Configure credentials

Copy `backend/.env.example` to `backend/.env` and fill in your values:

```env
NEO4J_URI=bolt://localhost:7687
NEO4J_USERNAME=neo4j
NEO4J_PASSWORD=workgraph123
OPENAI_API_KEY=sk-...
SCHEMA_DIR=../Schema
UPLOAD_DIR=./uploads
```

### 3. Run the backend

```powershell
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

### 4. Run the frontend

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173

---

## Upload Pipeline

When a `.docx` is uploaded, the backend runs a 9-step pipeline streamed live to the browser:

| Step | Action |
|------|--------|
| 1 | Extract plain text from `.docx` |
| 2 | GPT-4o schema extraction → `ProcessSchema` (Pydantic-validated) |
| 3 | Save schema JSON to `Schema/` |
| 4 | Write Process Graph to Neo4j |
| 5 | Compute and cache process metrics |
| 6 | Extract Knowledge Graph entities via GPT-4o |
| 7 | Write Knowledge Graph to Neo4j |
| 8 | Create a default Execution run |
| 9 | Detect cross-process dependencies via GPT-4o and store as `CROSS_PROCESS_LINK` edges |

---

## Project Structure

```
WorkGraph/
├── docker-compose.yml             ← Local Neo4j container
├── Schema/
│   └── Credential_Schema.json     ← Reference schema example
├── Templates/
│   └── Process_Document_Template.docx  ← Download from Document Tools tab
├── backend/
│   ├── main.py                    ← FastAPI app, lifespan, router registration
│   ├── requirements.txt
│   ├── .env                       ← Credentials (not committed — see .env.example)
│   ├── .env.example
│   ├── models/
│   │   ├── schema.py              ← ProcessSchema, Step, Phase, Task, Role, Decision
│   │   ├── kg_schema.py           ← KGEntity, KGRelationship
│   │   ├── execution.py           ← ExecutionSummary, StepRunSummary, status enums
│   │   └── orchestration.py       ← CrossProcessLink, OrchestrationGraph
│   ├── routes/
│   │   ├── upload.py              ← POST /api/upload  (SSE streaming)
│   │   ├── processes.py           ← GET /api/processes, /api/graph/{id}, /api/schema/{id}
│   │   ├── chat.py                ← POST /api/chat
│   │   ├── execution.py           ← CRUD /api/executions, /api/step-runs
│   │   ├── template.py            ← GET /api/template/download, POST /api/convert
│   │   └── orchestration.py       ← GET /api/orchestration, /api/orchestration/activity
│   ├── services/
│   │   ├── docx_parser.py         ← Text extraction from .docx (zipfile / XML)
│   │   ├── llm_extractor.py       ← GPT-4o → ProcessSchema
│   │   ├── neo4j_service.py       ← Process graph read/write, constraints
│   │   ├── kg_extractor.py        ← GPT-4o → KnowledgeGraphSchema
│   │   ├── kg_neo4j.py            ← Knowledge graph read/write
│   │   ├── chat_service.py        ← Graph-grounded chat via GPT-4o
│   │   ├── execution_service.py   ← Execution + StepRun CRUD
│   │   ├── doc_converter.py       ← GPT-4o document conversion + python-docx generation
│   │   └── orchestration_service.py ← Cross-process link detection, activity feed
│   └── scripts/
│       └── generate_template.py   ← One-time script to regenerate the .docx template
└── frontend/
    └── src/
        ├── App.jsx                ← Top-level nav (Work Graphs / Orchestration / Document Tools)
        ├── components/
        │   ├── Dashboard.jsx          ← Sidebar process list, tab routing
        │   ├── GraphVisualization.jsx ← Process graph (react-force-graph-2d)
        │   ├── KnowledgeGraph.jsx     ← KG graph (react-force-graph-2d)
        │   ├── KGDetails.jsx          ← KG schema/entity inspector
        │   ├── SchemaDetails.jsx      ← Process schema inspector with Breakdown tab
        │   ├── ChatSidebar.jsx        ← Graph-grounded chat UI
        │   ├── ProcessRunner.jsx      ← Step execution tracker
        │   ├── UploadProgress.jsx     ← SSE progress modal
        │   ├── OrchestrationDashboard.jsx ← Inter-process graph + activity log
        │   └── DocumentTools.jsx      ← Template viewer + document converter
        └── services/api.js            ← Axios API client (all endpoints)
```

---

## Neo4j Graph Model

### Process Graph

| Node | Key Properties |
|------|---------------|
| `Process` | id, name, description, phases_count, steps_count, tasks_count |
| `Phase` | id, name, order, description, process_id |
| `Step` | id, name, owner, sla_days, type, parallel, process_id |
| `Task` | id, name, type, conditional, process_id |
| `Role` | id, name, department |
| `Decision` | id, condition, process_id |
| `Outcome` | id, label, terminal, process_id |

| Relationship | Meaning |
|-------------|---------|
| `HAS_PHASE` | Process → Phase |
| `HAS_STEP` | Phase → Step |
| `NEXT` | Step → Step (sequential) |
| `HAS_TASK` | Step → Task |
| `OWNED_BY` | Step → Role |
| `HAS_DECISION` | Step → Decision |
| `LEADS_TO` | Decision → Outcome |
| `ROUTES_TO` | Outcome → Step |

### Knowledge Graph

| Node | Key Properties |
|------|---------------|
| `KGEntity` | id, name, type, description, process_id |

| Relationship | Meaning |
|-------------|---------|
| `KG_RELATION` | KGEntity → KGEntity (typed relationship) |

### Execution Tracking

| Node | Key Properties |
|------|---------------|
| `Execution` | id, process_id, name, status, total_steps, created_at |
| `StepRun` | id, execution_id, step_id, step_name, phase_name, status |

| Relationship | Meaning |
|-------------|---------|
| `RUNS` | Execution → Process |
| `HAS_STEP_RUN` | Execution → StepRun |
| `EXECUTES` | StepRun → Step |

### Orchestration

| Relationship | Meaning |
|-------------|---------|
| `CROSS_PROCESS_LINK` | Process → Process (link_type: TRIGGERS / WAITS_FOR / SHARES_OUTPUT_WITH / BLOCKS) |

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, Vite, Tailwind CSS, react-force-graph-2d, Lucide icons |
| Backend | FastAPI, Python 3.11+, Uvicorn |
| AI | OpenAI GPT-4o (schema extraction, KG extraction, document conversion, orchestration detection) |
| Database | Neo4j 5.x (local Docker or Aura cloud) |
| Transport | REST + Server-Sent Events (SSE) for real-time upload progress |
