# UI 整体重构设计（现代简洁 · 响应式 · 移动端）

- 日期：2026-11-15
- 状态：已与用户逐节确认（方向 / IA / 主题 / 强调色 / 窄屏 / 移动端档位 / 交付策略 / §1–§6 全节通过）
- 范围：纯 UI 层重构。stores / api / petal / 数据流 / 业务逻辑零改动

## 1. 背景与目标

现有视觉是「文学书卷风」（墨绿黑底 + 金色强调 + Fraunces/宋体衬线），与目标方向「现代简洁」相去较远；响应式仅 5 个 `@media`，移动端是组件换装（Sidebar↔TabBar）而非真响应式布局，768–1127px 中间地带无专门处理。

目标：

1. 全新视觉：中性生产力风（Notion/Linear/Raycast 式），双主题（默认跟随系统）
2. 真响应式：三断点布局（移动 / 窄屏图标栏 / 桌面完整侧栏）
3. 移动端兼容：思源手机端 webview（~375–430px）分级打磨
4. 风险可控：原型先行（学习首页 + 课程内容），用户确认后铺开

## 2. 关键决策（已确认）

| 决策点 | 结论 |
|---|---|
| 视觉方向 | A. 中性生产力风（弃衬线/金色，无衬线系统字体，平涂中性底） |
| 信息架构 | 保留：学习（首页/课程主页/课程内容/学习计划/开始学习）+ 练习（刷题/错题本/闪卡本/复习计划/知识图谱）+ 洞察（学习报告）+ 设置 |
| 主题 | 双主题 + 默认跟随系统（auto/浅/暗三态，手动选择 localStorage 持久化覆盖） |
| 强调色 | 靛紫（浅 `#4f46e5` / 深 `#818cf8`）；语义色绿/红/黄/蓝/青/紫保留现有色相→含义映射 |
| 窄屏 768–1099px | 侧栏自动变 56px 纯图标栏（hover tooltip，可手动展开/收起，持久化） |
| 移动端档位 | 一档重排（课程主页/课程内容/开始学习/刷题/错题本/闪卡）；二档可用底线（学习计划/复习计划/图谱/报告/设置） |
| 交付策略 | 原型先行：tokens+壳+两个原型页 → 用户验收 → 阶段 1 高频页 → 阶段 2 低频页+移动二档 |
| 发版 | 功能迭代，本地提交，不发版不推远端 |

## 3. 设计 Token 与视觉语言（§1）

### 3.1 色彩

| 角色 | 浅色 | 深色 |
|---|---|---|
| 页面底 `--as-bg` | `#fafafa` | `#0b0b0e` |
| 表面 `--as-bg-elev`（卡片/面板，沿用现有变量名） | `#ffffff` | `#141417` |
| 表面 2 `--as-bg-elev2`（卡内子区/hover，沿用现有变量名） | `#f4f4f5` | `#1c1c21` |
| 边框 / 弱边框 | `#e4e4e7` / `#efefef` | `#2a2a31` / `#1f1f24` |
| 文本 / 次 / 弱 | `#18181b` / `#52525b` / `#a1a1aa` | `#f4f4f5` / `#a1a1aa` / `#5b5b63` |
| 强调 `--as-accent`（主按钮/选中/品牌） | `#4f46e5`，hover `#4338ca`，soft `rgba(79,70,229,.08)`，line `rgba(79,70,229,.32)`，on-accent `#fff` | `#818cf8`，soft `rgba(129,140,248,.14)`，on-accent `#0b0b0e` |
| 语义：绿（对/掌握/完成） | `#16a34a` | 深色提亮档 |
| 语义：红（错/错误/归档警示） | `#dc2626` | 深色提亮档 |
| 语义：黄（预警/到期复习） | `#d97706` | 深色提亮档 |
| 语义：蓝（信息/资料） | `#2563eb` | 深色提亮档 |
| 语义：青 / 紫（现有数据分类沿用） | `#0d9488` / `#7c3aed` | 深色提亮档 |

深色语义色提亮原则：保持色相、亮度 +15%~20%（如绿 `#4ade80` 量级），精确值实施时定。

现有 `--as-green/--as-blue/--as-red/--as-yellow/--as-teal/--as-purple` 及 `*-soft` 变量全部重新赋值到新色板，变量名尽量保留以减少组件改动。

### 3.2 字体

- 正文/标题全面无衬线系统栈：`-apple-system, BlinkMacSystemFont, "SF Pro SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif`
- **弃用** Fraunces / Songti / STSong 衬线栈（`--as-font-display` 与 `--as-font-body` 合并为同一无衬线栈）
- mono（数字/代码）：`ui-monospace, "SF Mono", "JetBrains Mono", monospace`
- 字号 scale 收敛：11 / 12 / **13（正文，保持信息密度）** / 14 / 16 / 20（页标题）/ 24

