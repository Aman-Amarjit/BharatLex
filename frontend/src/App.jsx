import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import './App.css';

// Pre-defined Indian Legal Guidebook data (Written in plain, human language)
const GUIDEBOOK_DATA = [
  {
    id: 'gst',
    title: 'GST rules for independent professionals',
    shortDesc: 'When to register for GST, how to handle international clients, and filing basics.',
    fullDesc: `If you provide services in India, you need to register for GST once your total income in a financial year goes above 20 Lakhs. For specific states in the northeast, this limit is 10 Lakhs.

Key points to know:
1. International clients: Working for clients outside India is classified as an export of services. This falls under zero-rated tax.
2. Letter of Undertaking: You can submit a Letter of Undertaking on the GST portal. This lets you bill international clients without paying an upfront 18% tax and then waiting for a refund.
3. Filing: Once registered, you must file GSTR-1 (your sales) and GSTR-3B (your tax summary) either monthly or quarterly.`
  },
  {
    id: 'msme',
    title: 'Late payments and MSME protection',
    shortDesc: 'How Section 15 of the MSMED Act protects you from delayed payments.',
    fullDesc: `If you register your business under MSME (Udyam registration), Indian law gives you strong protections against clients who do not pay on time.

The rules are:
1. Timeline: Clients must pay you within the timeframe written in your contract. This timeline cannot exceed 45 days. If you do not have a written contract, the default payment deadline is 15 days.
2. Penalties: If a client pays late, they are legally required to pay you compound interest on the outstanding amount. The interest rate is set at three times the RBI bank rate.
3. Filing disputes: You can file a case against a non-paying buyer on the MSME Samadhaan portal. The local facilitation council will step in to arbitrate and help you recover the funds.`
  },
  {
    id: 'ip-copyright',
    title: 'Copyright and intellectual property',
    shortDesc: 'Making sure you retain your code and designs until you are paid.',
    fullDesc: `Under the Indian Copyright Act, the person who creates the work owns the copyright by default. However, standard contracts from clients often override this.

Make sure you understand:
1. Employee vs Freelancer: Employees automatically hand over IP to their employers. Freelancers retain copyright unless they sign a contract transferring it.
2. Background assets: Do not transfer the rights to your own templates, base libraries, or tools. The contract should state that you keep your background IP.
3. Payment condition: Write a clause stating that copyright ownership only transfers to the client after they have paid your invoice in full.`
  },
  {
    id: 'it-data-security',
    title: 'IT Act compliance and data protection',
    shortDesc: 'Your responsibilities when handling client or user databases.',
    fullDesc: `Section 43A of the Information Technology Act requires businesses that handle personal data to follow reasonable security measures.

What you should do:
1. Security standards: If you manage databases containing user emails, passwords, or payment details, you must implement standard security measures to prevent leaks.
2. Liability: If you fail to secure this data and a breach occurs, you can be held liable for damages.
3. Data law: Be aware of the DPDP Act, which introduces rules around user consent and carries penalties for data breaches.`
  }
];

