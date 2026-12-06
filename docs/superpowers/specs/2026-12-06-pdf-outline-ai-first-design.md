# 章节识别 AI 化（移除本地层级推断）— 设计文档

- 日期：2026-12-06
- 状态：已评审（用户逐条确认：本地不写死章/节/小节规则；AI 判读每份资料自己的规则；容错错别字与编号不准）
- 前置：现有管线 = `parseDocument` 本地解析（编号规则 + 字号启发式预标 `#`）→ `organize_doc` 清理 → `recognize_outline` AI 结构识别（40K 切段、跨段携带已识别大纲）→ `merge_toc` 语义合并 → 目录预览确认 → `importChapterTree` 落库 → `extract_kp` 抽取
- 事故实证：2026-12-06 实测「跨国公司经营与管理-讲义.pdf」（83 页）：正文字号双峰（7.5pt×2043 行 46% + 9pt×1862 行 42%），字号中位数 7.5pt，L2 阈值 8.4pt 低于正常正文 9pt → **42% 正文行被本地误标 `##` 标题**，AI 收到「每行都是标题」的文本，无法识别真实目录。同目录另 3 份（单一/健康字号分布）正常——同一本地规则在不同资料上表现不可预测，即"写死"的失败模式

## 背景与目标

用户拍板的决策：

1. **本地插手过多**：字号→层级、编号→层级是两处"章/节/小节规则"的本地推断，不同资料规则不同（同一"一、"在不同资料里可能是第二级或第三级），不能写死
2. **AI 判读识别**：AI 先判断这份资料用什么编号/标题体系划分章、节、小节，再据此识别标题与层级
3. **容错资料错误**：资料常有错别字；编号常不准确（跳号、重复、错序、与层级矛盾）——识别不得被带偏

### 分工边界（本设计的核心）

| 职责 | 归属 | 理由 |
|---|---|---|
| 格式转换（pdf/docx/pptx→文本流）、阅读顺序（y 坐标聚行） | 本地 | 机械翻译；AI 收不到 PDF 原始字节 |
| 作者显式标记（md 的 `#`、docx 标题样式、pptx 标题占位符） | 本地原样透传 | 作者意图不是推断；prompt 已声明"# 是最强依据" |
| 章/节/小节规则、标题判定、层级归属 | **AI** | 逐资料不同；写死必翻车 |
| 标题定位（文本→offset） | 本地 | span 对齐靠逐字匹配，AI 报 offset 不可靠 |
| AI 输出校验（fail-loud） | 本地 | 防幻觉写坏章节树 |
| 字号/编号→层级推断 | **删除** | 本设计移除对象 |

## 1. 改动

### 1.1 `documentParser.ts`：移除本地层级推断

- 删除 `detectHeadingLevel`（编号→层级映射，"第X章"→L1 等）
- `parsePdf` 删除字号判定（median×1.12/×1.35）、封面过滤、居中短行兜底——PDF 的 contentText 变为纯文本行，`headings: []`
- `extractHeadingsFromMarkdown` 只认显式 `#` 标记（删 `detectHeadingLevel ||` 分支），仍用于 txt/md/docx（mammoth 已把 Word 标题样式映射成 `#`）/粘贴文本
- 保留：`aggregatePdfRows`、`pdfContentMargin`、`sortSlideNames`、`parsePptx`（标题占位符=作者意图，保留 `#` 标记）、行内 x 间隙补空格
- `Material.headings` 字段保留（兼容存量数据）；PDF 新解析存空数组

### 1.2 `recognize_outline` prompt：AI 判读规则 + 容错

- **先判规则**：先判断这份资料用什么编号/标题体系划分章、节、小节（如"第X章 > 1.1 > （1）"或"第X讲 > 一、 > （一）"）；文档开头有目录页时以目录页体现的层级体系为准，但目录页本身不是正文标题、不输出
- **编号容错**：编号只是参考、可能不准确（跳号、重复、错序、与层级矛盾）——层级按内容结构判断，按标题实际出现顺序输出，不得补造缺失编号、不得按编号合并或调序
- **错别字容错**：标题可能有错别字，`text` 必须逐字原文（供代码 span 定位），不得纠正/增删
- 保留：`#` 最强依据、跨段层级一致、不补造、空数组
- 跨段机制（`outlineExtract.ts:126` 携带前段大纲）不变——"规则"在首段或目录页确立，后续段沿用

