export function Brand({ size = 'md', showWorkspace = true }: { size?: 'sm' | 'md' | 'lg' | 'xl'; showWorkspace?: boolean }) {
  const heightClass = size === 'xl' ? 'h-14 sm:h-16' : size === 'lg' ? 'h-10' : size === 'sm' ? 'h-6' : 'h-7';
  return (
    <span className="inline-flex items-center gap-2.5">
      <img
        src="/helix-logo.png"
        alt="Helix"
        className={`${heightClass} w-auto shrink-0 object-contain`}
      />
      {showWorkspace && (
        <>
          <span className="hidden min-[375px]:block h-5 w-px bg-slate-200" aria-hidden />
          <span className="hidden min-[375px]:flex flex-col leading-none text-left">
            <span className="text-sm font-semibold tracking-tight text-[#1E3A5F]">AccOffice</span>
            <span className="mt-0.5 text-xs font-normal text-slate-500">Kế toán nội bộ</span>
          </span>
        </>
      )}
    </span>
  );
}
