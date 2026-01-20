
import React, { useState, useEffect, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { AIService } from './services/aiService';
import { PromptResult, VideoTask, AppState } from './types';

export default function App() {
  const [state, setState] = useState<AppState>({
    results: [],
    isBatchProcessing: false,
    apiKeySelected: false,
  });

  useEffect(() => {
    const checkApiKey = async () => {
      const hasKey = await (window as any).aistudio.hasSelectedApiKey();
      setState(prev => ({ ...prev, apiKeySelected: hasKey }));
    };
    checkApiKey();
  }, []);

  const overallProgress = useMemo(() => {
    if (state.results.length === 0) return 0;
    const totalExpectedTasks = state.results.length * 3;
    let totalProgressPoints = 0;
    state.results.forEach(res => {
      res.tasks.forEach(task => {
        totalProgressPoints += task.progress;
      });
    });
    return Math.round(totalProgressPoints / totalExpectedTasks);
  }, [state.results]);

  const handleOpenKeySelector = async () => {
    await (window as any).aistudio.openSelectKey();
    // Giả định việc chọn thành công theo quy tắc xử lý race condition
    setState(prev => ({ ...prev, apiKeySelected: true }));
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const bstr = evt.target?.result;
      const wb = XLSX.read(bstr, { type: 'binary' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const data = XLSX.utils.sheet_to_json(ws) as any[];
      
      const parsed: PromptResult[] = data.map((row, i): PromptResult => {
        const promptKey = Object.keys(row).find(k => k.toLowerCase().includes('prompt'));
        return {
          id: `p-${i}`,
          prompt: promptKey ? String(row[promptKey]) : "No Prompt Found",
          tasks: [],
          status: 'idle'
        };
      }).filter(r => r.prompt !== "No Prompt Found");

      setState(prev => ({ ...prev, results: parsed }));
    };
    reader.readAsBinaryString(file);
  };

  const processPrompt = async (promptId: string) => {
    const ai = AIService.getInstance();
    const result = state.results.find(r => r.id === promptId);
    if (!result) return;

    setState(prev => ({
      ...prev,
      results: prev.results.map(r => r.id === promptId ? { ...r, status: 'processing' } : r)
    }));

    try {
      const betterPrompt = await ai.enhancePrompt(result.prompt);
      
      const tasks: VideoTask[] = [0, 1, 2].map(id => ({
        id, status: 'processing', progress: 0
      }));

      setState(prev => ({
        ...prev,
        results: prev.results.map(r => r.id === promptId ? { ...r, tasks } : r)
      }));

      const taskResults = await Promise.all(tasks.map(async (task) => {
        try {
          const video = await ai.generateVideo(betterPrompt, (progress) => {
            setState(prev => ({
              ...prev,
              results: prev.results.map(r => r.id === promptId ? {
                ...r,
                tasks: r.tasks.map(t => t.id === task.id ? { ...t, progress } : t)
              } : r)
            }));
          });
          return { ...task, status: 'completed', videoUrl: video.url, blob: video.blob, progress: 100 } as VideoTask;
        } catch (err: any) {
          if (err.message === 'API_KEY_EXPIRED') {
            // Nếu lỗi 404, reset trạng thái và yêu cầu chọn lại key
            setState(prev => ({ ...prev, apiKeySelected: false }));
            return { ...task, status: 'failed', error: "Phiên làm việc hết hạn. Vui lòng kết nối lại API Key." } as VideoTask;
          }
          return { ...task, status: 'failed', error: err.message || "Lỗi không xác định" } as VideoTask;
        }
      }));

      const allSucceeded = taskResults.every(t => t.status === 'completed');
      const someSucceeded = taskResults.some(t => t.status === 'completed');

      setState(prev => ({
        ...prev,
        results: prev.results.map(r => r.id === promptId ? { 
          ...r, 
          tasks: taskResults, 
          status: allSucceeded ? 'completed' : (someSucceeded ? 'completed' : 'failed')
        } : r)
      }));

    } catch (err: any) {
      console.error("Lỗi xử lý prompt:", err);
      if (err.message === 'API_KEY_EXPIRED') setState(prev => ({ ...prev, apiKeySelected: false }));
      setState(prev => ({
        ...prev,
        results: prev.results.map(r => r.id === promptId ? { ...r, status: 'failed' } : r)
      }));
    }
  };

  const startBatchProcess = async () => {
    setState(prev => ({ ...prev, isBatchProcessing: true }));
    for (const result of state.results) {
      if (result.status === 'idle' || result.status === 'failed') {
        await processPrompt(result.id);
      }
    }
    setState(prev => ({ ...prev, isBatchProcessing: false }));
  };

  const downloadAllVideos = (result: PromptResult, index: number) => {
    result.tasks.forEach((task, tIdx) => {
      if (task.videoUrl) {
        const a = document.createElement('a');
        a.href = task.videoUrl;
        const safePrompt = result.prompt.substring(0, 30).replace(/[^a-z0-9]/gi, '_');
        a.download = `Prompt_${index + 1}_${safePrompt}_Var_${tIdx + 1}.mp4`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    });
  };

  const downloadSingle = (url: string, pIdx: number, tIdx: number, promptText: string) => {
    const a = document.createElement('a');
    a.href = url;
    const safePrompt = promptText.substring(0, 30).replace(/[^a-z0-9]/gi, '_');
    a.download = `Prompt_${pIdx + 1}_${safePrompt}_Var_${tIdx + 1}.mp4`;
    a.click();
  };

  if (!state.apiKeySelected) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-6 text-slate-100">
        <div className="max-w-md w-full bg-slate-900 rounded-[40px] p-12 text-center border border-slate-800 shadow-2xl animate-in fade-in zoom-in duration-500">
          <div className="w-24 h-24 bg-indigo-500/10 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-8 shadow-[0_0_30px_rgba(99,102,241,0.2)]">
            <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" /></svg>
          </div>
          <h1 className="text-3xl font-black mb-4 bg-gradient-to-r from-indigo-400 via-purple-400 to-pink-400 bg-clip-text text-transparent uppercase tracking-tight">Veo Triple-Core</h1>
          <p className="text-slate-400 mb-10 text-sm leading-relaxed">
            Hệ thống yêu cầu kết nối với API Key từ một dự án Google Cloud có trả phí (Paid Project).
          </p>
          <button 
            onClick={handleOpenKeySelector} 
            className="w-full py-5 bg-indigo-600 hover:bg-indigo-700 rounded-3xl font-black transition-all shadow-xl shadow-indigo-600/30 active:scale-95 uppercase tracking-widest text-xs flex items-center justify-center gap-3"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>
            Kết nối API Key
          </button>
          <div className="mt-8">
            <a href="https://ai.google.dev/gemini-api/docs/billing" target="_blank" rel="noreferrer" className="text-[10px] text-slate-500 hover:text-indigo-400 transition-colors uppercase font-bold tracking-widest">Tìm hiểu về Billing & API Key →</a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500/30">
      <header className="px-8 py-6 border-b border-slate-900 flex justify-between items-center bg-slate-950/80 backdrop-blur-2xl sticky top-0 z-50">
        <div className="flex items-center gap-5">
          <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center shadow-[0_0_20px_rgba(79,70,229,0.4)]">
            <svg className="w-7 h-7 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
            </svg>
          </div>
          <div>
            <span className="text-2xl font-black tracking-tighter text-white uppercase block leading-none">VEO TRIPLE-CORE</span>
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-[0.3em]">Connected & Ready</span>
          </div>
        </div>
        
        <div className="flex items-center gap-10">
          {state.results.length > 0 && (
            <div className="hidden xl:flex flex-col items-end gap-2 min-w-[280px]">
              <div className="flex justify-between w-full text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                <span>PROJECT PROGRESS</span>
                <span className="text-indigo-400">{overallProgress}%</span>
              </div>
              <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-slate-800 shadow-inner p-0.5">
                <div 
                  className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-indigo-500 bg-[length:200%_auto] animate-gradient transition-all duration-700 ease-out rounded-full" 
                  style={{ width: `${overallProgress}%` }}
                ></div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-4">
            <button 
              onClick={handleOpenKeySelector}
              className="p-3 bg-slate-900 hover:bg-slate-800 rounded-xl border border-slate-800 text-slate-400 hover:text-white transition-all tooltip"
              title="Change API Key"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z" /></svg>
            </button>
            <label className="group cursor-pointer bg-slate-900 hover:bg-slate-800 px-6 py-3 rounded-2xl font-bold transition-all border border-slate-800 hover:border-slate-700 flex items-center gap-3 shadow-xl">
              <svg className="w-5 h-5 text-indigo-500 group-hover:scale-110 transition-transform" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
              <span className="text-xs uppercase tracking-widest">Excel</span>
              <input type="file" accept=".xlsx, .xls" className="hidden" onChange={handleFileUpload} />
            </label>
            {state.results.length > 0 && (
              <button 
                onClick={startBatchProcess}
                disabled={state.isBatchProcessing}
                className="px-10 py-3 bg-indigo-600 hover:bg-indigo-500 rounded-2xl font-black text-xs uppercase tracking-[0.1em] transition-all shadow-xl shadow-indigo-600/30 disabled:opacity-40 disabled:grayscale relative overflow-hidden group active:scale-95"
              >
                <span className="relative z-10">{state.isBatchProcessing ? 'Processing...' : 'Bắt đầu tạo'}</span>
                {state.isBatchProcessing && <div className="absolute inset-0 bg-white/10 animate-pulse"></div>}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[1400px] w-full mx-auto p-12 overflow-y-auto">
        {state.results.length === 0 ? (
          <div className="h-[60vh] flex flex-col items-center justify-center text-center animate-in fade-in slide-in-from-bottom-8 duration-700">
            <div className="w-32 h-32 bg-slate-900 rounded-[40px] flex items-center justify-center mb-10 text-slate-800 shadow-2xl">
              <svg className="w-16 h-16" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 17V7m0 10a2 2 0 01-2 2H5a2 2 0 01-2-2V7a2 2 0 012-2h2a2 2 0 012 2m0 10a2 2 0 002 2h2a2 2 0 002-2M9 7a2 2 0 012-2h2a2 2 0 012 2m0 10V7" /></svg>
            </div>
            <h2 className="text-3xl font-black text-slate-300 uppercase tracking-tight">Queue Trống</h2>
            <p className="text-slate-500 mt-4 max-w-sm leading-relaxed text-sm">Tải file Excel lên (chỉ cần cột Prompt) để bắt đầu tạo video.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-20">
            {state.results.map((res, pIdx) => (
              <div key={res.id} className="bg-slate-900/40 backdrop-blur-sm border border-slate-800/60 rounded-[60px] p-12 shadow-2xl group/card transition-all hover:bg-slate-900/60">
                <div className="flex flex-col gap-10">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6">
                    <div className="flex items-center gap-6">
                      <div className="relative">
                        <span className="w-14 h-14 bg-indigo-600/10 border border-indigo-500/30 text-indigo-400 rounded-2xl flex items-center justify-center font-black text-lg">#{pIdx + 1}</span>
                      </div>
                      <div className="flex flex-col">
                        <h3 className="text-2xl font-black text-slate-100 line-clamp-1 max-w-2xl tracking-tight uppercase">{res.prompt}</h3>
                        <div className="flex items-center gap-3 mt-2">
                          <span className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${
                            res.status === 'completed' ? 'bg-green-500/10 text-green-400' :
                            res.status === 'processing' ? 'bg-indigo-500/10 text-indigo-400 animate-pulse' :
                            res.status === 'failed' ? 'bg-red-500/10 text-red-400' : 'bg-slate-800 text-slate-500'
                          }`}>
                            {res.status === 'idle' ? 'Ready' : 
                             res.status === 'processing' ? 'Generating...' :
                             res.status === 'completed' ? 'Success' : 'Failed'}
                          </span>
                        </div>
                      </div>
                    </div>
                    {res.status === 'completed' && res.tasks.some(t => t.status === 'completed') && (
                      <button 
                        onClick={() => downloadAllVideos(res, pIdx)}
                        className="px-8 py-4 bg-white/5 hover:bg-indigo-600 border border-white/10 hover:border-indigo-500 rounded-3xl font-black text-[10px] uppercase tracking-[0.2em] transition-all flex items-center gap-3 active:scale-95 shadow-xl"
                      >
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                        Tải trọn bộ
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-10">
                    {[0, 1, 2].map(id => {
                      const task = res.tasks.find(t => t.id === id);
                      return (
                        <div key={id} className="group/item flex flex-col space-y-6">
                          <div className="aspect-[9/16] bg-slate-950 rounded-[45px] overflow-hidden border-2 border-slate-800 group-hover/item:border-indigo-500/40 relative shadow-2xl transition-all duration-500">
                            {task?.status === 'completed' ? (
                              <>
                                <video src={task.videoUrl} controls className="w-full h-full object-cover" />
                                <div className="absolute top-6 right-6 opacity-0 group-hover/item:opacity-100 transition-all duration-300">
                                  <button onClick={() => downloadSingle(task.videoUrl!, pIdx, id, res.prompt)} className="p-4 bg-indigo-600 text-white rounded-2xl hover:bg-indigo-500 shadow-lg">
                                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                                  </button>
                                </div>
                              </>
                            ) : task?.status === 'processing' ? (
                              <div className="absolute inset-0 flex flex-col items-center justify-center p-10 text-center bg-slate-950/80 backdrop-blur-xl">
                                <div className="relative mb-8">
                                  <div className="w-24 h-24 border-[6px] border-slate-800 border-t-indigo-500 rounded-full animate-spin"></div>
                                  <div className="absolute inset-0 flex items-center justify-center">
                                    <span className="text-lg font-black text-white">{task.progress}%</span>
                                  </div>
                                </div>
                                <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800 p-0.5 shadow-inner">
                                  <div className="h-full bg-indigo-500 transition-all duration-1000 ease-out rounded-full" style={{ width: `${task.progress}%` }}></div>
                                </div>
                                <span className="text-[9px] font-black text-indigo-400 mt-4 uppercase tracking-[0.2em]">Đang kết xuất...</span>
                              </div>
                            ) : task?.status === 'failed' ? (
                              <div className="absolute inset-0 flex flex-col items-center justify-center p-10 text-center bg-red-950/20 backdrop-blur-md">
                                <div className="w-16 h-16 bg-red-500/10 text-red-500 rounded-3xl flex items-center justify-center mb-6 border border-red-500/20">
                                  <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                                </div>
                                <p className="text-[11px] text-red-400/80 font-bold leading-relaxed">{task.error}</p>
                              </div>
                            ) : (
                              <div className="absolute inset-0 flex flex-col items-center justify-center opacity-10 text-slate-500">
                                <svg className="w-16 h-16 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                <span className="text-[10px] uppercase font-black tracking-widest">Standby</span>
                              </div>
                            )}
                          </div>
                          <div className="flex flex-col gap-3 px-2">
                             <span className="text-[10px] font-black text-slate-500 uppercase tracking-[0.3em]">Variation {id + 1}</span>
                             {task && task.status !== 'pending' && (
                               <div className="w-full h-1 bg-slate-900 rounded-full overflow-hidden">
                                  <div className={`h-full transition-all duration-700 ${task.status === 'completed' ? 'bg-green-500 shadow-[0_0_8px_rgba(34,197,94,0.4)]' : task.status === 'failed' ? 'bg-red-500' : 'bg-indigo-500 shadow-[0_0_8px_rgba(99,102,241,0.4)]'}`} style={{ width: `${task.progress}%` }}></div>
                               </div>
                             )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      <footer className="py-10 border-t border-slate-900 bg-slate-950/80 backdrop-blur-md text-center">
        <p className="text-[9px] font-black text-slate-700 tracking-[0.5em] uppercase italic">
          VEO TRIPLE-CORE ENGINE • MASS PRODUCTION STUDIO
        </p>
      </footer>
      
      <style>{`
        @keyframes gradient { 0% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } 100% { background-position: 0% 50%; } }
        .animate-gradient { animation: gradient 3s ease infinite; }
      `}</style>
    </div>
  );
}
