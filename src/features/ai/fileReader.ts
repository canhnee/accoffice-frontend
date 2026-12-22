import JSZip from 'jszip';
import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_CHARS = 200_000;
const MAX_XML_PART_BYTES = 8 * 1024 * 1024;
const MAX_XLSX_XML_BYTES = 16 * 1024 * 1024;
const MAX_SHEETS = 20;
const MAX_ROWS_PER_SHEET = 3_000;
const MAX_ROWS_TOTAL = 5_000;
const MAX_PDF_PAGES = 100;
const MAX_TEXT_LINES = 5_000;
const MAX_DOCX_PARAGRAPHS = 2_000;

export type FileKind = 'xlsx' | 'docx' | 'pdf' | 'text';

export interface TextEntry {
  position: string;
  text: string;
}

export interface SpreadsheetRow {
  ref: string;
  values: string[];
  text: string;
}

export interface NumericTotal {
  sheet: string;
  header: string;
  value: number;
}

export interface SpreadsheetSheet {
  name: string;
  headers: string[];
  rows: SpreadsheetRow[];
  totals: NumericTotal[];
  truncated: boolean;
}

export interface AnalyzedFile {
  name: string;
  kind: FileKind;
  text: string;
  entries: TextEntry[];
  sheets: SpreadsheetSheet[];
  rowCount: number;
  pageCount: number;
  paragraphCount: number;
  lineCount: number;
  wordCount: number;
  charCount: number;
  truncated: boolean;
  notes: string[];
}

export interface SearchHit extends TextEntry {
  fileName: string;
}

export interface ComparisonResult {
  matches: Array<{ text: string; firstPosition: string; secondPosition: string }>;
  onlyInFirst: Array<{ text: string; position: string }>;
  onlyInSecond: Array<{ text: string; position: string }>;
  totals: Array<{
    header: string;
    first: number;
    second: number;
    matches: boolean;
  }>;
}

export interface QuestionAnswer {
  answer: string;
  evidence: SearchHit[];
}

export interface AnalysisOptions {
  isCurrent: () => boolean;
}

interface XmlBudget {
  used: number;
  limit: number;
}

interface ZipStream {
  on(event: 'data', listener: (chunk: unknown) => void): ZipStream;
  on(event: 'error', listener: (error: unknown) => void): ZipStream;
  on(event: 'end', listener: () => void): ZipStream;
  pause(): void;
  resume(): void;
}

class AnalysisCancelled extends Error {
  constructor() {
    super('Đã hủy lượt phân tích.');
    this.name = 'AnalysisCancelled';
  }
}

function assertCurrent(isCurrent: () => boolean): void {
  if (!isCurrent()) throw new AnalysisCancelled();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Không thể đọc tệp này.';
}

function makeDocument(
  file: File,
  kind: FileKind,
  entries: TextEntry[],
  options: Partial<Pick<AnalyzedFile, 'sheets' | 'rowCount' | 'pageCount' | 'paragraphCount' | 'lineCount' | 'truncated' | 'notes'>> = {},
): AnalyzedFile {
  const boundedEntries: TextEntry[] = [];
  let textLength = 0;
  let outputTruncated = false;
  for (const entry of entries) {
    const separatorLength = boundedEntries.length > 0 ? 1 : 0;
    const available = MAX_TEXT_CHARS - textLength - separatorLength;
    if (available < 0) {
      outputTruncated = true;
      break;
    }
    const text = entry.text.slice(0, available);
    boundedEntries.push({ position: entry.position, text });
    textLength += separatorLength + text.length;
    if (text.length < entry.text.length) {
      outputTruncated = true;
      break;
    }
  }
  const text = boundedEntries.map(entry => entry.text).join('\n');
  return {
    name: file.name,
    kind,
    text,
    entries: boundedEntries,
    sheets: options.sheets ?? [],
    rowCount: options.rowCount ?? 0,
    pageCount: options.pageCount ?? 0,
    paragraphCount: options.paragraphCount ?? 0,
    lineCount: options.lineCount ?? 0,
    wordCount: text.trim() ? text.trim().split(/\s+/u).length : 0,
    charCount: text.length,
    truncated: Boolean(options.truncated) || outputTruncated,
    notes: options.notes ?? [],
  };
}

