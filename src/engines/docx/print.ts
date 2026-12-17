import { renderAsync } from 'docx-preview';

export const wordPrintPage = `<!doctype html>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; font-src data: blob:; style-src 'unsafe-inline'">
<style>
  body { margin: 0 }
  a { pointer-events: none }
  @page { size: A4; margin: 0 }
  @media print {
    .docx-wrapper { display: block !important; padding: 0 !important; background: white !important }
    .docx-wrapper > section.docx {
      box-shadow: none !important;
      margin: 0 !important;
      min-height: 0 !important;
      overflow: visible;
      zoom: var(--print-scale, 1);
    }
    .docx-wrapper > section.docx + section.docx { break-before: page }
  }
</style><body></body>`;

export async function renderWordPreview(doc: Document, data: Blob | ArrayBuffer) {
  // renderAsync clears both containers. Keep the CSP and print rules in the untouched head.
  await renderAsync(data, doc.body, doc.body, {
    renderAltChunks: false,
    useBase64URL: true,
    hideWrapperOnPrint: true,
  });
  const sections = doc.querySelectorAll<HTMLElement>('section.docx');
  if (!sections.length) throw new Error('Không đọc được bố cục Word.');
  doc.querySelectorAll('a').forEach(a => a.removeAttribute('href'));
  await Promise.all(Array.from(doc.images, img => img.decode().catch(() => undefined)));
  await doc.fonts.ready;

  // Leave a rounding allowance. Fit small overflows, but let long documents paginate.
  const width = 209.5 * 96 / 25.4;
  const height = 296 * 96 / 25.4;
  for (const section of sections) {
    const box = section.getBoundingClientRect();
    const scale = Math.min(1, width / box.width);
    const fit = height / box.height;
    section.style.setProperty('--print-scale', String(fit >= scale * 0.9 ? Math.min(scale, fit) : scale));
  }
}
