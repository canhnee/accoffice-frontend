import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { FileImage, FileText, Layers, Minimize2, Printer, UploadCloud } from 'lucide-react';
import type { SignTab } from './PdfWorkspace';

export type WheelToolId = Exclude<SignTab, 'sign'>;

type WheelItem = {
  id: WheelToolId;
  label: string;
  short: string;
  accent: string;
  icon: typeof Layers;
};

export const WHEEL_ITEMS: WheelItem[] = [
  { id: 'merge', label: 'Ghép PDF', short: 'GHÉP', accent: '#1E3A5F', icon: Layers },
  { id: 'to-png', label: 'PDF → PNG', short: 'PNG', accent: '#0369A1', icon: FileImage },
  { id: 'from-img', label: 'Ảnh → PDF', short: 'ẢNH', accent: '#047857', icon: FileText },
  { id: 'compress', label: 'Nén PDF', short: 'NÉN', accent: '#B45309', icon: Minimize2 },
  { id: 'word-pdf', label: 'Word → PDF', short: 'WORD', accent: '#4338CA', icon: Printer },
];

const CX = 190;
const CY = 190;
const R_INNER = 78;
const R_OUTER = 166;
const R_ICON = 123;
const R_LED = 152;
const GAP_DEG = 2.6;

function polar(cx: number, cy: number, r: number, deg: number) {
  const rad = (deg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function sectorPath(startDeg: number, endDeg: number, rIn: number, rOut: number) {
  const p1 = polar(CX, CY, rOut, startDeg);
  const p2 = polar(CX, CY, rOut, endDeg);
  const p3 = polar(CX, CY, rIn, endDeg);
  const p4 = polar(CX, CY, rIn, startDeg);
  const large = endDeg - startDeg > 180 ? 1 : 0;
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${large} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function RadialPdfWheel({
  activeTab,
  dragOver,
  onSelect,
  onDropFiles,
  onDragState,
}: {
  activeTab: SignTab;
  dragOver: boolean;
  onSelect: (id: WheelToolId) => void;
  onDropFiles: (files: FileList) => void;
  onDragState: (over: boolean) => void;
}) {
  const [hovered, setHovered] = useState<WheelToolId | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<SVGGElement>(null);

  const focusedId = hovered ?? (activeTab === 'sign' ? 'merge' : activeTab);
  const focusedIdx = Math.max(0, WHEEL_ITEMS.findIndex(item => item.id === focusedId));
  const focusedItem = WHEEL_ITEMS[focusedIdx];
  const step = 360 / WHEEL_ITEMS.length;
  const targetAngle = focusedIdx * step;

  // GSAP stagger entrance on mount
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = gsap.context(() => {
      gsap.from('.radial-wedge', {
        scale: 0.9,
        autoAlpha: 0,
        duration: 0.45,
        stagger: 0.055,
        ease: 'back.out(1.4)',
        transformOrigin: `${CX}px ${CY}px`,
      });
    }, rootRef);
    return () => ctx.revert();
  }, []);

  // GSAP smooth dial rotation toward hovered/active sector
  useEffect(() => {
    if (!pointerRef.current) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(pointerRef.current, { rotation: targetAngle, svgOrigin: `${CX} ${CY - 8}` });
      return;
    }
    gsap.to(pointerRef.current, {
      rotation: `${targetAngle}_short`,
      duration: 0.42,
      ease: 'back.out(1.35)',
      svgOrigin: `${CX} ${CY - 8}`,
    });
  }, [targetAngle]);

  return (
    <div
      ref={rootRef}
      className="relative mx-auto flex w-full max-w-[380px] select-none items-center justify-center"
      onDragOver={e => {
        e.preventDefault();
        onDragState(true);
      }}
      onDragLeave={() => onDragState(false)}
      onDrop={e => {
        e.preventDefault();
        onDragState(false);
        if (e.dataTransfer.files?.length) {
          onDropFiles(e.dataTransfer.files);
        }
      }}
    >
      <svg
        viewBox="0 0 380 380"
        className="h-auto w-full overflow-visible"
        role="group"
        aria-label="Menu vòng tròn 5 công cụ PDF"
      >
        <defs>
          {/* Recessed chassis well behind the wheel */}
          <linearGradient id="sk-well-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#c8d1de" />
            <stop offset="55%" stopColor="#dde3ec" />
            <stop offset="100%" stopColor="#f1f5f9" />
          </linearGradient>

          {/* Raised tactile keycap gradient */}
          <linearGradient id="sk-key-raised" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="52%" stopColor="#f1f5f9" />
            <stop offset="100%" stopColor="#d8e0ec" />
          </linearGradient>

          {/* Hover tactile keycap gradient */}
          <linearGradient id="sk-key-hover" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="60%" stopColor="#f8fafc" />
            <stop offset="100%" stopColor="#e2e8f0" />
          </linearGradient>

          {/* Pressed / active keycap gradient */}
          <linearGradient id="sk-key-pressed" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#d3dce8" />
            <stop offset="55%" stopColor="#eaeff6" />
            <stop offset="100%" stopColor="#f8fafc" />
          </linearGradient>

          {/* Center hub brushed cap */}
          <linearGradient id="sk-hub-grad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="50%" stopColor="#eef2f7" />
            <stop offset="100%" stopColor="#d6dee9" />
          </linearGradient>

          {/* Neutral elevation shadow for raised keys */}
          <filter id="sk-drop" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="5" stdDeviation="4" floodColor="#1f2937" floodOpacity="0.16" />
            <feDropShadow dx="0" dy="1" stdDeviation="1" floodColor="#1f2937" floodOpacity="0.10" />
          </filter>

          {/* Recessed inner shadow for pressed key */}
          <filter id="sk-drop-pressed" x="-15%" y="-15%" width="130%" height="130%">
            <feDropShadow dx="0" dy="1" stdDeviation="1.5" floodColor="#1f2937" floodOpacity="0.12" />
          </filter>
        </defs>

        {/* Recessed circular bezel */}
        <circle
          cx={CX}
          cy={CY}
          r={R_OUTER + 13}
          fill="url(#sk-well-grad)"
          stroke={dragOver ? '#1E3A5F' : 'rgba(79, 93, 122, 0.28)'}
          strokeWidth={dragOver ? 2.5 : 1.25}
        />
        <circle
          cx={CX}
          cy={CY}
          r={R_OUTER + 9}
          fill="none"
          stroke="rgba(255, 255, 255, 0.65)"
          strokeWidth={1}
        />

        {/* 5 Tactile Radial Wedges */}
        {WHEEL_ITEMS.map((item, idx) => {
          const midDeg = -90 + idx * step;
          const startDeg = midDeg - step / 2 + GAP_DEG;
          const endDeg = midDeg + step / 2 - GAP_DEG;
          const isActive = activeTab === item.id;
          const isHover = hovered === item.id;
          const lift = isHover && !isActive ? polar(0, 0, 3, midDeg) : { x: 0, y: 0 };
          const press = isActive ? { x: 0, y: 1.5 } : { x: 0, y: 0 };
          const iconPos = polar(CX, CY, R_ICON, midDeg);
          const ledPos = polar(CX, CY, R_LED, midDeg);
          const Icon = item.icon;

          return (
            <g
              key={item.id}
              role="button"
              tabIndex={0}
              aria-label={item.label}
              aria-pressed={isActive}
              onClick={() => onSelect(item.id)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(item.id);
                }
              }}
              onMouseEnter={() => setHovered(item.id)}
              onMouseLeave={() => setHovered(null)}
              style={{
                transform: `translate(${(lift.x + press.x).toFixed(1)}px, ${(lift.y + press.y).toFixed(1)}px)`,
                transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                cursor: 'pointer',
              }}
              className="radial-wedge focus:outline-none"
            >
              <path
                d={sectorPath(startDeg, endDeg, R_INNER, R_OUTER)}
                fill={
                  isActive
                    ? 'url(#sk-key-pressed)'
                    : isHover
                      ? 'url(#sk-key-hover)'
                      : 'url(#sk-key-raised)'
                }
                stroke={isActive ? item.accent : isHover ? '#64748b' : 'rgba(79, 93, 122, 0.34)'}
                strokeWidth={isActive ? 2 : 1.15}
                filter={isActive ? 'url(#sk-drop-pressed)' : 'url(#sk-drop)'}
              />

              {/* Tactile LED indicator dot */}
              <circle
                cx={ledPos.x}
                cy={ledPos.y}
                r={isActive ? 3.8 : 2.8}
                fill={isActive ? item.accent : isHover ? '#94a3b8' : '#cbd5e1'}
                stroke={isActive ? '#ffffff' : 'rgba(79,93,122,0.25)'}
                strokeWidth={1}
              />

              {/* Embossed Icon + Label */}
              <foreignObject
                x={iconPos.x - 38}
                y={iconPos.y - 24}
                width={76}
                height={48}
                className="pointer-events-none"
              >
                <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-center">
                  <Icon
                    size={19}
                    style={{
                      color: isActive || isHover ? item.accent : '#334155',
                      filter: 'drop-shadow(0 1px 0 rgba(255,255,255,0.85))',
                    }}
                  />
                  <span
                    className="sk-label font-mono text-[10px] font-bold tracking-wider"
                    style={{ color: isActive ? item.accent : '#334155' }}
                  >
                    {item.short}
                  </span>
                </div>
              </foreignObject>
            </g>
          );
        })}

        {/* Center Tactile Dial Hub */}
        <circle
          cx={CX}
          cy={CY}
          r={R_INNER - 7}
          fill={dragOver ? '#e0f2fe' : 'url(#sk-hub-grad)'}
          stroke={dragOver ? '#1E3A5F' : 'rgba(79, 93, 122, 0.38)'}
          strokeWidth={dragOver ? 2.5 : 1.5}
          filter="url(#sk-drop)"
        />
        <circle
          cx={CX}
          cy={CY}
          r={R_INNER - 11}
          fill="none"
          stroke="rgba(255, 255, 255, 0.85)"
          strokeWidth={1}
        />

        {/* Articulated Mechanical Dial Pointer (GSAP driven) */}
        <g ref={pointerRef} transform={`translate(${CX}, ${CY - 8})`} className="pointer-events-none">
          <rect x="-8" y="10" width="16" height="8" rx="2" fill="#cbd5e1" stroke={focusedItem.accent} strokeWidth="1.2" />
          <path
            d="M -10 10 L -11 -3 C -11 -6 -7 -8 -4 -8 L 4 -8 C 7 -8 11 -6 11 -3 L 10 10 Z"
            fill="#f8fafc"
            stroke="#475569"
            strokeWidth="1.2"
          />
          <path
            d="M -11 2 L -17 -4 L -15 -7 L -9 -2"
            fill="#e2e8f0"
            stroke={focusedItem.accent}
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect x="-2.5" y="-26" width="5" height="19" rx="2.3" fill={focusedItem.accent} />
          <circle cx="0" cy="-14" r="1.2" fill="#ffffff" />
          <circle cx="0" cy="-20" r="1.1" fill="#ffffff" />
          <rect x="4" y="-14" width="3.6" height="9" rx="1.8" fill="#94a3b8" />
          <rect x="8.3" y="-11" width="3.2" height="7" rx="1.6" fill="#cbd5e1" />
          <rect x="-8.3" y="-12" width="3.2" height="7.5" rx="1.6" fill="#94a3b8" />
        </g>

        {/* Hub status + drop prompt */}
        <foreignObject x={CX - 54} y={CY + 14} width={108} height={46} className="pointer-events-none">
          <div className="flex flex-col items-center justify-center text-center">
            {dragOver ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#1E3A5F]">
                <UploadCloud size={12} /> Thả tệp
              </span>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="relative flex h-2 w-2">
                    <span
                      className="radial-pulse absolute inline-flex h-full w-full rounded-full"
                      style={{ backgroundColor: focusedItem.accent }}
                    />
                    <span
                      className="relative inline-flex h-2 w-2 rounded-full"
                      style={{ backgroundColor: focusedItem.accent }}
                    />
                  </span>
                  <span className="sk-label text-[11px] font-bold text-slate-900">{focusedItem.label}</span>
                </div>
                <span className="mt-0.5 text-[9px] font-medium text-slate-500">Thả tệp vào tâm</span>
              </>
            )}
          </div>
        </foreignObject>
      </svg>
    </div>
  );
}
