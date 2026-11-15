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
