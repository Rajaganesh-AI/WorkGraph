"""WorkGraph FastAPI application entry point."""

import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI

from routes.upload import router as upload_router
from routes.processes import router as processes_router
from routes.chat import router as chat_router
from routes.execution import router as execution_router
from routes.template import router as template_router
from routes.orchestration import router as orchestration_router
from services.neo4j_service import get_driver, close_driver, create_constraints
from services.execution_service import create_constraints as create_execution_constraints

load_dotenv()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    uri = os.environ["NEO4J_URI"]
    username = os.environ["NEO4J_USERNAME"]
    password = os.environ["NEO4J_PASSWORD"]
    openai_key = os.environ["OPENAI_API_KEY"]
    schema_dir = os.getenv("SCHEMA_DIR", str(Path(__file__).parent.parent / "Schema"))
    templates_dir = os.getenv("TEMPLATES_DIR", str(Path(__file__).parent.parent / "Templates"))

    driver = get_driver(uri, username, password)
    create_constraints(driver)
    create_execution_constraints(driver)

    app.state.neo4j_driver = driver
    app.state.openai_client = OpenAI(api_key=openai_key)
    app.state.schema_dir = schema_dir
    app.state.templates_dir = templates_dir

    print(f"[OK] Connected to Neo4j: {uri}")
    print(f"[OK] Schema directory: {schema_dir}")
    print(f"[OK] Templates directory: {templates_dir}")

    yield

    # Shutdown
    close_driver(driver)
    print("Neo4j driver closed.")


app = FastAPI(
    title="WorkGraph API",
    description="Process document ingestion, LLM schema extraction, and Neo4j work graph management",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload_router)
app.include_router(processes_router)
app.include_router(chat_router)
app.include_router(execution_router)
app.include_router(template_router)
app.include_router(orchestration_router)


@app.get("/health")
async def health():
    return {"status": "ok", "service": "WorkGraph API"}
