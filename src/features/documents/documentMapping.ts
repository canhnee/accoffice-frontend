import { labels, type Kind } from '../ai/documentFields.ts';
import { fold } from '../ai/documentQuestions.ts';

const aliases: Record<string, string[]> = {
  companyName: ['tên công ty', 'tên đơn vị', 'tên khách hàng', 'tên bên B', 'tên đối tác', 'tên giao dịch', 'tên DN', 'tên CTY', 'company'],
  mst: ['mã số thuế', 'tax code', 'mst doanh nghiệp', 'mst công ty'],
  representative: ['đại diện', 'giám đốc', 'họ tên', 'đại diện pháp luật'],
  position: ['position'], phone: ['sđt', 'tel', 'số điện thoại'], email: ['thư điện tử'],
  idNumber: ['cccd', 'cmnd', 'hộ chiếu', 'số cccd', 'số căn cước'], permanentAddress: ['địa chỉ thường trú'],
  invoiceDate: ['ngày lập hóa đơn'], invoiceSeries: ['ký hiệu hóa đơn'],
  sellerName: ['tên người bán', 'tên bên bán', 'đơn vị bán hàng'],
  buyerName: ['tên người mua', 'tên bên mua', 'đơn vị mua hàng'],
  sellerTaxId: ['mst bên bán', 'mã số thuế người bán', 'mã số thuế bên bán'],
  buyerTaxId: ['mst bên mua', 'mã số thuế người mua', 'mã số thuế bên mua'],
  subtotal: ['tiền hàng', 'cộng tiền hàng'], vatAmount: ['tiền thuế gtgt', 'tiền thuế vat'],
  totalAmount: ['tổng tiền thanh toán', 'tổng cộng thanh toán'],
  partyA: ['tên bên a'], partyB: ['tên bên b'], partyATaxId: ['mã số thuế bên a'], partyBTaxId: ['mã số thuế bên b'],
  contractDate: ['ngày ký hợp đồng'], startDate: ['ngày hiệu lực'], endDate: ['ngày hết hạn'],
};

export function suggestSource(kind: Kind, field: { key: string; label: string }) {
  const normalize = (v: string) => fold(v.replace(/([a-z])([A-Z])/g, '$1 $2'));
  const target = [normalize(field.key), normalize(field.label)];
  const matches = Object.entries(labels[kind]).filter(([key,label]) =>
    [key,label,...(aliases[key] ?? [])].some(v => target.includes(normalize(v))));
  return matches.length === 1 ? matches[0][0] : '';
}