function kindFromFile(file: File): FileKind {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'xlsx') return 'xlsx';
  if (extension === 'docx') return 'docx';
  if (extension === 'pdf') return 'pdf';
  if (extension === 'txt' || extension === 'text') return 'text';
  throw new Error('Định dạng chưa hỗ trợ. Hãy chọn XLSX, DOCX, PDF hoặc TXT.');
}

function xmlDocument(source: string, label: string): Document {
  if (/<!DOCTYPE/i.test(source)) throw new Error('Không hỗ trợ XML chứa DTD.');
  const parsed = new DOMParser().parseFromString(source, 'application/xml');
  if (parsed.getElementsByTagName('parsererror').length > 0) {
    throw new Error(`Tệp có cấu trúc XML không hợp lệ (${label}).`);
  }
  return parsed;
}

function elementsByName(root: ParentNode, localName: string): Element[] {
  return Array.from(root.querySelectorAll('*')).filter(element => element.localName === localName);
}

function directChildrenByName(root: Element, localName: string): Element[] {
  return Array.from(root.children).filter(element => element.localName === localName);
}

function childText(root: ParentNode, localName: string): string {
  return elementsByName(root, localName)[0]?.textContent?.trim() ?? '';
}

function localAttribute(element: Element, name: string): string {
  return element.getAttribute(name) ??
    Array.from(element.attributes).find(attribute => attribute.localName === name)?.value ?? '';
}

function readXmlEntry(
  zip: JSZip,
  path: string,
  budget: XmlBudget,
  isCurrent: () => boolean,
): Promise<string> {
  const entry = zip.file(path);
  if (!entry) throw new Error(`Tệp thiếu thành phần cần đọc: ${path}.`);
  if (budget.used >= budget.limit) throw new Error('Tệp nén vượt giới hạn dữ liệu XML an toàn.');

  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let length = 0;
    let settled = false;
    const stream = (entry as unknown as { internalStream(type: 'uint8array'): ZipStream }).internalStream('uint8array');
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      stream.pause();
      reject(error instanceof Error ? error : new Error('Không thể giải nén thành phần XML.'));
    };

    stream.on('data', chunk => {
      if (!isCurrent()) {
        fail(new AnalysisCancelled());
        return;
      }
      if (!(chunk instanceof Uint8Array)) {
        fail(new Error('Dữ liệu XML giải nén không hợp lệ.'));
        return;
      }
      if (length + chunk.byteLength > MAX_XML_PART_BYTES ||
          budget.used + length + chunk.byteLength > budget.limit) {
        fail(new Error('Tệp nén vượt giới hạn dữ liệu XML an toàn.'));
        return;
      }
      chunks.push(chunk);
      length += chunk.byteLength;
    }).on('error', fail).on('end', () => {
      if (settled) return;
      settled = true;
      budget.used += length;
      const bytes = new Uint8Array(length);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
      resolve(new TextDecoder('utf-8').decode(bytes));
    });
    stream.resume();
  });
}

function normalizedZipPath(base: string, target: string): string {
  const path = target.startsWith('/') ? target.slice(1) : `${base}/${target}`;
  const parts: string[] = [];
  for (const part of path.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') parts.pop();
    else parts.push(part);
  }
  return parts.join('/');
}

function columnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/iu)?.[0]?.toUpperCase() ?? '';
  let index = 0;
  for (const letter of letters) index = index * 26 + letter.charCodeAt(0) - 64;
  return Math.max(0, index - 1);
}

function columnName(index: number): string {
  let value = index + 1;
  let name = '';
  while (value > 0) {
    const remainder = (value - 1) % 26;
    name = String.fromCharCode(65 + remainder) + name;
    value = Math.floor((value - 1) / 26);
  }
  return name;
}

