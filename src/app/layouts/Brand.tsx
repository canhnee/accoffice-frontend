export function Brand({ size = 'md', showWorkspace = true }: { size?: 'sm' | 'md' | 'lg'; showWorkspace?: boolean }) {
  const heightClass = size === 'lg' ? 'h-11' : size === 'sm' ? 'h-7' : 'h-8';
  return (
    <span className="inline-flex items-center gap-2.5">
      <img
        src="/helix-logo.png"
        alt="Helix"
        className={`${heightClass} w-auto shrink-0 object-contain`}
      />
      {showWorkspace && (
        <>
          <span className="h-5 w-px bg-slate-200" aria-hidden />
          <span className="flex flex-col leading-none">
            <span className="text-sm font-bold tracking-tight text-slate-900">AccOffice</span>
            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Kế toán</span>
          </span>
        </>
      )}
    </span>
  );
}