function App() {
  const [activeTab, setActiveTab] = useState(
    () => localStorage.getItem('bharatlex_analysis') ? 'analyze' : 'dashboard'
  );
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('bharatlex_api_key') || '');
  
  // File upload and Analysis State
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [contractId, setContractId] = useState(() => localStorage.getItem('bharatlex_contract_id') || '');
  const [analysisResult, setAnalysisResult] = useState(() => {
    const saved = localStorage.getItem('bharatlex_analysis');
    return saved ? JSON.parse(saved) : null;
  });
  const [originalText, setOriginalText] = useState(() => localStorage.getItem('bharatlex_original_text') || '');
  const [analysisSubTab, setAnalysisSubTab] = useState('summary');

  // AI Chat Q&A State
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState([]);
  const [chatSending, setChatSending] = useState(false);
  const chatEndRef = useRef(null);
  const chatReaderRef = useRef(null);

  // Contract Generation State
  const [genParams, setGenParams] = useState({
    contract_type: 'Independent Contractor Agreement',
    party_a: '',
    party_b: '',
    scope: '',
    payment: '',
    duration: '',
    jurisdiction: 'Bangalore, Karnataka',
    intellectual_property: 'Freelancer retains all background IP and templates. Ownership of specific deliverables transfers to the Client only upon receipt of full payment.'
  });
  const [generating, setGenerating] = useState(false);
  const [generatedText, setGeneratedText] = useState('');

  // Guidebook search and modal state
  const [guideSearch, setGuideSearch] = useState('');
  const [activeGuideDetail, setActiveGuideDetail] = useState(null);

  const handleClearSession = () => {
    localStorage.removeItem('bharatlex_contract_id');
    localStorage.removeItem('bharatlex_analysis');
    localStorage.removeItem('bharatlex_original_text');
    setContractId('');
    setAnalysisResult(null);
    setOriginalText('');
    setChatMessages([]);
    setActiveTab('dashboard');
  };

  // Persist key to local storage
  const handleApiKeyChange = (e) => {
    const value = e.target.value;
    setApiKey(value);
    localStorage.setItem('bharatlex_api_key', value);
  };

  // Scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  // Load chat history when contractId changes or on init
  useEffect(() => {
    if (contractId) {
      const controller = new AbortController();
      fetch(`/api/contract/${contractId}`, { signal: controller.signal })
        .then(res => {
          if (res.status === 404) {
            handleClearSession();
            alert('Your contract session has expired or the backend was restarted. Please upload the contract again.');
            throw new Error('Session not found');
          }
          if (res.ok) return res.json();
          throw new Error('Failed to load contract details');
        })
        .then(data => {
          if (data.chat_history) {
            // Normalize roles in state: mapping any server 'assistant' value to client 'model'
            const normalized = data.chat_history.map(msg => ({
              role: msg.role === 'assistant' ? 'model' : msg.role,
              content: msg.content
            }));
            setChatMessages(normalized);
          }
        })
        .catch(err => {
          if (err.name !== 'AbortError') {
            console.log('Could not load chat history:', err);
          }
        });

      return () => controller.abort();
    }
  }, [contractId]);

  // Cleanup active chat reader stream on tab switch or unmount
  useEffect(() => {
    return () => {
      if (chatReaderRef.current) {
        try {
          chatReaderRef.current.cancel();
        } catch (e) {
          console.error('Error cancelling chat reader on cleanup:', e);
        }
        chatReaderRef.current = null;
      }
    };
  }, [activeTab]);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelected(e.dataTransfer.files[0]);
    }
  };

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      handleFileSelected(e.target.files[0]);
    }
  };

  const handleFileSelected = (selectedFile) => {
    setFile(selectedFile);
    triggerAnalysis(selectedFile);
  };

  // Trigger Backend Analysis
  const triggerAnalysis = async (fileToUpload) => {
    setAnalyzing(true);
    const formData = new FormData();
    formData.append('file', fileToUpload);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'X-Gemini-API-Key': apiKey
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error('Failed to analyze document');
      }

      const data = await response.json();
      setContractId(data.contract_id);
      setAnalysisResult(data.analysis);
      
      if (fileToUpload.name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = (e) => {
          const text = e.target.result;
          setOriginalText(text);
          localStorage.setItem('bharatlex_original_text', text);
        };
        reader.readAsText(fileToUpload);
      } else {
        const details = `[Document: ${fileToUpload.name}]\n\nJurisdiction: ${data.analysis.metadata?.jurisdiction || 'Not specified'}\nParties: ${(data.analysis.metadata?.parties || []).join(' and ') || 'Not specified'}\nDuration: ${data.analysis.metadata?.duration || 'Not specified'}\n\nProcessed successfully.`;
        setOriginalText(details);
        localStorage.setItem('bharatlex_original_text', details);
      }

      localStorage.setItem('bharatlex_contract_id', data.contract_id);
      localStorage.setItem('bharatlex_analysis', JSON.stringify(data.analysis));
      
      setChatMessages([]);
      setActiveTab('analyze');
    } catch (error) {
      console.error('Analysis error:', error);
      alert('Error analyzing file. Make sure the backend is running and your API key is correct.');
    } finally {
      setAnalyzing(false);
    }
  };

  // AI Chat SSE Stream handler
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !contractId || chatSending) return;

    // Cancel any active reader before starting a new request
    if (chatReaderRef.current) {
      try {
        chatReaderRef.current.cancel();
      } catch (err) {
        console.error('Error cancelling active reader:', err);
      }
      chatReaderRef.current = null;
    }

    const userMessage = chatInput;
    setChatInput('');
    setChatSending(true);

    setChatMessages(prev => [...prev, { role: 'user', content: userMessage }]);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gemini-API-Key': apiKey
        },
        body: JSON.stringify({
          contract_id: contractId,
          message: userMessage
        })
      });

      if (response.status === 404) {
        handleClearSession();
        alert('Your contract session has expired or the backend was restarted. Please upload the contract again.');
        return;
      }

      if (!response.ok) {
        throw new Error('Failed to send message');
      }

      const reader = response.body.getReader();
      chatReaderRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';
      let fullModelResponse = '';

      setChatMessages(prev => [...prev, { role: 'model', content: '' }]);

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        
        buffer += decoder.decode(value, { stream: true });
        let boundary = buffer.indexOf('\n\n');
        
        while (boundary !== -1) {
          const packet = buffer.substring(0, boundary);
          buffer = buffer.substring(boundary + 2);
          
          const lines = packet.split('\n');
          for (const line of lines) {
            if (line.startsWith('data: ')) {
              try {
                const parsed = JSON.parse(line.substring(6).trim());
                if (parsed.text) {
                  fullModelResponse += parsed.text;
                  setChatMessages(prev => {
                    const next = [...prev];
                    next[next.length - 1] = { role: 'model', content: fullModelResponse };
                    return next;
                  });
                } else if (parsed.error) {
                  fullModelResponse += `\n[Error: ${parsed.error}]`;
                  setChatMessages(prev => {
                    const next = [...prev];
                    next[next.length - 1] = { role: 'model', content: fullModelResponse };
                    return next;
                  });
                }
              } catch (err) {
                console.error('SSE JSON parse error:', err);
              }
            }
          }
          boundary = buffer.indexOf('\n\n');
        }
      }
    } catch (error) {
      console.error('Chat error:', error);
      // Remove empty model typing message to prevent blank bubbles from persisting
      setChatMessages(prev => {
        const next = [...prev];
        if (next.length > 0 && next[next.length - 1].role === 'model' && next[next.length - 1].content === '') {
          next.pop();
        }
        return next;
      });
      setChatMessages(prev => [...prev, { role: 'system', content: `Error sending message: ${error.message}` }]);
    } finally {
      chatReaderRef.current = null;
      setChatSending(false);
    }
  };

  // Generate contract draft handler
  const handleGenerateContract = async (e) => {
    e.preventDefault();
    setGenerating(true);
    setGeneratedText('');

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Gemini-API-Key': apiKey
        },
        body: JSON.stringify(genParams)
      });

      if (!response.ok) {
        throw new Error('Failed to generate contract');
      }

      const data = await response.json();
      setGeneratedText(data.contract_text);
    } catch (err) {
      console.error('Generation error:', err);
      alert('Error generating contract draft: ' + err.message);
    } finally {
      setGenerating(false);
    }
  };

  // Download generated agreement client-side (Blob)
  const downloadGeneratedContract = () => {
    if (!generatedText) return;
    const blob = new Blob([generatedText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${genParams.contract_type.toLowerCase().replace(/\s+/g, '_')}_draft.md`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredGuidebook = GUIDEBOOK_DATA.filter(guide => 
    guide.title.toLowerCase().includes(guideSearch.toLowerCase()) || 
    guide.shortDesc.toLowerCase().includes(guideSearch.toLowerCase()) ||
    guide.fullDesc.toLowerCase().includes(guideSearch.toLowerCase())
  );

  return (
    <div className="app-container">
      {/* Sidebar Navigation */}
      <nav className="sidebar">
        <div className="logo-container" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <img src="/logo.png" alt="BharatLex Logo" style={{ width: '32px', height: '32px', borderRadius: '4px' }} />
          <span className="logo-text">BharatLex</span>
        </div>
        
        <div className="nav-links">
          <button 
            className={`nav-button ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <svg className="nav-icon" viewBox="0 0 24 24">
              <rect x="3" y="3" width="7" height="7" />
              <rect x="14" y="3" width="7" height="7" />
              <rect x="14" y="14" width="7" height="7" />
              <rect x="3" y="14" width="7" height="7" />
            </svg>
            <span>Dashboard</span>
          </button>
          
          <button 
            className={`nav-button ${activeTab === 'analyze' ? 'active' : ''}`}
            onClick={() => setActiveTab('analyze')}
            disabled={!analysisResult}
            title={!analysisResult ? 'Upload a contract to view analysis' : ''}
            style={{ opacity: !analysisResult ? 0.6 : 1 }}
          >
            <svg className="nav-icon" viewBox="0 0 24 24">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
            <span>Audit and Analysis</span>
          </button>
          
          <button 
            className={`nav-button ${activeTab === 'generate' ? 'active' : ''}`}
            onClick={() => setActiveTab('generate')}
          >
            <svg className="nav-icon" viewBox="0 0 24 24">
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            <span>Draft Builder</span>
          </button>
          
          <button 
            className={`nav-button ${activeTab === 'guide' ? 'active' : ''}`}
            onClick={() => setActiveTab('guide')}
          >
            <svg className="nav-icon" viewBox="0 0 24 24">
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
            <span>Legal Guide</span>
          </button>
        </div>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textAlign: 'center' }}>
            BharatLex v1.0.0
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', textAlign: 'center' }}>
            Made by Aman Amarjit
          </div>
        </div>
      </nav>

      {/* Main Panel Content */}
      <main className="main-content">
        <header className="dashboard-header">
          <div>
            <h1>BharatLex Legal AI</h1>
            <p style={{ fontSize: '0.95rem', color: 'var(--color-text-secondary)', marginTop: '6px' }}>
              Understand and draft contracts without getting lost in legal jargon.
            </p>
          </div>
          
          {/* API Key Setup */}
          <div className="config-container">
            <input 
              type="password" 
              className="config-input" 
              placeholder="API Key..." 
              value={apiKey}
              onChange={handleApiKeyChange}
            />
            <span className={`api-key-badge ${apiKey ? 'success' : ''}`}>
              {apiKey ? 'API KEY ACTIVE' : 'NO API KEY SET'}
            </span>
          </div>
        </header>

        {/* TAB 1: DASHBOARD / UPLOAD */}
        {activeTab === 'dashboard' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            
            {/* Real Stats Banner representing benchmark proof */}
            <div className="proof-banner">
              <span className="proof-title">How it works</span>
              <span className="proof-desc">
                Upload your contract file to scan for terms that deviate from standard business practices under the Indian Contract Act. The AI auditor flags late payment terms, broad liability waivers, and background intellectual property transfers, explaining why they matter and suggesting edits.
              </span>
            </div>

            {/* Document Uploader */}
            <div className="flat-panel">
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px' }}>Audit a contract</h2>
              <p style={{ color: 'var(--color-text-secondary)', marginBottom: '24px', fontSize: '0.95rem' }}>
                Upload any contract (Freelance Agreement, NDA, IP Assignment, Vendor Contract) in PDF, Word (.docx), or Text format. 
                The auditor reads the text, identifies clauses that could cause issues (like late payment penalties, broad liability waivers, or unfair IP assignment terms) under Indian contract law, and suggests changes.
              </p>
              
              {analyzing ? (
                <div className="loader-container">
                  <div className="spinner"></div>
                  <span style={{ fontWeight: 600, color: 'var(--color-accent)' }}>Parsing document...</span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--color-text-muted)' }}>Scanning text for payment terms, IP assignments, and termination rules.</span>
                </div>
              ) : (
                <div 
                  className={`upload-zone ${dragActive ? 'dragging' : ''}`}
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  onClick={() => document.getElementById('contract-upload-input').click()}
                >
                  <span className="upload-title">Choose a contract file to upload</span>
                  <span className="upload-hint">Supports PDF, DOCX, or TXT (Max 15MB)</span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--color-accent)', textDecoration: 'underline', marginTop: '12px' }}>
                    Select file
                  </span>
                  <input 
                    id="contract-upload-input"
                    type="file" 
                    className="file-input" 
                    accept=".pdf,.docx,.txt"
                    onChange={handleFileChange}
                  />
                </div>
              )}
            </div>

            {/* Featured guides */}
            <div className="flat-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Legal fundamentals for independent workers</h2>
                <button className="btn-action" onClick={() => setActiveTab('guide')}>View all guides</button>
              </div>
              <div className="guide-grid">
                {GUIDEBOOK_DATA.slice(0, 2).map(guide => (
                  <div key={guide.id} className="guide-card">
                    <h3>{guide.title}</h3>
                    <p>{guide.shortDesc}</p>
                    <button className="guide-link-btn" onClick={() => setActiveGuideDetail(guide)}>Read guide</button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AUDIT & ANALYSIS */}
        {activeTab === 'analyze' && !analysisResult && (
          <div className="flat-panel" style={{ textAlign: 'center', padding: '3rem var(--space-xl)', maxWidth: '600px', margin: '2rem auto' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '12px' }}>No contract uploaded</h2>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: '24px', fontSize: '0.95rem' }}>
              Please upload a contract on the dashboard first to view the audit and analysis report.
            </p>
            <button className="btn-action primary" onClick={() => setActiveTab('dashboard')}>
              Go to Dashboard
            </button>
          </div>
        )}

        {activeTab === 'analyze' && analysisResult && (
          <div className="workspace-layout">
            
            {/* Left: Original Document */}
            <div className="flat-panel doc-viewer">
              <div className="doc-viewer-header">
                <h2 style={{ fontSize: '1.15rem', fontWeight: 600 }}>Document text</h2>
                <span style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)' }}>ID: {contractId.slice(0,8)}</span>
              </div>
              <div className="doc-text-container">
                {originalText}
              </div>
              
              {/* Q&A Chat window */}
              <div className="chat-container">
                <div className="chat-header">
                  <span className="chat-header-title">Ask questions about this contract</span>
                </div>
                
                <div className="chat-history">
                  {chatMessages.length === 0 ? (
                    <div style={{ textAlign: 'center', margin: 'auto', color: 'var(--color-text-muted)', fontSize: '0.85rem', maxWidth: '80%' }}>
                      Ask questions about the contract details, for example:
                      <ul style={{ listStyle: 'none', padding: 0, marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <li>• "What are the payment terms?"</li>
                        <li>• "Is there a non-compete clause?"</li>
                        <li>• "How can I terminate this agreement?"</li>
                      </ul>
                    </div>
                  ) : (
                     chatMessages.map((msg, i) => (
                      <div key={i} className={`chat-message ${msg.role === 'user' ? 'user' : 'model'}`}>
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>
                
                <form className="chat-input-area" onSubmit={handleSendMessage}>
                  <input 
                    type="text" 
                    className="chat-input"
                    placeholder="Ask a question..."
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    disabled={chatSending}
                  />
                  <button type="submit" className="btn-send" disabled={chatSending || !chatInput.trim()}>
                    Send
                  </button>
                </form>
              </div>
            </div>

            {/* Right: Analysis details */}
            <div className="flat-panel">
              <nav className="analysis-tabs">
                <button 
                  className={`tab-btn ${analysisSubTab === 'summary' ? 'active' : ''}`}
                  onClick={() => setAnalysisSubTab('summary')}
                >
                  Summary
                </button>
                <button 
                  className={`tab-btn ${analysisSubTab === 'risks' ? 'active' : ''}`}
                  onClick={() => setAnalysisSubTab('risks')}
                >
                  Flagged clauses ({analysisResult.risk_flags?.length || 0})
                </button>
                <button 
                  className={`tab-btn ${analysisSubTab === 'negotiate' ? 'active' : ''}`}
                  onClick={() => setAnalysisSubTab('negotiate')}
                >
                  Negotiation points
                </button>
              </nav>

              {/* Subtab 1: Summary */}
              {analysisSubTab === 'summary' && (
                <div className="analysis-section">
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Plain English summary</h3>
                  <div className="analysis-summary-text">
                    <ReactMarkdown>{analysisResult.summary}</ReactMarkdown>
                  </div>
                  
                  <div className="meta-grid">
                    <div className="meta-pill">
                      <div className="meta-label">Parties</div>
                      <div className="meta-value">
                        {analysisResult.metadata?.parties?.join(' and ') || 'Not specified'}
                      </div>
                    </div>
                    <div className="meta-pill">
                      <div className="meta-label">Governing law</div>
                      <div className="meta-value">
                        {analysisResult.metadata?.jurisdiction || 'Not specified'}
                      </div>
                    </div>
                    <div className="meta-pill" style={{ gridColumn: 'span 2' }}>
                      <div className="meta-label">Duration</div>
                      <div className="meta-value">
                        {analysisResult.metadata?.duration || 'Not specified'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Subtab 2: Risky Clauses */}
              {analysisSubTab === 'risks' && (
                <div className="analysis-section">
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600, marginBottom: '4px' }}>Flags</h3>
                  
                  {(!analysisResult.risk_flags || analysisResult.risk_flags.length === 0) ? (
                    <p style={{ color: 'var(--color-accent)', fontWeight: 600 }}>
                      No severe risks detected.
                    </p>
                  ) : (
                    <div className="risk-card-list">
                      {analysisResult.risk_flags.map((flag, index) => {
                        const severityClass = flag.severity?.toLowerCase() || 'medium';
                        return (
                          <div key={index} className={`risk-card ${severityClass}`}>
                            <div className="risk-card-header">
                              <span className="risk-title">Clause #{index + 1}</span>
                              <span className={`severity-badge ${severityClass}`}>
                                {flag.severity || 'MEDIUM'}
                              </span>
                            </div>
                            
                            <div className="risk-clause">
                              "{flag.clause}"
                            </div>
                            
                            <div className="risk-explanation">
                              <strong>Why it matters:</strong> <ReactMarkdown>{flag.explanation}</ReactMarkdown>
                            </div>
                            
                            <div className="risk-alternative">
                              <span className="alternative-label">Suggested edit:</span>
                              <div className="alternative-text">
                                <ReactMarkdown>{flag.alternative}</ReactMarkdown>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Subtab 3: Negotiation points */}
              {analysisSubTab === 'negotiate' && (
                <div className="analysis-section">
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>Suggested negotiation points</h3>
                  <p style={{ fontSize: '0.9rem', color: 'var(--color-text-secondary)', marginBottom: '8px' }}>
                    Use these guidelines when talking to the client to request revisions:
                  </p>
                  <div className="negotiation-list">
                    {analysisResult.negotiation_points?.map((point, index) => (
                      <div key={index} className="negotiation-item">
                        <span className="negotiation-number">{index + 1}</span>
                        <div className="negotiation-text">
                          <ReactMarkdown>{point}</ReactMarkdown>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: DRAFT BUILDER */}
        {activeTab === 'generate' && (
          <div className="flat-panel">
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, marginBottom: '4px' }}>Draft an agreement</h2>
            <p style={{ color: 'var(--color-text-secondary)', marginBottom: '24px', fontSize: '0.9rem' }}>
              Create simple legal agreements tailored to Indian jurisdiction. Customize the fields below.
            </p>
            
            <div className="generator-layout">
              {/* Form Input */}
              <form className="generator-form" onSubmit={handleGenerateContract}>
                <div className="form-group">
                  <label htmlFor="contract_type">Agreement Type</label>
                  <select 
                    id="contract_type"
                    className="form-control"
                    value={genParams.contract_type}
                    onChange={(e) => setGenParams({...genParams, contract_type: e.target.value})}
                  >
                    <option value="Independent Contractor Agreement">Independent Contractor Agreement</option>
                    <option value="Non-Disclosure Agreement (NDA)">Non-Disclosure Agreement (NDA)</option>
                    <option value="Freelance Service Agreement">Freelance Service Agreement</option>
                    <option value="IP Assignment Agreement">IP Assignment Agreement</option>
                  </select>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label htmlFor="party_a">Client (Company Name)</label>
                    <input 
                      id="party_a"
                      type="text" 
                      className="form-control" 
                      placeholder="Client Name"
                      value={genParams.party_a}
                      onChange={(e) => setGenParams({...genParams, party_a: e.target.value})}
                      required
                    />
                  </div>
                  
                  <div className="form-group">
                    <label htmlFor="party_b">Contractor (Your Name)</label>
                    <input 
                      id="party_b"
                      type="text" 
                      className="form-control" 
                      placeholder="Your Name"
                      value={genParams.party_b}
                      onChange={(e) => setGenParams({...genParams, party_b: e.target.value})}
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="scope">Scope of work</label>
                  <textarea 
                    id="scope"
                    className="form-control" 
                    placeholder="Describe the services you will provide"
                    value={genParams.scope}
                    onChange={(e) => setGenParams({...genParams, scope: e.target.value})}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="payment">Payment details</label>
                  <textarea 
                    id="payment"
                    className="form-control" 
                    placeholder="Fees, invoices, payment timelines"
                    value={genParams.payment}
                    onChange={(e) => setGenParams({...genParams, payment: e.target.value})}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="duration">Duration and notice period</label>
                  <input 
                    id="duration"
                    type="text" 
                    className="form-control" 
                    placeholder="Duration of agreement, notice required to terminate"
                    value={genParams.duration}
                    onChange={(e) => setGenParams({...genParams, duration: e.target.value})}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="jurisdiction">Governing law / Jurisdiction</label>
                  <input 
                    id="jurisdiction"
                    type="text" 
                    className="form-control" 
                    placeholder="State and City, e.g. Bangalore, Karnataka"
                    value={genParams.jurisdiction}
                    onChange={(e) => setGenParams({...genParams, jurisdiction: e.target.value})}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="intellectual_property">Intellectual property terms</label>
                  <textarea 
                    id="intellectual_property"
                    className="form-control" 
                    placeholder="Ownership of deliverables and background assets"
                    value={genParams.intellectual_property}
                    onChange={(e) => setGenParams({...genParams, intellectual_property: e.target.value})}
                  />
                </div>

                <button 
                  type="submit" 
                  className="btn-generate"
                  disabled={generating}
                >
                  {generating ? 'Drafting...' : 'Generate draft'}
                </button>
              </form>

              {/* Preview */}
              <div className="preview-panel">
                <div className="preview-header">
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 600 }}>Preview</h3>
                  {generatedText && (
                    <button 
                      className="btn-action primary" 
                      onClick={downloadGeneratedContract}
                    >
                      Download draft (.md)
                    </button>
                  )}
                </div>
                
                {generating ? (
                  <div className="loader-container" style={{ margin: 'auto' }}>
                    <div className="spinner"></div>
                    <span style={{ fontWeight: 600 }}>Drafting agreement...</span>
                  </div>
                ) : (
                  <div className="preview-content">
                    {generatedText ? (
                      <ReactMarkdown>{generatedText}</ReactMarkdown>
                    ) : (
                      <span style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                        Your generated agreement will appear here. Fill out the fields and click "Generate".
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: LEGAL GUIDE */}
        {activeTab === 'guide' && (
          <div className="guidebook-layout">
            <div className="flat-panel" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600 }}>Indian legal guidebook</h2>
              <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.95rem' }}>
                Search and read plain-language guides on taxes, payment laws, and intellectual property.
              </p>
              <input 
                type="text" 
                className="config-input guidebook-search" 
                placeholder="Search guides..." 
                value={guideSearch}
                onChange={(e) => setGuideSearch(e.target.value)}
              />
            </div>

            <div className="guide-grid">
              {filteredGuidebook.length === 0 ? (
                <div style={{ gridColumn: '1 / -1', textAlign: 'center', color: 'var(--color-text-muted)', padding: '2rem' }}>
                  No guides matched your search.
                </div>
              ) : (
                filteredGuidebook.map(guide => (
                  <div key={guide.id} className="guide-card">
                    <h3>{guide.title}</h3>
                    <p>{guide.shortDesc}</p>
                    <button 
                      className="guide-link-btn"
                      onClick={() => setActiveGuideDetail(guide)}
                    >
                      Read guide
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </main>

      {/* Guidebook Detailed View Modal */}
      {activeGuideDetail && (
        <div className="modal-overlay" onClick={() => setActiveGuideDetail(null)}>
          <div className="flat-panel modal-content" onClick={(e) => e.stopPropagation()}>
            <header className="modal-header">
              <h3>{activeGuideDetail.title}</h3>
              <button 
                className="btn-action"
                onClick={() => setActiveGuideDetail(null)}
              >
                Close
              </button>
            </header>
            <div className="modal-body">
              <p style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '8px' }}>
                {activeGuideDetail.shortDesc}
              </p>
              <div style={{ whiteSpace: 'pre-wrap', lineHeight: '1.7', color: 'var(--color-text-secondary)' }}>
                {activeGuideDetail.fullDesc}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