function sharedStrings(source: string): string[] {
  const document = xmlDocument(source, 'shared strings');
  return elementsByName(document, 'si').map(item =>
    elementsByName(item, 't').map(text => text.textContent ?? '').join(''),
  );
}

function spreadsheetCell(cell: Element, strings: string[]): string {
  const type = localAttribute(cell, 't');
  if (type === 'inlineStr') {
    return elementsByName(cell, 't').map(text => text.textContent ?? '').join('');
  }
  const value = childText(cell, 'v');
  if (type === 's') {
    const index = Number(value);
    return Number.isInteger(index) && index >= 0 ? strings[index] ?? value : value;
  }
  if (type === 'b') return value === '1' ? 'Đúng' : 'Sai';
  return value;
}

async function parseXlsx(file: File, options: AnalysisOptions): Promise<AnalyzedFile> {
  const archive = await file.arrayBuffer();
  assertCurrent(options.isCurrent);
  const zip = await JSZip.loadAsync(archive, { checkCRC32: false });
  assertCurrent(options.isCurrent);

  const budget: XmlBudget = { used: 0, limit: MAX_XLSX_XML_BYTES };
  const workbookSource = await readXmlEntry(zip, 'xl/workbook.xml', budget, options.isCurrent);
  assertCurrent(options.isCurrent);
  const workbook = xmlDocument(workbookSource, 'workbook');
  const relationshipsSource = await readXmlEntry(zip, 'xl/_rels/workbook.xml.rels', budget, options.isCurrent);
  assertCurrent(options.isCurrent);
  const relationships = xmlDocument(relationshipsSource, 'workbook relationships');
  const targets = new Map<string, string>();
  for (const relation of elementsByName(relationships, 'Relationship')) {
    targets.set(
      localAttribute(relation, 'Id'),
      normalizedZipPath('xl', localAttribute(relation, 'Target')),
    );
  }
  const sheetElements = elementsByName(workbook, 'sheet');
  if (sheetElements.length === 0) throw new Error('Không tìm thấy trang tính trong tệp XLSX.');
  if (sheetElements.length > MAX_SHEETS) throw new Error(`Tệp có quá nhiều trang tính (tối đa ${MAX_SHEETS}).`);

  const sharedEntry = zip.file('xl/sharedStrings.xml');
  let strings: string[] = [];
  if (sharedEntry) {
    const sharedSource = await readXmlEntry(zip, 'xl/sharedStrings.xml', budget, options.isCurrent);
    assertCurrent(options.isCurrent);
    strings = sharedStrings(sharedSource);
  }
  const sheets: SpreadsheetSheet[] = [];
  const entries: TextEntry[] = [];
  let rowCount = 0;
  let renderedSize = 0;
  let truncated = false;

  for (const sheetElement of sheetElements) {
    assertCurrent(options.isCurrent);
    const name = localAttribute(sheetElement, 'name') || `Trang tính ${sheets.length + 1}`;
    const relationshipId = localAttribute(sheetElement, 'id');
    const path = targets.get(relationshipId);
    if (!path) throw new Error(`Không tìm thấy dữ liệu của trang tính “${name}”.`);
    const sheetSource = await readXmlEntry(zip, path, budget, options.isCurrent);
    assertCurrent(options.isCurrent);
    const document = xmlDocument(sheetSource, `trang tính ${name}`);
    const allRows = elementsByName(document, 'row');
    const hasExtraSheetRows = allRows.length > MAX_ROWS_PER_SHEET + 1;
    const rowElements = allRows.slice(0, MAX_ROWS_PER_SHEET + 1);
    const rawRows = rowElements.map((row, rowIndex) => {
      const cells: string[] = [];
      for (const cell of directChildrenByName(row, 'c')) {
        const index = columnIndex(localAttribute(cell, 'r'));
        if (index >= 128) throw new Error('Chỉ hỗ trợ bảng có tối đa 128 cột.');
        cells[index] = spreadsheetCell(cell, strings);
      }
      return {
        ref: localAttribute(row, 'r') || String(rowIndex + 1),
        cells,
      };
    });
    const headerRow = rawRows.shift();
    const maxColumn = Math.max(0, ...rawRows.map(row => row.cells.length), headerRow?.cells.length ?? 0);
    const headers = Array.from({ length: maxColumn }, (_, index) =>
      headerRow?.cells[index]?.trim() || `Cột ${columnName(index)}`,
    );
    const nonEmptyRows = rawRows
      .filter(row => row.cells.some(value => value !== undefined && value !== ''));
    const remainingRows = Math.max(0, MAX_ROWS_TOTAL - rowCount);
    const hasExtraRows = hasExtraSheetRows || nonEmptyRows.length > remainingRows;
    const rows: SpreadsheetRow[] = nonEmptyRows.slice(0, remainingRows)
      .map(row => {
        const values = headers.map((_, index) => row.cells[index] ?? '');
        for (const [index, value] of values.entries()) {
          renderedSize += headers[index].length + value.length + 5;
          if (renderedSize > 2_000_000) throw new Error('Bảng tính quá lớn. Hãy tách thành tệp nhỏ hơn.');
        }
        return {
          ref: row.ref,
          values,
          text: headers.map((header, index) => `${header}: ${values[index]}`).join(' · '),
        };
      });
    const totals: NumericTotal[] = [];
    headers.forEach((header, index) => {
      if (/\b(mst|ma|cccd|so dien thoai|sdt|so tai khoan|stt|ngay|id)\b/.test(normalizeVietnamese(header))) return;
      let sum = 0;
      let count = 0;
      for (const row of rows) {
        const rawValue = row.values[index]?.trim() ?? '';
        if (!rawValue) continue;
        if (!/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(rawValue)) return;
        const value = Number(rawValue);
        if (Math.abs(value) > Number.MAX_SAFE_INTEGER || Math.abs(sum + value) > Number.MAX_SAFE_INTEGER) return;
        if (Number.isFinite(value)) {
          sum += value;
          count += 1;
        }
      }
      if (count > 0) totals.push({ sheet: name, header, value: sum });
    });
    for (const row of rows) {
      entries.push({ position: `${name} · hàng ${row.ref}`, text: row.text });
    }
    rowCount += rows.length;
    truncated ||= hasExtraRows;
    sheets.push({ name, headers, rows, totals, truncated: hasExtraRows });
  }

  return makeDocument(file, 'xlsx', entries, {
    sheets,
    rowCount,
    truncated,
    notes: ['Dòng đầu là tiêu đề. Cộng các ô số kể cả dòng tổng có sẵn. Chỉ đọc giá trị đã lưu, không tính lại công thức.'],
  });
}

