# BharatLex

BharatLex is a minimal, high-utility web application designed to help independent contractors, startup founders, and MSMEs in India review, analyze, and draft legal agreements without getting lost in complex legal jargon.

It parses uploaded agreements, highlights clauses that could cause issues (like late payment penalties under MSME laws, unfair liability limits, or sweeping IP handovers), provides plain English summaries, and lets users ask questions in an AI chat. It also generates fresh contracts from standard presets.

---

## Getting Started

### 1. Requirements
Ensure you have the following installed on your machine:
- Node.js (v18 or higher)
- Python (v3.10 or higher)

### 2. Configuration
The application uses the Gemini API to analyze contracts, run chat Q&A, and generate drafts.
1. Get a Gemini API key.
2. In the `backend` directory, create a `.env` file from the example:
   ```bash
   cp backend/.env.example backend/.env
   ```
3. Open `backend/.env` and set your key:
   ```env
   GEMINI_API_KEY=your_actual_api_key_here
   ```
   *(Alternatively, you can input your API key directly in the web UI dashboard header during runtime.)*

---

## Running the Application

To run the application locally, you will need to start both the FastAPI backend and the Vite frontend.

### Start the Backend
1. Navigate to the `backend` directory:
   ```bash
   cd backend
   ```
2. Activate the virtual environment:
   ```bash
   source venv/bin/activate
   ```
3. Run the server using Uvicorn:
   ```bash
   python3 -m uvicorn main:app --host 127.0.0.1 --port 8000 --reload
   ```

The backend API will run at `http://127.0.0.1:8000`. You can inspect the Swagger API documentation at `http://127.0.0.1:8000/docs`.

### Start the Frontend
1. Open a new terminal window and navigate to the `frontend` directory:
   ```bash
   cd frontend
   ```
2. Launch the Vite development server:
   ```bash
   npm run dev
   ```

The frontend application will run at `http://localhost:5173`. Any calls to `/api` are automatically proxied to the backend.

---

## Technical Notes & Architecture Disclosures

- **Ephemeral Storage**: Contract data, summaries, and chat histories are stored purely in-memory in the FastAPI application state. When the backend server restarts, all active contract sessions are cleared.
- **Export Formats**: Agreement downloads generated via the Draft Builder are exported as Markdown (`.md`) or plain text (`.txt`).
- **Security & Authorization**: The application is designed for local developer environments and does not contain a user authentication or user login system. Access to analyzed contracts and chat sessions is secured via hard-to-guess UUIDs (e.g., `/api/contract/4a7428c0-8356-42d4-a153-bf9c394541bf`). Anyone possessing this UUID can retrieve the contract data and converse with it.
