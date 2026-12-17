import {useRef,useState,type ReactNode} from 'react';
import { renderWordPreview, wordPrintPage } from '@/engines/docx/print';
import { SaveToPersonalModal } from '@/features/personal-storage/SaveToPersonalModal';

export function save(file:Blob,name:string){
 const url=URL.createObjectURL(file);
 const link=document.createElement('a');
 link.href=url;link.download=name+'.docx';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function Preview({file,name,back,children}:{file:Blob;name:string;back:()=>void;children?:ReactNode}){
 const frame=useRef<HTMLIFrameElement>(null);
 const [status,setStatus]=useState('Đang dựng bản xem trước…');
 const [saveModalOpen,setSaveModalOpen]=useState(false);
 return <div className="space-y-3">
 <div className="flex flex-wrap gap-2">
 <button className="btn" onClick={back}>Quay lại sửa</button>
 {!status && <><button className="btn" onClick={()=>save(file,name)}>Tải Word</button>
 <button className="btn" onClick={()=>frame.current?.contentWindow?.print()}>In / Lưu PDF A4</button>
 <button className="btn bg-[#1E3A5F] text-white hover:bg-[#162C49]" onClick={()=>setSaveModalOpen(true)}>Lưu vào Tệp của tôi</button>{children}</>}
 </div>
 <SaveToPersonalModal
  open={saveModalOpen}
  onClose={()=>setSaveModalOpen(false)}
  blob={file}
  defaultFileName={(name || 'tai-lieu') + '.docx'}
  sourceModule="DOC"
  onLocalDownload={()=>save(file,name)}
 />
 {status && <p role="status">{status}</p>}
 <iframe title="Xem trước Word" className="h-[70vh] w-full rounded-lg border border-slate-200" sandbox="allow-same-origin allow-modals" ref={frame} srcDoc={wordPrintPage}
 onLoad={async e=>{
 const doc=e.currentTarget.contentDocument;
 if(!doc?.body || doc.body.dataset.started)return;
 doc.body.dataset.started='1';
 try{
 await renderWordPreview(doc, file);
 setStatus('');
 }catch{setStatus('Không xem được bố cục. Kiểm tra lại tệp Word.')}
 }}/>
 </div>
}
