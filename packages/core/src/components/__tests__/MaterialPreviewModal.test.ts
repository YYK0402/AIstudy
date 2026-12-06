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
