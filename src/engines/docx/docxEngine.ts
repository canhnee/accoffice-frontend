// Bộ máy xử lý mẫu Word (.docx) cho "Tạo phiếu":
//  1) detectSlots: tự tìm các chỗ cần điền trong mẫu gốc của nhà cung cấp
//     - "Nhãn: <tab>" hoặc "Nhãn:" ở cuối dòng
//     - dãy chấm "......" / "____"
//     - checkbox ☐ dạng content control của Word
//     - ô trống trong bảng (VD: cột "Thông tin thay đổi")
//  2) applyTags: chèn thẻ {ma_truong} vào đúng vị trí, gắn tag cho checkbox → thành template
//  3) setCheckboxes: khi xuất phiếu, đánh dấu ☒/☐ theo dữ liệu người dùng chọn
// Không phụ thuộc trình duyệt: DOMParser/XMLSerializer được truyền vào (chạy được cả trong Node để test).

export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const W14 = "http://schemas.microsoft.com/office/word/2010/wordml";

export interface XmlDom {
  DOMParser: { new (): { parseFromString(s: string, type: string): Document } };
  XMLSerializer: { new (): { serializeToString(n: Node): string } };
}

export type SlotKind = "colon" | "dots" | "checkbox" | "cell";

export interface Slot {
  id: number;
  kind: SlotKind;
  label: string;     // nhãn hiển thị trên form
  context: string;   // đoạn văn bản xung quanh để admin nhận biết
  section: string;   // mục (I., II., ...) chứa ô này
  key: string;       // mã trường gợi ý (có thể sửa)
  enabled: boolean;  // gợi ý có nên dùng ô này không (câu dẫn dài, tiêu đề mục... mặc định tắt)
}

export interface FieldMeta {
  key: string;
  label: string;
  type: "text" | "checkbox";
  section: string;
}

interface SlotRef extends Slot {
  // tham chiếu node để chèn thẻ
  beforeRun?: Element;      // chèn run mới ngay trước run này
  afterRun?: Element;       // chèn run mới ngay sau run này (cuối đoạn)
  paragraph?: Element;      // đoạn chứa (dùng khi chèn vào ô trống)
  styleRun?: Element | null;// run dùng làm mẫu định dạng
  tNode?: Element;          // w:t chứa dãy chấm
  start?: number;
  end?: number;
  extraDots?: Element[];    // các w:t chỉ chứa chấm nối tiếp (Word hay tách dãy chấm thành nhiều run)
  needSpace?: boolean;      // nhãn không có khoảng trắng sau dấu ":"
  afterText?: string;       // chữ ngay sau dãy chấm
  sdt?: Element;            // checkbox
}

// ---------- tiện ích ----------

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

export function slug(s: string, max = 32): string {
  const v = normalize(s).replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return v.slice(0, max).replace(/_+$/g, "") || "truong";
}

function cleanLabel(s: string): string {
  return s.replace(/\s+/g, " ").replace(/[*:：\s]+$/g, "").replace(/^[\s,.;:-]+/, "").replace(/\*/g, "").trim();
}

function els(root: Element | Document, local: string, ns = W): Element[] {
  return Array.from(root.getElementsByTagNameNS(ns, local));
}

function firstChild(el: Element, local: string, ns = W): Element | null {
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (n as Element).localName === local && (n as Element).namespaceURI === ns) return n as Element;
  }
  return null;
}

function hasAncestor(el: Element, local: string, ns = W): boolean {
  for (let p = el.parentNode as Element | null; p && p.nodeType === 1; p = p.parentNode as Element | null) {
    if (p.localName === local && p.namespaceURI === ns) return true;
  }
  return false;
}

function isCheckboxSdt(sdt: Element): boolean {
  const pr = firstChild(sdt, "sdtPr");
  return !!pr && pr.getElementsByTagNameNS(W14, "checkbox").length > 0;
}

function textOf(el: Element): string {
  return els(el, "t").map((t) => t.textContent ?? "").join("");
}

// ---------- gợi ý mã trường ----------

