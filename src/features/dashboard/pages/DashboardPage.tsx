import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { ArrowUpRight, Clock3, Layers, Pin, Sparkles } from 'lucide-react';
import { getPaths, savePaths, toolsFor } from '@/app/layouts/navigation';
import type { Profile } from '@/shared/api/httpClient';

export function DashboardPage() {
  const user = useOutletContext<Profile>();
  const [pins, setPins] = useState(() => getPaths(user, 'pins'));
  const [error, setError] = useState(false);
  const recent = getPaths(user, 'recent');
  const tools = toolsFor(user);

  function toggle(path: string) {
    const next = pins.includes(path) ? pins.filter(p => p !== path) : [...pins, path];
    setPins(next);
    setError(!savePaths(user, 'pins', next));
  }

  return <div className="space-y-8">
    <section className="panel flex flex-col justify-between gap-6 p-6 sm:flex-row sm:items-center">
      <div>
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#216eb7]/20 bg-[#216eb7]/5 px-3 py-1 text-xs font-semibold text-[#164e85]">
          <Sparkles size={13} aria-hidden />
          <span className="capitalize">{new Date().toLocaleDateString('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' })}</span>
        </div>
        <h1 className="title break-words">Xin chào, {user.fullName}</h1>
        <p className="mt-1 text-sm text-slate-500">
          Chọn công cụ nghiệp vụ bên dưới hoặc nhấn <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-semibold text-slate-600">Ctrl K</kbd> để mở nhanh.
        </p>
      </div>
      <div className="grid grid-cols-3 gap-3 sm:shrink-0">
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3 text-center">
          <div className="text-lg font-bold text-slate-900">{tools.length}</div>
          <div className="text-[11px] font-medium text-slate-500">Phân hệ</div>
        </div>
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3 text-center">
          <div className="text-lg font-bold text-[#216eb7]">{pins.length}</div>
          <div className="text-[11px] font-medium text-slate-500">Đã ghim</div>
        </div>
        <div className="rounded-lg border border-slate-100 bg-slate-50/70 px-4 py-3 text-center">
          <div className="text-lg font-bold text-slate-900">{recent.length}</div>
          <div className="text-[11px] font-medium text-slate-500">Gần đây</div>
        </div>
      </div>
    </section>

    {error && <p className="error" role="alert">Trình duyệt không cho phép lưu ghim.</p>}

    {[true, false].map(pinned => {
      const group = tools.filter(tool => pins.includes(tool.path) === pinned);
      if (!group.length) return null;
      return <section key={String(pinned)}>
        <div className="mb-3.5 flex items-center gap-2">
          {pinned ? <Pin size={16} className="text-[#216eb7]" /> : <Layers size={16} className="text-slate-400" />}
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600">
            {pinned ? 'Đã ghim' : pins.length ? 'Công cụ khác' : 'Công cụ kế toán'}
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {group.map(({ path, label, tag, icon: Icon, description, color }) =>
            <div key={path} className="panel group relative transition-all hover:-translate-y-0.5 hover:border-[#216eb7]/40 hover:shadow-md">
              <Link to={path} className="block p-5">
                <div className="mb-4 flex items-center justify-between pr-8">
                  <span className={'inline-flex rounded-lg p-2.5 ' + color}><Icon size={20} /></span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{tag}</span>
                </div>
                <div className="flex items-center gap-1.5 font-semibold text-slate-900 group-hover:text-[#164e85]">
                  <span>{label}</span>
                  <ArrowUpRight size={15} className="opacity-0 transition-opacity group-hover:opacity-100" />
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-500">{description}</p>
              </Link>
              <button
                className="absolute top-3.5 right-3.5 rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 aria-pressed:text-[#216eb7]"
                aria-pressed={pinned}
                aria-label={(pinned ? 'Bỏ ghim ' : 'Ghim ') + label}
                onClick={() => toggle(path)}
              >
                <Pin size={16} fill={pinned ? 'currentColor' : 'none'} />
              </button>
            </div>)}
        </div>
      </section>;
    })}

    <section className="panel p-5">
      <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-600">
        <Clock3 size={16} className="text-slate-400" />Truy cập gần đây
      </h2>
      <div className="flex flex-wrap gap-2 text-sm text-slate-500">
        {recent.length === 0 && <span>Các công cụ vừa mở sẽ hiển thị tại đây để bạn quay lại nhanh.</span>}
        {recent.map(path => {
          const tool = tools.find(t => t.path === path);
          if (!tool) return null;
          const Icon = tool.icon;
          return <Link key={path} className="btn" to={path}><Icon size={15} />{tool.label}</Link>;
        })}
      </div>
    </section>
  </div>;
}
