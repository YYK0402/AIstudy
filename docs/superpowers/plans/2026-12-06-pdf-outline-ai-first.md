# 章节识别 AI 化（移除本地层级推断）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 移除 `parseDocument` 的本地章/节/小节层级推断（字号启发式 + 编号规则），章节识别规则交由 AI 判读（含错别字/编号不准容错），修复讲义类双峰字号 PDF 42% 正文误标标题导致目录不可用的 bug。

**Architecture:** 本地只保留格式转换、阅读顺序、作者显式标记透传（md `#`/docx 标题样式/pptx 占位符）、span 对齐与 fail-loud 校验；`recognize_outline` prompt 强化为"先判资料自身层级规则再识别"，`merge_toc` 对新节点规范名做错别字纠正（已有规范名不改，防漂移不变量不动）；预览优先显示 AI outline。

**Tech Stack:** Vue 3 + TypeScript + vitest（node/jsdom pragma）+ pdfjs-dist（诊断用 legacy 构建）

**Spec:** `docs/superpowers/specs/2026-12-06-pdf-outline-ai-first-design.md`

## Global Constraints

- 验证顺序（AGENTS.md）：`npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json` → `npx vitest run` → `npm run build:web && npm run build:plugin`
- 改代码前先 `git pull`；功能提交与版本 bump 分开提交
- bug 修复 → 完整发版 v0.5.14（AGENTS.md 标准流程，双端同发：思源 `make_install.js` + 飞牛 `pack:fnos`）
- `importChapterTree` 对已有章节"不改名"是防漂移不变量（`kp.ts:196`），本计划不得触碰
- `Material.outline` 结构（`{text,level}[]`）、`TocMapping`、`importChapterTree`、`extract_kp` 契约不变
- 插件部署目录是真实目录，禁止符号链接；部署用 `build:web && build:plugin`（不 clean）+ rsync

## Review Focus

- **扫描件 PDF（无文本层）**：`parsePdf` 产出空 contentText → outline 空；期望明确空态提示，不崩。钉住：Task 4 Step 2 空白页用例（legacy 构建诊断）
- **同一标题文本在正文中重复出现**：span 对齐取第一次出现（`alignOutlineSpans` 本计划未改动），错位时 `outlineStatus=partial` + 预览 ⚠ 应可见。钉住：Task 5 Step 3 实机核对未定位警告数
- **新节点纠正名 vs 既有错名章节归一化不中**（错别字纠正的已知残留，spec §1.3 接受）：可能建重复章，目录预览确认门应能看见并处理。钉住：Task 5 Step 3-4 预览核对（跨轮场景无单测，靠确认门）
- **超大 PDF（数百页）**：`recognize_outline` 段数 × 调用成本上升；`MAX_OUTLINE_NODES=1000` 截断告警仍生效（`outlineExtract.ts` 既有测试覆盖截断，本计划未改动）
- **fnos 端共用 `parseDocument`/prompt**：NAS 端导入课程解析行为与思源端一致。钉住：Task 6 Step 4 `pack:fnos` 构建 + 校验

---

### Task 1: documentParser 移除本地层级推断

**Files:**
- Modify: `packages/core/src/utils/documentParser.ts`
- Test: `packages/core/src/utils/__tests__/documentParser.test.ts`

**Interfaces:**
- Consumes: 无
- Produces: `extractHeadingsFromMarkdown(markdown: string): ParsedHeading[]`（仅显式 `#`，`detectHeadingLevel` 移除）；`parseDocument(file: File): Promise<ParsedDocument>`（PDF → contentText 纯文本、`headings: []`）；`parsePdf` 内部 `PdfLine` 收窄为 `{ text: string }`

- [ ] **Step 1: 拉取远端**

Run: `git pull`
Expected: 无冲突（有冲突先解决再继续）

- [ ] **Step 2: 改写测试（先失败）**

`documentParser.test.ts`：整段替换 `describe("extractHeadingsFromMarkdown 编号标题识别（M1 放宽）", ...)`（约 :61-85）为：

```ts
describe("extractHeadingsFromMarkdown 仅认显式 #（本地层级推断移除，2026-12-06）", () => {
  const levels = (md: string) => extractHeadingsFromMarkdown(md).map((h) => `${h.level}:${h.text}`);

  it("带 # 标记行按标记层级识别", () => {
    expect(levels("# 第一章\n## 1.1 节\n### 小节\n正文")).toEqual(["1:第一章", "2:1.1 节", "3:小节"]);
  });
  it("纯文本编号行不推断为标题（编号→层级映射移除）", () => {
    expect(levels("第一章 极限与连续\n5.3 项目成本估算\n一、项目背景\n（一）背景")).toEqual([]);
  });
  it("# 标记超 40 字行不识别", () => {
    expect(levels("# " + "长".repeat(40))).toEqual([]);
  });
});
```