const KEY_RULES: [RegExp, string][] = [
  [/ma so thue|\bmst\b|ma don vi|ma ngan sach|ma so doanh nghiep/, "mst"],
  [/nguoi dai dien/, "nguoi_dai_dien"],
  [/ten giao dich|ten day du|ten doanh nghiep|ten to chuc|ten cong ty|ten don vi|ten khach hang|ten thue bao/, "ten_don_vi"],
  [/ho va ten|ho ten|ho, ten/, "ho_ten"],
  [/chuc vu|chuc danh/, "chuc_vu"],
  [/ngay sinh/, "ngay_sinh"],
  [/ngay cap/, "ngay_cap"],
  [/noi cap/, "noi_cap"],
  [/cccd|cmnd|ho chieu|can cuoc|dinh danh/, "so_cccd"],
  [/thuong tru|noi cu tru/, "dia_chi_thuong_tru"],
  [/dia chi/, "dia_chi"],
  [/dien thoai|\bsdt\b|di dong/, "dien_thoai"],
  [/email|thu dien tu/, "email"],
  [/serial/, "serial"],
  [/so tai khoan/, "so_tai_khoan"],
  [/ngan hang/, "ngan_hang"],
];

function suggestKey(s: SlotRef, after: string): string {
  const n = normalize(s.label);
  if (s.kind === "checkbox") return "cb_" + slug(s.label, 28);
  if (s.kind === "cell") {
    const [row, col] = s.label.split(" – ");
    const nc = normalize(col ?? "");
    const suffix = /hien tai|cu\b/.test(nc) ? "cu" : /thay doi|moi\b/.test(nc) ? "moi" : slug(col ?? "", 12);
    const nr = normalize(row ?? "");
    const rule = KEY_RULES.find(([re]) => re.test(nr));
    return `${rule ? rule[1] : slug(row ?? "", 24)}_${suffix}`;
  }
  if (s.kind === "dots") {
    const last = n.trim().split(/\s+/).pop() ?? "";
    if (last === "ngay") return "ngay_ky";
    if (last === "thang") return "thang_ky";
    if (last === "nam") return "nam_ky";
    if (!n.trim() && /^\s*,?\s*ngay/.test(normalize(after))) return "dia_diem_ky";
  }
  for (const [re, key] of KEY_RULES) if (re.test(n)) return key;
  return slug(s.label || after || "truong", 32);
}

// ---------- 1) Nhận diện ô cần điền ----------

type Tok =
  | { t: "text"; run: Element; node: Element; text: string }
  | { t: "tab"; run: Element }
  | { t: "br"; run: Element }
  | { t: "cb"; sdt: Element };

function tokensOf(p: Element): Tok[] {
  const out: Tok[] = [];
  const walk = (node: Element) => {
    for (let n = node.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      const el = n as Element;
      if (el.namespaceURI !== W) continue;
      switch (el.localName) {
        case "r":
          for (let c = el.firstChild; c; c = c.nextSibling) {
            if (c.nodeType !== 1) continue;
            const ce = c as Element;
            if (ce.namespaceURI !== W) continue;
            if (ce.localName === "t") out.push({ t: "text", run: el, node: ce, text: ce.textContent ?? "" });
            else if (ce.localName === "tab" || ce.localName === "ptab") out.push({ t: "tab", run: el });
            else if (ce.localName === "br" || ce.localName === "cr") out.push({ t: "br", run: el });
          }
          break;
        case "sdt":
          if (isCheckboxSdt(el)) out.push({ t: "cb", sdt: el });
          else { const c = firstChild(el, "sdtContent"); if (c) walk(c); }
          break;
        case "hyperlink": case "ins": case "smartTag": case "fldSimple": case "customXml":
          walk(el);
          break;
      }
    }
  };
  walk(p);
  return out;
}

const SECTION_RE = /^\s*((?:X{0,3})(?:IX|IV|V?I{0,3})|[0-9]{1,2})\s*[.)]\s+\S/;
const DOTS_RE = /[.…]{4,}|_{3,}|…{2,}/g;

