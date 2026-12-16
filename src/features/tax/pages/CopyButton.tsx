import { useState } from 'react';

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try { await navigator.clipboard.writeText(value); setFeedback('Đã sao chép'); }
    catch { setFeedback('Trình duyệt chặn sao chép. Hãy chọn và sao chép thủ công.'); }
  }
  return <span className="inline-flex flex-wrap items-center gap-2 text-sm">
    <button type="button" className="btn" onClick={copy}>{label}</button>
    <span role="status">{feedback}</span>
  </span>;
}