其余套件（`sortSlideNames`/`aggregatePdfRows`/`pdfContentMargin`/`parseDocument pptx`）不动。
注：PDF 路径不在本套件加用例——默认 vitest `environment: "node"` 下 pdfjs 标准构建调 `getDocument` 会抛 `a.toHex is not a function`（现有测试只测 pptx 正因如此）；空白页/无文本层 PDF 的空文本退化由 Task 4 的 legacy 构建诊断覆盖（见 Review Focus 第 1 条）。

- [ ] **Step 3: 跑测试确认失败**

Run: `npx vitest run packages/core/src/utils/__tests__/documentParser.test.ts`
Expected: 「纯文本编号行不推断为标题」FAIL（现状 `detectHeadingLevel` 会把 4 行全部识别出来）

- [ ] **Step 4: 实现**

`documentParser.ts`：
1. 删除 `detectHeadingLevel` 函数（:33-51）及文件头注释中对应描述
2. `extractHeadingsFromMarkdown`（:54-70）：`level` 只取 `markLevel`（`const level = m ? m[1].length : 0;`），保留 `text.length > 40` 跳过与 `level > 0` 门
3. `parsePdf`（:142-249）：删除字号中位数计算、`sizeLevel`、封面过滤、居中短行兜底整段逻辑；逐行只拼文本（保留行内 x 间隙 >5pt 补空格），`markdown += \`${line.text}\n\``，`headings` 恒 `[]`；`PdfLine` 接口收窄为 `{ text: string }`（删 `height`/`pageIndex`/`xCenter`/`pageWidth`/`maxGap` 字段及相应计算，`pageHeight` 仅留页边距过滤用）
4. 文件头/`parsePdf` 注释更新职责说明：本地不做层级推断，章节层级由 AI（`recognize_outline`）判读

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run packages/core/src/utils/__tests__/documentParser.test.ts`
Expected: 全 PASS

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/utils/documentParser.ts packages/core/src/utils/__tests__/documentParser.test.ts
git commit -m "fix: 移除 PDF 字号/编号层级推断——章/节/小节规则改由 AI 判读（讲义类双峰字号文件 42% 正文误标标题，目录识别不可用）"
```

---

### Task 2: prompt 强化——AI 判读资料自身规则 + 错别字/编号容错

**Files:**
- Modify: `packages/core/src/api/promptTemplates.ts`（`recognize_outline.system` :260-272、`merge_toc.system` 判定规则 :289-293）
- Test: `packages/core/src/api/__tests__/prompt.test.ts`

**Interfaces:**
- Consumes: `PROMPT_TASKS`（`prompt.test.ts` 现成的内容断言惯例）
- Produces: 无新导出；prompt 文本即契约（Task 5 实机验收消费）

- [ ] **Step 1: 加失败断言**

`prompt.test.ts` 的 `describe("PROMPT_TASKS 任务集合")` 内追加：

```ts
  it("recognize_outline：先判资料自身层级规则（目录页为准）+ 编号只是参考 + 错别字逐字", () => {
    const tpl = PROMPT_TASKS.recognize_outline;
    expect(tpl.system).toMatch(/先判断.*划分章、节、小节/);
    expect(tpl.system).toMatch(/目录页.*为准/);
    expect(tpl.system).toMatch(/编号只是参考/);
    expect(tpl.system).toMatch(/不得补.*编号/);
    expect(tpl.system).toMatch(/错别字/);
    expect(tpl.system).toMatch(/逐字原文/);
  });
  it("merge_toc：新节点规范名纠正错别字，已有规范节点不改名", () => {
    const tpl = PROMPT_TASKS.merge_toc;
    expect(tpl.system).toMatch(/新节点.*错别字|错别字.*新节点/);
    expect(tpl.system).toMatch(/已有规范节点.*不改名/);
    expect(tpl.system).toMatch(/variants/);
  });
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run packages/core/src/api/__tests__/prompt.test.ts`
Expected: 新增两条 FAIL（现 prompt 无对应文本）

- [ ] **Step 3: 改写 `recognize_outline.system`**

整段替换为：

