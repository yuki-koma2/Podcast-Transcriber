import React, { useState, useRef } from 'react';
import ReactMarkdown from 'react-markdown';
import { Plus, UploadCloud, Download, Copy, Loader2, Check } from 'lucide-react';
import { TranscriptionOptions, ProcessingStep } from './types';

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [options, setOptions] = useState<TranscriptionOptions>({
    speakerDiarization: true,
    guests: '',
    context: '',
    style: 'transcript_summary',
    language: 'Japanese',
  });
  const [status, setStatus] = useState<ProcessingStep>('idle');
  const [progressText, setProgressText] = useState<string>('');
  const [uploadPercent, setUploadPercent] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile && droppedFile.type.startsWith('audio/')) {
      handleFileSelected(droppedFile);
    } else {
      setErrorMsg('Please upload a valid audio file (.mp3, .wav, .m4a)');
    }
  };

  const handleFileSelected = (selectedFile: File) => {
    if (selectedFile.size > 250 * 1024 * 1024) {
      setErrorMsg('File is too large. Maximum supported file size is 250MB.');
      return;
    }

    setFile(selectedFile);
    setErrorMsg(null);
    setResult(null);
    setStatus('idle');
    setUploadPercent(0);
    setProgressText('');
  };

  // Convert a Blob to base64 string helper
  const readBlobAsBase64 = (blob: Blob): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        const base64 = dataUrl.split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  };

  const startTranscription = async () => {
    if (!file) return;
    
    setStatus('upload');
    setErrorMsg(null);
    setResult(null);
    setUploadPercent(0);

    try {
      // 1. Start the chunked upload session
      setProgressText('Initializing secure upload session...');
      const startRes = await fetch('/api/upload/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name })
      });

      if (!startRes.ok) {
        throw new Error('Failed to start upload session on server.');
      }
      const { uploadId } = await startRes.json();

      // 2. Slice file and send chunks (4MB each)
      const CHUNK_SIZE = 4 * 1024 * 1024; // 4MB
      const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
      console.log(`Starting chunked upload for ${file.name}. Total chunks: ${totalChunks}`);

      for (let i = 0; i < totalChunks; i++) {
        const start = i * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, file.size);
        const chunkBlob = file.slice(start, end);
        
        setProgressText(`Uploading part ${i + 1} of ${totalChunks}...`);
        const percent = Math.round(((i) / totalChunks) * 100);
        setUploadPercent(percent);

        const base64Chunk = await readBlobAsBase64(chunkBlob);

        const chunkRes = await fetch('/api/upload/chunk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadId,
            chunk: base64Chunk,
            chunkIndex: i
          })
        });

        if (!chunkRes.ok) {
          const errData = await chunkRes.json();
          throw new Error(errData.error || `Failed to upload part ${i + 1}.`);
        }
      }

      setUploadPercent(100);
      setProgressText('Upload complete! Preparing audio for Gemini...');
      
      // 3. Trigger processing with Gemini File API
      setStatus('gemini');
      setProgressText('Gemini is transcribing and formatting your audio (this may take a minute)...');

      const processRes = await fetch('/api/upload/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uploadId,
          mimeType: file.type || 'audio/mp3',
          options
        })
      });

      let data;
      const contentType = processRes.headers.get('content-type');
      if (contentType && contentType.includes('application/json')) {
        data = await processRes.json();
      } else {
        const text = await processRes.text();
        console.error('Non-JSON response during processing:', text);
        throw new Error('Server returned an unexpected response format during processing.');
      }

      if (!processRes.ok) {
        throw new Error(data.error || 'Gemini processing failed.');
      }

      setResult(data.markdown);
      setStatus('complete');
    } catch (err: any) {
      console.error('Transcription Flow Error:', err);
      setErrorMsg(err.message || 'An error occurred during audio processing.');
      setStatus('error');
    }
  };

  const handleCopy = () => {
    if (!result) return;
    navigator.clipboard.writeText(result);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!result) return;
    const blob = new Blob([result], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `podcast-summary-${new Date().toISOString().split('T')[0]}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-screen w-full bg-slate-50 font-sans text-slate-900 overflow-hidden">
      {/* Header */}
      <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6 shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded flex items-center justify-center text-white font-bold">T</div>
          <h1 className="text-xl font-semibold tracking-tight">TranscribeFlow</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="h-8 px-3 bg-indigo-50 border border-indigo-100 rounded-full flex items-center text-xs font-medium text-indigo-700">
            <span className="w-2 h-2 bg-indigo-500 rounded-full mr-2"></span>
            Pro Plan Active
          </div>
          <div className="w-8 h-8 bg-slate-200 rounded-full"></div>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar */}
        <aside className="hidden md:flex w-64 bg-white border-r border-slate-200 flex-col shrink-0">
          <div className="p-4 flex flex-col gap-1">
            <button 
              onClick={() => {
                setFile(null);
                setResult(null);
                setStatus('idle');
                setUploadPercent(0);
                setProgressText('');
              }}
              className="w-full flex items-center gap-3 px-3 py-2 bg-indigo-600 text-white rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors shadow-sm"
            >
              <Plus className="w-4 h-4" />
              New Project
            </button>
          </div>
          <nav className="flex-1 px-3 py-2 overflow-y-auto space-y-1">
            <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">Recent Recordings</div>
            {file && (
              <div className="group flex items-center justify-between px-3 py-2 bg-slate-100 rounded-md text-sm cursor-pointer">
                <span className="truncate font-medium">{file.name}</span>
              </div>
            )}
            <div className="group flex items-center justify-between px-3 py-2 hover:bg-slate-50 rounded-md text-sm cursor-pointer text-slate-600">
              <span className="truncate">Interview_Sarah_L.mp3</span>
            </div>
            <div className="group flex items-center justify-between px-3 py-2 hover:bg-slate-50 rounded-md text-sm cursor-pointer text-slate-600">
              <span className="truncate">Weekly_Sync_Mar15.mp3</span>
            </div>
          </nav>
          <div className="p-4 border-t border-slate-100 bg-slate-50">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs text-slate-500">Storage Used</span>
              <span className="text-xs font-semibold">4.2 GB / 10 GB</span>
            </div>
            <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
              <div className="h-full bg-indigo-500 w-[42%]"></div>
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col overflow-hidden">
          {/* Top: Upload & Configuration */}
          <section className="p-6 border-b border-slate-200 bg-white grid grid-cols-1 md:grid-cols-3 gap-6 shrink-0">
            <div 
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleFileDrop}
              onClick={() => {
                if (status !== 'upload' && status !== 'gemini') {
                  fileInputRef.current?.click();
                }
              }}
              className="md:col-span-2 border-2 border-dashed border-slate-200 rounded-xl flex flex-col items-center justify-center p-8 bg-slate-50 hover:bg-slate-100 transition-colors cursor-pointer group"
            >
              <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept="audio/*"
                disabled={status === 'upload' || status === 'gemini'}
                onChange={(e) => {
                  if (e.target.files?.[0]) handleFileSelected(e.target.files[0]);
                }}
              />
              {file ? (
                <>
                  <div className="font-medium text-slate-800 text-lg mb-1 truncate max-w-full px-4">{file.name}</div>
                  <p className="text-xs text-slate-500">{(file.size / (1024 * 1024)).toFixed(1)} MB • Click to change file</p>
                </>
              ) : (
                <>
                  <UploadCloud className="w-10 h-10 text-slate-300 mb-2 group-hover:text-indigo-400 transition-colors" />
                  <p className="text-sm font-medium text-slate-700">Drop your audio file here or click to browse</p>
                  <p className="text-xs text-slate-400 mt-1">Accepts .mp3, .wav, .m4a (Max 250MB)</p>
                </>
              )}
            </div>
            
            <div className="flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-tighter mb-1.5">Transcription Language</label>
                  <select 
                    value={options.language}
                    disabled={status === 'upload' || status === 'gemini'}
                    onChange={(e) => setOptions(o => ({...o, language: e.target.value}))}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-white focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none"
                  >
                    <option value="Japanese">Japanese (JP)</option>
                    <option value="English">English (US)</option>
                  </select>
                </div>
                <div className="flex items-center gap-3">
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer"
                      disabled={status === 'upload' || status === 'gemini'}
                      checked={options.speakerDiarization}
                      onChange={(e) => setOptions(o => ({ ...o, speakerDiarization: e.target.checked }))}
                    />
                    <div className="w-10 h-5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                  <span className="text-sm text-slate-700 font-medium cursor-pointer" onClick={() => {
                    if (status !== 'upload' && status !== 'gemini') {
                      setOptions(o => ({ ...o, speakerDiarization: !o.speakerDiarization }));
                    }
                  }}>
                    Speaker Diarization
                  </span>
                </div>
              </div>
              <button 
                onClick={startTranscription}
                disabled={!file || status === 'upload' || status === 'gemini'}
                className="w-full mt-4 md:mt-0 bg-slate-900 text-white py-3 rounded-lg text-sm font-bold shadow-lg hover:shadow-indigo-100 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all"
              >
                {status === 'upload' || status === 'gemini' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Processing...
                  </>
                ) : (
                  'Start Transcription'
                )}
              </button>
            </div>
          </section>

          {/* Bottom: Transcription Editor / Preview */}
          <section className="flex-1 flex overflow-hidden bg-white">
            <div className="flex-1 flex flex-col p-6 overflow-hidden">
              <div className="flex items-center justify-between mb-4 shrink-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-slate-800 truncate max-w-sm">
                    {file ? file.name : 'No file selected'}
                  </h2>
                  {status === 'upload' && (
                    <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 rounded text-[10px] font-bold">UPLOADING {uploadPercent}%</span>
                  )}
                  {status === 'gemini' && (
                    <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded text-[10px] font-bold animate-pulse">PROCESSING WITH GEMINI</span>
                  )}
                  {status === 'complete' && (
                    <span className="px-2 py-0.5 bg-green-100 text-green-700 rounded text-[10px] font-bold">COMPLETED</span>
                  )}
                  {status === 'error' && (
                    <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded text-[10px] font-bold">ERROR</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={handleDownload}
                    disabled={!result}
                    className="px-3 py-1.5 text-xs font-bold border border-slate-200 rounded-md flex items-center gap-2 hover:bg-slate-50 disabled:opacity-50 transition-colors"
                  >
                    <Download className="w-3 h-3" />
                    Download .md
                  </button>
                  <button 
                    onClick={handleCopy}
                    disabled={!result}
                    className="px-3 py-1.5 text-xs font-bold bg-indigo-50 text-indigo-700 rounded-md hover:bg-indigo-100 flex items-center gap-2 transition-colors disabled:opacity-50"
                  >
                    {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    {copied ? 'Copied' : 'Copy to Clipboard'}
                  </button>
                </div>
              </div>
              
              <div className="flex-1 overflow-y-auto border border-slate-100 rounded-xl p-6 bg-slate-50/50 space-y-6">
                {errorMsg && (
                  <div className="p-4 bg-red-50 text-red-700 rounded-lg text-sm border border-red-100">
                    {errorMsg}
                  </div>
                )}
                
                {(status === 'upload' || status === 'gemini') && (
                  <div className="h-full flex flex-col items-center justify-center text-slate-500 space-y-4">
                    <Loader2 className="w-10 h-10 animate-spin text-indigo-500" />
                    <p className="text-sm font-medium">{progressText}</p>
                    
                    {status === 'upload' && (
                      <div className="w-64 bg-slate-200 h-2 rounded-full overflow-hidden">
                        <div className="bg-indigo-600 h-full transition-all duration-300" style={{ width: `${uploadPercent}%` }}></div>
                      </div>
                    )}
                  </div>
                )}
                
                {!result && status !== 'upload' && status !== 'gemini' && !errorMsg && (
                  <div className="h-full flex items-center justify-center text-slate-400 text-sm">
                    Upload an audio file and start transcription to see results here.
                  </div>
                )}

                {result && (
                  <div className="markdown-body text-sm">
                    <ReactMarkdown>{result}</ReactMarkdown>
                  </div>
                )}
              </div>
            </div>

            {/* Inspector Panel */}
            <aside className="hidden lg:block w-80 border-l border-slate-200 p-6 bg-white shrink-0 overflow-y-auto">
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-4">Export Settings</h3>
              <div className="space-y-6">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-2">Style Format</label>
                  <div className="space-y-2">
                    {[
                      { id: 'transcript_summary', label: 'Summary + Transcript' },
                      { id: 'blog_draft', label: 'Blog Post Draft' },
                      { id: 'transcript_only', label: 'Transcript Only' },
                      { id: 'sns_promo', label: 'Social Media Promo' }
                    ].map(styleOpt => (
                      <div 
                        key={styleOpt.id}
                        onClick={() => {
                          if (status !== 'upload' && status !== 'gemini') {
                            setOptions(o => ({ ...o, style: styleOpt.id as any }));
                          }
                        }}
                        className={`flex items-center p-2 rounded-lg cursor-pointer transition-colors border ${options.style === styleOpt.id ? 'bg-slate-50 border-slate-200' : 'border-transparent hover:bg-slate-50'}`}
                      >
                        <input 
                          type="radio" 
                          name="md_style" 
                          disabled={status === 'upload' || status === 'gemini'}
                          checked={options.style === styleOpt.id} 
                          onChange={() => {}} 
                          className="accent-indigo-600"
                        />
                        <span className="ml-3 text-xs text-slate-700">{styleOpt.label}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <label className="block text-xs font-medium text-slate-600 mb-2">Identify Speakers</label>
                  <p className="text-[10px] text-slate-400 mb-3 leading-relaxed">
                    Provide comma-separated guest names to help the AI map voices to names accurately.
                  </p>
                  <input 
                    type="text" 
                    placeholder="e.g. Tanaka, Guest (Sato)" 
                    disabled={status === 'upload' || status === 'gemini'}
                    value={options.guests}
                    onChange={(e) => setOptions(o => ({ ...o, guests: e.target.value }))}
                    className="w-full text-xs border border-slate-200 rounded px-3 py-2 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none"
                  />
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <label className="block text-xs font-medium text-slate-600 mb-2">Custom Context (Optional)</label>
                  <textarea 
                    placeholder="Provide specific technical jargon, acronyms, or background details to improve transcription accuracy." 
                    disabled={status === 'upload' || status === 'gemini'}
                    value={options.context}
                    onChange={(e) => setOptions(o => ({ ...o, context: e.target.value }))}
                    className="w-full text-xs border border-slate-200 rounded px-3 py-2 min-h-[80px] focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none resize-none"
                  />
                </div>

                {result && (
                  <div className="pt-4 border-t border-slate-100">
                    <div className="bg-slate-900 rounded-lg p-4 text-white">
                      <div className="text-[10px] font-bold text-slate-400 mb-2 uppercase">Status Info</div>
                      <p className="text-[11px] text-slate-300 leading-normal">
                        Transcription completed. Result length: {result.length} characters.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          </section>
        </main>
      </div>

      {/* Footer Bar */}
      <footer className="h-8 bg-slate-900 flex items-center justify-between px-4 shrink-0 text-[10px] text-slate-400 uppercase font-medium">
        <div className="flex gap-4">
          <span>Status: {status === 'upload' ? 'Uploading...' : status === 'gemini' ? 'Processing...' : 'Ready'}</span>
          <span>Cloud Sync: Connected</span>
        </div>
        <div className="flex gap-4">
          <span>Version 2.4.1</span>
          <span className="text-indigo-400 cursor-pointer hover:text-indigo-300">Support Portal</span>
        </div>
      </footer>
    </div>
  );
}
