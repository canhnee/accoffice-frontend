import { Calculator, FileText, FolderOpen, Home, Receipt, Settings, ShieldCheck, UserRound } from 'lucide-react';
import type { Profile } from '@/shared/api/httpClient';

export const home = { path: '/', label: 'Tổng quan', icon: Home };
export const account = { path: '/account', label: 'Tài khoản', icon: UserRound };
const tools = [
  { path: '/tax', label: 'Thuế, MST và BHXH', icon: Calculator, description: 'Tính VAT xuôi và ngược', color: 'text-blue-700 bg-blue-50' },
  { path: '/documents', label: 'Phiếu và hợp đồng', icon: FileText, description: 'Biểu mẫu Word và in A4', color: 'text-violet-700 bg-violet-50' },
  { path: '/einvoice', label: 'Hóa đơn điện tử', icon: Receipt, description: 'Tiện ích MS-Invoice', color: 'text-amber-800 bg-amber-50' },
  { path: '/signing', label: 'Ký số và PDF', icon: ShieldCheck, description: 'Chữ ký và xử lý tệp PDF', color: 'text-teal-700 bg-teal-50' },
  { path: '/library', label: 'Kho tài liệu', icon: FolderOpen, description: 'Phần mềm, biểu mẫu và hướng dẫn', color: 'text-cyan-800 bg-cyan-50' },
  { path: '/admin', label: 'Quản trị', icon: Settings, description: 'Người dùng, nhật ký và cấu hình', color: 'text-slate-700 bg-slate-100' },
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