async function parseDocx(file: File, options: AnalysisOptions): Promise<AnalyzedFile> {
  const archive = await file.arrayBuffer();
  assertCurrent(options.isCurrent);
  const zip = await JSZip.loadAsync(archive, { checkCRC32: false });
  assertCurrent(options.isCurrent);
  const source = await readXmlEntry(
    zip,
    'word/document.xml',
    { used: 0, limit: MAX_XML_PART_BYTES },
    options.isCurrent,
  );
  assertCurrent(options.isCurrent);
  const document = xmlDocument(source, 'DOCX');
  const paragraphs = elementsByName(document, 'p');
  const truncated = paragraphs.length > MAX_DOCX_PARAGRAPHS;
  const entries: TextEntry[] = paragraphs.slice(0, MAX_DOCX_PARAGRAPHS)
    .map((paragraph, index) => ({
      position: `Đoạn ${index + 1}`,
      text: elementsByName(paragraph, 't').map(text => text.textContent ?? '').join('').trim(),
    }))
    .filter(paragraph => paragraph.text.length > 0);
  let remaining = MAX_TEXT_CHARS;
  let textTruncated = false;
  for (const entry of entries) {
    if (entry.text.length > remaining) {
      entry.text = entry.text.slice(0, remaining);
      remaining = 0;
      textTruncated = true;
      break;
    }
    remaining -= entry.text.length;
  }
  return makeDocument(file, 'docx', entries, {
    paragraphCount: entries.filter(entry => entry.position.startsWith('Đoạn ')).length,
    truncated: truncated || textTruncated,
  });
}

