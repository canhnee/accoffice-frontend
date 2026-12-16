import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { DESKS, WORKBENCH_TOOLS, type DeskItem } from './navigation';

export function DeskScaffold({ deskId }: { deskId: DeskItem['id'] }) {
  const desk = DESKS.find(d => d.id === deskId);
  const tools = WORKBENCH_TOOLS.filter(t => t.deskId === deskId);
  if (!desk) return null;
  const DeskIcon = desk.icon;

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <Link to="/" className="inline-flex items-center gap-1 font-medium text-[#1E3A5F] hover:underline">
          <ArrowLeft size={13} />Tổng quan
        </Link>
        <span>/</span>
        <span>{desk.label}</span>
      </div>

      <div className="panel flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-md border border-slate-200 bg-[#F4F5F7] text-[#1E3A5F]">
            <DeskIcon size={18} />
          </span>
          <div>
            <h1 className="title">{desk.label}</h1>
            <p className="mt-1 text-sm text-slate-500">{desk.description}</p>
          </div>
        </div>
        <span className="shrink-0 self-start rounded border border-slate-200 bg-[#F4F5F7] px-2.5 py-1 text-xs font-medium text-slate-600">
          {desk.statusLabel}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {tools.map(t => {
          const Icon = t.icon;
          return (
            <div key={t.id} className="panel p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded bg-[#EDF2F7] text-[#1E3A5F]">
                    <Icon size={15} />
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{t.name}</div>
                    <div className="text-xs text-slate-400">{t.code}</div>
                  </div>
                </div>
                <span className="rounded border border-slate-200 bg-[#F4F5F7] px-2 py-0.5 text-xs font-medium text-slate-500">
                  {t.statusLabel}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">{t.desc}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
