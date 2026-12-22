export const types = {
  INVOICE: 'Hóa đơn', CONTRACT: 'Hợp đồng',
  BUSINESS_LICENSE: 'Đăng ký doanh nghiệp', IDENTITY_CARD: 'Giấy tờ tùy thân',
};
export type Kind = keyof typeof types;
export type Extraction = { documentType: Kind; fields: Record<string, string> };
export const labels: Record<Kind, Record<string, string>> = {
  INVOICE: {
    invoiceNumber: 'Số hóa đơn', invoiceSeries: 'Ký hiệu', invoiceDate: 'Ngày hóa đơn',
    sellerName: 'Người bán', sellerTaxId: 'MST người bán', buyerName: 'Người mua',
    buyerTaxId: 'MST người mua', subtotal: 'Tiền trước thuế', vatAmount: 'Tiền VAT', totalAmount: 'Tổng thanh toán',
  },
  CONTRACT: {
    contractNumber: 'Số hợp đồng', contractDate: 'Ngày ký', partyA: 'Bên A', partyATaxId: 'MST bên A',
    partyB: 'Bên B', partyBTaxId: 'MST bên B', value: 'Giá trị hợp đồng', startDate: 'Ngày bắt đầu', endDate: 'Ngày kết thúc',
  },
  BUSINESS_LICENSE: {
    companyName: 'Tên doanh nghiệp', mst: 'MST', address: 'Địa chỉ', representative: 'Người đại diện',
    position: 'Chức vụ', phone: 'Điện thoại', email: 'Email',
  },
  IDENTITY_CARD: {
    idNumber: 'Số giấy tờ', dateOfBirth: 'Ngày sinh', issueDate: 'Ngày cấp', issuePlace: 'Nơi cấp',
    permanentAddress: 'Thường trú',
  },
};
