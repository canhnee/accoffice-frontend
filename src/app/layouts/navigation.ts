import { Calculator, FileText, FolderOpen, Home, Receipt, Settings, ShieldCheck, UserRound } from 'lucide-react';
import type { Profile } from '@/shared/api/httpClient';

export const home = { path: '/', label: 'Tổng quan', icon: Home };
export const account = { path: '/account', label: 'Tài khoản', icon: UserRound };
const tools = [
  { path: '/tax', label: 'Thuế, MST và BHXH', tag: 'VAT & MST', icon: Calculator, description: 'Tính VAT xuôi/ngược, tra cứu MST & BHXH', color: 'text-[#216eb7] bg-[#216eb7]/10' },
  { path: '/documents', label: 'Phiếu và hợp đồng', tag: 'Biểu mẫu', icon: FileText, description: 'Soạn thảo biểu mẫu Word động và in A4', color: 'text-violet-700 bg-violet-50' },
  { path: '/einvoice', label: 'Hóa đơn điện tử', tag: 'MS-Invoice', icon: Receipt, description: 'Tra cứu TK01, tạo và tải hóa đơn', color: 'text-amber-700 bg-amber-50' },
  { path: '/signing', label: 'Ký số và PDF', tag: 'Chữ ký số', icon: ShieldCheck, description: 'Xử lý tệp PDF và ký số chứng từ', color: 'text-emerald-700 bg-emerald-50' },
  { path: '/library', label: 'Kho tài liệu', tag: 'Lưu trữ', icon: FolderOpen, description: 'Phần mềm, biểu mẫu và hướng dẫn nội bộ', color: 'text-cyan-700 bg-cyan-50' },
  { path: '/admin', label: 'Quản trị', tag: 'Hệ thống', icon: Settings, description: 'Người dùng, nhật ký và cấu hình chung', color: 'text-slate-700 bg-slate-100' },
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
