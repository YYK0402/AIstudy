# UI 整体重构 · 阶段 0（原型）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 交付新设计系统（中性生产力风、双主题跟随系统、三断点壳）+ 学习首页/课程内容两个原型页重样式，截图交用户验收。

**Architecture:** 纯 UI 层重构：style.css 单一全局样式表重写 token 层（变量名保留、值全换），壳组件（Sidebar/Topbar/TabBar）支持三断点，两个原型视图模板微调 + 样式重做。主题 auto 语义从「按小时」改为「跟随系统 prefers-color-scheme」。stores/api/数据流零改动。

**Tech Stack:** Vue 3 + Pinia + vue-router + vitest(jsdom) + vue-tsc；样式全部在 `packages/core/src/style.css`（项目约定，禁 scoped 组件样式）；部署 `rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/` + reloadPlugin；冒烟用 ego-browser（禁 chrome-devtools）。

**Spec:** `docs/superpowers/specs/2026-11-15-ui-redesign-design.md`

## Global Constraints

- 纯 UI 层：不改 stores 业务逻辑、api、petal 读写、mount.ts 挂载根/adopt 机制、keep-alive 清单（`App.vue:63`）
- 样式只写 `packages/core/src/style.css`；不引入任何新依赖/UI 库
- 变量名尽量保留（`--as-*`），只换值——旧页面引用同名变量自动获得新色板
- 功能迭代：本地 commit（`feat:`/`refactor:` 前缀），**不 push、不 bump 版本、不 make_install**
- 每任务验证序：`npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json` → `npx vitest run` → 涉样式任务加 `npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/`
- reload：`curl -s -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop","params":["AIstudy"]}' http://127.0.0.1:6806/api/plugin/reloadPlugin`（期望 HTTP 200）
- 视觉验证统一：ego-browser 打开 `http://127.0.0.1:6806` → **整页刷新** → 点顶栏 `div[aria-label="AI 智能学习"]` 开页签（已有页签则直接 reload 应用页签）→ 验证 `.ai-study-app` 挂载 → 截图

---

### Task 1: 主题 auto 语义改为跟随系统（TDD）

现状：`stores/theme.ts` 的 auto 按 `themeForHour`（06:00–18:00 亮）判定；`Topbar.vue:279-294` 有 60s interval 重估。目标：auto = `prefers-color-scheme`，用 matchMedia change 事件替代轮询。

**Files:**
- Modify: `packages/core/src/stores/theme.ts`（整文件重写）
- Modify: `packages/core/src/stores/__tests__/theme.test.ts`
- Modify: `packages/core/src/components/Topbar.vue:279-294`（interval 块）

**Interfaces:**
- Consumes: `mount.ts:80-82` 的 `theme.setRoot(appRoot)` + `theme.apply()`（签名不变）；`Topbar.vue:60-63` 的 `theme.mode/theme.cycle()/theme.getEffective()`（签名不变）
- Produces: `effectiveTheme(mode: ThemeMode, systemIsDark: boolean): "light" | "dark"`；`systemPrefersDark(): boolean`；`ThemeMode = "auto" | "light" | "dark"`。删除 `themeForHour`/`DAY_START`/`DAY_END`（全仓库仅 theme.ts 与其测试引用，已 grep 确认）

- [ ] **Step 1: 改测试（先红）**

`packages/core/src/stores/__tests__/theme.test.ts` 第 4 行 import 改为 `import { effectiveTheme, useThemeStore } from "../theme";`（去掉 `themeForHour`）。

删除整个 `describe("themeForHour", ...)` 块（第 6–14 行）。

末尾 `describe("effectiveTheme", ...)` 块（第 79–86 行）替换为：

```ts
describe("effectiveTheme", () => {
  it("auto 跟随系统，手动模式恒等于 mode", () => {
    expect(effectiveTheme("auto", true)).toBe("dark");
    expect(effectiveTheme("auto", false)).toBe("light");
    expect(effectiveTheme("light", true)).toBe("light");
    expect(effectiveTheme("dark", false)).toBe("dark");
  });
});
```

中间 `describe("useThemeStore", ...)`（第 16–77 行）5 个用例全部保留不动。

- [ ] **Step 2: 跑测试确认红**

Run: `npx vitest run packages/core/src/stores/__tests__/theme.test.ts`
Expected: FAIL（`themeForHour` 已从 import 删除但实现文件还导出 → 实际是 effectiveTheme 签名不匹配导致断言失败）

- [ ] **Step 3: 重写 theme.ts**

`packages/core/src/stores/theme.ts` 整文件替换为：

