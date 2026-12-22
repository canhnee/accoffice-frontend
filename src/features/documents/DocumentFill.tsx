import { useState } from 'react';
import { labels, types, type Extraction } from '../ai/documentFields';
import { suggestSource } from './documentMapping';
import type { Template, Values } from './word';

type Props = {
  result: Extraction;
  template: Template;
  values: Values;
  edited: Record<string, boolean>;
  apply: (patch: Record<string,string>) => void;
};

export function DocumentFill({ result, template, values, edited, apply }: Props) {
  const [choices, setChoices] = useState<Record<string,string>>({});
  const [overrides, setOverrides] = useState<Record<string,string | undefined>>({});
  const sources = Object.entries(labels[result.documentType]).filter(([key]) => result.fields[key]?.trim());
  const available = template.fields.filter(f => f.kind !== 'checkbox' && !edited[f.key] && !String(values[f.key] ?? '').trim());
  const rows = available.map(field => {
    const source = choices[field.key] ?? suggestSource(result.documentType, field);
    const raw = result.fields[source]?.trim();
    return { field, source: raw ? source : '', value: raw ? overrides[field.key] ?? raw : '' };
  });
  const patch = Object.fromEntries(rows.filter(r => r.value.trim()).map(r => [r.field.key, r.value.trim()]));
  const count = Object.keys(patch).length;
  if (!sources.length || !available.length) return <p className="text-xs">Không có dữ liệu hoặc ô trống phù hợp để áp dụng.</p>;
  return <section aria-label="Xem trước điền mẫu" className="space-y-2 rounded-lg border bg-white p-3">
    <h3 className="font-semibold">{types[result.documentType]} → {template.name}</h3>
    <p className="text-xs text-slate-600">Kiểm tra từng ô đích và chọn trường nguồn. Các ô đã nhập hoặc đã sửa được giữ nguyên.</p>
    {rows.map(({field,source,value}) => <div key={field.key} className="grid gap-1 border-t pt-2 text-sm">
      <label>{field.label}
        <select aria-label={'Nguồn cho ' + field.label} className="mt-1 block w-full min-w-0 rounded border p-1"
          value={source} onChange={e => {
            setChoices({...choices,[field.key]:e.target.value});
            setOverrides({...overrides,[field.key]:undefined});
          }}>
          <option value="">Bỏ qua</option>
          {sources.map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {source && <input aria-label={'Giá trị cho ' + field.label} className="min-w-0 rounded border p-1 text-sky-900"
        value={value} onChange={e => setOverrides({...overrides,[field.key]:e.target.value})} />}
    </div>)}
    <button type="button" disabled={!count} className="btn primary h-auto whitespace-normal" onClick={() => apply(patch)}>
      Áp dụng vào trường còn trống
    </button>
  </section>;
}
