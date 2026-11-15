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
