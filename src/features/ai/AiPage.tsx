import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { Bot, ChevronLeft, Copy, MessageSquarePlus, Pencil, Search, Send, Square, Trash2 } from 'lucide-react';
import { aiApi, type Conversation, type Message } from './aiApi';
import { getCurrentSessionId } from '@/shared/api/httpClient';

export function AiPage() {
  const navigate=useNavigate();
  const sessionKey=getCurrentSessionId()??'session';
  const selectedKey=`accoffice.ai.selected.${sessionKey}`;
  const initialSelected=sessionStorage.getItem(selectedKey)??'';
  const draftKey=(id:string)=>`accoffice.ai.draft.${sessionKey}.${id||'new'}`;
  const [conversations,setConversations]=useState<Conversation[]>([]); const [selected,setSelected]=useState(initialSelected);
  const [messages,setMessages]=useState<Message[]>([]); const [draft,setDraft]=useState(()=>sessionStorage.getItem(draftKey(initialSelected))??''); const [query,setQuery]=useState('');
  const [rag,setRag]=useState(false); const [usage,setUsage]=useState<{chatUsed:number;chatReserved:number;chatLimit:number}|null>(null);
  const [busy,setBusy]=useState(false); const [collapsed,setCollapsed]=useState(false); const [error,setError]=useState('');
  const [activeRequest,setActiveRequest]=useState(''); const bottom=useRef<HTMLDivElement>(null); const abort=useRef<AbortController|null>(null);
  const inputRef=useRef<HTMLTextAreaElement>(null);
  const loadConversations=useCallback(async()=>{try{const r=await aiApi.conversations(query);setConversations(r.data??[]);}catch{setError('Không tải được lịch sử trò chuyện.');}},[query]);
  const loadMessages=useCallback(async(id:string)=>{if(!id){setMessages([]);return;}try{const r=await aiApi.messages(id);setMessages(r.data??[]);}catch{setError('Không tải được nội dung cuộc trò chuyện.');}},[]);
  useEffect(()=>{void loadConversations();},[loadConversations]);
  useEffect(()=>{void loadMessages(selected);},[selected,loadMessages]);
  useEffect(()=>{sessionStorage.setItem(selectedKey,selected);sessionStorage.setItem(draftKey(selected),draft);},[selected,draft]);
  useEffect(()=>{const el=inputRef.current;if(el){el.style.height='auto';el.style.height=`${Math.min(el.scrollHeight,160)}px`;}},[draft]);
  useEffect(()=>{void aiApi.usage().then(r=>setUsage(r.data)).catch(()=>{});},[]);
  useEffect(()=>{bottom.current?.scrollIntoView({behavior:'smooth',block:'end'});},[messages]);
  function chooseConversation(id:string){sessionStorage.setItem(draftKey(selected),draft);setSelected(id);setDraft(sessionStorage.getItem(draftKey(id))??'');}
  async function newConversation(){try{const r=await aiApi.create();setConversations(v=>[r.data,...v]);chooseConversation(r.data.id);setMessages([]);setError('');}catch{setError('Không tạo được cuộc trò chuyện mới.');}}
  async function send(question?:string){const content=(question??draft).trim();if(!content||busy)return;let id=selected;
    if(!id){try{const r=await aiApi.create();id=r.data.id;chooseConversation(id);setConversations(v=>[r.data,...v]);}catch{setError('Không tạo được cuộc trò chuyện mới.');return;}}
    const requestId=crypto.randomUUID();const controller=new AbortController();abort.current=controller;setActiveRequest(requestId);setBusy(true);setDraft('');setError('');
    const localUser:Message={id:crypto.randomUUID(),role:'USER',content,status:'COMPLETED',ragEnabled:rag,createdAt:new Date().toISOString(),sources:[]};
    const localBot:Message={id:crypto.randomUUID(),role:'ASSISTANT',content:'',status:'STREAMING',ragEnabled:rag,createdAt:new Date().toISOString(),sources:[]};
    setMessages(v=>[...v,localUser,localBot]);
    try{await aiApi.send({conversationId:id,requestId,content,useKnowledge:rag},{signal:controller.signal,delta:(text)=>setMessages(v=>v.map((m,i)=>i===v.length-1?{...m,content:m.content+text}:m)),done:()=>{},error:setError});
      await loadMessages(id);void loadConversations();void aiApi.usage().then(r=>setUsage(r.data));
    }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Không gửi được câu hỏi.');await loadMessages(id);}
    finally{setBusy(false);setActiveRequest('');abort.current=null;}
  }
  async function stop(){if(!activeRequest)return;try{await aiApi.stop(activeRequest);}catch{}abort.current?.abort();setBusy(false);setActiveRequest('');if(selected)void loadMessages(selected);}
  async function rename(c:Conversation){const title=window.prompt('Tên cuộc trò chuyện',c.title);if(title?.trim()){try{const r=await aiApi.rename(c.id,title.trim());setConversations(v=>v.map(x=>x.id===c.id?r.data:x));}catch{setError('Không đổi được tên cuộc trò chuyện.');}}}
  async function remove(c:Conversation){if(!window.confirm(`Xóa cuộc trò chuyện “${c.title}”?`))return;try{await aiApi.remove(c.id);setConversations(v=>v.filter(x=>x.id!==c.id));if(selected===c.id){setSelected('');setMessages([]);}}catch{setError('Không xóa được cuộc trò chuyện.');}}
  async function openCitation(messageId:string,citation:number,type:string){try{const r=await aiApi.openSource(messageId,citation);if(type==='ARTICLE')navigate(`/library?tool=guides&article=${encodeURIComponent(r.data.sourceRef)}`);else navigate('/tax?tool=bhxh');}catch(e){setError(e instanceof Error?e.message:'Nguồn đã thay đổi hoặc không còn quyền truy cập.');}}
  return <main className="mx-auto flex h-[calc(100dvh-5rem)] max-w-[1500px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    {!collapsed&&<aside className="flex w-72 shrink-0 flex-col border-r border-slate-200 bg-slate-50">
      <div className="flex items-center justify-between p-4"><div className="font-semibold text-slate-800">Cuộc trò chuyện</div><button className="rounded-lg p-2 hover:bg-slate-200" title="Thu gọn" onClick={()=>setCollapsed(true)}><ChevronLeft size={18}/></button></div>
      <button onClick={()=>void newConversation()} className="mx-3 mb-3 flex items-center justify-center gap-2 rounded-xl bg-[#2d6f9f] px-3 py-2.5 text-sm font-medium text-white hover:bg-[#245d86]"><MessageSquarePlus size={17}/> Trò chuyện mới</button>
      <label className="mx-3 mb-3 flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3"><Search size={16} className="text-slate-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm hội thoại" className="min-w-0 flex-1 py-2 text-sm outline-none"/></label>
      <div className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">{conversations.map(c=><div key={c.id} className={`group flex items-center rounded-lg ${selected===c.id?'bg-blue-100 text-blue-900':'hover:bg-slate-200'}`}><button onClick={()=>chooseConversation(c.id)} className="min-w-0 flex-1 truncate px-3 py-2.5 text-left text-sm">{c.title}</button><button aria-label="Đổi tên" onClick={()=>void rename(c)} className="hidden p-1.5 group-hover:block"><Pencil size={14}/></button><button aria-label="Xóa" onClick={()=>void remove(c)} className="mr-1 hidden p-1.5 text-rose-600 group-hover:block"><Trash2 size={14}/></button></div>)}</div>
      {usage&&<div className="border-t p-3 text-xs text-slate-500">Hạn mức hôm nay: {Math.max(0,usage.chatLimit-usage.chatUsed-usage.chatReserved)} / {usage.chatLimit} lượt</div>}
    </aside>}
    <section className="flex min-w-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-slate-200 px-5 py-4">{collapsed&&<button onClick={()=>setCollapsed(false)} className="rounded-lg p-2 hover:bg-slate-100"><Bot size={19}/></button>}<div><h1 className="font-semibold text-slate-900">Trợ lý AI</h1><p className="text-xs text-slate-500">Hỗ trợ nghiệp vụ kế toán • Không tự thay đổi dữ liệu</p></div></header>
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">{messages.length===0?<div className="mx-auto mt-20 max-w-xl text-center"><div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-blue-50 text-blue-700"><Bot size={28}/></div><h2 className="text-xl font-semibold text-slate-800">Bạn cần hỗ trợ việc gì?</h2><p className="mt-2 text-sm text-slate-500">Đặt câu hỏi bằng tiếng Việt. Bật tra cứu nội bộ để tìm trong các tài liệu đã được quản trị viên cho phép.</p><div className="mt-6 flex flex-wrap justify-center gap-2">{['Cách lập hóa đơn điều chỉnh?','Hồ sơ đăng ký BHXH gồm những gì?','Giải thích cách tính VAT ngược'].map(x=><button key={x} onClick={()=>setDraft(x)} className="rounded-full border px-3 py-2 text-sm text-slate-600 hover:border-blue-300 hover:bg-blue-50">{x}</button>)}</div></div>:<div className="mx-auto max-w-3xl space-y-7">{messages.map((m,i)=><article key={m.id} className={m.role==='USER'?'ml-auto max-w-[85%] rounded-2xl bg-slate-100 px-4 py-3':'max-w-full'}><div className="mb-1 text-xs font-medium text-slate-500">{m.role==='USER'?'Bạn':'Trợ lý AI'}</div>{m.role==='USER'?<p className="whitespace-pre-wrap text-sm leading-6 text-slate-800">{m.content}</p>:<div className="prose prose-sm max-w-none prose-slate"><ReactMarkdown>{m.content|| (busy&&i===messages.length-1?'Đang suy nghĩ…':'')}</ReactMarkdown></div>}{m.status==='FAILED'&&<div className="mt-2 text-sm text-rose-600">Câu trả lời bị gián đoạn. <button className="font-medium underline" onClick={()=>{const previous=messages.slice(0,i).reverse().find(x=>x.role==='USER');if(previous)void send(previous.content);}}>Thử lại câu hỏi</button></div>}{m.sources?.length>0&&<div className="mt-4 border-t border-slate-200 pt-3"><div className="mb-2 text-xs font-semibold text-slate-500">Nguồn tham khảo</div>{m.sources.map((s,n)=><details key={`${s.sourceType}-${s.sourceRef}-${n}`} className="mb-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"><summary className="cursor-pointer font-medium text-blue-800">[{n+1}] {s.title}{s.heading?` · ${s.heading}`:''}</summary><p className="mt-2 whitespace-pre-wrap text-xs text-slate-600">{s.excerpt}</p><button className="mt-2 text-xs font-medium text-blue-700 underline" onClick={()=>void openCitation(m.id,n+1,s.sourceType)}>Mở nguồn gốc</button></details>)}</div>}{m.role==='ASSISTANT'&&m.content&&<button className="mt-2 flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800" onClick={()=>void navigator.clipboard.writeText(m.content)}><Copy size={13}/> Sao chép</button>}</article>)}</div>}<div ref={bottom}/></div>
      {error&&<div role="alert" className="mx-auto mb-2 w-[min(48rem,calc(100%-2rem))] rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</div>}
      <div className="border-t border-slate-200 px-4 py-3 sm:px-8"><div className="mx-auto max-w-3xl rounded-2xl border border-slate-300 bg-white p-2 shadow-sm focus-within:border-blue-400"><textarea ref={inputRef} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();void send();}}} rows={2} maxLength={4000} placeholder="Nhập câu hỏi… (Enter để gửi, Shift + Enter xuống dòng)" className="max-h-40 min-h-14 w-full resize-none overflow-y-auto px-2 py-1 text-sm outline-none"/><div className="flex items-center justify-between px-1"><label className="flex cursor-pointer items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={rag} onChange={e=>setRag(e.target.checked)} className="accent-blue-700"/>Tra cứu tài liệu nội bộ</label><div className="flex items-center gap-3"><span className="text-xs text-slate-400">{draft.length}/4000</span>{busy?<button onClick={()=>void stop()} className="flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-2 text-sm text-white"><Square size={14}/> Dừng</button>:<button disabled={!draft.trim()} onClick={()=>void send()} className="flex items-center gap-1 rounded-lg bg-[#2d6f9f] px-3 py-2 text-sm text-white disabled:opacity-40"><Send size={15}/> Gửi</button>}</div></div></div><p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-400">Câu trả lời AI có thể chưa chính xác. Hãy kiểm tra nguồn và xác nhận trước khi áp dụng nghiệp vụ.</p></div>
    </section>
  </main>;
}
