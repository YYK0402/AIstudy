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