```ts
import { defineStore } from "pinia";

export type ThemeMode = "auto" | "light" | "dark";

const STORAGE_KEY = "siyuan-ai-study-theme";

/** 纯函数：mode → 实际生效明暗（auto 跟随系统） */
export function effectiveTheme(mode: ThemeMode, systemIsDark: boolean): "light" | "dark" {
  return mode === "auto" ? (systemIsDark ? "dark" : "light") : mode;
}

/** 当前系统是否深色偏好（无 matchMedia 环境按浅色处理） */
export function systemPrefersDark(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function readMode(): ThemeMode {
  const v = localStorage.getItem(STORAGE_KEY);
  // 旧版本只存过 light/dark，天然兼容为手动模式
  return v === "auto" || v === "light" || v === "dark" ? v : "auto";
}

export const useThemeStore = defineStore("theme", {
  state: () => ({
    /** auto = 跟随系统；light/dark = 手动覆盖 */
    mode: readMode(),
    /** 本实例的挂载根（mount 时绑定）；多页签各自独立实例，
     *  全局 querySelector 会命中 DOM 中更早的（可能已隐藏的）实例导致切换「不生效」 */
    root: null as Element | null,
  }),
  actions: {
    /** 当前实际生效的明暗 */
    getEffective(): "light" | "dark" {
      return effectiveTheme(this.mode, systemPrefersDark());
    },
    setRoot(el: Element | null): void {
      this.root = el;
    },
    /** 循环切换：auto → light → dark → auto */
    cycle() {
      this.mode = this.mode === "auto" ? "light" : this.mode === "light" ? "dark" : "auto";
      localStorage.setItem(STORAGE_KEY, this.mode);
      this.apply();
    },
    apply() {
      const root = this.root;
      if (!root) {
        return;
      }
      if (this.getEffective() === "light") {
        root.setAttribute("data-theme", "light");
      } else {
        root.removeAttribute("data-theme");
      }
    },
  },
});
```

- [ ] **Step 4: Topbar interval 换 matchMedia 监听**

`Topbar.vue` 找到第 279–294 行块：

```ts
// 自动主题：每分钟重估一次，页签开着跨昼夜边界时自动切换明暗
let themeTimer: number | undefined;
onMounted(() => {
  loadStats();
  window.addEventListener(MODAL_OPEN_EVENT, onModalOpen);
  document.addEventListener("click", onDocClick);
  themeTimer = window.setInterval(() => {
    if (theme.mode === "auto") theme.apply();
  }, 60_000);
});
onBeforeUnmount(() => {
  window.removeEventListener(MODAL_OPEN_EVENT, onModalOpen);
  document.removeEventListener("click", onDocClick);
  window.clearInterval(themeTimer);
});
```

替换为（先读 `Topbar.vue:270-300` 确认上下文行号无漂移）：

```ts
// 自动主题：监听系统深浅色变化，页签开着切换系统主题时自动跟随
const systemDarkMq = window.matchMedia("(prefers-color-scheme: dark)");
const onSystemThemeChange = () => {
  if (theme.mode === "auto") theme.apply();
};
onMounted(() => {
  loadStats();
  window.addEventListener(MODAL_OPEN_EVENT, onModalOpen);
  document.addEventListener("click", onDocClick);
  systemDarkMq.addEventListener("change", onSystemThemeChange);
});
onBeforeUnmount(() => {
  window.removeEventListener(MODAL_OPEN_EVENT, onModalOpen);
  document.removeEventListener("click", onDocClick);
  systemDarkMq.removeEventListener("change", onSystemThemeChange);
});
```

- [ ] **Step 5: 测试绿 + 全量**

Run: `npx vitest run packages/core/src/stores/__tests__/theme.test.ts && npx vitest run`
Expected: 主题测试全过（8 用例：useThemeStore 5 + effectiveTheme 1 + 恢复模式 2 合并计算以实际为准）；全量 = 1007（1009 基线 − 2 个 themeForHour 用例删除，effectiveTheme 1→1 不变），记录实际值

- [ ] **Step 6: 类型检查 + 提交**

```bash
npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json
git add packages/core/src/stores/theme.ts packages/core/src/stores/__tests__/theme.test.ts packages/core/src/components/Topbar.vue
git commit -m "feat: 主题 auto 改为跟随系统深浅色（matchMedia 监听替代轮询）"
```

---

### Task 2: useIsNarrow 窄屏断点组合式（TDD）

**Files:**
- Create: `packages/core/src/composables/useIsNarrow.ts`
- Test: `packages/core/src/composables/__tests__/useIsNarrow.test.ts`

**Interfaces:**
- Produces: `useIsNarrow(): { isNarrow: Ref<boolean> }`，模块级单例，断点 `(min-width: 768px) and (max-width: 1099px)`。Task 5（Sidebar）消费。

- [ ] **Step 1: 写失败测试**

`packages/core/src/composables/__tests__/useIsNarrow.test.ts`（照抄 `useIsMobile.test.ts` 的 matchMedia 桩模式）：

```ts
// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

// matchMedia 桩：currentMatches 控制命中，changeHandlers 记录监听（模拟视口变化）
let currentMatches = false;
const changeHandlers = new Set<(e: { matches: boolean }) => void>();
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: (media: string) => ({
    matches: currentMatches,
    media,
    addEventListener: (_type: string, cb: (e: { matches: boolean }) => void) => changeHandlers.add(cb),
    removeEventListener: () => {},
    onchange: null,
    dispatchEvent: () => true,
  }),
});

async function fireChange() {
  for (const cb of changeHandlers) cb({ matches: currentMatches });
}

describe("useIsNarrow", () => {
  it("初始未命中：isNarrow 为 false", async () => {
    currentMatches = false;
    const { useIsNarrow } = await import("../useIsNarrow");
    const { isNarrow } = useIsNarrow();
    expect(isNarrow.value).toBe(false);
  });

  it("视口进入 768–1099px：change 事件后为 true，恢复后回 false；多消费方共享同一状态", async () => {
    const { useIsNarrow } = await import("../useIsNarrow");
    const first = useIsNarrow();
    currentMatches = true;
    await fireChange();
    expect(first.isNarrow.value).toBe(true);
    const second = useIsNarrow();
    expect(second.isNarrow.value).toBe(true);
    currentMatches = false;
    await fireChange();
    expect(first.isNarrow.value).toBe(false);
  });
});
```