### 1.3 `merge_toc` prompt：错别字纠正（限新节点）

- 判定规则新增：**新节点**标题有明显错别字 → 规范名取纠正后写法，错字写法进 `variants`；**已有规范节点名不改**（`importChapterTree` 对已有章节"不改名"是防漂移不变量，kp.ts:196；且 `parseMergeResponse` 不校验名字一致性——已有节点若被改名，预览显示纠正名→确认时 `normalizeChapterRef` 不中→静默建重章）
- 既有"规范名+variants"机制承载；无 schema 变更
- 残留限制（接受）：跨轮合并时若已有章节名含错字、新材料给正确写法，只进 variants 不改名，需用户手动改名（预览可改）

### 1.4 `MaterialPreviewModal`：优先显示 AI outline

- 目录结构块现读 `material.headings`（本地解析，PDF 将恒空）→ 改优先 `material.outline`（AI 识别，同形 `{text,level}[]`），outline 为空才回退 headings
- 展示结构不变（按 level 缩进）；存量资料的垃圾 headings 被 outline 遮蔽，无需数据迁移

## 2. 容错路径（错别字 / 编号不准）

| 错误 | ① 清理 | ② 识别 | ③ 合并 |
|---|---|---|---|
| 正文错别字 | `organize_doc` 已修（现状） | — | — |
| 标题行错别字 | PDF 无 `#` 标记按正文处理可修（与 contentText 保持一致） | `text` 逐字当前 contentText（span 对齐必中） | 新节点规范名取纠正写法，错字进 variants |
| 编号跳号/重复/错序 | 无影响 | 按内容结构判层级；不补号不并号 | 同节点语义判定，与编号无关 |

## 3. 兼容

- 无数据迁移；`Material.outline` 结构、`TocMapping`、`importChapterTree`、`extract_kp` 输入全部不变
- 存量资料旧 headings 保留（可能垃圾），预览优先 outline 后不再展示
- fnos 端共用 core，`parseDocument` 与 prompt 变更自动双端生效（打包见发版）

## 4. 测试与验收

- 单测（口径变化）：
  - `documentParser.test.ts`：删除旧「编号标题识别」套件（测 `detectHeadingLevel` 行为）；新增：显式 `#` 行按标记层级、纯文本编号行（第X章/X.X/一、/（一））不再推断、>40 字 `#` 行不认；pptx 标题占位符用例保留
  - `prompt.test.ts`：断言钉住新规则（先判规则/目录页为准/编号只是参考/错别字逐字/新节点纠正+已有不改名+variants）
  - `MaterialPreviewModal`：outline 优先、空 outline 回退 headings（jsdom）
- 离线回归：4 份 PDF（讲义/十页纸/学霸笔记/真题卷）跑 `parseDocument`——断言 `headings` 全空、contentText 无本地 `#` 行
- 全量：`vue-tsc --noEmit`（core+siyuan）→ `vitest run` → `build:web` + `build:plugin`
- 实机验收（用户真实讲义，含真实 AI 调用）：导入讲义 → 重新识别结构 → 目录预览应出 第X讲(L1) > 一、(L2) > （一）(L3) 且无正文句 → 确认落库 → 抽查 KP 归属

## 5. 明确不做（YAGNI）

- 页码边界标记（给 AI 的上下文增强）——实机验收若层级判不足再议
- outline 增加"纠正后文本"字段（schema 变更）——合并期规范名纠正足够
- AI 识别失败时的本地兜底识别——沿用 `outlineStatus=partial` + 手动建章路径
- `importChapterTree` 已有章节改名能力——防漂移不变量不动
- 旧版客户端兼容层（同版本同步约束即可）

## 6. 发版

- bug 修复（解析产物不可用），v0.5.13 → v0.5.14，走 AGENTS.md 标准发版流程（功能提交与版本 bump 分开、双端同发含 fnos `.fpk`）