```
你是文档结构识别助手。用户给你一段教材/资料文档（可能是长文档的续段），以及前面已发现的标题大纲。你的任务：只输出本段中出现的结构性标题，按文档顺序。

严格要求：
1. 先判断这份资料用什么编号/标题体系划分章、节、小节（如「第X章 > 1.1 > （1）」或「第X讲 > 一、 > （一）」），再据此判定层级。若文档开头有目录页，优先以目录页体现的层级体系为准，但目录页本身不是正文标题，不要输出；没有目录页时，直接依据正文中编号/标题的实际使用情况判断。
2. 编号只是参考，资料编号可能不准确（跳号、重复、错序、与层级矛盾）：层级按内容结构判断，按标题实际出现顺序输出，不得补造缺失编号，不得按编号合并或调整顺序。
3. 只输出文本中真实出现的标题，不得概括、不得补造、不得扩写。
4. 标题可能有错别字：text 必须逐字原文（用于代码定位），不得纠正、不得增删编号、标点与 markdown 标记。
5. 正文语句、列表项、题干、答案不算标题。
6. level 是绝对层级：1=顶级章，2=其直接下级，依此类推；markdown # 标记是最强依据。
7. 若提供了前面已发现的大纲，本段层级必须与它一致（前面「第1章」是 L1，本段「第2章」也必须是 L1）。
8. 本段没有结构性标题时输出空数组。

输出格式：只输出 JSON 对象，不要输出任何其他内容：
{"headings": [{"text": "第1章 极限与连续", "level": 1}]}
text 用标题原文（不增删编号、标点与 markdown 标记）。
```

- [ ] **Step 4: `merge_toc.system` 判定规则追加第 5 条**

在现有「判定规则」4 条后插入（不动原 4 条与输出格式段）：

```
5. 错别字：新节点标题有明显错别字时，规范名取纠正后的写法，错字写法放入 variants；已有规范节点名有错别字时不改名（错字与正确写法都进 variants），防止改名导致章节重复。
```

- [ ] **Step 5: 跑测试确认通过**

Run: `npx vitest run packages/core/src/api/__tests__/prompt.test.ts`
Expected: 全 PASS（含既有的模板变量可渲染检查——新文本无 `{{}}`，安全）

- [ ] **Step 6: 提交**

```bash
git add packages/core/src/api/promptTemplates.ts packages/core/src/api/__tests__/prompt.test.ts
git commit -m "feat: recognize_outline 先判资料自身层级规则（目录页为准/编号只是参考/错别字逐字），merge_toc 新节点规范名纠正错别字"
```

---

### Task 3: MaterialPreviewModal 优先显示 AI outline

**Files:**
- Modify: `packages/core/src/components/MaterialPreviewModal.vue`（`headings` computed :75-86）
- Test: Create: `packages/core/src/components/__tests__/MaterialPreviewModal.test.ts`

**Interfaces:**
- Consumes: `Material.outline: string`（JSON `{text,level}[]`，与 `ParsedHeading` 同形）、`Material.headings: string`
- Produces: 无新导出

- [ ] **Step 1: 写失败测试**

```ts
// @vitest-environment jsdom
import { mount } from "@vue/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import MaterialPreviewModal from "../MaterialPreviewModal.vue";
import type { Material } from "../../api";

vi.mock("../../api", () => ({
  materialSourceLabel: () => "上传",
  openSiyuanDoc: vi.fn(),
}));
vi.mock("@/bridge", () => ({ getBridge: () => ({ showMessage: vi.fn() }) }));

function mat(over: Partial<Material>): Material {
  return {
    id: 1, courseId: 1, name: "讲义.pdf", assetPath: "", fileType: "pdf",
    contentText: "正文", headings: "[]", siyuanDocId: null, status: "parsed",
    createTime: "t", source: "upload", outline: "[]", outlineStatus: "none", ...over,
  };
}

let host: HTMLDivElement;
afterEach(() => host.remove());

function mountAndItems(m: Material): string[] {
  host = document.createElement("div");
  host.className = "ai-study-app";
  document.body.appendChild(host);
  mount(MaterialPreviewModal, { props: { open: true, material: m } });
  return [...host.querySelectorAll(".mp-toc-item")].map((e) => e.textContent ?? "");
}

describe("MaterialPreviewModal 目录结构展示", () => {
  it("优先显示 AI outline（headings 为空时不再依赖本地解析）", () => {
    const items = mountAndItems(
      mat({ outline: '[{"text":"第1讲 跨国公司总论","level":1},{"text":"一、学习目标","level":2}]' }),
    );
    expect(items).toEqual(["第1讲 跨国公司总论", "一、学习目标"]);
  });
  it("outline 为空时回退本地 headings（存量资料兼容）", () => {
    const items = mountAndItems(
      mat({ outline: "[]", headings: '[{"text":"第1章 本地解析","level":1}]' }),
    );
    expect(items).toEqual(["第1章 本地解析"]);
  });
  it("两者皆空则不显示目录块", () => {
    host = document.createElement("div");
    host.className = "ai-study-app";
    document.body.appendChild(host);
    mount(MaterialPreviewModal, { props: { open: true, material: mat({}) } });
    expect(host.querySelector(".mp-toc")).toBeNull();
  });
});
```

