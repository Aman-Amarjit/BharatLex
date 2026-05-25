import io
import json
import re
from google import genai
from google.genai import types
from pypdf import PdfReader
import docx

def parse_file(file_content: bytes, filename: str) -> str:
    """Extracts text from PDF, DOCX, or TXT file content."""
    filename = filename.lower()
    if filename.endswith(".pdf"):
        pdf_file = io.BytesIO(file_content)
        reader = PdfReader(pdf_file)
        text = ""
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"
        return text.strip()
    
    elif filename.endswith(".docx"):
        docx_file = io.BytesIO(file_content)
        doc = docx.Document(docx_file)
        text_parts = []
        
        # Extract from paragraphs
        for paragraph in doc.paragraphs:
            if paragraph.text:
                text_parts.append(paragraph.text)
                
        # Extract from tables (common for payment schedules/deadlines)
        for table in doc.tables:
            for row in table.rows:
                row_text = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if row_text:
                    text_parts.append(" | ".join(row_text))
                    
        return "\n".join(text_parts).strip()
        
    else:
        # Default fallback to plain text UTF-8
        try:
            return file_content.decode("utf-8").strip()
        except UnicodeDecodeError:
            try:
                return file_content.decode("latin-1").strip()
            except Exception as e:
                raise ValueError(f"Could not decode text file: {str(e)}")

def analyze_contract_text(text: str, api_key: str = None) -> dict:
    """
    Analyzes contract text using Gemini API.
    Returns structured JSON with plain English summary, risk flags, and negotiation suggestions.
    """
    if api_key:
        client = genai.Client(api_key=api_key)
    else:
        client = genai.Client()

    system_instruction = (
        "You are an expert corporate legal counsel specializing in Indian contract law. "
        "Your role is to assist freelancers, startup founders, and MSMEs by auditing business contracts "
        "(like NDAs, Service Agreements, and IP Assignments) and explaining them in plain English. "
        "You must analyze the contract and output a JSON object adhering exactly to this schema:\n\n"
        "{\n"
        "  \"summary\": \"A clear, 2-3 sentence explanation of the contract's overall scope in plain language.\",\n"
        "  \"metadata\": {\n"
        "    \"parties\": [\"Name of Party A\", \"Name of Party B\"],\n"
        "    \"jurisdiction\": \"Governing law and city/state jurisdiction (e.g., Delhi, Karnataka)\",\n"
        "    \"duration\": \"The term/duration of the contract and effective date\"\n"
        "  },\n"
        "  \"risk_flags\": [\n"
        "    {\n"
        "      \"clause\": \"The exact text or snippet of the risky clause from the contract.\",\n"
        "      \"severity\": \"HIGH | MEDIUM | LOW\",\n"
        "      \"explanation\": \"Why this clause is problematic or unfair to a freelancer or small business (e.g. 90-day payment terms, broad indemnity, transfer of pre-existing IP).\",\n"
        "      \"alternative\": \"A fair, revised version of the clause that they can suggest as an amendment.\"\n"
        "    }\n"
        "  ],\n"
        "  \"negotiation_points\": [\n"
        "    \"Key negotiation advice points, explaining how to request changes or what common trade-offs are.\"\n"
        "  ]\n"
        "}\n\n"
        "Be extremely thorough. Scan the contract for standard issues like net-90 payment terms, "
        "unilateral termination, unlimited liability, ownership of background IP, and non-competes. "
        "Ensure the output is valid JSON. Do not include markdown wraps like ```json in the raw response, just output the JSON."
    )

    prompt = f"Analyze the following contract text:\n\n{text}"
    response_text = ""

    try:
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                response_mime_type="application/json",
                temperature=0.2
            )
        )
        response_text = response.text.strip()
        
        # Parse response JSON
        return json.loads(response_text)
    except json.JSONDecodeError:
        # JSON parsing failed, try to extract JSON from markdown block
        cleaned_text = response_text
        if "```json" in response_text:
            match = re.search(r"```json\s*(.*?)\s*```", response_text, re.DOTALL)
            if match:
                cleaned_text = match.group(1)
        elif "```" in response_text:
            match = re.search(r"```\s*(.*?)\s*```", response_text, re.DOTALL)
            if match:
                cleaned_text = match.group(1)
        
        try:
            return json.loads(cleaned_text)
        except Exception:
            # Complete fallback
            return {
                "summary": "Analysis completed, but response parsing failed. Raw extraction was successful.",
                "metadata": {
                    "parties": ["Unknown Party A", "Unknown Party B"],
                    "jurisdiction": "Not specified",
                    "duration": "Not specified"
                },
                "risk_flags": [
                    {
                        "clause": "Full contract text",
                        "severity": "LOW",
                        "explanation": "Could not structure risks. Please review raw content.",
                        "alternative": "Review text directly."
                    }
                ],
                "negotiation_points": ["Review contract terms manually for compliance."]
            }
    except Exception as e:
        # Network or API key error
        return {
            "summary": "Failed to analyze contract. Please verify your Gemini API key.",
            "metadata": {"parties": [], "jurisdiction": "N/A", "duration": "N/A"},
            "risk_flags": [
                {
                    "clause": "API connection error",
                    "severity": "HIGH",
                    "explanation": f"API Request failed: {str(e)}",
                    "alternative": "Set a valid GEMINI_API_KEY."
                }
            ],
            "negotiation_points": []
        }