- [ ] **Step 2: 跑测试确认红**

Run: `npx vitest run packages/core/src/composables/__tests__/useIsNarrow.test.ts`
Expected: FAIL（`../useIsNarrow` 模块不存在）

- [ ] **Step 3: 实现**

`packages/core/src/composables/useIsNarrow.ts`（照 `useIsMobile.ts` 单例模式）：

```ts
import { ref, type Ref } from "vue";

// 断点：窄屏 768–1099px（桌面窄页签/iPad 分屏 → 侧栏变纯图标栏）
const NARROW_QUERY = "(min-width: 768px) and (max-width: 1099px)";

// 模块级单例：与 useIsMobile 同模式，所有消费方共享一个 matchMedia 实例
let isNarrow: Ref<boolean> | null = null;

export function useIsNarrow(): { isNarrow: Ref<boolean> } {
  if (isNarrow == null) {
    const mq = window.matchMedia(NARROW_QUERY);
    isNarrow = ref(mq.matches);
    mq.addEventListener("change", (e) => {
      isNarrow!.value = e.matches;
    });
  }
  return { isNarrow };
}
```

- [ ] **Step 4: 测试绿**

Run: `npx vitest run packages/core/src/composables/__tests__/useIsNarrow.test.ts`
Expected: PASS（2 用例）

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/composables/useIsNarrow.ts packages/core/src/composables/__tests__/useIsNarrow.test.ts
git commit -m "feat: useIsNarrow 窄屏断点组合式（768–1099px）"
```

---

### Task 3: style.css token 层重写 + 删氛围/渐变

**Files:**
- Modify: `packages/core/src/style.css:1-95`（token 块：暗色 base + 浅色 `data-theme="light"` + 字号/圆角变量）
- Modify: `packages/core/src/style.css:197-205`（背景颗粒+光晕块，删除）
- Modify: `packages/core/src/style.css:376`（.btn.primary 渐变 → 纯色，归 Task 4，本任务先不动）

**Interfaces:**
- Produces: 全套 `--as-*` 变量新值（变量名不变，Task 4–8 与全部旧页面自动消费）。关键新值：强调色 `--as-accent` 暗 `#818cf8`/浅 `#4f46e5`；圆角 `--as-radius: 8px`、`--as-radius-sm: 6px`、新增 `--as-radius-lg: 12px`。

- [ ] **Step 1: 重写 token 块**

`style.css:1-95` 中 `.ai-study-app { ... }` 的变量区替换为（保留文件首行 `.ai-study-app {` 与 `user-select` 两行、`container-type: inline-size;` 及其上方注释、z-index 约定注释行 49）：

```css
  --as-bg: #0b0b0e;
  --as-bg-elev: #141417;
  --as-bg-elev2: #1c1c21;
  --as-bg-hover: #232329;
  --as-border: #2a2a31;
  --as-border-soft: #1f1f24;
  --as-text: #f4f4f5;
  --as-text-dim: #a1a1aa;
  --as-text-faint: #5b5b63;
  --as-accent: #818cf8;
  --as-accent-strong: #a5b4fc;
  --as-accent-soft: rgba(129, 140, 248, 0.14);
  --as-accent-line: rgba(129, 140, 248, 0.4);
  --as-green: #4ade80;
  --as-green-soft: rgba(74, 222, 128, 0.13);
  --as-green-line: rgba(74, 222, 128, 0.4);
  --as-blue: #60a5fa;
  --as-blue-soft: rgba(96, 165, 250, 0.13);
  --as-blue-line: rgba(96, 165, 250, 0.4);
  --as-red: #f87171;
  --as-red-soft: rgba(248, 113, 113, 0.13);
  --as-red-line: rgba(248, 113, 113, 0.4);
  --as-yellow: #fbbf24;
  --as-teal: #2dd4bf;
  --as-purple: #c4b5fd;
  --as-purple-soft: rgba(196, 181, 253, 0.14);
  --as-purple-line: rgba(196, 181, 253, 0.42);
  --as-font-display: -apple-system, BlinkMacSystemFont, "SF Pro SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --as-font-body: -apple-system, BlinkMacSystemFont, "SF Pro SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  --as-font-mono: ui-monospace, "SF Mono", "JetBrains Mono", "Menlo", monospace;
  --as-radius: 8px;
  --as-radius-sm: 6px;
  --as-radius-lg: 12px;
  /* 字号 scale（正文 13px） */
  --as-fs-xs: 11px;
  --as-fs-sm: 12px;
  --as-fs-md: 13px;
  --as-fs-lg: 14px;
  --as-fs-title: 20px;
  --as-fs-h: 24px;
  /* 间距 scale */
  --as-gap-xs: 4px;
  --as-gap-sm: 8px;
  --as-gap-md: 12px;
  --as-gap-lg: 16px;
  --as-gap-xl: 20px;
  --as-gap-2xl: 24px;
  --as-on-accent: #0b0b0e;
  --as-sidebar-bg: #0e0e11;
  --as-topbar-bg: rgba(11, 11, 14, 0.7);
  --as-badge: #dc2626;
  --as-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
```

`.ai-study-app[data-theme="light"] { ... }`（原 61–95 行）变量区替换为：

