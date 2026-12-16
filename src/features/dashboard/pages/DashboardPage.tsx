import { useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Clock3, Pin } from 'lucide-react';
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
    <div>
      <p className="mb-2 text-sm capitalize text-slate-600">{new Date().toLocaleDateString('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' })}</p>
      <h1 className="title break-words">Xin chào, {user.fullName}</h1>
    </div>
    {error && <p className="error" role="alert">Trình duyệt không cho phép lưu ghim.</p>}
    {[true, false].map(pinned => {
      const group = tools.filter(tool => pins.includes(tool.path) === pinned);
      if (!group.length) return null;
      return <section key={String(pinned)}>
        <h2 className="mb-3 font-semibold">{pinned ? 'Đã ghim' : pins.length ? 'Công cụ khác' : 'Công cụ kế toán'}</h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {group.map(({ path, label, icon: Icon, description, color }) =>
            <div key={path} className="panel relative transition-colors hover:border-blue-300">
              <Link to={path} className="block p-5">
                <span className={'mb-5 inline-flex rounded-lg p-2.5 ' + color}><Icon size={21} /></span>
                <div className="font-semibold">{label}</div>
                <p className="mt-1 text-sm text-slate-600">{description}</p>
              </Link>
              <button className="absolute top-3 right-3 rounded-md p-3 text-slate-500 hover:bg-slate-100 aria-pressed:text-blue-700"
                aria-pressed={pinned} aria-label={(pinned ? 'Bỏ ghim ' : 'Ghim ') + label} onClick={() => toggle(path)}>
                <Pin size={17} fill={pinned ? 'currentColor' : 'none'} />
              </button>
            </div>)}
        </div>
      </section>;
    })}
    <section>
      <h2 className="mb-3 flex items-center gap-2 font-semibold"><Clock3 size={17} />Truy cập gần đây</h2>
      <div className="flex flex-wrap gap-2 text-sm text-slate-600">
        {recent.length === 0 && 'Các công cụ vừa mở sẽ hiện ở đây.'}
        {recent.map(path => <Link key={path} className="btn" to={path}>{tools.find(t => t.path === path)?.label}</Link>)}
      </div>
    </section>
  </div>;
}
