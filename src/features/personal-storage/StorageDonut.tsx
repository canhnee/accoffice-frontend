import { Check } from 'lucide-react';
import { sizeText } from '@/features/library/pages/library';

export interface StorageSegment {
  key: string;
  label: string;
  bytes: number;
  color: string;
  cleanable?: boolean;
  checked?: boolean;
  onToggle?: () => void;
}

export function StorageDonut({
  centerValue,
  centerSub,
  totalForPct,
  segments,
  subtitle,
}: {
  centerValue: string;
  centerSub?: string;
  totalForPct: number;
  segments: StorageSegment[];
  subtitle?: string;
}) {
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = Math.max(
    1,
    totalForPct > 0 ? totalForPct : segments.reduce((sum, s) => sum + s.bytes, 0),
  );

  let offset = 0;
  const arcs = segments
    .filter((s) => s.bytes > 0)
    .map((s) => {
      const frac = Math.min(1, s.bytes / safeTotal);
      const length = Math.max(frac * circumference, 2);
      const arc = { ...s, length, offset };
      offset += frac * circumference;
      return arc;
    });

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
      <div className="flex shrink-0 flex-col items-center">
        <div className="relative h-40 w-40">
          <svg viewBox="0 0 144 144" className="h-full w-full -rotate-90" aria-hidden>
            <circle
              cx="72"
              cy="72"
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="18"
            />
            {arcs.map((arc) => (
              <circle
                key={arc.key}
                cx="72"
                cy="72"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth="18"
                strokeDasharray={`${arc.length} ${circumference}`}
                strokeDashoffset={-arc.offset}
                strokeLinecap="butt"
              />
            ))}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-lg font-bold leading-tight text-[#1E3A5F]">{centerValue}</span>
            {centerSub && <span className="text-[11px] font-medium text-slate-500">{centerSub}</span>}
          </div>
        </div>
        {subtitle && <p className="mt-1.5 max-w-[200px] text-center text-[11px] text-slate-500">{subtitle}</p>}
      </div>

      <div className="w-full flex-1 space-y-1.5">
        {segments.map((s) => {
          const pct = safeTotal > 0 && s.bytes > 0 ? Math.max(1, Math.round((s.bytes / safeTotal) * 100)) : 0;
          const interactive = Boolean(s.cleanable && s.onToggle);
          return (
            <div
              key={s.key}
              onClick={interactive ? s.onToggle : undefined}
              className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                interactive
                  ? 'cursor-pointer border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                  : 'border-slate-100 bg-slate-50/70'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {interactive ? (
                  <span
                    className="flex h-4 w-4 items-center justify-center rounded-full border transition"
                    style={{
                      backgroundColor: s.checked ? s.color : 'transparent',
                      borderColor: s.color,
                    }}
                  >
                    {s.checked && <Check size={11} className="text-white" strokeWidth={3} />}
                  </span>
                ) : (
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: s.color }} />
                )}
                <span className="font-medium text-slate-700">{s.label}</span>
                {s.bytes > 0 && <span className="text-slate-400">{pct}%</span>}
              </div>
              <strong className="font-semibold text-slate-800">{sizeText(s.bytes)}</strong>
            </div>
          );
        })}
      </div>
    </div>
  );
}