```css
  --as-bg: #fafafa;
  --as-bg-elev: #ffffff;
  --as-bg-elev2: #f4f4f5;
  --as-bg-hover: #ececee;
  --as-border: #e4e4e7;
  --as-border-soft: #efefef;
  --as-text: #18181b;
  --as-text-dim: #52525b;
  --as-text-faint: #a1a1aa;
  --as-accent: #4f46e5;
  --as-accent-strong: #4338ca;
  --as-accent-soft: rgba(79, 70, 229, 0.08);
  --as-accent-line: rgba(79, 70, 229, 0.32);
  --as-green: #16a34a;
  --as-green-soft: rgba(22, 163, 74, 0.1);
  --as-green-line: rgba(22, 163, 74, 0.35);
  --as-blue: #2563eb;
  --as-blue-soft: rgba(37, 99, 235, 0.1);
  --as-blue-line: rgba(37, 99, 235, 0.35);
  --as-red: #dc2626;
  --as-red-soft: rgba(220, 38, 38, 0.1);
  --as-red-line: rgba(220, 38, 38, 0.35);
  --as-yellow: #d97706;
  --as-teal: #0d9488;
  --as-purple: #7c3aed;
  --as-purple-soft: rgba(124, 58, 237, 0.1);
  --as-purple-line: rgba(124, 58, 237, 0.35);
  --as-on-accent: #ffffff;
  --as-sidebar-bg: #f7f7f8;
  --as-topbar-bg: rgba(250, 250, 250, 0.7);
  --as-badge: #dc2626;
  --as-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
```

注意：浅色块原有的 `--as-font-*`、`--as-radius*`、`--as-fs-*`、`--as-gap-*`、`color-scheme` 行：字体/圆角/字号/间距只保留在 base 块（浅色块原本就没有覆盖字体字号，检查原 61–95 行确认无遗漏删除）；两个块各自保留 `color-scheme: dark;` / `color-scheme: light;`。

- [ ] **Step 2: 删背景氛围块**

删除 `style.css:197-205` 的「背景氛围：细腻的颗粒 + 顶部光晕」整块（含 `::before` 的 `radial-gradient` 两条 + 颗粒 `url()` 数据 URI，具体行界以 `grep -n "光晕\|颗粒" packages/core/src/style.css` 输出为准，删到该 selector 块结束 `}` 为止）。

- [ ] **Step 3: 构建 + 部署 + 视觉验证（全应用换色生效）**

```bash
npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/
curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop","params":["AIstudy"]}' http://127.0.0.1:6806/api/plugin/reloadPlugin
```

ego-browser：打开 `http://127.0.0.1:6806` 应用页签 → 整页刷新 → 验证 `.ai-study-app` 挂载（`[...document.querySelectorAll("div")].find((n) => n.__vue_app__)` 非空）→ 学习首页截图（桌面 1440 宽，当前主题）。
Expected: 全应用（含未重样式的刷题/图谱等页）已切到新色板——近黑中性底 + 靛紫强调，无金色/墨绿；无背景光晕。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/style.css
git commit -m "refactor: UI 重构 token 层（中性色板+靛紫强调+无衬线，删背景氛围）"
```

---

### Task 4: 基础组件重样式（btn/card/tag/弹层/硬编码色审计）

**Files:**
- Modify: `packages/core/src/style.css`（`.card` 345 起、`.btn` 363–383、`.tag` 386 起、`.row-menu`/`.notify-panel` 弹层、`.theme-toggle` 97–109、`.progress` 1713 起「进度条」节、`.empty-state`/骨架 1833 起；全文件 47 处硬编码 hex）

**Interfaces:**
- Consumes: Task 3 的新 token
- Produces: 统一基础组件视觉（Task 5–8 的页面样式依赖）

- [ ] **Step 1: btn 重样式**

`.btn`（363 起）：`border-radius: var(--as-radius-sm);`（原 7px 左右值统一）；`.btn.primary`（376）：`background: var(--as-accent);`（**删掉 `linear-gradient(135deg, ...)`**），`border-color: transparent; color: var(--as-on-accent); font-weight: 500;`；`.btn.primary:hover` 删 `filter: brightness()` 改 `background: var(--as-accent-strong);`；其余（hover/active/disabled/ghost/sm）值引用 token 不变。

- [ ] **Step 2: card/tag/弹层**

`.card`（345）：`background: var(--as-bg-elev); border: 1px solid var(--as-border-soft); border-radius: var(--as-radius);`（若原为 `--as-radius` 10px 变量则自动生效，只确认无硬编码）。`.tag`（386 起）各状态色已走 token，只改 `border-radius: 999px`（原 12px pill 值可留）。`.row-menu`（1738）/`.notify-panel`（121 起）：`border-radius: var(--as-radius); box-shadow: var(--as-shadow);`（值已走 token，确认 `--as-shadow` 新值生效）。`.theme-toggle`（97–109）：`width/height: 32px; border-radius: var(--as-radius-sm);`。

- [ ] **Step 3: 硬编码 hex 审计**

```bash
grep -n "#[0-9a-fA-F]\{6\}\|#[0-9a-fA-F]\{3\}\b" packages/core/src/style.css
```

逐条处理（47 处）：色值类 → 换成对应 `--as-*` 变量或按 Task 3 色板换算（白 `#fff` 保留；黑半透明阴影 `rgba(0,0,0,x)` 保留）；`rgba(227,185,94,...)`/`rgba(127,192,140,...)` 等旧金/绿氛围色 → 换 `--as-accent-soft`/`--as-green-soft`。已知位置：417（.hero 渐变，本任务改为 `background: var(--as-bg-elev);` 去渐变）、1269（`.cc-progress .bar i` 渐变 → `background: var(--as-green);`）、1450（`.chat-head .ai-avatar` 渐变 → `background: var(--as-accent);`）。处理完后复跑同一 grep，剩余应只有 `#fff`/`#000`/rgba 黑阴影/注释。

