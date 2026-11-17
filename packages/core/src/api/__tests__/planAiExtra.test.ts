import { describe, expect, it, vi } from "vitest";
import type { AppData, StudyTask } from "../../types/appData";
import { createEmptyData } from "../../types/appData";
import { setBridge } from "../../bridge";
import type { StudyBridge } from "../../bridge/types";

// mock AI 调用：gen_plan 返回内容由 aiState.response 驱动
const aiState = { response: "[]" as string };
vi.mock("../ai", () => ({
  findTaskBinding: () => ({ providerId: 1, modelId: "m1" }),
  callAi: async () => ({ content: aiState.response, tokenIn: 0, tokenOut: 0 }),
  callAiWithRetry: async () => ({ content: aiState.response, tokenIn: 0, tokenOut: 0 }),
  AiCanceledError: class AiCanceledError extends Error {},
}));
// mock 后台任务：notify store 依赖 window.setInterval，node 环境不可用
vi.mock("../bgTask", () => ({
  startBgTask: () => ({ done: () => {}, fail: () => {}, progress: () => {} }),
}));

const dataRef: { data: AppData } = { data: createEmptyData() };
setBridge({
  getData: async () => dataRef.data,
  saveData: async (next: AppData) => {
    dataRef.data = next;
    return { code: 0 };
  },
} as unknown as StudyBridge);

const { generateStudyPlan } = await import("../plan");

function seedKps() {
  dataRef.data = {
    ...createEmptyData(),
    courses: [
      { id: 1, siyuanDocId: null, name: "测试课", description: "", target: "", totalCycle: "", status: "active", createTime: "2026-11-01T00:00:00.000Z" },
    ],
    chapters: [
      { id: 1, courseId: 1, parentId: null, siyuanBlockId: null, name: "第一章", level: 1, sort: 1 },
    ],
    knowledgePoints: [
      { id: 101, courseId: 1, chapterId: 1, blockId: null, name: "A", content: "", mastery: "unlearn", sourceAssetIds: "", prevKpIds: "", chapterName: "", sort: 1, createTime: "2026-11-01T00:00:00.000Z" },
      { id: 102, courseId: 1, chapterId: 1, blockId: null, name: "B", content: "", mastery: "unlearn", sourceAssetIds: "", prevKpIds: "", chapterName: "", sort: 2, createTime: "2026-11-01T00:00:00.000Z" },
      { id: 103, courseId: 1, chapterId: 1, blockId: null, name: "C", content: "", mastery: "unlearn", sourceAssetIds: "", prevKpIds: "", chapterName: "", sort: 3, createTime: "2026-11-01T00:00:00.000Z" },
    ],
  };
}

// 3 KP / 3 天：11-10 learn A、11-11 learn B、11-12 learn C
const input = { startDate: "2026-11-10", targetDate: "2026-11-12", dailyHour: "2" };

function extraTasks(tasks: StudyTask[]): StudyTask[] {
  return tasks.filter((t) => t.taskType === "review" || t.taskType === "practice");
}

describe("generateStudyPlan AI 补充任务时序校验", () => {
  it("丢弃开始日 review/practice、学习日当天或之前的 practice，保留学习日之后的条目", async () => {
    seedKps();
    aiState.response = JSON.stringify([
      // 开始日（11-10）kpId=0 → 丢弃
      { date: "2026-11-10", taskType: "review", kpId: 0, title: "复习：整体" },
      // B 的学习日当天（11-11）→ 丢弃（学当天不能练）
      { date: "2026-11-11", taskType: "practice", kpId: 102, title: "练习：B" },
      // C 的学习日之前（11-11）→ 丢弃
      { date: "2026-11-11", taskType: "practice", kpId: 103, title: "练习：C" },
      // A 学习日之后（11-11）→ 保留
      { date: "2026-11-11", taskType: "review", kpId: 101, title: "复习：A" },
      // kpId=0 且晚于开始日 → 保留
      { date: "2026-11-12", taskType: "review", kpId: 0, title: "整体复习" },
      // 非法 kpId → 丢弃
      { date: "2026-11-12", taskType: "practice", kpId: 999, title: "练习：幽灵" },
    ]);
    const { tasks } = await generateStudyPlan(1, input);
    const kept = extraTasks(tasks)
      .map((t) => [t.taskType, t.kpId ?? 0, t.scheduledDate] as const)
      .sort();
    // 仅两条保留：A 学习日后的 review + 开始日后的整体复习
    expect(kept).toEqual([
      ["review", 0, "2026-11-12"],
      ["review", 101, "2026-11-11"],
    ]);
  });

  it("AI 返回非法日期与非法 kpId 时不阻断骨架（learn 任务完整）", async () => {
    seedKps();
    aiState.response = JSON.stringify([
      { date: "2027-01-01", taskType: "review", kpId: 101, title: "复习：A" },
      { date: "2026-11-11", taskType: "practice", kpId: 999, title: "练习：幽灵" },
    ]);
    const { tasks } = await generateStudyPlan(1, input);
    expect(extraTasks(tasks)).toHaveLength(0);
    expect(tasks.filter((t) => t.taskType === "learn")).toHaveLength(3);
  });
});