async function parsePdf(file: File, options: AnalysisOptions): Promise<AnalyzedFile> {
  const archive = await file.arrayBuffer();
  assertCurrent(options.isCurrent);
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(archive), isEvalSupported: false });
  try {
    const document = await loadingTask.promise;
    assertCurrent(options.isCurrent);
    const pageLimit = Math.min(document.numPages, MAX_PDF_PAGES);
    const entries: TextEntry[] = [];
    let remaining = MAX_TEXT_CHARS;
    let truncated = document.numPages > pageLimit;
    let textTruncated = false;

    for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber += 1) {
      assertCurrent(options.isCurrent);
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      assertCurrent(options.isCurrent);
      const text = content.items
        .map(item => 'str' in item ? item.str : '')
        .join(' ')
        .replace(/\s+/gu, ' ')
        .trim();
      if (text.length > remaining) {
        entries.push({ position: `Trang ${pageNumber}`, text: text.slice(0, remaining) });
        remaining = 0;
        truncated = true;
        textTruncated = true;
        break;
      }
      entries.push({ position: `Trang ${pageNumber}`, text });
      remaining -= text.length;
    }
    const notes = document.numPages > pageLimit
      ? [`Chỉ đọc ${MAX_PDF_PAGES} trên ${document.numPages} trang.`]
      : [];
    if (!entries.some(entry => entry.text.trim())) {
      notes.push('Không tìm thấy lớp văn bản. PDF có thể là bản quét. Hãy dùng OCR để nhận dạng chữ.');
    }
    if (textTruncated) {
      notes.push('Văn bản đã chạm giới hạn trích xuất an toàn.');
    }
    return makeDocument(file, 'pdf', entries, {
      pageCount: pageLimit,
      truncated,
      notes,
    });
  } finally {
    await loadingTask.destroy();
  }
}

async function parseText(file: File, options: AnalysisOptions): Promise<AnalyzedFile> {
  const source = await file.text();
  assertCurrent(options.isCurrent);
  const truncatedText = source.length > MAX_TEXT_CHARS;
  const text = source.slice(0, MAX_TEXT_CHARS);
  const allLines = text.split(/\r\n?|\n/u);
  const truncated = truncatedText || allLines.length > MAX_TEXT_LINES;
  const lines = allLines.slice(0, MAX_TEXT_LINES);
  const entries = lines.map((line, index) => ({ position: `Dòng ${index + 1}`, text: line }))
    .filter(line => line.text.length > 0);
  return makeDocument(file, 'text', entries, { lineCount: lines.length, truncated });
}

export async function analyzeFile(file: File, options: AnalysisOptions): Promise<AnalyzedFile> {
  assertCurrent(options.isCurrent);
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Mỗi tệp phải có dung lượng không quá 5 MB.');
  }
  const kind = kindFromFile(file);
  try {
    if (kind === 'xlsx') return await parseXlsx(file, options);
    if (kind === 'docx') return await parseDocx(file, options);
    if (kind === 'pdf') return await parsePdf(file, options);
    return await parseText(file, options);
  } catch (error) {
    if (error instanceof AnalysisCancelled) throw error;
    throw new Error(`${file.name}: ${errorMessage(error)}`);
  }
}

