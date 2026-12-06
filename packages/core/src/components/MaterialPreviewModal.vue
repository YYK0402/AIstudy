<template>
  <Teleport to=".ai-study-app">
  <div class="modal-mask" :class="{ open }" @click.self="$emit('close')">
    <div class="modal modal--lg mp-modal">
      <div class="mp-header">
        <h2>{{ material?.name }}</h2>
        <button class="btn sm ghost mp-close" @click="$emit('close')">✕</button>
      </div>
      <div v-if="material" class="s" style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
        .{{ material.fileType }} · {{ material.contentText.length }} 字 · {{ materialSourceLabel(material) }}
        <template v-if="material.siyuanDocId">
          <span class="t-faint">（内容快照，原文可能已更新）</span>
          <button class="btn sm ghost" style="margin-left:auto" :disabled="opening" @click="openInSiyuan">
            {{ opening ? "打开中…" : "在思源打开" }}
          </button>
        </template>
      </div>
      <div v-if="headings.length > 0" class="mp-toc">
        <div class="mp-toc-title">目录结构（{{ headings.length }} 个标题）</div>
        <div
          v-for="(h, i) in headings"
          :key="i"
          class="mp-toc-item"
          :style="{ paddingLeft: `${(h.level - 1) * 14}px` }"
        >{{ h.text }}</div>
      </div>
      <div class="mp-content">
        <div v-if="material && material.contentText" class="md-body" v-html="contentHtml"></div>
        <EmptyState v-else compact icon="book" text="该资料没有可预览的文本内容" />
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import EmptyState from "./EmptyState.vue";
import { materialSourceLabel, openSiyuanDoc } from "../api";
import type { Material } from "../api";
import type { ParsedHeading } from "../utils/documentParser";
import { renderMarkdown } from "../utils/markdown";
import { htmlTablesToMarkdown } from "../utils/htmlTable";
import { getBridge } from "@/bridge";

const props = defineProps<{
  open: boolean;
  material: Material | null;
}>();
defineEmits<{ close: [] }>();

const opening = ref(false);

/** 调宿主 openFileById 在主工作区打开原文（3.8.8 无 HTTP 接口且不消费 hash，已实证） */
async function openInSiyuan() {
  const id = props.material?.siyuanDocId;
  if (!id || opening.value) return;
  opening.value = true;
  try {
    await openSiyuanDoc(id);
  } catch (e) {
    console.error("打开思源文档失败:", e);
    getBridge().showMessage(e instanceof Error ? e.message : "打开思源文档失败", 4000, "error");
  } finally {
    opening.value = false;
  }
}

/** 资料正文为 Markdown（文档解析产物），渲染成 HTML 展示；
 *  存量资料 contentText 可能含 <table> 标记（解析管线加入转换前入库）→ 渲染前兜底转换 */
const contentHtml = computed(() =>
  props.material?.contentText ? renderMarkdown(htmlTablesToMarkdown(props.material.contentText)) : "",
);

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
</script>

