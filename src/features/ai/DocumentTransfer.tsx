import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { Extraction } from './documentFields';

type Pending = Extraction & { transferId: string };
type Transfer = { pending?: Pending; send: (result: Extraction) => void; discard: () => void };
const Context = createContext<Transfer | null>(null);

export function useDocumentTransfer() {
  const transfer = useContext(Context);
  if (!transfer) throw new Error('Thiếu phiên biểu mẫu');
  return transfer;
}

export function DocumentTransfer({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending>();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (pathname !== '/documents' || search) setPending(undefined);
  }, [pathname, search]);
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(undefined), 5 * 60_000);
    return () => window.clearTimeout(timer);
  }, [pending]);
  function send(result: Extraction) {
    setPending({ ...result, transferId: crypto.randomUUID() });
    navigate('/documents');
  }
  return <Context.Provider value={{ pending: pathname === '/documents' && !search ? pending : undefined, send, discard: () => setPending(undefined) }}>{children}</Context.Provider>;
}
