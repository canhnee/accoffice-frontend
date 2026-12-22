import { ChatOcr } from './ChatOcr';
import { LookupSelect } from './LookupSelect';
import type { LookupMode } from './aiApi';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { Bot, History, ChevronLeft, Copy, MessageSquarePlus, Pencil, Search, Send, Square, Trash2 } from 'lucide-react';
import { aiApi, type Conversation, type ExportSummary, type Message } from './aiApi';
import { ExportActionCard } from './ExportActionCard';
import { getCurrentSessionId } from '@/shared/api/httpClient';
import { AiQuotaError, isQuotaRejection, quotaErrorMessage } from './quota';
import { AiQuotaStatus } from './AiQuotaStatus';
import { isInternalRoute } from './internalLink';
import { notifyAiUsageChanged, useAiUsage } from './useAiUsage';

type ActiveRequest = { id: string; conversationId: string; epoch: number; assistantMessageId: string; controller: AbortController };

export function AiPage() {
  const navigate=useNavigate();
  const sessionKey=getCurrentSessionId()??'session';
  const selectedKey=`accoffice.ai.selected.${sessionKey}`;
  const initialSelected=sessionStorage.getItem(selectedKey)??'';
  const draftKey=(id:string)=>`accoffice.ai.draft.${sessionKey}.${id||'new'}`;
  const [conversations,setConversations]=useState<Conversation[]>([]); const [selected,setSelected]=useState(initialSelected);
  const [messages,setMessages]=useState<Message[]>([]); const [exportsList,setExportsList]=useState<ExportSummary[]>([]); const [draft,setDraft]=useState(()=>sessionStorage.getItem(draftKey(initialSelected))??''); const [query,setQuery]=useState('');
  const [mode,setMode]=useState<LookupMode>('AUTO');
  const rag=mode !== 'GENERAL';
  const usageQuery = useAiUsage();
  const [progress, setProgress] = useState('');
  const [busy,setBusy]=useState(false); const [collapsed,setCollapsed]=useState(() => window.matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 767px)');
    const syncLayout = () => setCollapsed(narrow.matches);
    narrow.addEventListener('change', syncLayout);
    return () => narrow.removeEventListener('change', syncLayout);
  }, []);
  const [error,setError]=useState('');
  const bottom=useRef<HTMLDivElement>(null);
  const inputRef=useRef<HTMLTextAreaElement>(null);
  const messageLoadEpoch=useRef(0);
  const selectedRef=useRef(initialSelected);
  const selectionEpoch=useRef(0);
  const activeRef=useRef<ActiveRequest|null>(null);
  const conversationQueryEpoch=useRef(0);
  const loadConversations=useCallback(async()=>{const epoch=++conversationQueryEpoch.current;try{const r=await aiApi.conversations(query);if(epoch===conversationQueryEpoch.current)setConversations(r??[]);}catch{if(epoch===conversationQueryEpoch.current)setError('Không tải được lịch sử trò chuyện.');}},[query]);
  const loadMessages=useCallback(async(id:string, epoch=selectionEpoch.current, allowActiveRequest='')=>{
    if(!id){if(selectedRef.current===''){setMessages([]);setExportsList([]);}return;}
    const requestEpoch=++messageLoadEpoch.current;
    try {
      const [r, exp]=await Promise.all([aiApi.messages(id), aiApi.exports(id).catch(()=>[] as ExportSummary[])]);
      if(selectedRef.current!==id||selectionEpoch.current!==epoch||requestEpoch!==messageLoadEpoch.current)return;
      const active=activeRef.current;
      if(active?.conversationId===id&&active.id!==allowActiveRequest)return;
      setMessages(r??[]);
      setExportsList(exp??[]);
    } catch {
      if(selectedRef.current!==id||selectionEpoch.current!==epoch||requestEpoch!==messageLoadEpoch.current)return;
      if(activeRef.current?.conversationId===id&&activeRef.current.id!==allowActiveRequest)return;
      setMessages([]);
      setError('Không tải được nội dung cuộc trò chuyện hoặc nguồn đã thay đổi. Nội dung cũ đã bị xóa khỏi giao diện.');
    }
  },[]);
  useEffect(()=>{void loadConversations();},[loadConversations]);
  useEffect(()=>{void loadMessages(selected,selectionEpoch.current);},[selected,loadMessages]);
  useEffect(()=>{sessionStorage.setItem(selectedKey,selected);sessionStorage.setItem(draftKey(selected),draft);},[selected,draft]);
  useEffect(()=>{const el=inputRef.current;if(el){el.style.height='auto';el.style.height=`${Math.min(el.scrollHeight,160)}px`;}},[draft]);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages,collapsed]);
  const stopActiveRequest=useCallback(async(request=activeRef.current)=>{
    if(!request)return;
    const stopRequest=aiApi.stop(request.id);
    request.controller.abort();
    if(activeRef.current?.id===request.id){activeRef.current=null;setBusy(false);}
    try{await stopRequest;}catch{
      if(selectedRef.current===request.conversationId){setError('Không xác nhận được yêu cầu dừng. Hãy kiểm tra trạng thái câu trả lời trước khi thử lại.');setMessages(v=>v.map(m=>m.id===request.assistantMessageId?{...m,status:'FAILED'}:m));}
      return;
    } finally { notifyAiUsageChanged(); }
    setMessages(v=>v.map(m=>m.id===request.assistantMessageId?{...m,status:'STOPPED'}:m));
    if(selectedRef.current===request.conversationId)void loadMessages(request.conversationId,request.epoch,request.id);
  },[loadMessages]);
  useEffect(()=>()=>{const request=activeRef.current;if(request){void aiApi.stop(request.id);request.controller.abort();activeRef.current=null;}},[]);
  function chooseConversation(id:string){
    if (window.matchMedia('(max-width: 767px)').matches) setCollapsed(true);
    if(id===selectedRef.current)return;
    sessionStorage.setItem(draftKey(selectedRef.current),draft);
    const active=activeRef.current;if(active&&active.conversationId!==id)void stopActiveRequest(active);
    selectionEpoch.current++;selectedRef.current=id;setSelected(id);setMessages([]);setExportsList([]);
    setDraft(sessionStorage.getItem(draftKey(id))??'');setError('');
  }
  async function newConversation(){try{const r=await aiApi.create();setConversations(v=>[r,...v]);chooseConversation(r.id);}catch{setError('Không tạo được cuộc trò chuyện mới.');}}
  async function send(question?:string){
    const content=(question??draft).trim();
    if(!content||busy)return;
    let id=selectedRef.current;
    if(!id){
      try{const r=await aiApi.create();id=r.id;setConversations(v=>[r,...v]);selectionEpoch.current++;selectedRef.current=id;setSelected(id);setMessages([]);setDraft('');}
      catch{setError('Không tạo được cuộc trò chuyện mới.');return;}
    }
    const epoch=selectionEpoch.current;
    const requestId=crypto.randomUUID();const controller=new AbortController();
    const localUser:Message={id:crypto.randomUUID(),role:'USER',content,status:'COMPLETED',ragEnabled:rag,createdAt:new Date().toISOString(),sources:[]};
    const localBot:Message={id:crypto.randomUUID(),role:'ASSISTANT',content:'',status:'STREAMING',ragEnabled:rag,createdAt:new Date().toISOString(),sources:[]};
    const request:ActiveRequest={id:requestId,conversationId:id,epoch,assistantMessageId:localBot.id,controller};
    activeRef.current=request;setProgress(mode === 'AUTO' ? 'Đang chọn công cụ…' : 'Đang xử lý…'); setBusy(true);setDraft('');setError('');setMessages(v=>[...v,localUser,localBot]);
    const isCurrent=()=>activeRef.current?.id===requestId&&selectedRef.current===id&&selectionEpoch.current===epoch;
    try{
      await aiApi.send({conversationId:id,requestId,content,useKnowledge:rag,mode},{progress:label=>{if(isCurrent())setProgress(label);},onExport:item=>{
        if(isCurrent())setExportsList(v=>v.some(x=>x.id===item.id)?v.map(x=>x.id===item.id?item:x):[...v,item]);
      },delta:text=>{
        if(isCurrent())setMessages(v=>v.map(m=>m.id===localBot.id?{...m,content:m.content+text}:m));
      },terminal:event=>{
        if(!isCurrent())return;
        setBusy(false);
        if(event.type==='error'){
          const message=typeof event.payload.message==='string'?event.payload.message:'Không thể hoàn tất câu trả lời.';
          setError(message);
          return;
        }
        if(event.type==='source_invalidated'){
          sessionStorage.removeItem(draftKey(id));
          setMessages(v=>v.filter(m=>m.id!==localBot.id));
          setError('Nguồn tham khảo đã bị thu hồi trong lúc trả lời. Câu trả lời đã bị hủy và không được lưu.');
          void loadMessages(id,epoch,requestId);
          return;
        }
        if(event.type==='duplicate')return;
        const status=event.payload.status==='STOPPED'?'STOPPED':'COMPLETED';
        const sources=Array.isArray(event.payload.sources)?event.payload.sources as Message['sources']:undefined;
        setMessages(v=>v.map(m=>m.id===localBot.id?{...m,status,...(sources?{sources}:{})}:m));
      },signal:controller.signal});
      if(isCurrent()){await loadMessages(id,epoch,requestId);void loadConversations();}
    }catch(e){
      if(isCurrent()&&!controller.signal.aborted){
        const code = e instanceof AiQuotaError ? e.code : undefined;
        if (isQuotaRejection(code)) {
          setDraft(content);
          setMessages(v=>v.filter(m=>m.id!==localUser.id&&m.id!==localBot.id));
          setError(quotaErrorMessage(code,e instanceof Error?e.message:undefined));
        } else {
          setError(e instanceof Error?e.message:'Không gửi được câu hỏi.');
          setMessages(v=>v.map(m=>m.id===localBot.id?{...m,status:'FAILED'}:m));
        }
      }
      else if(isCurrent()&&controller.signal.aborted)setMessages(v=>v.map(m=>m.id===localBot.id?{...m,status:'STOPPED'}:m));
    }finally{
      if(activeRef.current?.id===requestId){activeRef.current=null;setBusy(false);}
      notifyAiUsageChanged();
    }
  }
  async function stop(){if(activeRef.current)await stopActiveRequest(activeRef.current);}
  async function rename(c:Conversation){const title=window.prompt('Tên cuộc trò chuyện',c.title);if(title?.trim()){try{const r=await aiApi.rename(c.id,title.trim());setConversations(v=>v.map(x=>x.id===c.id?r:x));}catch{setError('Không đổi được tên cuộc trò chuyện.');}}}
  async function remove(c:Conversation){if(!window.confirm('Xóa cuộc trò chuyện “'+c.title+'”?'))return;try{if(activeRef.current?.conversationId===c.id)await stopActiveRequest(activeRef.current);await aiApi.remove(c.id);setConversations(v=>v.filter(x=>x.id!==c.id));if(selectedRef.current===c.id)chooseConversation('');}catch{setMessages([]);setError('Không xóa được cuộc trò chuyện hoặc quyền truy cập đã thay đổi.');}}
  async function openCitation(messageId:string,citation:number,type:string){try{const r=await aiApi.openSource(messageId,citation);if(type==='ARTICLE')navigate('/library?tool=guides&article='+encodeURIComponent(r.sourceRef));else if(type==='FILE')navigate('/library');else navigate('/tax?tool=bhxh');}catch(e){setMessages([]);setError(e instanceof Error?e.message:'Nguồn đã thay đổi hoặc không còn quyền truy cập.');await loadMessages(selectedRef.current,selectionEpoch.current);}}
  return <main className="mx-auto flex h-[calc(100dvh-6.5rem)] max-w-[1500px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    {!collapsed&&<aside className="flex w-full md:w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50">
      <div className="flex items-center justify-between p-4"><div className="font-semibold text-slate-800">Cuộc trò chuyện</div><button className="rounded-lg p-2 hover:bg-slate-200" title="Thu gọn" onClick={()=>setCollapsed(true)}><ChevronLeft size={18}/></button></div>
      <button onClick={()=>void newConversation()} className="mx-3 mb-3 flex items-center justify-center gap-2 rounded-xl bg-[#2d6f9f] px-3 py-2.5 text-sm font-medium text-white hover:bg-[#245d86]"><MessageSquarePlus size={17}/> Trò chuyện mới</button>
      <label className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3"><Search size={16} className="text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm hội thoại" className="min-w-0 flex-1 py-2 text-sm outline-none"/></label>
      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">{conversations.map(c=><div key={c.id} className={`group flex items-center rounded-lg ${selected===c.id?'bg-blue-100 text-blue-900':'hover:bg-slate-200'}`}><button onClick={()=>chooseConversation(c.id)} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm">{c.title}</button><button aria-label="Đổi tên" onClick={()=>void rename(c)} className="md:hidden p-1.5 group-hover:block"><Pencil size={14}/></button><button aria-label="Xóa" onClick={()=>void remove(c)} className="mr-1 md:hidden p-1.5 text-rose-600 group-hover:block"><Trash2 size={14}/></button></div>)}</div>
      <div className="border-t p-3"><AiQuotaStatus query={usageQuery} compact /></div>
    </aside>}
    <section className={collapsed ? "flex min-w-0 flex-1 flex-col" : "hidden min-w-0 flex-1 flex-col md:flex"}>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-3 py-2 sm:px-5 sm:py-4">{collapsed&&<button aria-label="Mở lịch sử hội thoại" title="Lịch sử hội thoại" onClick={()=>setCollapsed(false)} className="rounded-lg p-2 hover:bg-slate-100"><History size={19}/></button>}<div className="min-w-0 flex-1"><h1 className="font-semibold text-slate-900">Trợ lý AI</h1><p className="text-xs text-slate-500">Hỗ trợ kế toán • Chỉ đọc dữ liệu</p></div><div className="shrink-0"><AiQuotaStatus query={usageQuery} compact /></div></header>
      <div className="min-h-0 flex-1 overflow-y-auto [overflow-wrap:anywhere] px-4 py-3 sm:py-6 sm:px-8">{messages.length===0?<div className="mx-auto mt-2 sm:mt-20 max-w-xl text-center"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Bot size={28}/></div><h2 className="text-xl font-semibold text-slate-800">Bạn cần hỗ trợ việc gì?</h2><p className="mt-2 text-sm text-slate-500">Ở chế độ Tự động, trợ lý chọn công cụ hoặc tìm tài liệu phù hợp với câu hỏi.</p><div className="mt-6 flex flex-wrap justify-center gap-2">{['Cách lập hóa đơn điều chỉnh?','Hồ sơ đăng ký BHXH gồm những gì?',...(mode === 'AUTO' ? ['Hôm nay tôi có bao nhiêu tệp PDF?', 'Tôi còn bao nhiêu lượt hỏi?'] : ['Giải thích cách tính VAT ngược'])].map(x=><button key={x} onClick={()=>setDraft(x)} className="rounded-full border px-3 py-2 text-sm text-slate-600 hover:border-blue-300 hover:bg-blue-50">{x}</button>)}</div></div>:<div className="mx-auto max-w-3xl space-y-7">{messages.map((m,i)=>{const msgExports=exportsList.filter(ex=>ex.messageId===m.id);return <article key={m.id} data-testid={m.role==='USER'?'ai-user-message':'ai-assistant-message'} data-message-status={m.status} className={m.role==='USER'?'ml-auto max-w-[85%] rounded-2xl bg-slate-100 px-4 py-3':'max-w-full'}><div className="mb-1 text-xs font-medium text-slate-500">{m.role==='USER'?'Bạn':'Trợ lý AI'}</div>{m.role==='USER'?<p className="whitespace-pre-wrap text-sm leading-6 text-slate-800">{m.content}</p>:<div className="[&_a]:font-semibold [&_a]:text-blue-700 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-blue-900 prose prose-sm max-w-none prose-slate"><ReactMarkdown components={{a:({href,children,...props})=>isInternalRoute(href)?<a {...props} href={href} onClick={e=>{e.preventDefault();navigate(href);}}>{children}</a>:<a {...props} href={href} target="_blank" rel="noreferrer noopener">{children}</a>}}>{m.content|| (busy&&i===messages.length-1?progress:'')}</ReactMarkdown></div>}{msgExports.map(ex=><ExportActionCard key={ex.id} item={ex} onUpdated={updated=>setExportsList(v=>v.map(x=>x.id===updated.id?updated:x))}/>)}{m.status==='FAILED'&&<div className="mt-2 text-sm text-rose-600">Câu trả lời bị gián đoạn. <button className="font-medium underline" onClick={()=>{const previous=messages.slice(0,i).reverse().find(x=>x.role==='USER');if(previous)void send(previous.content);}}>Thử lại câu hỏi</button></div>}{m.sources?.length>0&&<div className="mt-4 border-t border-slate-200 pt-3"><div className="mb-2 text-xs font-semibold text-slate-500">Nguồn tham khảo</div>{m.sources.map((s,n)=><details key={`${s.sourceType}-${s.sourceRef}-${n}`} className="mb-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><summary className="cursor-pointer font-medium text-blue-800">[{n+1}] {s.title}{s.heading?` · ${s.heading}`:''}</summary><p className="mt-2 whitespace-pre-wrap text-xs text-slate-600">{s.excerpt}</p><button className="mt-2 text-xs font-medium text-blue-700 underline" onClick={()=>void openCitation(m.id,n+1,s.sourceType)}>Mở nguồn gốc</button></details>)}</div>}{m.role==='ASSISTANT'&&m.content&&<button className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800" onClick={()=>void navigator.clipboard.writeText(m.content)}><Copy size={13}/> Sao chép</button>}</article>;})}{exportsList.filter(ex=>!messages.some(m=>m.id===ex.messageId)).map(ex=><ExportActionCard key={ex.id} item={ex} onUpdated={updated=>setExportsList(v=>v.map(x=>x.id===updated.id?updated:x))}/>)}</div>}<div ref={bottom}/></div>
      {error&&<div role="alert" className="mx-auto mb-2 w-[min(48rem,calc(100%-2rem))] rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      <div className="border-t border-slate-200 px-2 py-2 sm:px-8 sm:py-3"><div className="mx-auto max-w-3xl rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-blue-400"><textarea ref={inputRef} data-testid="ai-chat-input" aria-label="Nhập câu hỏi" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}} rows={2} maxLength={4000} placeholder="Nhập câu hỏi… (Enter để gửi, Shift + Enter xuống dòng)" className="max-h-40 min-h-14 w-full resize-none overflow-y-auto px-2 py-1 text-sm outline-none"/><div className="flex items-center justify-between px-1"><LookupSelect mode={mode} busy={busy} setMode={setMode} /><ChatOcr key={sessionKey + ":" + selected} disabled={busy} /><div className="flex items-center gap-3"><span className="hidden sm:inline text-xs text-slate-400">{draft.length}/4000</span>{busy?<button data-testid="ai-stop" onClick={()=>void stop()} className="flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white"><Square size={14}/> Dừng</button>:<button data-testid="ai-send" onClick={()=>void send()} disabled={!draft.trim()} className="flex items-center gap-1 rounded-lg bg-[#2d6f9f] px-3 py-2 text-sm text-white disabled:opacity-40"><Send size={15}/> Gửi</button>}</div></div></div><p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-500">{mode==='AUTO' ? 'Tự chọn công cụ hoặc tìm tài liệu.' : mode==='INTERNAL' ? 'Chỉ tìm trong tài liệu được phép sử dụng. Không gọi API tra MST.' : 'Không tra cứu mới. Trợ lý vẫn sử dụng lịch sử cuộc trò chuyện.'} Hãy kiểm tra nguồn trước khi sử dụng.</p></div>
    </section>
  </main>;
}