- [ ] **Step 4: 验证**

```bash
npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json && npx vitest run
npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/ && curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop","params":["AIstudy"]}' http://127.0.0.1:6806/api/plugin/reloadPlugin
```

ego 整页刷新 → 首页截图（1440）：按钮/卡片/徽章/进度条为 flat 中性风，无渐变按钮。
Expected: 截图正常、无控制台报错（`list_console_messages` 无 error）。

- [ ] **Step 5: 提交**

```bash
git add packages/core/src/style.css
git commit -m "refactor: 基础组件 flat 化（btn/card/tag/弹层，清硬编码色）"
```

---

### Task 5: Sidebar 三断点（完整/图标栏/无）

**Files:**
- Modify: `packages/core/src/components/Sidebar.vue`（模板 + script）
- Modify: `packages/core/src/style.css:212-297`（「侧边栏」节）+ 文件尾新增窄屏规则

**Interfaces:**
- Consumes: `useIsNarrow()`（Task 2）、`navIcons`（现有）、`courseStore`/`modalStore`（现有）
- Produces: 视觉上的三断点侧栏（Task 9 截图验收）

- [ ] **Step 1: 模板改动**

`Sidebar.vue`：

1) 根元素 `<aside class="sidebar">` 改为：

```html
<aside class="sidebar" :class="{ narrow: isNarrow, expanded: isNarrow && narrowExpanded }">
```

2) 现有 brand 块（`<div class="brand">` 起 6 行，内层 `<div>` 无 class）整块替换为：

```html
    <div class="brand">
      <div class="brand-mark">
        <img :src="logoUrl" alt="" aria-hidden="true" />
      </div>
      <div class="brand-text">
        <div class="brand-name">研习</div>
        <div class="brand-sub">AI 智能学习</div>
      </div>
      <button v-if="isNarrow" type="button" class="brand-expand" :title="narrowExpanded ? '收起侧栏' : '展开侧栏'" @click="toggleNarrowExpand">
        {{ narrowExpanded ? "‹" : "›" }}
      </button>
    </div>
```

3) `<nav class="nav">` 内 `router-link`（第 28–31 行附近，`class="nav-item"`）加 `:title="item.label"`。

4) script 增加：

```ts
import { useIsNarrow } from "../composables/useIsNarrow";
const { isNarrow } = useIsNarrow();
const NARROW_EXPAND_KEY = "aiStudy.sidebarNarrowExpanded";
const narrowExpanded = ref(localStorage.getItem(NARROW_EXPAND_KEY) === "1");
function toggleNarrowExpand() {
  narrowExpanded.value = !narrowExpanded.value;
  localStorage.setItem(NARROW_EXPAND_KEY, narrowExpanded.value ? "1" : "0");
}
```

（`ref` 已在现有 import 中则不重复；`Sidebar.vue` script 现有 import 以实读为准。）

- [ ] **Step 2: CSS 窄屏规则**

「侧边栏」节（212–297）现有值走 token 的确认后，在文件尾部（移动端节之前）新增：

```css
/* ===== 窄屏侧栏（768–1099px 纯图标栏）===== */
.sidebar.narrow { width: 56px; }
.sidebar.narrow .lbl,
.sidebar.narrow .nav-section,
.sidebar.narrow .brand-text,
.sidebar.narrow .course-select .name,
.sidebar.narrow .course-select .chev { display: none; }
.sidebar.narrow .brand { justify-content: center; }
.sidebar.narrow .nav-item { justify-content: center; }
.sidebar.narrow .badge { top: 4px; right: 8px; transform: scale(0.8); }
.sidebar.narrow .course-select { justify-content: center; padding: 6px 0; }
.sidebar.narrow .course-dropdown { left: calc(100% + 6px); top: 0; }
.sidebar.narrow .sidebar-foot { justify-content: center; }
.brand-expand {
  display: none;
  width: 24px; height: 24px;
  border: 1px solid var(--as-border);
  border-radius: var(--as-radius-sm);
  background: var(--as-bg-elev);
  color: var(--as-text-dim);
  cursor: pointer;
  font-size: 14px; line-height: 1;
}
.brand-expand:hover { border-color: var(--as-accent-line); color: var(--as-accent); }
.sidebar.narrow .brand { flex-direction: column; align-items: center; gap: 8px; }
.sidebar.narrow .brand-expand { display: grid; place-items: center; }
.sidebar.narrow.expanded { width: 240px; }
.sidebar.narrow.expanded .lbl { display: inline; }
.sidebar.narrow.expanded .nav-section { display: block; }
.sidebar.narrow.expanded .brand-text { display: block; }
.sidebar.narrow.expanded .course-select .name { display: inline; }
.sidebar.narrow.expanded .course-select .chev { display: inline; }
.sidebar.narrow.expanded .brand { flex-direction: row; justify-content: flex-start; }
.sidebar.narrow.expanded .nav-item { justify-content: flex-start; }
```

