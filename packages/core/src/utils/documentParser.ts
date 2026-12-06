// 文档文本解析（前端）：读取 File，提取纯文本与作者显式标题标记
// 本地不做章/节/小节层级推断（字号/编号启发式已移除，2026-12-06）——
// 层级判定由 AI（recognize_outline）判读资料自身规则；本地只保留格式转换、
// 阅读顺序与作者显式标记（md # / docx 标题样式 / pptx 标题占位符）透传
import * as pdfjsLib from "pdfjs-dist";
import mammoth from "mammoth/mammoth.browser";
import JSZip from "jszip";
import { htmlTablesToMarkdown } from "./htmlTable";

// pdfjs-dist 需要设置 worker 路径；?url 导入 + assetsInlineLimit 使其编译为 data URL 字符串常量。
// 不用 new URL(..., import.meta.url)：IIFE 构建下 import.meta.url 被 shim 成字符串 "undefined"，
// 严格 URL 实现（新 Chromium/Node）对 new URL(绝对URL, 非法base) 直接抛 Invalid base URL，
// 且本模块被 UploadMaterialModal 静态引用 → bundle 顶层执行 → 整个前端白屏
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export interface ParsedHeading {
  level: number;
  text: string;
}

export interface ParsedDocument {
  name: string;
  fileType: string;
  /** markdown 文本（含标题层级，用于落库思源与 AI 抽取） */
  contentText: string;
  /** 标题结构（用于章节识别） */
  headings: ParsedHeading[];
}

interface ParsedContent {
  markdown: string;
  headings: ParsedHeading[];
}

/** 从 markdown 中提取显式 # 标题（作者/上游样式意图）；纯文本编号行不推断层级（规则归 AI 判读） */
export function extractHeadingsFromMarkdown(markdown: string): ParsedHeading[] {
  const headings: ParsedHeading[] = [];
  for (const line of markdown.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (!m) continue;
    const text = m[2].trim();
    if (!text || text.length > 40) continue;
    headings.push({ level: m[1].length, text });
  }
  return headings;
}

async function parseTxt(arrayBuffer: ArrayBuffer): Promise<ParsedContent> {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(arrayBuffer);
    if (text.includes("\uFFFD")) {
      try {
        text = new TextDecoder("gbk").decode(arrayBuffer);
      } catch {
        // 保留带替换符的 utf-8 结果
      }
    }
  } catch {
    text = new TextDecoder("gbk").decode(arrayBuffer);
  }
  return { markdown: text, headings: extractHeadingsFromMarkdown(text) };
}

export interface PdfRowPart {
  x: number;
  y: number;
  str: string;
  height: number;
  width: number;
}

/**
 * 按 y 坐标把 PDF 文本片段聚合成行（|Δy| < 3 视为同一行，行 y = 首个片段 y，保持插入序）。
 * 桶化：|Δy| < 3 ⇒ floor 桶号差 ≤ 1，只检查相邻 ±1 桶，避免 O(items × rows) 全扫。
 * 注意桶宽必须取 4（若取 3，y=132(桶43) 与 y=134(桶45) 差 2 却跨两个桶，会漏匹配）。
 */
export function aggregatePdfRows(parts: PdfRowPart[]): Array<{ y: number; parts: PdfRowPart[] }> {
  const rows: Array<{ y: number; parts: PdfRowPart[]; idx?: number }> = [];
  const bucket = new Map<number, Array<{ y: number; parts: PdfRowPart[]; idx?: number }>>();
  for (const p of parts) {
    const b = Math.floor(p.y / 4);
    // 与朴素全扫一致：取「插入序最早」的 |Δy|<3 行（同桶 ≤2 行，邻桶共 ≤6 候选）
    let row: { y: number; parts: PdfRowPart[]; idx?: number } | undefined;
    for (let nb = b - 1; nb <= b + 1; nb++) {
      for (const cand of bucket.get(nb) ?? []) {
        if (Math.abs(cand.y - p.y) < 3 && (!row || (cand.idx ?? 0) < (row.idx ?? 0))) row = cand;
      }
    }
    if (!row) {
      row = { y: p.y, parts: [], idx: rows.length };
      rows.push(row);
      const list = bucket.get(b);
      if (list) list.push(row);
      else bucket.set(b, [row]);
    }
    row.parts.push(p);
  }
  for (const r of rows) delete r.idx;
  return rows;
}

/** PDF 页眉/页脚过滤边距（L2）：页高的 8%、最小 40pt——固定 70pt 在大版面页面会误裁正文 */
export function pdfContentMargin(pageHeight: number): number {
  return Math.max(40, Math.round(pageHeight * 0.08));
}