### 3.3 形与影

- 圆角：6（sm）/ 8（基础）/ 12（大卡）/ pill
- 阴影仅两级：卡片 = 1px 边框即边界、**零阴影**；popover/modal = `0 8px 24px rgba(0,0,0,.12)`（深色主题无阴影）
- **删除**：背景光晕（z-0 层）、侧栏渐变 `--as-sidebar-bg`、顶栏渐变 → 全部平涂中性底
- 间距 scale 沿用：4/8/12/16/20/24
- z-index 层级约定沿用（30 行菜单 / 50 面板 / 100 下拉 / 300 通知 / 400 弹窗）

### 3.4 图标与动效

- 沿用现有内联 SVG 1.8 描边图标集（`navIcons` / `AppIcon`）
- 过渡 140ms ease-out（hover/active/弹层）；保留 `prefers-reduced-motion` 处理

### 3.5 基础组件（全部写 style.css，不引入 UI 库）

- `btn`：primary（accent 实底）/ secondary（surface+1px 边框）/ ghost（纯文字）/ danger；sm/md 两档
- `card`：surface + 1px 边框 + 8px 圆角 + 16px padding
- `badge`/`tag`、`segmented`（筛选 tabs）、`bottom-sheet`（由现有 more-sheet 机制抽出通用化）
- `modal` 沿用 teleport + mask 机制；空状态、骨架屏、toast/notify 结构沿用、样式重做

## 4. 壳布局：三断点（§2）

| 断点 | 侧栏 | 说明 |
|---|---|---|
| ≥1100px | 240px 完整侧栏 | 图标+文字、3 分组标题、顶部课程切换器、底部品牌+主题 |
| 768–1099px | 56px 纯图标栏 | hover tooltip；课程切换器变 popover；手动展开/收起按钮，状态持久化 localStorage |
| <768px | 无侧栏 | Topbar 课程 pill（现有机制）+ 底部 TabBar |

- Topbar：48px 高，下边框 + backdrop blur（沿用）；桌面右侧 = 今日任务 pill · 通知铃 · **主题切换（三态 auto→浅→暗 循环按钮，图标区分，默认 auto 跟随 `prefers-color-scheme`，手动选择持久化）**
- 移动端 Topbar 左侧课程 pill 沿用；TabBar 沿用现有 tabs +「更多」弹层组成，重样式，图标命中区 44px
- 断点实现：`useIsMobile`（<768，现有）不变；新增 `useIsNarrow`（768–1099）模块级单例，与 useIsMobile 同模式
- 课程切换器（桌面/窄屏顶部）、导航徽标（useTabBadges）逻辑不动，仅换样式容器

## 5. 原型页一：学习首页 HomeView（§3）

- **问候栏**（替代现有大 hero，压成一行）：左 = 问候语 18px semibold + 副标（n 门课程 · 提示语）；右 = 3 个紧凑统计 chip（连续 n 天 / 今日 n 分钟 / 近 7 天 n 分钟，1px 边框 pill）+ 28px 高 7 天迷你柱状 sparkline（accent 色，0 值灰）
- **我的课程** section：header 行 = 标题 16px + dim 提示 ｜右侧 = 筛选 tabs（segmented 化，含计数）+「导入课程包」secondary 按钮
- **课程卡**（`auto-fill minmax(280px,1fr)` 网格）：flat card
  - 顶行：40px 圆角 emoji tile（surface-2 底）+ 课程名 14px semibold + 标签（示例/已归档）
  - 描述 12px dim 两行截断
  - 进度：4px 细条（绿）
  - 底行：状态点+文字（●学习中 / ○暂无记录 / 已归档·只读）｜ghost 归档/恢复按钮｜「开始学习 →」accent 文字链靠右
- **示例卡**：虚线边框卡（与实卡区分），CTA「添加并开始学习 →」
- **新建卡**：虚线 + 加号
- **复习预测** metric 卡：保留 7 天 forecast 柱（细柱化，accent），与相邻 metric 卡 2 列网格（<900px 单列）
- 移动端首页 = CourseHomeView（现有行为不变，CourseHomeView 本身归阶段 1 打磨）

## 6. 原型页二：课程内容 CourseContentView（§4）

