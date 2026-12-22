import test from 'node:test';
import assert from 'node:assert/strict';
import { askDocument } from '../src/features/ai/documentQuestions.ts';
import { suggestSource } from '../src/features/documents/documentMapping.ts';
import { invoiceChecks } from '../src/features/ai/documentChecks.ts';

const invoice = { documentType:'INVOICE', fields:{ sellerName:'ABC', sellerTaxId:'001', buyerTaxId:'002', invoiceDate:'02/12' } };

test('ambiguous tax ID, clarification and switch sides', () => {
  const first = askDocument(invoice,'Mã số thuế?');
  assert.match(first.reply,/Người bán hay Người mua/);
  const second = askDocument(invoice,'bên bán',first.topic);
  assert.match(second.reply,/001/);
  assert.match(askDocument(invoice,'còn người mua?',second.topic).reply,/002/);
  assert.match(askDocument(invoice,'Bạn xem ngày xuất hóa đơn?').reply,/02\/12/);
  assert.match(askDocument(invoice,'Tên người mua?').reply,/Không đọc được/);
  assert.match(askDocument(invoice,'Thuế suất VAT?').reply,/không có thuế suất/);
});

test('contract, identity and license fields', () => {
  const contract = { documentType:'CONTRACT',fields:{ partyB:'ABC', partyBTaxId:'0001' }};
  const first = askDocument(contract,'Bên B là ai?');
  assert.match(askDocument(contract,'MST của họ?',first.topic).reply,/0001/);
  assert.match(askDocument({documentType:'IDENTITY_CARD',fields:{idNumber:'123'}},'số CCCD?').reply,/123/);
  assert.match(askDocument({documentType:'BUSINESS_LICENSE',fields:{mst:'001'}},'ma so thue?').reply,/001/);
});

test('map only unambiguous targets', () => {
  const source = (label,key='x',kind='INVOICE') => suggestSource(kind,{label,key});
  assert.equal(source('MST'),'');
  assert.equal(source('MST người bán','buyerTaxId'),'');
  assert.equal(source('Mã số thuế bên mua'),'buyerTaxId');
  assert.equal(source('Tên công ty','companyName','BUSINESS_LICENSE'),'companyName');
  assert.equal(source('Ngày hiệu lực','x','CONTRACT'),'startDate');
  assert.equal(source('Số CCCD','x','IDENTITY_CARD'),'idNumber');
});

test('negative half-dong rounding and invalid group', () => {
  assert.match(invoiceChecks({subtotal:'-15',vatAmount:'-2',totalAmount:'-17'},10)[1],/khớp/);
  assert.match(invoiceChecks({subtotal:'1234.567'},8)[0],/không hợp lệ/);
});
