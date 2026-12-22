import { labels, type Extraction } from './documentFields.ts';

export const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

const parties = {
  seller: ['sellerName', 'sellerTaxId'], buyer: ['buyerName', 'buyerTaxId'],
  partyA: ['partyA', 'partyATaxId'], partyB: ['partyB', 'partyBTaxId'],
};
type Party = keyof typeof parties;
export type Topic = { party?: Party; tax?: boolean };
export type Turn = { question: string; reply: string; topic: Topic };

const synonyms: Record<string, RegExp> = {
  invoiceNumber: /\b(so hd|hoa don so|so cua hoa don)\b/,
  invoiceSeries: /\b(ky hieu|series)\b/,
  invoiceDate: /\b(ngay lap|lap ngay|ngay xuat|xuat ngay)\b/,
  subtotal: /\b(truoc thue|tien hang|chua thue|chua vat)\b/,
  vatAmount: /\b(vat|tien thue|thue gtgt|thue gia tri gia tang)\b/,
  totalAmount: /\b(tong tien|tong cong|phai tra|thanh toan|sau thue|tong la)\b/,
  contractNumber: /\b(hop dong so|so hd)\b/,
  contractDate: /\b(ky ngay|ngay hop dong)\b/,
  value: /\b(gia tri|tri gia|bao nhieu tien)\b/,
  startDate: /\b(bat dau|tu ngay|co hieu luc)\b/,
  endDate: /\b(ket thuc|den ngay|het han|het hieu luc)\b/,
  idNumber: /\b(cccd|can cuoc|cmnd)\b/,
  permanentAddress: /\b(thuong tru|dia chi)\b/,
  dateOfBirth: /\b(sinh ngay|ngay sinh)\b/,
  companyName: /\b(ten cong ty|cong ty nao|doanh nghiep nao)\b/,
  representative: /\bdai dien\b/, phone: /\b(sdt|lien he)\b/,
};

export function askDocument(result: Extraction, question: string, previous: Topic = {}): Turn {
  const q = fold(question).replace(/\bma (so )?thue\b/g, 'mst');
  const names = labels[result.documentType];
  const reply = (text: string, topic = previous) => ({ question, reply: text, topic });
  const show = (key: string) => names[key] + ' · ' + (result.fields[key]?.trim() || 'Không đọc được');
  const tax = /\bmst\b/.test(q);
  const pair: Party[] = result.documentType === 'INVOICE' ? ['seller', 'buyer']
    : result.documentType === 'CONTRACT' ? ['partyA', 'partyB'] : [];
  const mentions: Record<Party, RegExp> = {
    seller: /\b(nguoi ban|ben ban|don vi ban|cong ty ban|ai ban|ban hang|nha cung cap|mst ban)\b/, buyer: /\b(nguoi mua|ben mua|don vi mua|cong ty mua|ai mua|mua hang|khach hang|mst mua)\b/,
    partyA: /\bben a\b/, partyB: /\bben b\b/,
  };
  const mentioned = pair.filter(p => mentions[p].test(q));
  const selected = mentioned.length ? mentioned : previous.party ? [previous.party] : [];
  if (tax && /\btra\b/.test(q) && result.documentType !== 'IDENTITY_CARD') {
    return reply('Kiểm tra mã và bấm Tra VietQR cho đúng doanh nghiệp bên dưới.', { party: selected[0], tax: true });
  }
  if (pair.length && (tax || mentioned.length || /\b(ben do|cua ho|cong ty do)\b/.test(q))) {
    if (!selected.length) return reply('Bạn muốn hỏi ' + pair.map(p => names[parties[p][0]]).join(' hay ') + '?', { tax });
    if (/\b(dia chi|dien thoai|email|dai dien)\b/.test(q)) return reply('Chứng từ này không có trường tương ứng trong kết quả đọc.');
    const explicitName = /\b(ten|ai|nao)\b/.test(q);
    const wantTax = tax || (!explicitName && previous.tax && (/\b(con|the|thi sao)\b/.test(q) || !previous.party));
    const lines = selected.flatMap(p => {
      const [name, code] = parties[p];
      return tax && /\bten\b/.test(q) ? [show(name), show(code)] : [show(wantTax ? code : name)];
    });
    return reply(lines.join('\n'), { party: selected.length === 1 ? selected[0] : undefined, tax: !!wantTax });
  }
  if (/\b(thue suat|phan tram)\b/.test(q)) return reply('Kết quả OCR không có thuế suất. Hãy kiểm tra trên bản gốc.');
  const keys = Object.keys(names).filter(key =>
    (' ' + q + ' ').includes(' ' + fold(names[key]) + ' ') || synonyms[key]?.test(q));
  if (keys.length) return reply(keys.map(show).join('\n'));
  return reply('Chưa xác định được trường cần đọc. Bạn có thể hỏi “' + Object.values(names)[0] + ' là gì?”.');
}
