import {useRef,useState,type ReactNode} from 'react';
import {renderAsync} from 'docx-preview';

const page = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'">
<style>body{margin:0}a{pointer-events:none}
@page{size:A4;margin:0}
@media print{.docx-wrapper{display:block!important;padding:0!important;background:white!important}
section.docx{box-shadow:none!important;margin:0!important;break-after:page}section.docx:last-child{break-after:auto}}</style><body></body>`;

export function save(file:Blob,name:string){
 const url=URL.createObjectURL(file);
 const link=document.createElement('a');
 link.href=url;link.download=name+'.docx';link.click();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function Preview({file,name,back,children}:{file:Blob;name:string;back:()=>void;children?:ReactNode}){
 const frame=useRef<HTMLIFrameElement>(null);
 const [status,setStatus]=useState('Đang dựng bản xem trước…');
 return <div className="space-y-3">
 <div className="flex flex-wrap gap-2">
 <button className="btn" onClick={back}>Quay lại sửa</button>
 {!status && <><button className="btn" onClick={()=>save(file,name)}>Tải Word</button>
 <button className="btn" onClick={()=>frame.current?.contentWindow?.print()}>In / Lưu PDF A4</button>{children}</>}
 </div>
 {status && <p role="status">{status}</p>}
 <iframe title="Xem trước Word" className="h-[70vh] w-full rounded-lg border border-slate-200" sandbox="allow-same-origin allow-modals" ref={frame} srcDoc={page}
 onLoad={async e=>{
 const doc=e.currentTarget.contentDocument;
 if(!doc?.body || doc.body.dataset.started)return;
 doc.body.dataset.started='1';
 try{
 await renderAsync(file,doc.body,doc.head,{renderAltChunks:false,useBase64URL:true});
 if(!doc.querySelector('section.docx'))throw Error();
 doc.querySelectorAll('a').forEach(a=>a.removeAttribute('href'));
 await doc.fonts.ready;
 setStatus('');
 }catch{setStatus('Không xem được bố cục. Kiểm tra lại tệp Word.')}
 }}/>
 </div>
}
