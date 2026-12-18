import {
  Building2,
  Bot,
  BookOpen,
  Calculator,
  Download,
  FileCheck2,
  FileEdit,
  FileSearch,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  HardDrive,
  Hash,
  Home,
  Landmark,
  Link2,
  PenTool,
  Percent,
  Receipt,
  Scale,
  Scissors,
  Settings,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import type { Profile } from '@/shared/api/httpClient';

export const home = { path: '/', label: 'Tổng quan', icon: Home };
export const account = { path: '/account', label: 'Tài khoản', icon: UserRound };

export type DeskItem = {
  id: 'tax' | 'documents' | 'einvoice' | 'signing' | 'library' | 'ai';
  code: string;
  path: string;
  label: string;
  shortName: string;
  icon: LucideIcon;
  status: 'partial' | 'placeholder';
  statusLabel: string;
  wave: string;
  description: string;
};

export type WorkbenchTool = {
  adminOnly?: boolean;
  path?: string;
  id: string;
  deskId: DeskItem['id'];
  code: string;
  name: string;
  desc: string;
  status: 'live' | 'planned';
  statusLabel: string;
  icon: LucideIcon;
  group: 'tax-inv' | 'doc-sign' | 'lib';
  keywords: string;
};

export const DESKS: DeskItem[] = [
  { id: 'ai', code: 'AI', path: '/ai', label: 'Trợ lý AI', shortName: 'Trợ lý AI', icon: Bot, status: 'partial', statusLabel: 'AI Core', wave: 'Mở rộng', description: 'Hỏi đáp kế toán và tra cứu kiến thức nội bộ có nguồn.' },
  { id: 'tax', code: 'TAX', path: '/tax', label: 'Thuế, MST & BHXH', shortName: 'Thuế & MST', icon: Calculator, status: 'partial', statusLabel: '6 công cụ', wave: 'Đợt 2', description: 'Tính VAT xuôi/ngược, đơn giá, TNDN, tra cứu MST, BHXH 2 cấp và nhập CSV.' },
  { id: 'documents', code: 'DOC', path: '/documents', label: 'Phiếu & Hợp đồng', shortName: 'Biểu mẫu', icon: FileText, status: 'partial', statusLabel: 'Phiếu và hợp đồng', wave: 'Đợt 4', description: 'Mẫu Word, nhận diện trường điền tự động, hợp đồng bảng giá, xuất và in.' },
  { id: 'einvoice', code: 'INV', path: '/einvoice', label: 'Hóa đơn điện tử', shortName: 'Hóa đơn', icon: Receipt, status: 'partial', statusLabel: 'Album mẫu & báo giá', wave: 'Đợt 6', description: 'Album mẫu hóa đơn & báo giá theo nhà cung cấp; TK01-MS và tải hàng loạt chờ MS-Invoice.' },
  { id: 'signing', code: 'SIGN', path: '/signing', label: 'Ký số & PDF', shortName: 'Ký số & PDF', icon: PenTool, status: 'partial', statusLabel: '5 công cụ PDF', wave: 'Đợt 5', description: 'Bộ 5 công cụ xử lý PDF tại trình duyệt và liên kết ký số từ xa.' },
  { id: 'library', code: 'LIB', path: '/library', label: 'Kho tài liệu', shortName: 'Kho tài liệu', icon: FolderOpen, status: 'partial', statusLabel: 'Kho và hướng dẫn', wave: 'Đợt 3', description: 'Kho MinIO đa định dạng (>100MB), biểu mẫu ngân hàng và tài liệu nội bộ.' },
];

export const unitPricePath = '/tax?tool=unit';

export const WORKBENCH_TOOLS: WorkbenchTool[] = [
  { id: 'tax-vat', deskId: 'tax', code: 'TAX-001', name: 'Tính VAT xuôi / ngược', desc: 'Cộng hoặc tách VAT chuẩn hóa đơn (0%, 5%, 8%, 10%), cảnh báo lệch 1 đồng.', status: 'live', statusLabel: 'Sẵn sàng', icon: Percent, group: 'tax-inv', keywords: 'vat thue xuoi nguoc hoa don 8% 10%' },
  { id: 'tax-unit', path: unitPricePath, deskId: 'tax', code: 'TAX-002', name: 'Tính đơn giá & làm tròn', desc: 'Tính ngược đơn giá trước thuế và kiểm soát làm tròn theo dòng hàng.', status: 'live', statusLabel: 'Sẵn sàng', icon: Hash, group: 'tax-inv', keywords: 'don gia lam tron' },
  { id: 'tax-cit', path: '/tax?tool=cit', deskId: 'tax', code: 'TAX-003', name: 'VAT chênh & TNDN', desc: 'So sánh giá thu với giá niêm yết và ước tính thuế trên phần chênh.', status: 'live', statusLabel: 'Tính thử', icon: Scale, group: 'tax-inv', keywords: 'tndn vat chenh' },
  { id: 'tax-mst', path: '/tax?tool=mst', deskId: 'tax', code: 'TAX-004', name: 'Tra cứu MST', desc: 'Tra doanh nghiệp qua VietQR hoặc mở cổng tra cứu cá nhân.', status: 'live', statusLabel: 'DN trực tuyến', icon: Building2, group: 'tax-inv', keywords: 'mst ma so thue doanh nghiep' },
  { id: 'tax-bhxh', path: '/tax?tool=bhxh', deskId: 'tax', code: 'TAX-005', name: 'Tra cơ quan BHXH', desc: 'Tìm mã và tên cơ quan theo tỉnh, xã hoặc phường.', status: 'live', statusLabel: 'Sẵn sàng', icon: ShieldCheck, group: 'tax-inv', keywords: 'bhxh bao hiem xa hoi' },
  { id: 'tax-csv', path: '/tax?tool=csv', adminOnly: true, deskId: 'tax', code: 'TAX-006', name: 'Nhập danh mục BHXH', desc: 'Xem trước và cập nhật danh mục từ CSV hoặc TSV.', status: 'live', statusLabel: 'Admin', icon: FileSpreadsheet, group: 'tax-inv', keywords: 'csv import bang ke' },
  { id: 'doc-word', deskId: 'documents', code: 'DOC-001', name: 'Điền mẫu Word tự động', desc: 'Chọn phiếu hoặc hợp đồng theo nhà cung cấp, điền thông tin và xuất Word/PDF.', status: 'live', statusLabel: 'Sẵn sàng', icon: FileEdit, group: 'doc-sign', keywords: 'word docx mau bieu phieu' },
  { id: 'doc-import', path: '/documents?tool=import', adminOnly: true, deskId: 'documents', code: 'DOC-002', name: 'Nhập mẫu Word', desc: 'Kiểm tra ô điền và thử kết xuất trước khi công bố.', status: 'live', statusLabel: 'Admin', icon: FolderOpen, group: 'doc-sign', keywords: 'upload word docx' },
  { id: 'doc-contract', path: '/documents?category=CONTRACT', deskId: 'documents', code: 'DOC-005', name: 'Lập hợp đồng & bảng giá', desc: 'Sinh hợp đồng chuẩn từ bảng giá dịch vụ, xuất DOCX và in.', status: 'live', statusLabel: 'Sẵn sàng', icon: FileSignature, group: 'doc-sign', keywords: 'hop dong bang gia' },
  { id: 'inv-tk01', deskId: 'einvoice', code: 'INV-001', name: 'Tra cứu TK01-MS', desc: 'Kiểm tra trạng thái tờ khai đăng ký hóa đơn điện tử TK01-MS.', status: 'planned', statusLabel: 'Đợt 6', icon: FileSearch, group: 'tax-inv', keywords: 'tk01 ms hoa don' },
  { id: 'inv-batch', deskId: 'einvoice', code: 'INV-003', name: 'Tải hàng loạt PDF / XML', desc: 'Tải và đóng gói hóa đơn điện tử PDF/XML theo kỳ.', status: 'planned', statusLabel: 'Đợt 6', icon: Download, group: 'tax-inv', keywords: 'pdf xml hoa don' },
  { id: 'inv-quote', deskId: 'einvoice', code: 'INV-004', name: 'Mẫu hóa đơn & báo giá', desc: 'Thư viện mẫu hóa đơn và biểu mẫu báo giá chuẩn hóa.', status: 'live', statusLabel: 'Sẵn sàng', icon: FileCheck2, group: 'tax-inv', keywords: 'bao gia mau hoa don' },
  { id: 'sign-remote', path: '/signing?tool=sign', deskId: 'signing', code: 'SIGN-001', name: 'Ký số từ xa (Link TTL)', desc: 'Tạo liên kết ký số có thời hạn cho khách hàng hoặc lãnh đạo.', status: 'planned', statusLabel: 'Chờ nhà cung cấp', icon: Link2, group: 'doc-sign', keywords: 'ky so tu xa ttl link' },
  { id: 'sign-pdf', deskId: 'signing', code: 'SIGN-003', name: 'Bộ 5 công cụ PDF', desc: 'Gộp PDF, PDF→PNG, Ảnh→PDF, Nén và Word→PDF tại trình duyệt.', status: 'live', statusLabel: 'Sẵn sàng', icon: Scissors, group: 'doc-sign', keywords: 'pdf merge nen cat png word' },
  { id: 'lib-minio', deskId: 'library', code: 'LIB-001', name: 'Kho phần mềm và tài liệu', desc: 'Tìm, xem và tải bộ cài, driver hoặc tài liệu.', status: 'live', statusLabel: 'Sẵn sàng', icon: HardDrive, group: 'lib', keywords: 'minio tep thu muc zip' },
  { id: 'lib-upload', path: '/library?tool=upload', adminOnly: true, deskId: 'library', code: 'LIB-002', name: 'Tải tệp lên', desc: 'Đưa tệp hoặc thư mục vào kho và phân quyền.', status: 'live', statusLabel: 'Admin', icon: FolderOpen, group: 'lib', keywords: 'upload tai len' },
  { id: 'lib-bank', path: '/library?tool=bank', deskId: 'library', code: 'LIB-003', name: 'Biểu mẫu ngân hàng', desc: 'Tìm hồ sơ đăng ký nộp thuế điện tử theo ngân hàng.', status: 'live', statusLabel: 'Theo kho', icon: Landmark, group: 'lib', keywords: 'ngan hang bieu mau' },
  { id: 'lib-private', path: '/library?tool=internal', adminOnly: true, deskId: 'library', code: 'LIB-004', name: 'Tài liệu nội bộ', desc: 'Quản lý tệp chỉ dành cho Admin.', status: 'live', statusLabel: 'Admin', icon: ShieldCheck, group: 'lib', keywords: 'noi bo' },
  { id: 'lib-kb', path: '/library?tool=guides', deskId: 'library', code: 'LIB-005', name: 'Hướng dẫn', desc: 'Tìm và đọc hướng dẫn kỹ thuật.', status: 'live', statusLabel: 'Sẵn sàng', icon: BookOpen, group: 'lib', keywords: 'huong dan markdown bai viet' },
  { id: 'lib-personal', path: '/library?tool=personal', deskId: 'library', code: 'LIB-006', name: 'Tệp của tôi', desc: 'Kho tài liệu riêng, bản nháp, tệp tạm và thùng rác cá nhân.', status: 'live', statusLabel: 'Cá nhân', icon: FolderOpen, group: 'lib', keywords: 'tep cua toi ca nhan ban nhap thung rac quota' },
];

const tools = [
  ...DESKS.map(d => ({ path: d.path, label: d.label, shortName: d.shortName, icon: d.icon, description: d.description, color: 'text-[#1E3A5F] bg-[#EDF2F7]' })),
  { path: '/admin', label: 'Quản trị', shortName: 'Quản trị', icon: Settings, description: 'Người dùng, nhật ký và cấu hình chung', color: 'text-slate-700 bg-slate-100' },
];

export function toolsFor(user: Profile) {
  return tools.filter(tool => tool.path !== '/admin' || user.role === 'ADMIN');
}

export function getPaths(user: Profile, kind: 'pins' | 'recent'): string[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem('accoffice.' + user.id + '.' + kind) || '[]');
    return Array.isArray(data) ? data.filter(path => toolsFor(user).some(tool => tool.path === path)) : [];
  } catch { return []; }
}

export function savePaths(user: Profile, kind: 'pins' | 'recent', paths: string[]) {
  try {
    localStorage.setItem('accoffice.' + user.id + '.' + kind, JSON.stringify(paths));
    return true;
  } catch { return false; }
}

export function getPinnedToolIds(user: Profile): string[] {
  try {
    const raw = localStorage.getItem('accoffice.' + user.id + '.toolPins');
    if (raw === null) return ['tax-vat', 'tax-mst', 'doc-word', 'sign-pdf'];
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(id => WORKBENCH_TOOLS.some(t => t.id === id)) : [];
  } catch { return ['tax-vat']; }
}

export function savePinnedToolIds(user: Profile, ids: string[]) {
  try {
    localStorage.setItem('accoffice.' + user.id + '.toolPins', JSON.stringify(ids));
    return true;
  } catch { return false; }
}

export function workbenchFor(user: Profile) {
  return WORKBENCH_TOOLS.filter(tool => !tool.adminOnly || user.role === 'ADMIN');
}