- **页头**：标题 20px + 描述 12px dim；右侧只留主操作「＋添加章节」（primary）
- **左栏「目录结构」**（300–340px）：
  - 卡内 header 只留「批量删除」模式开关 +「⋯更多」下拉（收纳：重新识别目录 / 导出知识点树 / 导入知识点树 / 从思源同步）——现有 7 按钮降为 2 入口
  - 树行：12px 圆角，hover surface-2；选中 = accent-soft 底 + accent 文字（去重指示条）；层级缩进 16px；拖拽排序、⋯ 行菜单沿用
- **右栏「知识点」**：行 = 掌握状态色点（语义色）+ 名称 13px + 右侧 ghost 图标操作 + 错题数 badge；卡内批量/AI 整理等动作沿用现有逻辑
- **资料区**（下）：资料卡（标题 + 状态 chip + 操作）重样式，结构不变
- **归档 banner**：red-soft 底 12px 圆角条（文案不变）
- **响应式**：内容区 <1100px 两栏 → 单列堆叠（目录卡在上，可折叠，默认展开）；移动端树行/KP 行 44px 命中区、图标操作 40×40

## 7. 移动端专项（§5）

**一档（重新排版）**：课程主页（= 移动端首页）、课程内容、开始学习、刷题、错题本、闪卡

- 单列布局，卡片全宽（页面边距 16px）
- 触控目标：行高 ≥44px，图标按钮命中区 40–44px
- 次级操作/详情统一底部弹层（通用 bottom-sheet）
- 刷题/闪卡底部操作条 sticky + `env(safe-area-inset-bottom)` 避让
- 防横向溢出：长英文行 `min-width:0` + 断词；字号 13 正文、关键数字 16–20

**二档（可用底线）**：学习计划、复习计划、知识图谱、学习报告、设置

- 单列不两栏、表格改卡列表、不溢出、点击目标 ≥40px，不做专属排版

## 8. 实施与验收（§6）

**阶段 0（原型，本设计直接交付）**

1. tokens 层重写：style.css 新变量集 + 主题三态（auto/浅/暗 + 持久化）+ 基础组件（btn/card/badge/segmented/bottom-sheet/空状态/骨架）
2. 壳：Sidebar 三断点（图标栏 + 手动展开）+ Topbar 主题三态切换 + TabBar 重样式 + `useIsNarrow` 组合式
3. HomeView + CourseContentView 桌面 + 移动重样式
4. 验收：`npx vue-tsc --noEmit`（siyuan + core 双 tsconfig）→ `npx vitest run`（1009 基线不回归）→ `npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/` + reloadPlugin → ego-browser 整页刷新冒烟 + **三档视口（1440/950/390）× 双主题截图交用户验收**

**阶段 1**（原型验收通过后）：CourseHomeView（桌面）/ StudyView / QuizView / WrongView / FlashcardsView + 移动端一档专项

**阶段 2**：ReviewView / GraphView / ReportView / SettingsView / StudyPlanView + 移动端二档 + 收尾（safe-area、溢出防护、细节）

**纪律**

- 每阶段本地提交（功能迭代不发版、不推远端、不 bump 版本）
- 主题三态持久化与 `useIsNarrow` 有单元测试；其余走冒烟
- 样式全部写 `packages/core/src/style.css`（项目约定，禁 scoped 组件样式）
- 不动 mount.ts 挂载根/adopt 机制、keep-alive 视图清单、stores/api/petal

## 9. 约束与风险

| 约束/风险 | 应对 |
|---|---|
| 嵌思源宿主 webview，宿主 chrome 不可控 | app 根 = 页签容器，样式作用域 `.ai-study-app` 不变 |
| 三宿主共享（siyuan/fnos/obsidian） | 新设计全部落 packages/core，无宿主专用代码 |
| 单一 style.css 重写体量大 | 先 tokens+壳 冒烟一次，再两个原型页；每阶段可回滚 |
| 单实例 DOM 迁移（findLiveRoot 按挂载根 class 检测） | 不改 `.ai-study-app` 根结构与 class |
| 主题从 2 态变 3 态 | 现有 `data-theme` 属性机制保留，新增 auto 语义；旧手动选择值兼容映射为对应固定态 |
| 原型页之外的页面在阶段 0 后仍用旧 token | 阶段 0 只改 token 赋值与壳/两原型页；旧页面引用同名变量（--as-*）自动获得新色板，版式旧样式在阶段 1/2 逐步替换——验收时以原型页与壳为准 |

## 10. 非目标（Out of Scope）

- 不改任何业务逻辑、数据流、stores、api、petal 读写
- 不新增依赖/UI 库
- 不做 Web 独立移动端（移动 = 思源手机端内嵌 webview）
- 不发版、不推远端（功能迭代策略）
