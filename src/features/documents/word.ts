import Docxtemplater from 'docxtemplater';
import PizZip from 'pizzip';
import { applyTags, detectSlots, setCheckboxes, type Slot } from '@/engines/docx/docxEngine';

export type Field = Pick<Slot,'id'|'kind'|'key'|'label'> & {required:boolean};
export type Config = {name:string; category:string; provider:string; fields:Field[]};
export type Template = Config & {id:number};
export type Values = Record<string,string|boolean>;
export type Line = {service:string;quantity:number;price:number;fee:number};
export type Entity = {name:string;taxCode:string;address:string};
export const blank = {service:'',quantity:1,price:0,fee:0};
export const emptyEntity = {name:'',taxCode:'',address:''};
export const money = (n:number) => n.toLocaleString('vi-VN');
export const amount = (line:Line) => line.quantity*line.price+line.fee;

const digits = 'không một hai ba bốn năm sáu bảy tám chín'.split(' ');
export function words(n:number) {
  if (!Number.isSafeInteger(n) || n<0) throw Error('Tổng tiền vượt giới hạn tính chính xác.');
  if (!n) return 'Không đồng';
  const parts:string[]=[];
  for(let i=0;n;i++,n=Math.floor(n/1000)){
    const group=n%1000;
    if(!group) continue;
    const h=Math.floor(group/100), t=Math.floor(group/10)%10, u=group%10;
    const chunk=[];
    if(h || n>=1000) chunk.push(digits[h],'trăm');
    if(t>1) chunk.push(digits[t],'mươi');
    else if(t) chunk.push('mười');
    else if(u && chunk.length) chunk.push('lẻ');
    if(u) chunk.push(t>1 && u===1?'mốt':t && u===5?'lăm':digits[u]);
    const scale=['','nghìn','triệu','tỷ','nghìn tỷ','triệu tỷ'][i];
    if(scale) chunk.push(scale);
    parts.unshift(chunk.join(' '));
  }
  const s=parts.join(' ');
  return s[0].toUpperCase()+s.slice(1)+' đồng';
}

const dom={DOMParser,XMLSerializer};
const main='word/document.xml';
function read(data:ArrayBuffer){
  if(data.byteLength>10*1024*1024) throw Error('Dung lượng mẫu tối đa 10 MB.');
  const head=new Uint8Array(data,0,Math.min(4,data.byteLength));
  if(head.length===4 && head[0]===0xd0 && head[1]===0xcf && head[2]===0x11 && head[3]===0xe0){
    throw Error('Đây là tệp Word .doc định dạng cũ. Vui lòng lưu lại sang .docx trước khi tải lên.');
  }
  let zip:PizZip;
  try{
    zip=new PizZip(data);
  }catch{
    throw Error('Tệp không phải mẫu Word DOCX hợp lệ.');
  }
  const file=zip.file(main);
  if(!file || !zip.file('[Content_Types].xml')) throw Error('Tệp không phải mẫu Word DOCX.');
  const result=detectSlots(file.asText(),dom);
  if(result.doc.documentElement.localName!=='document') throw Error('Nội dung Word bị lỗi.');
  return {zip,...result};
}

export function suggest(data:ArrayBuffer){
  return read(data).slots.map(({id,kind,label,key,context,enabled})=>({
    id,kind,label:label||key,key,context,enabled,required:false
  }));
}

export function render(data:ArrayBuffer,config:Config,values:Values,entity:Entity,rows:Line[]){
  const {zip,slots,doc}=read(data);
  const fields=config.fields;
  const contract=config.category==='CONTRACT';
  if(!fields.length) throw Error('Chọn ít nhất một ô điền.');
  const keys=new Map<string,string>();
  for(const f of fields){
    if(!f.label.trim() || f.kind!==slots[f.id]?.kind || ['constructor','prototype','lines','service','quantity','price','fee','amount','ben_a','mst_a','dia_chi_a','tong','bang_chu'].includes(f.key))
      throw Error('Kiểm tra nhãn và mã ô '+(f.id+1)+'.');
    const type=f.kind==='checkbox'?'checkbox':'text';
    if(keys.has(f.key) && keys.get(f.key)!==type) throw Error('Ô chọn và ô chữ phải có mã khác nhau.');
    keys.set(f.key,type);
    if(f.required && !String(values[f.key]||'').trim()) throw Error('Cần điền '+f.label);
  }
  const tagged=applyTags(doc,slots,fields,dom);
  zip.file(main,setCheckboxes(tagged.xml,values,dom));
  const input:Record<string,unknown>={};
  for(const f of fields) input[f.key]=values[f.key]??'';
  if(contract){
    if(!entity.name.trim() || !rows.length || rows.some(r=>!r.service.trim() || r.quantity<1 ||
      [r.price,r.fee,r.quantity].some(x=>!Number.isSafeInteger(x)||x<0))) throw Error('Kiểm tra bên A, tên dịch vụ, số lượng và các khoản tiền nguyên đồng.');
    const total=rows.reduce((s,r)=>s+amount(r),0);
    Object.assign(input,{ben_a:entity.name,mst_a:entity.taxCode,dia_chi_a:entity.address,tong:money(total),bang_chu:words(total),
      lines:rows.map(r=>({...r,price:money(r.price),fee:money(r.fee),amount:money(amount(r))}))});
  }
  const template=new Docxtemplater(zip,{paragraphLoop:true,linebreaks:true,errorLogging:false,
    nullGetter(part){throw Error('Biến chưa cấu hình '+part.value);}
  });
  if(contract){
    const text=template.getFullText();
    for(const key of ['ben_a','#lines','service','quantity','price','fee','amount','/lines','tong','bang_chu']){
      if(!text.includes('{'+key+'}')) throw Error('Mẫu hợp đồng thiếu {'+key+'}. Xem tệp hợp đồng mẫu.');
    }
  }
  template.render(input);
  return template.getZip().generate({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