def answer_contract_question_stream(contract_text: str, chat_history: list, question: str, api_key: str = None):
    """
    Streams the response to a user's question about the contract.
    Returns an SSE generator.
    """
    if api_key:
        client = genai.Client(api_key=api_key)
    else:
        client = genai.Client()

    # Chat history format in the prompt
    history_str = ""
    for turn in chat_history:
        role = "User" if turn.get("role") == "user" else "Assistant"
        history_str += f"{role}: {turn.get('content')}\n"

    system_instruction = (
        "You are an AI legal assistant helping a freelancer/founder/MSME understand their contract. "
        "You are provided with the full text of the contract. Use this contract text to answer "
        "the user's questions clearly, concisely, and in plain English. If the question cannot be answered "
        "using the contract text, state that, and provide general guidelines under Indian legal standards.\n\n"
        "Contract Text:\n"
        f"{contract_text}\n"
    )

    prompt = f"Chat History:\n{history_str}\nUser's Question: {question}"

    try:
        response_stream = client.models.generate_content_stream(
            model='gemini-2.5-flash',
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.3
            )
        )
        for chunk in response_stream:
            if chunk.text:
                yield f"data: {json.dumps({'text': chunk.text})}\n\n"
    except Exception as e:
        yield f"data: {json.dumps({'error': f'Error in stream: {str(e)}'})}\n\n"

def generate_contract_draft(params: dict, api_key: str = None) -> str:
    """Generates a contract draft using the Gemini API based on user parameters."""
    if api_key:
        client = genai.Client(api_key=api_key)
    else:
        client = genai.Client()

    contract_type = params.get("contract_type", "General Service Agreement")
    party_a = params.get("party_a", "[Client Name/Company]")
    party_b = params.get("party_b", "[Contractor Name/Freelancer]")
    scope = params.get("scope", "[Description of Services]")
    payment = params.get("payment", "[Payment Terms, rates, deadlines]")
    duration = params.get("duration", "[Duration of contract, termination notice]")
    jurisdiction = params.get("jurisdiction", "[State/City in India, e.g. Bangalore, Karnataka]")
    intellectual_property = params.get("intellectual_property", "Freelancer retains background IP; client owns deliverables upon full payment.")

    prompt = (
        f"You are a top corporate lawyer in India. Draft a professional, legally sound, but clear and readable "
        f"{contract_type} in plain English, incorporating standard clauses under Indian Law (e.g. Indian Contract Act, 1872).\n\n"
        f"Use the following parameters:\n"
        f"- Party A (Disclosing Party/Client): {party_a}\n"
        f"- Party B (Receiving Party/Freelancer): {party_b}\n"
        f"- Scope of Work: {scope}\n"
        f"- Payment Terms: {payment}\n"
        f"- Duration & Termination: {duration}\n"
        f"- Intellectual Property: {intellectual_property}\n"
        f"- Jurisdiction/Governing Law: {jurisdiction}\n\n"
        f"Please output a markdown-formatted contract. Start directly with the title of the contract. "
        f"Include clean section headings, numbering, signature blocks, and ensure it protects the freelancer/MSME "
        f"from unfair terms while remaining professional and balanced."
    )

    try:
        response = client.models.generate_content(
            model='gemini-2.5-flash',
            contents=prompt,
            config=types.GenerateContentConfig(
                temperature=0.4
            )
        )
        return response.text
    except Exception as e:
        return f"Error generating contract draft: {str(e)}\n\nPlease ensure your API Key is valid."
