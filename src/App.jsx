import { useState, useEffect } from 'react';
import { Upload, FileText, Download, Check, Plus, Trash2, Edit2, ChevronRight, ChevronDown, Sparkles, Key } from 'lucide-react';
import { extractTextFromPdf } from './utils/pdfProcessor';
import { parseQuestions } from './utils/textParser';
import { exportToHtml } from './utils/exporter';

const App = () => {
  const [questions, setQuestions] = useState([]);
  const [selectedWords, setSelectedWords] = useState({}); // { questionIndex: [ { word, meaning, example } ] }
  const [loading, setLoading] = useState(false);
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [customWord, setCustomWord] = useState('');
  const [examTitle, setExamTitle] = useState('My Vocabulary List');
  const [apiKey, setApiKey] = useState(localStorage.getItem('gemini_api_key') || '');
  const [model, setModel] = useState(localStorage.getItem('gemini_model') || 'gemini-1.5-flash-latest');
  const [isAutoFilling, setIsAutoFilling] = useState(false);

  useEffect(() => {
    if (apiKey) localStorage.setItem('gemini_api_key', apiKey);
    if (model) localStorage.setItem('gemini_model', model);
  }, [apiKey, model]);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setLoading(true);
    try {
      let text = '';
      if (file.type === 'application/pdf') {
        text = await extractTextFromPdf(file);
      } else if (file.type === 'text/plain') {
        text = await file.text();
      } else {
        alert('Supported formats: PDF, TXT. For HWP, please copy-paste the text.');
        setLoading(false);
        return;
      }

      if (!text || text.trim().length === 0) {
        alert("No text extracted. If this is a scanned PDF (image), please convert it to text using OCR first, or copy-paste the text directly.");
        setLoading(false);
        return;
      }

      console.log("Raw text start:", text.substring(0, 200));

      const parsed = parseQuestions(text);
      if (parsed.length === 0) {
        alert(`No questions detected (looking for '18.', '19.' etc). \n\nPreview of extracted text:\n${text.substring(0, 300)}...`);
        setLoading(false);
        return;
      }
      setQuestions(parsed);

      // Auto-select ONLY very long complex words initially (heuristic > 7 chars)
      // to reduce noise before AI processing
      const initialSelection = {};
      parsed.forEach((q, idx) => {
        const complexWords = q.extractedWords.filter(w => w.length > 7);
        const topWords = complexWords.slice(0, 5).map(word => ({
          word,
          meaning: '',
          example: ''
        }));
        if (topWords.length > 0) {
          initialSelection[idx] = topWords;
        }
      });

      setSelectedWords(initialSelection);
      setActiveQuestionIndex(0);
    } catch (err) {
      console.error(err);
      alert('Failed to process file. ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleTextPaste = (e) => {
    const text = e.target.value;
    const parsed = parseQuestions(text);
    if (parsed.length === 0) return;
    setQuestions(parsed);

    // Auto-select for pasted text too
    const initialSelection = {};
    parsed.forEach((q, idx) => {
      const complexWords = q.extractedWords.filter(w => w.length > 7);
      const topWords = complexWords.slice(0, 5).map(word => ({
        word,
        meaning: '',
        example: ''
      }));
      if (topWords.length > 0) {
        initialSelection[idx] = topWords;
      }
    });

    setSelectedWords(initialSelection);
    setActiveQuestionIndex(0);
  };

  const autoFillMeanings = async () => {
    if (!apiKey) {
      const key = prompt("Enter Google Gemini API Key for AI extraction:");
      if (key) setApiKey(key);
      else return;
    }

    setIsAutoFilling(true);
    let successCount = 0;

    // Process strictly sequentially
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      setActiveQuestionIndex(i); // UI Feedback

      // AI-First Strategy: Full Extraction & Definition
      // We ignore previous regex extraction to ensure 100% quality and matching.
      const prompt = `
Context: ${q.content.substring(0, 1500)}...

Task: 
1. Identify 10-12 ADVANCED vocabulary words or idioms suitable for CSAT/SAT level (High School).
2. Convert words to their base form (Lemma) (e.g., 'studies' -> 'study').
3. Provide the Korean meaning (NO example sentences).
4. Return strict JSON array: [{ "word": "...", "meaning": "..." }]
`;

      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" }
          })
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(`API Error ${response.status}: ${data.error?.message || response.statusText}`);
        }

        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;

        if (rawText) {
          let definitions = [];
          try {
            // 1. Try finding the JSON array bracket [ ... ]
            const startIdx = rawText.indexOf('[');
            const endIdx = rawText.lastIndexOf(']');

            if (startIdx !== -1 && endIdx !== -1) {
              const jsonStr = rawText.substring(startIdx, endIdx + 1);
              definitions = JSON.parse(jsonStr);
            } else {
              // Fallback: try aggressive cleanup
              const cleanJson = rawText.replace(/```json/g, '').replace(/```/g, '').trim();
              definitions = JSON.parse(cleanJson);
            }

            // VALIDATION: Ensure it's an array and has content
            if (Array.isArray(definitions) && definitions.length > 0) {
              // FULL REPLACEMENT
              setSelectedWords(prev => ({ ...prev, [i]: definitions }));
              successCount++;
            } else {
              throw new Error("AI returned empty or invalid data");
            }

          } catch (parseError) {
            console.error("JSON Parse Error Question " + q.number, parseError);
            console.log("Raw Text:", rawText);
            // Verify if we should alert user or just continue
          }
        }
      } catch (e) {
        console.error("AI mechanism error for Q" + q.number, e);
        // Show alert only on first error to avoid spam
        if (successCount === 0 && i === 0) alert("Error connecting to AI: " + e.message);
      }

      // Delay to respect rate limits
      await new Promise(r => setTimeout(r, 1500));
    }

    setIsAutoFilling(false);
    if (successCount === 0) {
      alert("AI processing failed completely.\n\nTroubleshooting:\n1. Check if API Key is valid (no spaces).\n2. Ensure 'Generative Language API' is enabled in Google Cloud Console.\n3. Check for quota limits.\n\nOpen Developer Tools (F12) > Console for detailed error logs.");
    } else {
      alert(`AI Processing Complete! Updated ${successCount} out of ${questions.length} questions.`);
    }
  };

  const toggleWordSelection = (qIndex, word) => {
    const currentList = selectedWords[qIndex] || [];
    const exists = currentList.find(w => w.word === word);

    if (exists) {
      // Remove
      setSelectedWords(prev => ({
        ...prev,
        [qIndex]: currentList.filter(w => w.word !== word)
      }));
    } else {
      // Add
      setSelectedWords(prev => ({
        ...prev,
        [qIndex]: [...currentList, { word, meaning: '', example: '' }]
      }));
    }
  };

  const updateWordDetails = (qIndex, word, field, value) => {
    setSelectedWords(prev => {
      const currentList = prev[qIndex] || [];
      const newList = currentList.map(w =>
        w.word === word ? { ...w, [field]: value } : w
      );
      return { ...prev, [qIndex]: newList };
    });
  };

  const addCustomWord = (qIndex) => {
    if (!customWord.trim()) return;
    const currentList = selectedWords[qIndex] || [];
    if (currentList.find(w => w.word === customWord)) return;

    setSelectedWords(prev => ({
      ...prev,
      [qIndex]: [...currentList, { word: customWord.trim(), meaning: '', example: '' }]
    }));
    setCustomWord('');
  };

  const downloadHtml = () => {
    // Generate structure for export
    const exportData = questions.map((q, idx) => ({
      number: q.number,
      content: q.content,
      words: selectedWords[idx] || []
    })).filter(q => q.words.length > 0);

    console.log("Exporting data:", exportData);
    if (exportData.length === 0) {
      alert("No words to export!");
      return;
    }

    exportToHtml(exportData, examTitle);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col p-6 font-sans text-slate-800">
      <header className="mb-8 flex justify-between items-end border-b pb-6 border-slate-200 sticky top-0 bg-slate-50 z-10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 flex items-center gap-2 mb-2">
            <FileText className="w-8 h-8 text-blue-600" />
            Auto Vocab Builder
          </h1>
          <p className="text-slate-500 mb-4">Upload PDF → Auto-Generated Vocab Tables → Download HTML</p>

          <div className="flex items-center gap-3">
            <label className="text-sm font-semibold text-slate-600">Exam Title:</label>
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 focus:outline-none focus:border-blue-500 w-64"
              placeholder="e.g. 2024 Grade 1 Mock Exam"
            />
          </div>
        </div>

        <div className="flex gap-3 items-center">
          <div className="relative">
            <button
              onClick={() => setIsAutoFilling(prev => prev === 'settings' ? false : 'settings')}
              className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${apiKey ? 'bg-green-50 text-green-700 border-green-200' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'}`}
            >
              <Key className="w-4 h-4" />
              {apiKey ? 'API Key Saved' : 'Set API Key'}
            </button>

            {isAutoFilling === 'settings' && (
              <div className="absolute right-0 top-full mt-2 w-80 bg-white rounded-xl shadow-xl border border-slate-200 p-4 z-50">
                <h3 className="font-bold text-slate-800 mb-2">Gemini API Configuration</h3>
                <p className="text-xs text-slate-500 mb-3">
                  To use AI Auto-Fill via Gemini, you need a free API key.
                  <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-blue-600 underline ml-1">Get Free Key Here</a>
                </p>

                <button
                  onClick={async () => {
                    if (!apiKey) return alert("Please enter an API Key first.");
                    try {
                      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error?.message || res.statusText);
                      const available = data.models.map(m => m.name.replace('models/', '')).join(', ');
                      alert("✅ Connection Successful!\n\nAvailable Models for your Key:\n" + available);
                    } catch (e) {
                      alert("❌ Connection Failed:\n" + e.message + "\n\nNote: This app usually requires a key starting with 'AIza'.");
                    }
                  }}
                  className="w-full bg-blue-100 text-blue-700 py-1.5 rounded-lg text-xs font-bold mb-3 hover:bg-blue-200"
                >
                  Test Connection & List Models
                </button>

                <input
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="Paste your API Key here (starts with AIza...)"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm mb-3 focus:border-blue-500 focus:outline-none"
                />

                <label className="block text-xs font-bold text-slate-700 mb-1">AI Model</label>
                <div className="flex flex-col gap-2 mb-3">
                  <select
                    value={['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro'].includes(model) ? model : 'custom'}
                    onChange={(e) => {
                      if (e.target.value !== 'custom') setModel(e.target.value);
                      else setModel(''); // Clear for custom input
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:border-blue-500 focus:outline-none bg-white"
                  >
                    <option value="gemini-2.0-flash">Gemini 2.0 Flash (Fastest & New)</option>
                    <option value="gemini-1.5-flash">Gemini 1.5 Flash (Standard)</option>
                    <option value="gemini-1.5-pro">Gemini 1.5 Pro (High Quality)</option>
                    <option value="gemini-pro">Gemini 1.0 Pro</option>
                    <option value="custom">Custom (Type Manually)...</option>
                  </select>

                  {(!['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-pro'].includes(model)) && (
                    <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                      <input
                        type="text"
                        value={model}
                        onChange={(e) => setModel(e.target.value)}
                        placeholder="Paste model name (e.g. gemini-1.5-flash-8b)"
                        className="w-full px-3 py-2 border border-blue-300 rounded-lg text-sm bg-blue-50 focus:border-blue-500 focus:outline-none"
                        autoFocus
                      />
                      <p className="text-[10px] text-blue-600 mt-1 pl-1">
                        * Enter the exact model name from the 'Test Connection' list.
                      </p>
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setIsAutoFilling(false)}
                  className="w-full bg-slate-900 text-white py-2 rounded-lg text-sm hover:bg-slate-800"
                >
                  Save & Close
                </button>
              </div>
            )}
          </div>

          {questions.length > 0 && (
            <button
              onClick={autoFillMeanings}
              disabled={isAutoFilling === true || isAutoFilling === 'settings'}
              className={`bg-purple-600 hover:bg-purple-700 text-white px-5 py-3 rounded-lg flex items-center gap-2 shadow-lg transition-all ${isAutoFilling === true ? 'opacity-70 cursor-wait' : ''}`}
            >
              <Sparkles className={`w-5 h-5 ${isAutoFilling === true ? 'animate-spin' : ''}`} />
              {isAutoFilling === true ? `Filling (${activeQuestionIndex + 1}/${questions.length})...` : 'Auto-Fill (AI)'}
            </button>
          )}

          <label className="bg-white border border-blue-600 text-blue-600 hover:bg-blue-50 px-6 py-3 rounded-lg cursor-pointer transition-colors font-medium flex items-center gap-2">
            <Upload className="w-5 h-5" />
            PDF
            <input type="file" onChange={handleFileUpload} accept=".pdf,.txt" className="hidden" />
          </label>

          {questions.length > 0 && (
            <button
              onClick={downloadHtml}
              className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg flex items-center gap-2 shadow-lg transition-all"
            >
              <Download className="w-5 h-5" />
              Download
            </button>
          )}
        </div>
      </header>

      {questions.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center border-4 border-dashed border-slate-200 rounded-3xl bg-white p-12 min-h-[400px]">
          {loading ? (
            <div className="animate-pulse text-xl text-blue-600">Processing file...</div>
          ) : (
            <div className="text-center">
              <Upload className="w-16 h-16 text-slate-300 mx-auto mb-4" />
              <p className="text-xl text-slate-500">Upload a Mock Exam PDF to start</p>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 max-w-5xl mx-auto w-full space-y-8 pb-20">
          {questions.map((q, qIdx) => (
            <div key={qIdx} className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 p-4 border-b border-slate-200 flex justify-between items-center">
                <h2 className="text-lg font-bold text-slate-800">
                  Question {q.number}
                </h2>
                <span className="text-xs text-slate-400">{(selectedWords[qIdx] || []).length} words</span>
              </div>

              <div className="p-0">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="p-3 font-medium w-1/4 border-b">Word</th>
                      <th className="p-3 font-medium w-2/3 border-b">Meaning</th>
                      <th className="p-3 border-b w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedWords[qIdx] || []).map((item) => (
                      <tr key={item.word} className="hover:bg-slate-50 group">
                        <td className="p-3 font-semibold text-slate-700 align-top">{item.word}</td>
                        <td className="p-3 align-top">
                          <textarea
                            className="w-full bg-transparent border border-transparent hover:border-slate-200 focus:border-blue-400 focus:outline-none p-1 rounded resize-none text-sm transition-colors"
                            placeholder="Type meaning..."
                            rows={1}
                            value={item.meaning}
                            onChange={(e) => updateWordDetails(qIdx, item.word, 'meaning', e.target.value)}
                          />
                        </td>
                        <td className="p-3 text-center align-top">
                          <button
                            onClick={() => toggleWordSelection(qIdx, item.word)}
                            className="text-slate-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity p-1"
                            title="Remove word"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {/* Add Custom Word Row */}
                    <tr className="bg-slate-50/50">
                      <td className="p-3" colSpan="4">
                        <div className="flex gap-2">
                          <input
                            type="text"
                            className="px-2 py-1 border border-slate-300 rounded text-sm w-40 focus:outline-none focus:border-blue-500"
                            placeholder="Add custom word..."
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                const val = e.target.value.trim();
                                if (val) {
                                  const currentList = selectedWords[qIdx] || [];
                                  if (!currentList.find(w => w.word === val)) {
                                    setSelectedWords(prev => ({
                                      ...prev,
                                      [qIdx]: [...currentList, { word: val, meaning: '', example: '' }]
                                    }));
                                  }
                                  e.target.value = '';
                                }
                              }
                            }}
                          />
                          <span className="text-xs text-slate-400 self-center">Press Enter to add</span>
                        </div>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default App;