- [ ] **Step 3: 验证（三视口）**

```bash
npx vue-tsc --noEmit -p packages/core/tsconfig.json && npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/ && curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop","params":["AIstudy"]}' http://127.0.0.1:6806/api/plugin/reloadPlugin
```

ego 整页刷新后，用 CDP 设视口（`page.cdp()` 或 `task.cdp()` 发 `Emulation.setDeviceMetricsOverride`；不可用则 `Emulation.setDeviceMetricsOverride` 走 task 级 cdp 会话）分别截：
- 1440×900：完整侧栏（图标+文字）
- 950×800：56px 图标栏；hover 任意图标出原生 title tooltip；点 › 展开变 240px、刷新后保持展开（localStorage）
- 390×844：无侧栏 + 底部 TabBar
Expected: 三档符合预期，无布局破损/横向滚动条。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/components/Sidebar.vue packages/core/src/style.css
git commit -m "feat: 侧栏三断点（完整/纯图标栏可手动展开/移动端隐藏）"
```

---

### Task 6: Topbar + 移动端 TabBar/弹层重样式

**Files:**
- Modify: `packages/core/src/style.css:298-334`（「主区域」节：topbar）、`:2053-2193`（移动端 TabBar/弹层/课程入口/触控目标各节）

**Interfaces:**
- Consumes: Task 3/4 token 与基础组件
- Produces: 48px 顶栏 + 44px 触控 TabBar（Task 9 截图）

- [ ] **Step 1: Topbar**

「主区域」节 `.topbar`：`height: 48px;`（原值以实读为准）、`border-bottom: 1px solid var(--as-border-soft);`、`background: var(--as-topbar-bg); backdrop-filter: blur(8px);`（沿用现有 blur 机制）。`.topbar-today .metric`：文字 12px、数字 accent 色。面包屑 `.crumbs`：13px，当前页 500 字重。

- [ ] **Step 2: TabBar + more-sheet**

2053–2095 节 `.tabbar`/`.tab`：`.tab { min-height: 44px; }`、图标 21px、`.t-lbl { font-size: 10px; }`、active 态 = accent 色图标 + accent-soft 圆角 pill 底（`border-radius: 999px; padding: 2px 10px;`）。2096–2145 节 `.more-mask`/`.more-sheet`：sheet `background: var(--as-bg-elev); border-top: 1px solid var(--as-border); border-radius: 16px 16px 0 0;`、`.more-item { min-height: 48px; }`。2165–2186 节移动端课程入口 pill：12px、边框 pill。2187 起「内容区与触控目标」节：按 Task 3 色板核一遍值。

- [ ] **Step 3: 验证**

同 Task 5 Step 3 的构建/reload 命令。ego 截图：390×844 首页（TabBar 44px、active pill）+ 点「更多」弹层截图。
Expected: 移动端壳符合 spec §2/§5，无溢出。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/style.css
git commit -m "refactor: 顶栏 48px + 移动端 TabBar/弹层重样式"
```

---

### Task 7: 学习首页 HomeView 重样式

**Files:**
- Modify: `packages/core/src/views/HomeView.vue:8-17`（hero 块）、`:44`（cc-icon 内联底色）
- Modify: `packages/core/src/style.css:413-499`（「首页看板」节）

**Interfaces:**
- Consumes: Task 3–4 token/基础组件；`ProgressBar`（`.progress i`）、`StudyTaskRow`（1680 节）
- Produces: 原型页一视觉（Task 9 截图）

- [ ] **Step 1: hero 模板改 chip 行**

`HomeView.vue` 第 8–17 行 hero 块替换为（数据绑定不变，仅结构改 chip）：

```html
    <div class="hero">
      <div class="greet">{{ greeting }}，专心者<small>{{ courseStore.courses.length }} 门课程 · 点击课程卡片开始学习</small></div>
      <div class="hero-chips">
        <span class="chip"><b>{{ streakDays }}</b>连续学习</span>
        <span class="chip"><b>{{ todayMin }}</b>今日（分钟）</span>
        <span class="chip"><b>{{ weekMin }}</b>近 7 天（分钟）</span>
        <div class="mini-bars" title="近 7 天学习时长">
          <div v-for="d in trendDaily" :key="d.date" class="mb" :class="{ zero: d.seconds === 0 }" :style="{ height: trendBarH(d.seconds) }"></div>
        </div>
      </div>
    </div>
```

第 44 行 `style="background:var(--as-accent-soft)"`（cc-icon）改为 `style="background:var(--as-bg-elev2)"`。

- [ ] **Step 2: 「首页看板」节 CSS**

`.hero`：`display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: 20px;`（删原 hero 大块的 padding/渐变背景，含 417 行残留渐变若 Step 4-3 未清则在此确认）。
新增：

```css
.hero .greet { font-size: 18px; font-weight: 600; color: var(--as-text); }
.hero .greet small { display: block; margin-top: 2px; font-size: 12px; font-weight: 400; color: var(--as-text-faint); }
.hero-chips { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.chip { display: inline-flex; align-items: baseline; gap: 5px; padding: 4px 12px; border: 1px solid var(--as-border); border-radius: 999px; background: var(--as-bg-elev); font-size: 12px; color: var(--as-text-dim); }
.chip b { font-size: 15px; font-weight: 600; color: var(--as-text); font-variant-numeric: tabular-nums; }
.mini-bars { display: flex; align-items: flex-end; gap: 3px; height: 28px; padding: 0 4px; }
.mini-bars .mb { width: 5px; border-radius: 2px; background: var(--as-accent); opacity: 0.85; }
.mini-bars .mb.zero { background: var(--as-border); opacity: 1; }
```