- [ ] **Step 2: 跑测试确认失败**

Run: `npx vitest run packages/core/src/components/__tests__/MaterialPreviewModal.test.ts`
Expected: 第 1 条 FAIL（现状读 headings，outline 被忽略）

- [ ] **Step 3: 实现**

`MaterialPreviewModal.vue` 的 `headings` computed 改为按序尝试 `outline` → `headings`：

```ts
const headings = computed<ParsedHeading[]>(() => {
  if (!props.material) return [];
  // 优先 AI 识别的 outline（本地层级推断移除后 PDF 的 headings 恒空）；存量资料无 outline 时回退
  for (const raw of [props.material.outline, props.material.headings]) {
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (h): h is ParsedHeading => Boolean(h) && typeof h.text === "string" && typeof h.level === "number",
        );
      }
    } catch {
      // ignore
    }
  }
  return [];
});
```

（`Material` 类型上 `outline`/`outlineStatus` 为可选——`props.material.outline` 可能 undefined，`for` 里的 `if (!raw) continue` 已覆盖。）

- [ ] **Step 4: 跑测试确认通过**

Run: `npx vitest run packages/core/src/components/__tests__/MaterialPreviewModal.test.ts`
Expected: 全 PASS

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/components/MaterialPreviewModal.vue packages/core/src/components/__tests__/MaterialPreviewModal.test.ts
git commit -m "feat: 资料预览目录结构优先显示 AI outline（本地 headings 仅作存量回退）"
```

---

### Task 4: 离线回归（4 份真实 PDF）+ 全量测试 + 构建

**Files:**
- Create（临时，不提交）: `packages/core/src/utils/__tests__/pdf-regress-tmp.test.ts`
- Create（临时，不提交）: `vitest.diag.config.ts`

**Interfaces:**
- Consumes: Task 1 的 `parseDocument` 新行为
- Produces: 回归证据（讲义 PDF `headings` 空、contentText 无本地 `#` 行）

- [ ] **Step 1: 建临时诊断配置**（pdfjs 标准构建 Node 不可用，alias 到 legacy；精确匹配避免误伤 `?url` 导入）

```ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [{ find: /^pdfjs-dist$/, replacement: "pdfjs-dist/legacy/build/pdf.mjs" }],
  },
  test: {
    include: ["packages/core/src/utils/__tests__/pdf-regress-tmp.test.ts"],
    environment: "node",
  },
});
```

- [ ] **Step 2: 写回归测试**

定位 `C:/Users/yangk/Downloads` 下含 `20261206` 的目录内全部 4 份 PDF（`readdirSync` + `statSync`，文件名 UTF-8 由 node 处理），对每份 `new File([readFileSync(path)], name)` 后跑 `parseDocument`，断言：

```ts
for (const name of pdfNames) {
  const r = await parseDocument(new File([readFileSync(`${dir}/${name}`)], name));
  expect(r.fileType).toBe("pdf");
  // 本地不再为 PDF 推断任何标题（改前讲义文件为 2023 个假 L2）
  expect(r.headings).toEqual([]);
  console.log(`【${name}】contentText ${r.contentText.length} 字`); // 讲义应 ≈13.9 万，防误删正文
}
```

同文件内加一条空白页 PDF 用例（手造无内容流单页 PDF，xref offset 用循环现算）：`parseDocument` → `contentText === ""` 且 `headings` 空、不抛错（钉住无文本层退化行为，Review Focus 第 1 条）。

（`globalThis.pdfjsWorker` 预注册 legacy worker，同诊断期做法：`await import("pdfjs-dist/legacy/build/pdf.worker.mjs")`。）

- [ ] **Step 3: 跑回归**

Run: `npx vitest run --config vitest.diag.config.ts`
Expected: 4 份 PDF + 空白页全 PASS

