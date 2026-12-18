import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '@/shared/api/httpClient';
import type { Account } from './Users';

type Source = { id:number; articleId:number; title:string; enabled:boolean; status:string; activeVersion:string|null; chunkCount:number; updatedAt:string; lastError:string|null; sourceType?:'ARTICLE'|'FILE' };
type Health = { configured:boolean; reachable:boolean; status:string; safeMessage:string; chatConfigured:boolean; ocrConfigured:boolean; embeddingConfigured:boolean; chatModelListed:boolean; ocrModelListed:boolean; embeddingModelListed:boolean; streamingValidated:boolean|null; models:{id:string;configuredChat:boolean;configuredOcr:boolean;configuredEmbedding:boolean}[] };
type Overview = { gateway:Health; requests:number; succeeded:number; failed:number; promptTokens:number; completionTokens:number };
type Quota = { userId:number; enabled:boolean; chatDailyLimit:number|null; ocrDailyLimit:number|null; effectiveChatDailyLimit:number; effectiveOcrDailyLimit:number };
type UsageStat = { userId:number; action:string; status:string; model:string|null; requests:number; promptTokens:number; completionTokens:number; day:string };

export function AiAdmin({accounts}:{accounts:Account[]}) {
  const [overview,setOverview]=useState<Overview|null>(null);const [sources,setSources]=useState<Source[]>([]);const [selected,setSelected]=useState('');
  const [chatQuota,setChatQuota]=useState('');const [ocrQuota,setOcrQuota]=useState('');const [notice,setNotice]=useState('');const [error,setError]=useState('');
  const [aiEnabled,setAiEnabled]=useState(true);
  const [usageStats,setUsageStats]=useState<UsageStat[]>([]);const [from,setFrom]=useState('');const [to,setTo]=useState('');
  const [busySources,setBusySources]=useState<string[]>([]);
  const [sourceQuery,setSourceQuery]=useState('');
  const [sourceFilter,setSourceFilter]=useState<'ALL'|'FILE'|'ARTICLE'>('ALL');
  const [batchProgress,setBatchProgress]=useState<{done:number;total:number;label:string}|null>(null);
  const sourceKey=(s:Source)=>`${s.sourceType||'ARTICLE'}-${s.articleId}`;
  const loadUsage=useCallback(async()=>{try{const qs=new URLSearchParams();if(selected)qs.set('userId',selected);if(from)qs.set('from',from);if(to)qs.set('to',to);setUsageStats(await apiFetch<UsageStat[]>(`/admin/ai/usage?${qs}`));}catch(e){setError(e instanceof Error?e.message:'Không tải được thống kê sử dụng.');}},[selected,from,to]);
  const refresh=useCallback(async()=>{try{const [o,k]=await Promise.all([apiFetch<Overview>('/admin/ai/overview'),apiFetch<Source[]>('/admin/ai/knowledge')]);setOverview(o);setSources(k);await loadUsage();}catch(e){setError(e instanceof Error?e.message:'Không tải được quản trị AI.');}},[loadUsage]);
  useEffect(()=>{void refresh();},[refresh]);
  useEffect(()=>{if(!sources.some(s=>s.status==='PENDING'||s.status==='PROCESSING'))return;const timer=window.setInterval(()=>void refresh(),1500);return()=>window.clearInterval(timer);},[sources,refresh]);
  useEffect(()=>{if(!selected)return;void apiFetch<Quota>(`/admin/ai/quotas/${selected}`).then(q=>{setChatQuota(q.chatDailyLimit==null?'':String(q.chatDailyLimit));setOcrQuota(q.ocrDailyLimit==null?'':String(q.ocrDailyLimit));setAiEnabled(q.enabled);}).catch(()=>setError('Không tải được hạn mức tài khoản.'));},[selected]);
  async function toggle(s:Source){const key=sourceKey(s);setError('');setBusySources(v=>v.includes(key)?v:[...v,key]);try{const kind=s.sourceType||'ARTICLE';await apiFetch(`/admin/ai/knowledge/${kind}/${s.articleId}?enabled=${!s.enabled}`,{method:'PUT'});await refresh();setNotice(!s.enabled?'Đã bật nguồn vào RAG và xếp hàng lập chỉ mục.':'Đã thu hồi nguồn khỏi RAG.');}catch(e){setError(e instanceof Error?e.message:'Không cập nhật được nguồn.');}finally{setBusySources(v=>v.filter(id=>id!==key));}}
  async function reindex(s:Source){const key=sourceKey(s);setError('');setBusySources(v=>v.includes(key)?v:[...v,key]);try{const kind=s.sourceType||'ARTICLE';await apiFetch(`/admin/ai/knowledge/${kind}/${s.articleId}/reindex`,{method:'POST'});await refresh();setNotice('Đã xếp hàng lập chỉ mục lại.');}catch(e){setError(e instanceof Error?e.message:'Không lập chỉ mục được.');}finally{setBusySources(v=>v.filter(id=>id!==key));}}
  async function batchToggle(enable:boolean){
    const targets=filteredSources.filter(s=>s.enabled!==enable);
    if(!targets.length)return;
    setError('');
    setBatchProgress({done:0,total:targets.length,label:enable?'Đang bật nguồn vào RAG':'Đang tắt nguồn khỏi RAG'});
    let done=0;
    for(const s of targets){
      const kind=s.sourceType||'ARTICLE';
      try{await apiFetch(`/admin/ai/knowledge/${kind}/${s.articleId}?enabled=${enable}`,{method:'PUT'});}catch{ /* continue remaining */ }
      done++;
      setBatchProgress({done,total:targets.length,label:enable?'Đang bật nguồn vào RAG':'Đang tắt nguồn khỏi RAG'});
    }
    setBatchProgress(null);
    await refresh();
    setNotice(enable?`Đã bật ${targets.length} nguồn vào RAG. Hệ thống đang lập chỉ mục tự động.`:`Đã thu hồi ${targets.length} nguồn khỏi RAG.`);
  }
  async function batchReindex(){
    const targets=filteredSources.filter(s=>s.enabled&&s.status!=='PENDING'&&s.status!=='PROCESSING');
    if(!targets.length)return;
    setError('');
    setBatchProgress({done:0,total:targets.length,label:'Đang gửi yêu cầu lập chỉ mục lại'});
    let done=0;
    for(const s of targets){
      const kind=s.sourceType||'ARTICLE';
      try{await apiFetch(`/admin/ai/knowledge/${kind}/${s.articleId}/reindex`,{method:'POST'});}catch{ /* continue remaining */ }
      done++;
      setBatchProgress({done,total:targets.length,label:'Đang gửi yêu cầu lập chỉ mục lại'});
    }
    setBatchProgress(null);
    await refresh();
    setNotice(`Đã gửi yêu cầu lập chỉ mục lại ${targets.length} nguồn.`);
  }
  const filteredSources=useMemo(()=>{
    const q=sourceQuery.trim().toLowerCase();
    return sources.filter(s=>{
      const kind=s.sourceType||'ARTICLE';
      if(sourceFilter!=='ALL'&&kind!==sourceFilter)return false;
      if(q&&!s.title.toLowerCase().includes(q))return false;
      return true;
    });
  },[sources,sourceFilter,sourceQuery]);
  const readyCount=sources.filter(s=>s.enabled&&s.status==='READY').length;
  const processingCount=sources.filter(s=>s.enabled&&(s.status==='PENDING'||s.status==='PROCESSING')).length;
  const enabledCount=sources.filter(s=>s.enabled).length;
  const disabledInView=filteredSources.filter(s=>!s.enabled).length;
  const enabledInView=filteredSources.filter(s=>s.enabled).length;
  const indexPct=batchProgress?Math.round((batchProgress.done/Math.max(1,batchProgress.total))*100):(enabledCount>0?Math.round((readyCount/enabledCount)*100):0);
  async function saveQuota(){if(!selected)return;try{await apiFetch(`/admin/ai/quotas/${selected}`,{method:'PUT',body:JSON.stringify({chatDailyLimit:chatQuota===''?null:Number(chatQuota),ocrDailyLimit:ocrQuota===''?null:Number(ocrQuota),enabled:aiEnabled})});setNotice('Đã lưu hạn mức. Ô để trống sẽ dùng hạn mức mặc định.');}catch(e){setError(e instanceof Error?e.message:'Không lưu được hạn mức.');}}
  const health=overview?.gateway;
  return <div className="space-y-5">
    {error&&<p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}{notice&&<p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{notice}</p>}
    <section className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">Kết nối AI Gateway</h2><p className="mt-1 text-xs text-slate-500">{health?.reachable?'Đã kết nối Gateway thành công':(health?.safeMessage??'Đang kiểm tra kết nối…')}</p></div><button className="btn" onClick={()=>void refresh()}>Làm mới</button></div>
      <div className="mt-3 flex flex-wrap gap-2"><StatusChip label="Chat" configured={health?.chatConfigured} ready={health?.chatModelListed}/><StatusChip label="OCR" configured={health?.ocrConfigured} ready={health?.ocrModelListed}/><StatusChip label="Embedding" configured={health?.embeddingConfigured} ready={health?.embeddingModelListed} optional/></div>
      {health && health.models.length>0 && <div className="mt-3 text-xs text-slate-500">Model khả dụng: {health.models.map(m=>m.id).join(', ')}</div>}
      <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">{[['Request',overview?.requests],['Thành công',overview?.succeeded],['Thất bại',overview?.failed],['Prompt token',overview?.promptTokens],['Completion token',overview?.completionTokens]].map(([label,value])=><div key={String(label)} className="rounded-lg bg-slate-50 p-3"><dt className="text-xs text-slate-500">{label}</dt><dd className="mt-1 font-semibold">{value??'—'}</dd></div>)}</dl>
    </section>
      <section className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Nguồn kho kiến thức (RAG)</h2>
            <p className="mt-1 text-xs text-slate-500">Chọn bài hướng dẫn hoặc tệp kho chung/nội bộ (PDF, Word, TXT, MD, CSV) để AI tra cứu khi trả lời.</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">{readyCount} sẵn sàng</span>
            {processingCount>0&&<span className="rounded-full bg-sky-50 px-2.5 py-1 font-medium text-sky-700">{processingCount} đang lập chỉ mục</span>}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-600">{sources.length} tổng nguồn</span>
          </div>
        </div>

        {(batchProgress || processingCount > 0) && (
          <div className="mt-3 rounded-lg border border-sky-200 bg-sky-50/70 p-3">
            <div className="flex items-center justify-between text-xs font-medium text-[#1E3A5F]">
              <span>{batchProgress ? `${batchProgress.label} (${batchProgress.done}/${batchProgress.total})` : `Đang lập chỉ mục tài liệu (${readyCount}/${enabledCount} sẵn sàng)`}</span>
              <span>{indexPct}%</span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-sky-100">
              <div className="h-full rounded-full bg-[#1E3A5F] transition-all duration-300" style={{width:`${Math.max(8,indexPct)}%`}}/>
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={sourceQuery}
              onChange={e=>setSourceQuery(e.target.value)}
              placeholder="Tìm tên tài liệu…"
              className="h-8 w-52 rounded-lg border border-slate-200 px-2.5 text-xs outline-none focus:border-[#1E3A5F]"
            />
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-xs">
              {([['ALL','Tất cả'],['FILE','Tệp kho'],['ARTICLE','Hướng dẫn']] as const).map(([k,lbl])=>(
                <button key={k} type="button" onClick={()=>setSourceFilter(k)} className={`rounded-md px-2.5 py-1 font-medium transition-colors ${sourceFilter===k?'bg-white text-[#1E3A5F] shadow-sm':'text-slate-600 hover:text-slate-900'}`}>{lbl}</button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn primary text-xs" disabled={disabledInView===0||batchProgress!==null} onClick={()=>void batchToggle(true)}>Bật tất cả ({disabledInView})</button>
            <button type="button" className="btn text-xs" disabled={enabledInView===0||batchProgress!==null} onClick={()=>void batchToggle(false)}>Tắt tất cả ({enabledInView})</button>
            <button type="button" className="btn text-xs" disabled={enabledInView===0||batchProgress!==null} onClick={()=>void batchReindex()}>Lập chỉ mục lại</button>
          </div>
        </div>

        <div className="mt-1 max-h-[420px] divide-y divide-slate-100 overflow-y-auto pr-1">
          {filteredSources.length===0?(
            <p className="py-6 text-center text-xs text-slate-400">Không có tài liệu nào khớp bộ lọc.</p>
          ):filteredSources.map(s=>{
            const key=sourceKey(s);
            const busy=busySources.includes(key)||batchProgress!==null;
            const indexing=s.status==='PENDING'||s.status==='PROCESSING';
            const badge=s.status==='READY'?{cls:'bg-emerald-50 text-emerald-700',text:`Sẵn sàng · ${s.chunkCount} đoạn`}
              :s.status==='PROCESSING'?{cls:'bg-sky-50 text-sky-700',text:'Đang lập chỉ mục…'}
              :s.status==='PENDING'?{cls:'bg-sky-50 text-sky-700',text:'Đang chờ xử lý…'}
              :s.status==='FAILED'?{cls:'bg-rose-50 text-rose-700',text:`Lỗi${s.lastError?` · ${s.lastError}`:''}`}
              :s.status==='REVOKED'?{cls:'bg-slate-100 text-slate-500',text:'Đã tắt'}
              :{cls:'bg-slate-100 text-slate-500',text:'Chưa bật'};
            return (
              <div key={key} data-testid="ai-knowledge-source" data-source-status={s.status} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-48 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${s.sourceType==='FILE'?'bg-sky-50 text-sky-700':'bg-slate-100 text-slate-600'}`}>{s.sourceType==='FILE'?'Tệp kho':'Hướng dẫn'}</span>
                    <span className="truncate">{s.title}</span>
                  </div>
                  <div role="status" aria-live="polite" className="mt-1 flex items-center gap-2">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${badge.cls}`}>{badge.text}</span>
                    {indexing&&<span className="h-1.5 w-24 overflow-hidden rounded-full bg-sky-100"><span className="block h-full w-1/2 animate-pulse rounded-full bg-[#1E3A5F]"/></span>}
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-700">
                  <input type="checkbox" checked={s.enabled} disabled={busy} aria-label={"Dùng cho RAG: "+s.title} onChange={()=>void toggle(s)} className="accent-[#1E3A5F]"/>
                  Dùng cho RAG
                </label>
                <button className="btn text-xs" disabled={!s.enabled||busy||indexing} onClick={()=>void reindex(s)}>
                  {s.status==='FAILED'?'Thử lại':'Lập chỉ mục lại'}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    <section className="rounded-xl border border-slate-200 bg-white p-4"><div className="flex flex-wrap items-end gap-3"><div className="flex-1"><h2 className="font-semibold">Thống kê theo tài khoản và ngày</h2><p className="mt-1 text-xs text-slate-500">Token lấy từ usage Gateway; tự động cập nhật theo bộ lọc.</p></div><label className="field"><span>Từ ngày</span><input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label className="field"><span>Đến ngày</span><input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label>{(from||to)&&<button className="btn" onClick={()=>{setFrom('');setTo('');}}>Xóa lọc</button>}</div><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="p-2">Ngày</th><th>Tài khoản</th><th>Nghiệp vụ</th><th>Trạng thái</th><th>Model</th><th>Lượt</th><th>Prompt</th><th>Completion</th></tr></thead><tbody>{usageStats.length===0?<tr><td colSpan={8} className="p-3 text-center text-slate-400">Chưa có dữ liệu sử dụng trong khoảng thời gian đã chọn.</td></tr>:usageStats.map((s,i)=><tr key={`${s.userId}-${s.day}-${s.action}-${i}`} className="border-b border-slate-100"><td className="p-2">{s.day}</td><td>{accounts.find(a=>a.id===s.userId)?.username??s.userId}</td><td>{s.action}</td><td>{s.status}</td><td>{s.model||'—'}</td><td>{s.requests}</td><td>{s.promptTokens}</td><td>{s.completionTokens}</td></tr>)}</tbody></table></div></section>
      <section className="rounded-xl border border-slate-200 bg-white p-4"><h2 className="font-semibold">Hạn mức tài khoản</h2><div className="mt-3 flex flex-wrap items-end gap-3"><label className="field min-w-56 flex-1"><span>Tài khoản</span><select value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Chọn tài khoản</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.fullName||a.username} ({a.username})</option>)}</select></label><label className="field"><span>Chat/ngày</span><input type="number" min="0" max="100000" value={chatQuota} onChange={e=>setChatQuota(e.target.value)} placeholder="Mặc định"/></label><label className="field"><span>OCR/ngày</span><input type="number" min="0" max="10000" value={ocrQuota} onChange={e=>setOcrQuota(e.target.value)} placeholder="Mặc định"/></label><label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" checked={aiEnabled} onChange={e=>setAiEnabled(e.target.checked)}/>Bật AI</label><button className="btn primary" disabled={!selected} onClick={()=>void saveQuota()}>Lưu hạn mức</button></div><p className="mt-2 text-xs text-slate-500">Để trống dùng hạn mức mặc định theo môi trường; nhập 0 để tắt lượt dùng riêng tài khoản. API Key không hiển thị trên giao diện.</p></section>
  </div>;
}
function StatusChip({label,configured,ready,optional}:{label:string;configured?:boolean;ready?:boolean;optional?:boolean}){
  const text=!configured?(optional?'Tắt (tìm kiếm từ khóa)':'Chưa cấu hình'):ready?'Sẵn sàng':'Đã cấu hình';
  const tone=!configured?'border-slate-200 bg-slate-50 text-slate-600':ready?'border-emerald-200 bg-emerald-50 text-emerald-800':'border-amber-200 bg-amber-50 text-amber-800';
  return <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${tone}`}><strong>{label}:</strong> {text}</span>;
}