原 `.hero-stats`/`.streak` 规则删除（模板已不用）。`.course-card`（413–499 节内）：flat（`background: var(--as-bg-elev); border: 1px solid var(--as-border-soft); border-radius: var(--as-radius); padding: 16px;`，hover `border-color: var(--as-border);`）；`.cc-name` 14px 600；`.cc-desc` 12px `--as-text-faint` 两行截断（`display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;`）；`.cc-progress .progress { height: 4px; }`；`.cc-go` accent 色 12px。`.sample`/`.add` 卡：`border-style: dashed;`。`.home-metrics`：`grid-template-columns: repeat(2, minmax(0, 1fr));`（现有 860px 断点改 900px 单列）；`.fb-bar` accent 色细柱（宽度 14px、radius 2）。

- [ ] **Step 3: 验证**

构建/reload（同 Task 5 Step 3 命令）。ego 截图：1440 首页（问候行 + chip + 课程卡网格 + 复习预测 2 列）、950 首页（指标单列）、390 首页（= CourseHomeView，仅确认无破损）。
Expected: 首页为 flat 中性风，hero 单行 chip，无金色残留。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/views/HomeView.vue packages/core/src/style.css
git commit -m "feat: 学习首页重样式（chip 问候行 + flat 课程卡）"
```

---

### Task 8: 课程内容 CourseContentView 重样式

**Files:**
- Modify: `packages/core/src/views/CourseContentView.vue`（页头 3 行、目录卡 h3 17–30 行、树 div 37 行、script 增 2 ref + isMobile）
- Modify: `packages/core/src/style.css`（`.page-title` 335–412 节内、`.two-col`、章节树节 500–535、知识点列表节 536–619、资料库相关、文件尾移动端新增）

**Interfaces:**
- Consumes: `.row-more`/`.row-menu`（1731 节，现有）、`ChapterTreeRow`（`.tree-node .row`）、Task 3–4 token
- Produces: 原型页二视觉（Task 9 截图）

- [ ] **Step 1: 页头 + 目录卡 h3 模板**

1) 第 3 行页头替换为（「＋ 添加章节」从 h3 移入页头）：

```html
    <div class="page-title">
      <h1>课程内容</h1><div class="desc">章节 · 单元 · 知识点 · 关联资料</div>
      <button v-if="!archived" class="btn primary sm" :disabled="!currentCourseId()" @click="addTopChapter">＋ 添加章节</button>
    </div>
```

2) 目录卡 h3（17–30 行）：删除原「重新识别目录」（20–22）、「导出知识点树」（26）、「导入知识点树」（27）、「从思源同步」（28）四个按钮与 h3 内「＋ 添加章节」（29，已移页头）；保留「批量删除/取消」（23–24）；在批量删除 template 后插入更多菜单：

```html
          <div class="row-more">
            <button class="btn sm ghost row-more-btn" title="更多操作" @click="tocMenuOpen = !tocMenuOpen">⋯</button>
            <div v-if="tocMenuOpen" class="row-menu">
              <button v-if="!archived" @click="reidentifyChapters(); tocMenuOpen = false">重新识别目录</button>
              <button v-if="!docsEnabled()" @click="kpTreeExportOpen = true; tocMenuOpen = false">导出知识点树</button>
              <button v-if="!archived && !docsEnabled()" @click="kpTreeImportOpen = true; tocMenuOpen = false">导入知识点树</button>
              <button v-if="siyuanKpSyncVisible" @click="siyuanKpSyncOpen = true; tocMenuOpen = false">从思源同步</button>
            </div>
          </div>
          <button v-if="isMobile" class="btn sm ghost toc-collapse" @click="tocCollapsed = !tocCollapsed">{{ tocCollapsed ? "展开目录" : "收起目录" }}</button>