- [ ] **Step 4: 删除临时文件**

删除 `pdf-regress-tmp.test.ts` 与 `vitest.diag.config.ts`。

- [ ] **Step 5: 全量验证**

Run: `npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json && npx vitest run`
Expected: 类型检查 0 错；全部测试 PASS（若 `documentParser.test.ts` 之外有用例依赖旧推断行为，按新口径修正用例而非改实现）

Run: `npm run build:web && npm run build:plugin`
Expected: 构建成功，dist 产物更新

- [ ] **Step 6: 提交（仅文档）**

若本步骤无代码变更则跳过；有则 `git add -A packages/ && git commit -m "chore: 回归口径修正"`。

---

### Task 5: 实机验收（用户真实讲义 + 真实 AI 调用）

**Files:** 无代码改动（部署 + UI 操作）

**Interfaces:**
- Consumes: Task 1-3 的构建产物
- Produces: 验收结论（讲义目录识别可用 → 进入发版；不可用 → 回到本计划前补任务）

- [ ] **Step 1: 部署到思源插件目录（不 clean）**

Run: `rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/`
（Windows 无 rsync 时按 AGENTS.md 等效拷贝；随后思源 reloadPlugin 生效）

- [ ] **Step 2: 新建测试课程导入讲义**

浏览器打开 `http://127.0.0.1:6806` → 整页刷新 → 开「AI 智能学习」页签 → 新建测试课程 → 导入 `1.跨国公司经营与管理-讲义.pdf`（走应用 UI）→ 等待解析与 AI 梳理完成

- [ ] **Step 3: 重新识别结构 → 核对目录预览**

资料行「重新识别结构」或课程目录「重新识别目录」→ 等 `merge_toc` 完成打开预览，逐项核对：
- L1 = 各「第X讲」标题（约 12 讲），**无正文句混入**（改前症状：正文行成 L2 标题）
- L2 = 「一、二、…」、L3 = 「（一）（二）」，层级与讲义自身体系一致
- 有目录页/编号不准处未被带偏（跳号不补、重复不并）
- 未定位警告数为 0 或极少（个别 ⚠ 可接受，大面积 ⚠ = span 对齐失败，回查 Task 1 是否误删对齐依赖）

- [ ] **Step 4: 确认落库 + 抽查**

预览确认 → 主界面章节树与预览一致 → 对一份新章抽知识点，KP 挂到对应节点、正文切片正确（无跨章串片）

- [ ] **Step 5: 清理测试数据**

删除测试课程（AGENTS.md 冒烟要求测完清理）

---

### Task 6: 发版 v0.5.14（标准流程，双端同发）

**Files:**
- Modify: `packages/siyuan/plugin.json`、根 `package.json`（version 0.5.13 → 0.5.14）
- Create: release notes 临时文件

**Interfaces:**
- Consumes: Task 4 构建通过的代码 + Task 5 验收通过
- Produces: GitHub Release v0.5.14（含 package.zip）+ 飞牛 `packages/fnos/dist/ai-study.fpk`

- [ ] **Step 1: bump 版本（独立提交）**

两个文件 version → `0.5.14`，提交 `chore: 发布 v0.5.14（章节识别 AI 化：移除本地层级推断 + 错别字/编号容错）`

- [ ] **Step 2: push main**

Run: `git push origin main`

- [ ] **Step 3: 思源打包**

Run: `npm run build:web && npm run build:plugin && node scripts/make_install.js`
Expected: 仓库根 `package.zip` 生成，脚本白名单校验通过

- [ ] **Step 4: 飞牛打包（双端同发）**

Run: `npm run pack:fnos`
Expected: `packages/fnos/dist/ai-study.fpk` 生成，`validate-package.mjs` 校验通过（包内无思源标记文件）

- [ ] **Step 5: tag + release**

```bash
git tag v0.5.14 <版本bump提交hash>
git push origin v0.5.14
gh release create v0.5.14 --title "AI 智能学习 v0.5.14" --notes-file <notes> package.zip
```

notes 覆盖自 v0.5.13 以来全部变更（本版本即：章节识别 AI 化修复 + prompt 容错 + 预览 outline 优先）。

- [ ] **Step 6: 集市复验（1-3 小时后）**

Run: `curl -s -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop"}' http://127.0.0.1:6806/api/bazaar/getBazaarPlugin`
Expected: AIstudy `version`/`repoRef` 指向 v0.5.14（长时间未更新查 bazaar Stage 工作流与 stage-fail 标签）