export function normalizeVietnamese(value: string): string {
  return value.toLocaleLowerCase('vi')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .replace(/đ/gu, 'd')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function searchEntries(files: AnalyzedFile[], query: string): SearchHit[] {
  const normalizedQuery = normalizeVietnamese(query);
  if (!normalizedQuery) return [];
  return files.flatMap(file => file.entries
    .filter(entry => normalizeVietnamese(entry.text).includes(normalizedQuery))
    .map(entry => ({ ...entry, fileName: file.name })));
}

function uniqueEntryMap(file: AnalyzedFile): Map<string, TextEntry> {
  const result = new Map<string, TextEntry>();
  for (const entry of file.entries) {
    const key = normalizeVietnamese(entry.text);
    if (key && !entry.position.startsWith('Giới hạn')) result.set(key, entry);
  }
  return result;
}

export function compareFiles(first: AnalyzedFile, second: AnalyzedFile): ComparisonResult {
  const firstEntries = uniqueEntryMap(first);
  const secondEntries = uniqueEntryMap(second);
  const matches: ComparisonResult['matches'] = [];
  const onlyInFirst: ComparisonResult['onlyInFirst'] = [];
  const onlyInSecond: ComparisonResult['onlyInSecond'] = [];
  for (const [key, entry] of firstEntries) {
    const match = secondEntries.get(key);
    if (match) {
      matches.push({ text: entry.text, firstPosition: entry.position, secondPosition: match.position });
    } else {
      onlyInFirst.push({ text: entry.text, position: entry.position });
    }
  }
  for (const [key, entry] of secondEntries) {
    if (!firstEntries.has(key)) onlyInSecond.push({ text: entry.text, position: entry.position });
  }

  const totalsByHeader = (file: AnalyzedFile): Map<string, number> => {
    const totals = new Map<string, number>();
    for (const sheet of file.sheets) {
      for (const total of sheet.totals) {
        const key = normalizeVietnamese(total.header);
        totals.set(key, (totals.get(key) ?? 0) + total.value);
      }
    }
    return totals;
  };
  const firstTotals = totalsByHeader(first);
  const secondTotals = totalsByHeader(second);
  const headerNames = new Map<string, string>();
  for (const sheet of [...first.sheets, ...second.sheets]) {
    for (const total of sheet.totals) headerNames.set(normalizeVietnamese(total.header), total.header);
  }
  const totals = [...headerNames.entries()]
    .filter(([header]) => firstTotals.has(header) && secondTotals.has(header))
    .map(([header, firstValue]) => {
      const firstTotal = firstTotals.get(header) ?? 0;
      const secondTotal = secondTotals.get(header) ?? 0;
      return {
        header: firstValue,
        first: firstTotal,
        second: secondTotal,
        matches: Math.abs(firstTotal - secondTotal) < 1e-9,
      };
    });
  return { matches, onlyInFirst, onlyInSecond, totals };
}

const QUESTION_STOP_WORDS = new Set([
  'bao', 'nhieu', 'co', 'la', 'gi', 'nao', 'trong', 'cua', 'va', 'voi', 'cho',
  'toi', 'hay', 'giup', 'xem', 'kiem', 'tra', 'tim', 'noi', 'dung', 'tep', 'file',
  'nhung', 'cac', 'mot', 'so', 'tong', 'cong', 'trang', 'dong', 'hang', 'doan',
  'tu', 'ky', 'chu', 'van', 'ban', 'duoc', 'khong', 'the', 'nao', 'how', 'many', 'du', 'lieu',
  'pdf', 'xlsx', 'docx', 'txt',
  'what', 'is', 'are', 'the', 'in', 'of', 'and', 'count', 'how', 'total', 'page', 'pages',
  'row', 'rows', 'word', 'words', 'character', 'characters',
]);

function questionTerms(question: string): string[] {
  return normalizeVietnamese(question)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/u)
    .filter(term => term.length > 1 && !QUESTION_STOP_WORDS.has(term));
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 }).format(value);
}