async function parsePdf(arrayBuffer: ArrayBuffer): Promise<ParsedContent> {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  // 按阅读顺序聚合纯文本行（y 坐标降序 = 视觉从上到下）；
  // 不推断标题层级——字号/编号启发式已移除，层级由 AI（recognize_outline）判读
  const lines: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items as Array<{
      str?: string;
      transform?: number[];
      height?: number;
      width?: number;
    }>;
    // 页面高度，用于过滤页眉页脚
    const pageHeight = page.getViewport({ scale: 1 }).height;

    // 按 y 坐标聚合成行（y/4 桶化，O(items×桶内行数)）
    const rows = aggregatePdfRows(
      items
        .filter((it) => it.str && it.str.trim())
        .map((it) => ({
          y: it.transform?.[5] ?? 0,
          x: it.transform?.[4] ?? 0,
          str: it.str as string,
          height: Math.abs(it.transform?.[3] ?? it.height ?? 12),
          width: it.width ?? 0,
        }))
         .filter((it) => it.y <= pageHeight - pdfContentMargin(pageHeight) && it.y >= pdfContentMargin(pageHeight)),
    );
    // pdfjs 的 y 坐标从下往上（原点在左下角），降序排序 = 从上往下的视觉顺序
    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      row.parts.sort((a, b) => a.x - b.x);
      // 按 x 间隙补空格（词间距/表格多列），避免文字粘连
      let text = "";
      let prevRight: number | null = null;
      for (const p of row.parts) {
        if (prevRight !== null && p.x - prevRight > 5) {
          text += " ";
        }
        text += p.str;
        prevRight = p.x + p.width;
      }
      const trimmed = text.trim();
      if (trimmed) lines.push(trimmed);
    }
  }
  return { markdown: lines.join("\n"), headings: [] };
}

async function parseDocx(arrayBuffer: ArrayBuffer): Promise<ParsedContent> {
  // convertToMarkdown 将 Word 的标题样式映射为 # / ## 标题
  const result = await mammoth.convertToMarkdown({ arrayBuffer });
  const markdown = result.value;
  return { markdown, headings: extractHeadingsFromMarkdown(markdown) };
}

interface PptxShape {
  type: string;
  text: string;
}

function extractPptxShapes(xml: string): PptxShape[] {
  const shapes: PptxShape[] = [];
  const spRegex = /<p:sp[\s\S]*?<\/p:sp>/g;
  let m: RegExpExecArray | null;
  while ((m = spRegex.exec(xml))) {
    const sp = m[0];
    const typeMatch = sp.match(/<p:ph type=["']([^"']*)["']/);
    const type = typeMatch ? typeMatch[1] : "";
    // 按段落 <a:p> 提取，段落内 <a:t> 拼接，段落间换行分隔
    const paragraphs: string[] = [];
    const pRegex = /<a:p[\s\S]*?<\/a:p>/g;
    let pm: RegExpExecArray | null;
    while ((pm = pRegex.exec(sp))) {
      const pText = [...pm[0].matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)]
        .map((x) => x[1])
        .join("")
        .trim();
      if (pText) paragraphs.push(pText);
    }
    const text = paragraphs.join("\n");
    if (text) {
      shapes.push({ type, text });
    }
  }
  return shapes;
}

/** pptx 幻灯片文件名按页码数值排序（slide2 在 slide10 之前，字典序会颠倒） */
export function sortSlideNames(names: string[]): string[] {
  const num = (s: string) => Number(s.match(/^ppt\/slides\/slide(\d+)\.xml$/)![1]);
  return names.filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => num(a) - num(b));
}

async function parsePptx(arrayBuffer: ArrayBuffer): Promise<ParsedContent> {
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideNames = sortSlideNames(Object.keys(zip.files));
  let markdown = "";
  const headings: ParsedHeading[] = [];
  for (const name of slideNames) {
    const xml = await zip.files[name].async("string");
    const shapes = extractPptxShapes(xml);
    // 标题占位符优先；无占位符时用第一个形状作为标题（L4：只按引用排除标题形状本身，
    // 不用文本相等删形状——那会误删正文里与标题同名的合法内容）
    const titleShape =
      shapes.find((s) => s.type === "title" || s.type === "ctrTitle" || s.type === "subTitle") ??
      (shapes[0]?.text ? shapes[0] : undefined);
    const title = titleShape?.text;
    const bodies = shapes.filter((s) => s !== titleShape).map((s) => s.text);
    if (title) {
      markdown += `# ${title}\n\n`;
      headings.push({ level: 1, text: title });
    }
    if (bodies.length) {
      markdown += `${bodies.join("\n\n")}\n\n`;
    }
  }
  return { markdown: markdown.trim(), headings };
}

export function detectFileType(file: File): string {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "txt") return "txt";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (ext === "pptx") return "pptx";
  return ext || "unknown";
}

export async function parseDocument(file: File): Promise<ParsedDocument> {
  const arrayBuffer = await file.arrayBuffer();
  const fileType = detectFileType(file);
  let content: ParsedContent;
  switch (fileType) {
    case "txt":
    case "md":
      content = await parseTxt(arrayBuffer);
      break;
    case "pdf":
      content = await parsePdf(arrayBuffer);
      break;
    case "docx":
      content = await parseDocx(arrayBuffer);
      break;
    case "pptx":
      content = await parsePptx(arrayBuffer);
      break;
    default:
      content = {
        markdown: `[暂不支持解析该文件类型: .${fileType}]`,
        headings: [],
      };
  }
  // HTML 打印体 PDF 的文本层可能直接含 <table> 标记 → 转 markdown 表格（AI 抽取/预览同受益）
  return { name: file.name, fileType, contentText: htmlTablesToMarkdown(content.markdown), headings: content.headings };
}

export async function parseTextInput(text: string): Promise<ParsedDocument> {
  const clean = htmlTablesToMarkdown(text);
  return {
    name: `粘贴文本 ${new Date().toLocaleString("zh-CN")}`,
    fileType: "text",
    contentText: clean,
    headings: extractHeadingsFromMarkdown(clean),
  };
}