export function detectSlots(xml: string, dom: XmlDom): { doc: Document; slots: SlotRef[] } {
  const doc = new dom.DOMParser().parseFromString(xml, "application/xml");
  const body = els(doc, "body")[0];
  if (!body) throw new Error("File Word không hợp lệ (thiếu w:body)");
  const slots: SlotRef[] = [];
  let section = "";
  const push = (s: Omit<SlotRef, "id" | "key" | "section" | "enabled">, after = "") => {
    const ref = { ...s, id: slots.length, section, key: "", enabled: true, afterText: after } as SlotRef;
    ref.key = suggestKey(ref, after);
    // Câu dẫn dài kết thúc bằng ":" / tiêu đề mục / "Lưu ý:" → thường không phải ô điền
    const nl = normalize(ref.label);
    if (ref.kind === "colon" && (ref.label.length > 55 || SECTION_RE.test(ref.label) || /^(luu y|ghi chu|chu y|trong do)$/.test(nl))) {
      ref.enabled = false;
    }
    if (ref.kind === "dots" && !ref.label) ref.enabled = false;
    slots.push(ref);
  };

  // Các bảng có ô trống → ô điền (bỏ qua bảng chứa checkbox, bảng chữ ký)
  const cellParas = new Set<Element>();
  const tableSlotsByPara = new Map<Element, { label: string; context: string }[]>();
  for (const tbl of els(body, "tbl")) {
    if (hasAncestor(tbl, "txbxContent") || hasAncestor(tbl, "tbl")) continue;
    if (tbl.getElementsByTagNameNS(W14, "checkbox").length) continue;
    const rows = Array.from(tbl.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === "tr");
    if (rows.length < 2) continue;
    const cellsOf = (tr: Element) => Array.from(tr.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === "tc");
    const header = cellsOf(rows[0]).map((c) => cleanLabel(textOf(c)));
    for (const tr of rows.slice(1)) {
      const cells = cellsOf(tr);
      const rowLabel = cleanLabel(textOf(cells[0] ?? tr));
      if (!rowLabel) continue;
      cells.slice(1).forEach((cell, i) => {
        if (textOf(cell).trim() || !header[i + 1]) return;
        const p = els(cell, "p")[0];
        if (!p) return;
        cellParas.add(p);
        const arr = tableSlotsByPara.get(p) ?? [];
        arr.push({ label: `${rowLabel} – ${header[i + 1]}`, context: `Bảng: ${rowLabel} / ${header[i + 1]}` });
        tableSlotsByPara.set(p, arr);
      });
    }
  }

  for (const p of els(body, "p")) {
    if (hasAncestor(p, "txbxContent")) continue; // khung textbox (thường là mã mẫu, logo) — bỏ qua
    const fullText = textOf(p);
    if (SECTION_RE.test(fullText) && fullText.trim().length < 140 && !/[.…]{4,}/.test(fullText)) {
      section = fullText.replace(/\s+/g, " ").trim().slice(0, 80);
    }
    if (cellParas.has(p)) {
      for (const t of tableSlotsByPara.get(p) ?? []) push({ kind: "cell", label: t.label, context: t.context, paragraph: p, styleRun: els(p, "r")[0] ?? null });
      continue;
    }
    const toks = tokensOf(p);
    let seg = "";
    let lastTextRun: Element | null = null;
    for (let i = 0; i < toks.length; i++) {
      const tk = toks[i];
      if (tk.t === "text") {
        lastTextRun = tk.run;
        DOTS_RE.lastIndex = 0;
        let m: RegExpExecArray | null;
        let consumed = 0;
        const found: { start: number; end: number }[] = [];
        while ((m = DOTS_RE.exec(tk.text))) found.push({ start: m.index, end: m.index + m[0].length });
        let skipTo = i;
        for (const f of found) {
          const before = seg + tk.text.slice(consumed, f.start);
          // Dãy chấm kéo sang các run kế tiếp chỉ chứa chấm → gộp vào cùng 1 ô
          const extraDots: Element[] = [];
          if (f.end === tk.text.length) {
            for (let j = i + 1; j < toks.length; j++) {
              const nt = toks[j];
              if (nt.t !== "text" || !/^[.…_\s]*$/.test(nt.text)) break;
              extraDots.push(nt.node);
              skipTo = j;
            }
          }
          // phần chữ ngay sau dãy chấm (để đặt nhãn khi phía trước trống)
          let after = f.end === tk.text.length ? "" : tk.text.slice(f.end);
          for (let j = (f.end === tk.text.length ? skipTo : i) + 1; j < toks.length && after.length < 30; j++) {
            const nt = toks[j];
            if (nt.t !== "text") break;
            after += nt.text;
          }
          const lbBefore = cleanLabel(before);
          const isPlace = !lbBefore && /^\s*,?\s*ngay\b/.test(normalize(after));
          const label = lbBefore || (isPlace ? "Địa điểm ký" : "");
          push({
            kind: "dots", label: label.slice(-60), context: (before + "……" + after).replace(/\s+/g, " ").trim().slice(-90),
            tNode: tk.node, start: f.start, end: f.end, styleRun: tk.run, extraDots,
          }, after);
          seg = "";
          consumed = f.end;
        }
        seg += tk.text.slice(consumed);
        if (skipTo > i) i = skipTo;
      } else if (tk.t === "tab" || tk.t === "br") {
        if (/[:：]\s*$/.test(seg) && /\p{L}/u.test(seg)) {
          push({ kind: "colon", label: cleanLabel(seg), context: seg.replace(/\s+/g, " ").trim(), beforeRun: tk.run, styleRun: lastTextRun, needSpace: !/\s$/.test(seg) });
        }
        seg = "";
      } else if (tk.t === "cb") {
        let label = "";
        for (let j = i + 1; j < toks.length; j++) {
          const nt = toks[j];
          if (nt.t !== "text") { if (label.trim()) break; else continue; }
          label += nt.text;
        }
        push({ kind: "checkbox", label: cleanLabel(label) || "Ô chọn", context: "☐ " + cleanLabel(label), sdt: tk.sdt });
        seg = "";
      }
    }
    if (/[:：]\s*$/.test(seg) && /\p{L}/u.test(seg) && lastTextRun) {
      push({ kind: "colon", label: cleanLabel(seg), context: seg.replace(/\s+/g, " ").trim(), afterRun: lastTextRun, styleRun: lastTextRun, needSpace: !/\s$/.test(seg) });
    }
  }

  // Đảm bảo mã trường không trùng (trừ khi admin cố ý đặt trùng sau này)
  const used = new Map<string, number>();
  for (const s of [...slots.filter((x) => x.enabled), ...slots.filter((x) => !x.enabled)]) {
    const n = (used.get(s.key) ?? 0) + 1;
    used.set(s.key, n);
    if (n > 1) s.key = `${s.key}_${n}`;
  }
  return { doc, slots };
}