export function answerQuestion(question: string, files: AnalyzedFile[]): QuestionAnswer {
  const normalized = normalizeVietnamese(question);
  if (!normalized) return { answer: 'Nhập câu hỏi về nội dung hoặc số liệu trong tệp.', evidence: [] };
  if (!files.length) return { answer: 'Hãy phân tích ít nhất một tệp trước.', evidence: [] };

  const totalFiles = files.length;
  const terms = questionTerms(question);
  const isCountQuestion = /\b(bao nhieu|dem|count|how many)\b/u.test(normalized);
  if (/\b(page|pages)\b/u.test(normalized) || (isCountQuestion && /\b(trang)\b/u.test(normalized))) {
    const total = files.reduce((sum, file) => sum + file.pageCount, 0);
    if (!terms.length) return { answer: `Có ${total} trang PDF trong ${totalFiles} tệp đã phân tích.`, evidence: [] };
  }
  if (/\b(hang|dong|row|rows)\b/u.test(normalized)) {
    const total = files.reduce((sum, file) => sum + file.rowCount, 0);
    if (!terms.length) return { answer: `Có ${total} dòng dữ liệu trong các bảng tính.`, evidence: [] };
  }
  if (/\b(doan|paragraph|paragraphs)\b/u.test(normalized)) {
    const total = files.reduce((sum, file) => sum + file.paragraphCount, 0);
    if (!terms.length) return { answer: `Có ${total} đoạn văn trong tệp DOCX.`, evidence: [] };
  }
  if (/\b(tu|word|words)\b/u.test(normalized)) {
    const total = files.reduce((sum, file) => sum + file.wordCount, 0);
    if (!terms.length) return { answer: `Tổng cộng ${formatNumber(total)} từ trong ${totalFiles} tệp.`, evidence: [] };
  }
  if (/\b(ky tu|character|characters)\b/u.test(normalized)) {
    const total = files.reduce((sum, file) => sum + file.charCount, 0);
    if (!terms.length) return { answer: `Tổng cộng ${formatNumber(total)} ký tự đã trích xuất.`, evidence: [] };
  }
  if (/\b(tep|file|files)\b/u.test(normalized) && /\b(bao nhieu|how many|count)\b/u.test(normalized)) {
    return { answer: `Có ${totalFiles} tệp đã phân tích.`, evidence: [] };
  }

  if (/\b(tong|sum|total)\b/u.test(normalized)) {
    const totals = files.flatMap(file => file.sheets.flatMap(sheet => sheet.totals.map(total => ({
      ...total,
      fileName: file.name,
    }))));
    const matchingTerms = terms.filter(term => !['cot', 'tien', 'tinh', 'sum'].includes(term));
    const selected = matchingTerms.length
      ? totals.filter(total => matchingTerms.every(term => normalizeVietnamese(total.header).includes(term)))
      : totals;
    if (!selected.length) return { answer: 'Không tìm thấy cột số để tính tổng trong bảng tính.', evidence: [] };
    const answer = selected.map(total =>
      `${total.fileName} · ${total.sheet} · ${total.header}: ${formatNumber(total.value)}`,
    ).join('; ');
    return { answer: `Tổng theo cột: ${answer}.`, evidence: [] };
  }

  if (!terms.length) {
    return {
      answer: `Đã phân tích ${totalFiles} tệp: ${formatNumber(files.reduce((sum, file) => sum + file.wordCount, 0))} từ, ${formatNumber(files.reduce((sum, file) => sum + file.rowCount, 0))} dòng bảng tính.`,
      evidence: [],
    };
  }
  const hits = files.flatMap(file => file.entries
    .filter(entry => {
      const text = normalizeVietnamese(entry.text);
      return terms.every(term => text.includes(term));
    })
    .map(entry => ({ ...entry, fileName: file.name })));
  return {
    answer: isCountQuestion
      ? `Tìm thấy ${hits.length} kết quả khớp nội dung trong ${totalFiles} tệp.`
      : hits.length
        ? `Tìm thấy ${hits.length} đoạn liên quan trong các tệp đã phân tích.`
        : 'Chưa tìm thấy nội dung khớp. Hãy thử từ khóa ngắn hơn.',
    evidence: hits.slice(0, 8),
  };
}
