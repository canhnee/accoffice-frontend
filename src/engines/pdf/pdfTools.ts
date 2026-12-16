import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function mergePdfs(
  files: { name: string; buffer: ArrayBuffer }[]
): Promise<{ blob: Blob; pageCount: number }> {
  if (files.length < 2) {
    throw new Error('Chọn ít nhất 2 tệp PDF để ghép.');
  }
  const merged = await PDFDocument.create();
  for (const item of files) {
    let src: PDFDocument;
    try {
      src = await PDFDocument.load(item.buffer, { ignoreEncryption: false });
    } catch {
      throw new Error(`Không đọc được tệp "${item.name}". Tệp có thể bị hỏng hoặc có mật khẩu bảo vệ.`);
    }
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    for (const page of copied) {
      merged.addPage(page);
    }
  }
  const bytes = await merged.save();
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    pageCount: merged.getPageCount(),
  };
}

async function openPdfDocument(buffer: ArrayBuffer) {
  try {
    const task = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
    return await task.promise;
  } catch {
    throw new Error('Không đọc được tệp PDF. Tệp có thể bị hỏng hoặc có mật khẩu.');
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      blob => (blob ? resolve(blob) : reject(new Error('Không xuất được ảnh từ trang PDF.'))),
      type,
      quality
    );
  });
}

export async function pdfToPngs(
  buffer: ArrayBuffer,
  scale: number,
  onProgress?: (done: number, total: number) => void
): Promise<{ page: number; blob: Blob; width: number; height: number }[]> {
  const doc = await openPdfDocument(buffer);
  const total = doc.numPages;
  const results: { page: number; blob: Blob; width: number; height: number }[] = [];
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await canvasToBlob(canvas, 'image/png');
    results.push({ page: i, blob, width: canvas.width, height: canvas.height });
    onProgress?.(i, total);
  }
  return results;
}

export async function packPngZip(
  items: { page: number; blob: Blob }[],
  baseName: string
): Promise<Blob> {
  const zip = new JSZip();
  const cleanBase = baseName.replace(/\.pdf$/i, '') || 'trang-pdf';
  for (const item of items) {
    const num = String(item.page).padStart(3, '0');
    zip.file(`${cleanBase}-trang-${num}.png`, item.blob);
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

async function normalizeImageToPngBytes(buffer: ArrayBuffer, mime: string): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const blob = new Blob([buffer], { type: mime || 'image/png' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không đọc được tệp ảnh.'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const pngBlob = await canvasToBlob(canvas, 'image/png');
    return {
      bytes: new Uint8Array(await pngBlob.arrayBuffer()),
      width: canvas.width,
      height: canvas.height,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const A4_SHORT = 595.28;
const A4_LONG = 841.89;
const A4_MARGIN = 24;

export async function imagesToPdf(
  files: { name: string; type: string; buffer: ArrayBuffer }[],
  orientation: 'auto' | 'portrait' | 'landscape'
): Promise<{ blob: Blob; pageCount: number }> {
  if (!files.length) throw new Error('Chọn ít nhất 1 tệp ảnh.');
  const pdf = await PDFDocument.create();

  for (const item of files) {
    let embedded;
    try {
      if (item.type === 'image/jpeg' || /\.jpe?g$/i.test(item.name)) {
        embedded = await pdf.embedJpg(item.buffer);
      } else if (item.type === 'image/png' || /\.png$/i.test(item.name)) {
        embedded = await pdf.embedPng(item.buffer);
      } else {
        const png = await normalizeImageToPngBytes(item.buffer, item.type);
        embedded = await pdf.embedPng(png.bytes);
      }
    } catch {
      try {
        const png = await normalizeImageToPngBytes(item.buffer, item.type);
        embedded = await pdf.embedPng(png.bytes);
      } catch {
        throw new Error(`Không xử lý được ảnh "${item.name}". Chỉ hỗ trợ PNG, JPG, JPEG, WebP.`);
      }
    }

    const isLandscape =
      orientation === 'landscape' ||
      (orientation === 'auto' && embedded.width > embedded.height);
    const pageW = isLandscape ? A4_LONG : A4_SHORT;
    const pageH = isLandscape ? A4_SHORT : A4_LONG;
    const availW = pageW - A4_MARGIN * 2;
    const availH = pageH - A4_MARGIN * 2;
    const ratio = Math.min(availW / embedded.width, availH / embedded.height);
    const drawW = embedded.width * ratio;
    const drawH = embedded.height * ratio;

    const page = pdf.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const bytes = await pdf.save();
  return {
    blob: new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }),
    pageCount: pdf.getPageCount(),
  };
}

export type CompressPreset = 'high' | 'medium' | 'low';

const COMPRESS_OPTIONS: Record<CompressPreset, { scale: number; quality: number }> = {
  high: { scale: 1.5, quality: 0.82 },
  medium: { scale: 1.25, quality: 0.65 },
  low: { scale: 1.0, quality: 0.48 },
};

export async function compressPdf(
  buffer: ArrayBuffer,
  preset: CompressPreset,
  onProgress?: (done: number, total: number) => void
): Promise<{ blob: Blob; pageCount: number; originalSize: number; compressedSize: number }> {
  const { scale, quality } = COMPRESS_OPTIONS[preset];
  const doc = await openPdfDocument(buffer);
  const out = await PDFDocument.create();
  const total = doc.numPages;

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const baseViewport = page.getViewport({ scale: 1 });
    const renderViewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.floor(renderViewport.width));
    canvas.height = Math.max(1, Math.floor(renderViewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ canvas 2D.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: renderViewport }).promise;

    const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
    const jpgBytes = new Uint8Array(await jpgBlob.arrayBuffer());
    const img = await out.embedJpg(jpgBytes);
    const outPage = out.addPage([baseViewport.width, baseViewport.height]);
    outPage.drawImage(img, {
      x: 0,
      y: 0,
      width: baseViewport.width,
      height: baseViewport.height,
    });
    onProgress?.(i, total);
  }

  const bytes = await out.save();
  const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
  return {
    blob,
    pageCount: total,
    originalSize: buffer.byteLength,
    compressedSize: blob.size,
  };
}