// ---------- 2) Chèn thẻ vào mẫu ----------

function makeRun(doc: Document, styleRun: Element | null | undefined, text: string): Element {
  const r = doc.createElementNS(W, "w:r");
  const rPr = styleRun ? firstChild(styleRun, "rPr") : null;
  if (rPr) {
    const copy = rPr.cloneNode(true) as Element;
    // chữ điền vào không in đậm/gạch chân như nhãn
    for (const tag of ["b", "bCs", "u", "i", "iCs", "caps", "highlight"]) {
      const e = firstChild(copy, tag);
      if (e) copy.removeChild(e);
    }
    r.appendChild(copy);
  }
  const t = doc.createElementNS(W, "w:t");
  t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
  t.textContent = text;
  r.appendChild(t);
  return r;
}

function isValidKey(k: string): boolean {
  return /^[a-z][a-z0-9_]{0,40}$/.test(k);
}

/**
 * Áp các ô đã chọn vào tài liệu. `chosen` = danh sách {id, key} (ô nào không có trong danh sách thì bỏ qua).
 * Trả về XML mới + danh sách trường cho form.
 */
export function applyTags(
  doc: Document, slots: SlotRef[], chosen: { id: number; key: string; label?: string }[], dom: XmlDom,
): { xml: string; fields: FieldMeta[] } {
  const fields: FieldMeta[] = [];
  const seen = new Set<string>();
  // Xử lý dãy chấm từ cuối về đầu trong cùng 1 w:t để không lệch vị trí
  const order = [...chosen].sort((a, b) => {
    const sa = slots[a.id], sb = slots[b.id];
    if (sa.tNode && sa.tNode === sb.tNode) return (sb.start ?? 0) - (sa.start ?? 0);
    return a.id - b.id;
  });
  for (const ch of order) {
    const s = slots[ch.id];
    if (!s) continue;
    const key = ch.key.trim();
    if (!isValidKey(key)) throw new Error(`Mã trường "${key}" không hợp lệ (chỉ a-z, 0-9, _ và bắt đầu bằng chữ)`);
    const tag = `{${key}}`;
    if (s.kind === "colon") {
      const run = makeRun(doc, s.styleRun, (s.needSpace ? " " : "") + tag);
      if (s.beforeRun) s.beforeRun.parentNode!.insertBefore(run, s.beforeRun);
      else if (s.afterRun) s.afterRun.parentNode!.insertBefore(run, s.afterRun.nextSibling);
    } else if (s.kind === "dots" && s.tNode) {
      const txt = s.tNode.textContent ?? "";
      const pre = txt.slice(0, s.start);
      const post = txt.slice(s.end);
      // thêm khoảng trắng để "Ngày.....tháng" thành "Ngày 09 tháng" thay vì "Ngày09tháng"
      const padL = pre && !/\s$/.test(pre) ? " " : "";
      const nextChar = post || s.afterText || "";
      const padR = nextChar && !/^[\s,.;:)]/.test(nextChar) ? " " : "";
      s.tNode.textContent = pre + padL + tag + padR + post;
      s.tNode.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
      for (const extra of s.extraDots ?? []) extra.textContent = "";
    } else if (s.kind === "cell" && s.paragraph) {
      s.paragraph.appendChild(makeRun(doc, s.styleRun, tag));
    } else if (s.kind === "checkbox" && s.sdt) {
      const pr = firstChild(s.sdt, "sdtPr")!;
      let tagEl = firstChild(pr, "tag");
      if (!tagEl) {
        tagEl = doc.createElementNS(W, "w:tag");
        pr.insertBefore(tagEl, pr.firstChild);
      }
      tagEl.setAttributeNS(W, "w:val", key);
    }
  }
  for (const ch of [...chosen].sort((a, b) => a.id - b.id)) {
    const s = slots[ch.id];
    const key = ch.key.trim();
    if (!s || seen.has(key)) continue;
    seen.add(key);
    fields.push({ key, label: (ch.label ?? s.label).trim() || key, type: s.kind === "checkbox" ? "checkbox" : "text", section: s.section });
  }
  return { xml: new dom.XMLSerializer().serializeToString(doc), fields };
}

