import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import { AppShell } from './layouts/AppShell';
import { AccountPage } from '@/features/auth/pages/AccountPage';
import { LoginPage } from '@/features/auth/pages/LoginPage';
import { DashboardPage } from '@/features/dashboard/pages/DashboardPage';
import { DocumentsPage } from '@/features/documents/pages/DocumentsPage';
import { EInvoicePage } from '@/features/einvoice/pages/EInvoicePage';
import { TaxToolsPage } from '@/features/tax/pages/TaxToolsPage';
import { SigningPdfPage } from '@/features/signing/pages/SigningPdfPage';
import { lazy, Suspense } from 'react';
import { AdminPage } from '@/features/admin/pages/AdminPage';
import { AiPage } from '@/features/ai/AiPage';

const LibraryPage = lazy(() => import('@/features/library/pages/LibraryPage').then(m => ({ default: m.LibraryPage })));

const pages: RouteObject[] = [
  { path: 'account', element: <AccountPage /> },
  { index: true, element: <DashboardPage /> },
  { path: 'documents', element: <DocumentsPage /> },
  { path: 'einvoice', element: <EInvoicePage /> },
  { path: 'tax', element: <TaxToolsPage /> },
  { path: 'signing', element: <SigningPdfPage /> },
  { path: 'library', element: <Suspense fallback={<p>Đang mở kho…</p>}><LibraryPage /></Suspense> },
  { path: 'ai', element: <AiPage /> },
  { path: 'admin', element: <AdminPage /> },
  { path: '*', element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/*', element: <AppShell pages={pages} /> },
]);
