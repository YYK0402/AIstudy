import { describe, expect, it } from "vitest";
import { buildQuizList } from "../question";
import type { Question } from "../../types/appData";

function q(id: number, qType: string, difficulty: string, kpIds: string): Question {
  return {
    id,
    courseId: 1,
    kpIds,
    title: `题目${id}`,
    options: "",
    answer: "A",
    analysis: "",
    qType,
    difficulty,
    source: "ai",
    paperId: null,
    createTime: "2026-11-17T00:00:00Z",
  };
}

const base: Question[] = [
  q(1, "single", "easy", "10,11"),
  q(2, "single", "hard", "10"),
  q(3, "multiple", "easy", "20"),
  q(4, "judge", "medium", ""),
  q(5, "essay", "easy", "11,20"),
];

describe("buildQuizList", () => {
  it("无筛选：全量且保序", () => {
    const list = buildQuizList(base, { qTypes: [], difficulties: [], kpIds: [], count: 9999, random: false });
    expect(list.map((x) => x.id)).toEqual([1, 2, 3, 4, 5]);
  });

  it("题型筛选：只留命中题型", () => {
    const list = buildQuizList(base, { qTypes: ["single"], difficulties: [], kpIds: [], count: 9999, random: false });
    expect(list.map((x) => x.id)).toEqual([1, 2]);
  });

  it("难度筛选：只留命中难度", () => {
    const list = buildQuizList(base, { qTypes: [], difficulties: ["easy"], kpIds: [], count: 9999, random: false });
    expect(list.map((x) => x.id)).toEqual([1, 3, 5]);
  });

  it("知识点筛选：命中任一已选 KP 即入选（逗号分隔解析）", () => {
    const list = buildQuizList(base, { qTypes: [], difficulties: [], kpIds: [10, 20], count: 9999, random: false });
    expect(list.map((x) => x.id)).toEqual([1, 2, 3, 5]);
  });

  it("多条件叠加：题型 × 知识点", () => {
    const list = buildQuizList(base, { qTypes: ["single"], difficulties: [], kpIds: [20], count: 9999, random: false });
    expect(list.map((x) => x.id)).toEqual([]);
    const hit = buildQuizList(base, { qTypes: ["single"], difficulties: [], kpIds: [11], count: 9999, random: false });
    expect(hit.map((x) => x.id)).toEqual([1]);
  });

  it("数量截取：超出取前 count（保序模式）", () => {
    const list = buildQuizList(base, { qTypes: [], difficulties: [], kpIds: [], count: 2, random: false });
    expect(list.map((x) => x.id)).toEqual([1, 2]);
  });

  it("随机模式：集合不变、长度不变", () => {
    const list = buildQuizList(base, { qTypes: [], difficulties: [], kpIds: [], count: 9999, random: true });
    expect(list.length).toBe(base.length);
    expect([...list.map((x) => x.id)].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it("无命中：空列表", () => {
    const list = buildQuizList(base, { qTypes: ["judge"], difficulties: [], kpIds: [99], count: 9999, random: false });
    expect(list).toEqual([]);
  });
});