// ---------- 3) Đánh dấu checkbox khi xuất phiếu ----------

export function checkboxKeys(xml: string, dom: XmlDom): string[] {
  const doc = new dom.DOMParser().parseFromString(xml, "application/xml");
  const keys: string[] = [];
  for (const sdt of els(doc, "sdt")) {
    if (!isCheckboxSdt(sdt)) continue;
    const tag = firstChild(firstChild(sdt, "sdtPr")!, "tag");
    const v = tag?.getAttributeNS(W, "val") || tag?.getAttribute("w:val");
    if (v && !keys.includes(v)) keys.push(v);
  }
  return keys;
}

export function setCheckboxes(xml: string, values: Record<string, unknown>, dom: XmlDom): string {
  const doc = new dom.DOMParser().parseFromString(xml, "application/xml");
  let changed = false;
  for (const sdt of els(doc, "sdt")) {
    if (!isCheckboxSdt(sdt)) continue;
    const pr = firstChild(sdt, "sdtPr")!;
    const tag = firstChild(pr, "tag");
    const key = tag?.getAttributeNS(W, "val") || tag?.getAttribute("w:val");
    if (!key || !(key in values)) continue;
    const on = !!values[key];
    const cb = pr.getElementsByTagNameNS(W14, "checkbox")[0];
    const checked = cb.getElementsByTagNameNS(W14, "checked")[0];
    if (checked) checked.setAttributeNS(W14, "w14:val", on ? "1" : "0");
    const stateEl = cb.getElementsByTagNameNS(W14, on ? "checkedState" : "uncheckedState")[0];
    const hex = stateEl?.getAttributeNS(W14, "val") || stateEl?.getAttribute("w14:val") || (on ? "2612" : "2610");
    const glyph = String.fromCharCode(parseInt(hex, 16));
    const content = firstChild(sdt, "sdtContent");
    const ts = content ? els(content, "t") : [];
    if (ts.length) {
      ts[0].textContent = glyph;
      for (const t of ts.slice(1)) t.textContent = "";
    }
    changed = true;
  }
  return changed ? new dom.XMLSerializer().serializeToString(doc) : xml;
}
