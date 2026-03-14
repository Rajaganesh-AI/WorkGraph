"""Chat endpoint: answer questions grounded in the Knowledge Graph and Process Graph."""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from typing import Optional, List
from services.chat_service import answer_question

router = APIRouter(prefix="/api", tags=["chat"])


class ChatMessage(BaseModel):
    role: str  # "user" or "assistant"
    content: str


class ChatRequest(BaseModel):
    message: str
    history: Optional[List[ChatMessage]] = []


@router.post("/chat/{process_id}")
async def chat(process_id: str, body: ChatRequest, request: Request):
    """
    Answer a user question about the process using the Knowledge Graph and Process Graph as context.
    """
    try:
        result = answer_question(
            driver=request.app.state.neo4j_driver,
            openai_client=request.app.state.openai_client,
            process_id=process_id,
            question=body.message,
            history=[h.model_dump() for h in (body.history or [])],
        )
        return result
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Chat failed: {e}")
