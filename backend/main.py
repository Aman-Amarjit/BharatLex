import os
import uuid
import json
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Header
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from dotenv import load_dotenv

from utils import (
    parse_file,
    analyze_contract_text,
    answer_contract_question_stream,
    generate_contract_draft
)

# Load environment variables
load_dotenv()

app = FastAPI(title="BharatLex API", description="AI Legal Assistant for Indian Freelancers and MSMEs")

# Configure CORS for local development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For dev simplicity, proxy handles this under production/standard setups
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-Memory Storage: contract_id -> { "text": str, "analysis": dict, "chat_history": list }
CONTRACT_STORE = {}

class ChatRequest(BaseModel):
    contract_id: str
    message: str

class GenerateRequest(BaseModel):
    contract_type: str
    party_a: str
    party_b: str
    scope: str
    payment: str
    duration: str
    jurisdiction: str
    intellectual_property: Optional[str] = None

@app.get("/api/health")
def health_check():
    """Basic health check endpoint."""
    return {"status": "ok", "api_key_loaded": bool(os.environ.get("GEMINI_API_KEY"))}

@app.post("/api/analyze")
async def analyze_contract(
    file: UploadFile = File(...), 
    x_gemini_api_key: Optional[str] = Header(None)
):
    """
    Uploads a contract file, extracts its text, analyzes it using Gemini,
    stores it in-memory, and returns the analysis report.
    """
    try:
        file_content = await file.read()
        text = parse_file(file_content, file.filename)
        
        if not text:
            raise HTTPException(status_code=400, detail="Document appears to be empty or unreadable.")
        
        api_key = x_gemini_api_key or os.environ.get("GEMINI_API_KEY")
        analysis = analyze_contract_text(text, api_key)
        
        # Store in-memory with a unique ID
        contract_id = str(uuid.uuid4())
        CONTRACT_STORE[contract_id] = {
            "text": text,
            "analysis": analysis,
            "chat_history": []
        }
        
        return {
            "contract_id": contract_id,
            "filename": file.filename,
            "analysis": analysis
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to process file: {str(e)}")

@app.get("/api/contract/{contract_id}")
def get_contract(contract_id: str):
    """Retrieves an existing analyzed contract's details and chat history."""
    if contract_id not in CONTRACT_STORE:
        raise HTTPException(status_code=404, detail="Contract session not found")
    
    data = CONTRACT_STORE[contract_id]
    return {
        "contract_id": contract_id,
        "analysis": data["analysis"],
        "chat_history": data["chat_history"]
    }

@app.post("/api/chat")
async def chat_with_contract(
    request: ChatRequest, 
    x_gemini_api_key: Optional[str] = Header(None)
):
    """
    Sends a question about the contract to the AI assistant.
    Streams back answers using Server-Sent Events (SSE) and saves chat history.
    """
    contract_id = request.contract_id
    if contract_id not in CONTRACT_STORE:
        raise HTTPException(status_code=404, detail="Contract session not found")
        
    contract_data = CONTRACT_STORE[contract_id]
    original_text = contract_data["text"]
    chat_history = contract_data["chat_history"]
    
    def event_generator():
        api_key = x_gemini_api_key or os.environ.get("GEMINI_API_KEY")
        full_response = ""
        
        # Call the generator from utils
        for event in answer_contract_question_stream(original_text, chat_history, request.message, api_key):
            yield event
            
            # Extract content from SSE data output to record conversation history
            if event.startswith("data: "):
                try:
                    payload = json.loads(event[6:-2])
                    if "text" in payload:
                        full_response += payload["text"]
                except Exception:
                    pass
        
        # Save Q&A turns to history after stream consumes
        chat_history.append({"role": "user", "content": request.message})
        chat_history.append({"role": "model", "content": full_response})
        
    return StreamingResponse(event_generator(), media_type="text/event-stream")

@app.post("/api/generate")
def generate_agreement(
    request: GenerateRequest, 
    x_gemini_api_key: Optional[str] = Header(None)
):
    """Generates a legal contract draft based on input parameters."""
    try:
        api_key = x_gemini_api_key or os.environ.get("GEMINI_API_KEY")
        params = request.model_dump() if hasattr(request, "model_dump") else request.dict()
        contract_text = generate_contract_draft(params, api_key)
        return {"contract_text": contract_text}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to generate contract: {str(e)}")