```

3) 第 37 行 `<div v-else class="tree">` 加 `v-show="!tocCollapsed"`（与 v-else 可并存）。

4) script：加 `import { useIsMobile } from "../composables/useIsMobile";`、`const { isMobile } = useIsMobile();`、`const tocMenuOpen = ref(false);`、`const tocCollapsed = ref(false);`（`ref` 已在 import 中；`reidentifyChapters`/`docsEnabled`/`siyuanKpSyncVisible` 等既有符号以实读确认可用）。

- [ ] **Step 2: CSS**

1) `.page-title`：`display: flex; align-items: center; gap: 8px;` + `.page-title .btn { margin-left: auto; }`。
2) `.two-col`（`grep -n "two-col" packages/core/src/style.css` 定位）：`display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; align-items: start;` + 新增 `@media (max-width: 1099px) { .two-col { grid-template-columns: 1fr; } }`。
3) 章节树节（500–535）：`.tree-node .row`：`border-radius: var(--as-radius-sm); padding: 6px 8px;`、hover `background: var(--as-bg-hover);`、`.active`：`background: var(--as-accent-soft); color: var(--as-accent);`（删原重指示条/左竖线若有）；`.tp-tag`：`font-size: 10px; border: 1px solid var(--as-border); border-radius: 4px; padding: 0 4px;`（章节/节/小节三态走现有 token 色）。
4) 知识点列表节（536–619）：`.kp-item`：`border-radius: var(--as-radius-sm);`、hover `background: var(--as-bg-hover);`、`.idx` mono 字体 11px `--as-text-faint`；`.search-input`：`background: var(--as-bg-elev2); border: 1px solid var(--as-border-soft); border-radius: var(--as-radius-sm);`。
5) 资料库（`grep -n "material-item" packages/core/src/style.css` 定位）：`.material-item` 按 `.kp-item` 同款 hover/radius。
6) 文件尾移动端节内追加：

```css
@media (max-width: 768px) {
  .kp-item { min-height: 44px; }
  .tree-node .row { min-height: 44px; }
  .material-item { min-height: 44px; }
}
```

- [ ] **Step 3: 验证**

构建/reload（同 Task 5 Step 3 命令）。ego：
- 1440 课程内容页：两栏（320px 目录 + 知识点）；「⋯」菜单点开四项正确（含条件项）；点「重新识别目录」菜单关闭且功能触发（看网络/日志无异常即可，勿真删数据）；树行 hover/选中态正常；KP 列表 89 条分页正常
- 950：单列堆叠（目录卡在上）
- 390：单列 + 「收起目录」按钮可折叠/展开；行高 ≥44px
Expected: 符合 spec §6，无功能回归（批量删除入口、AI 整理内容按钮仍在 KP 卡头）。

- [ ] **Step 4: 提交**

```bash
git add packages/core/src/views/CourseContentView.vue packages/core/src/style.css
git commit -m "feat: 课程内容重样式（页头主操作 + 目录卡更多菜单 + 响应式单列）"
```

---

### Task 9: 阶段 0 整体验收（全量测试 + 三视口双主题截图）

**Files:** 无新改动（若验收发现小问题，就地修复后并入最近的相关 commit 主题新提交）

- [ ] **Step 1: 全量验证**

```bash
npx vue-tsc --noEmit -p packages/siyuan/tsconfig.json && npx vue-tsc --noEmit -p packages/core/tsconfig.json && npx vitest run
npm run build:web && npm run build:plugin && rsync -a --delete dist/ ~/SiYuan/data/plugins/AIstudy/ && curl -s -o /dev/null -w "%{http_code}" -X POST -H "Content-Type: application/json" -d '{"frontend":"desktop","params":["AIstudy"]}' http://127.0.0.1:6806/api/plugin/reloadPlugin
```
Expected: 类型检查过、测试全绿（记录实际数，= 1009 基线：Task 1 −2 旧主题用例、Task 2 +2 useIsNarrow 用例，净变化 0）、reload 200。

- [ ] **Step 2: ego 冒烟 + 截图矩阵**

ego-browser 打开应用页签 → 整页刷新 → 验证 `.ai-study-app` 挂载 + 课程数据（`$pinia.state.value.course` 有 2 门课）+ `list_console_messages` 无 error。

设视口（CDP `Emulation.setDeviceMetricsOverride`，宽×高：1440×900 / 950×800 / 390×844）× 主题（pinia 直设：`const app = [...document.querySelectorAll("div")].find((n) => n.__vue_app__); const t = app.__vue_app__.config.globalProperties.$pinia.state.value.theme; t.mode = "light"|"dark"|"auto"; t.apply();`）：

| # | 视口 | 主题 | 页面 | 检查点 |
|---|---|---|---|---|
| 1 | 1440 | auto（系统当前） | 学习首页 | 完整侧栏 + chip 行 + 课程卡 |
| 2 | 1440 | light（强制） | 学习首页 | 浅色板一致、无深色残留 |
| 3 | 1440 | 同上 | 课程内容 | 两栏 + 更多菜单 + 89 KP 分页 |
| 4 | 950 | light | 首页 | 图标栏侧栏（56px）+ 指标单列 |
| 5 | 950 | light | 课程内容 | 单列堆叠 |
| 6 | 390 | light | 首页（=课程主页） | TabBar 44px + 无侧栏 |
| 7 | 390 | light | 课程内容 | 单列 + 目录可折叠 + 44px 行 |
| 8 | 390 | dark（强制） | 首页 | 深色板 + TabBar |

（8 张为核心矩阵；截图存 `/tmp/ui-redesign/` 下，命名 `v0.5.13-<视口>-<主题>-<页面>.png`。）

- [ ] **Step 3: 数据完整性抽查**

课程内容页确认：KP 总数 89、章节树 47 章渲染、资料库 2 篇；「AI 整理内容（14）」按钮计数仍在（Task 8 未动该逻辑）；刷题页随机点 1 题→答→判分正常（防样式重构误伤交互，测完删该冒烟答题记录，方法同既有清理：petal 直写 + 原子替换 + 整页刷新复验）。

- [ ] **Step 4: 交用户验收**

把 8 张截图 + 验证数据汇报给用户，等验收结论。验收通过 → 阶段 1 计划另立（不在本计划内）。

---

## 计划外事项（明确不做）

- 阶段 1/2 页面（CourseHomeView 桌面版/StudyView/QuizView/WrongView/FlashcardsView/ReviewView/GraphView/ReportView/SettingsView/StudyPlanView）
- 发版/推远端/make_install（功能迭代策略）
- 业务逻辑、store 字段、petal 结构任何变更
