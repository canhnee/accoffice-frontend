import { BookOpenCheck } from 'lucide-react';

export function Brand() {
  return <span className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight">
    <span className="rounded-lg bg-blue-700 p-2 text-white"><BookOpenCheck size={21} aria-hidden /></span>
    AccOffice
  </span>;
}
