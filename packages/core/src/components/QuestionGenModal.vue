<template>
  <Teleport to=".ai-study-app">
    <div class="modal-mask" :class="{ open }" @click.self="close">
      <div class="modal qgen-modal">
        <div class="qset-scroll">
          <h2>AI 出题</h2>
          <p class="s" style="margin:0 0 12px">从已抽取的知识点命题，生成后进入题库</p>
          <div v-if="knowledgePoints.length === 0" class="empty-state" style="padding:20px 0">
            <AppIcon name="spark" :size="28" /> 暂无知识点，请先上传资料并抽取知识点
          </div>
          <template v-else>
            <div class="field">
              <label>知识点</label>
              <div class="qgen-kp-row">
                <button class="btn sm" :disabled="generating" @click="kpOpen = true">
                  {{ selectedKpIds.length > 0 ? `已选 ${selectedKpIds.length} 个知识点` : "选择知识点" }}
                </button>
                <span v-if="selectedKpIds.length === 0" class="s t-faint">按 章-节-知识点 选择</span>
              </div>
            </div>
            <div class="mode-grid">
              <div class="field" style="margin-bottom:0">
                <label>题型</label>
                <select v-model="qType" :disabled="generating" aria-label="题型">
                  <option v-for="t in courseQTypes" :key="t.key" :value="t.key">{{ t.label }}</option>
                </select>
              </div>
              <div class="field" style="margin-bottom:0">
                <label>难度</label>
                <select v-model="difficulty" :disabled="generating" aria-label="难度">
                  <option v-for="(label, key) in QUESTION_DIFFICULTY_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
              <div class="field" style="margin-bottom:0">
                <label>数量</label>
                <select v-model.number="count" :disabled="generating" aria-label="数量">
                  <option v-for="n in 5" :key="n" :value="n">{{ n }} 题</option>
                </select>
              </div>
            </div>
            <div v-if="error" class="s t-danger" style="margin-top:10px">✗ {{ error }}</div>
          </template>
        </div>
        <div class="modal-actions qset-actions">
          <template v-if="created.length > 0">
            <button class="btn ghost" @click="keep">完成</button>
            <button class="btn primary" @click="practice">立即刷题（{{ created.length }} 题）→</button>
          </template>
          <template v-else>
            <button class="btn ghost" @click="close">取消</button>
            <button class="btn primary" :disabled="generating || selectedKpIds.length === 0" @click="gen">
              <AppIcon name="spark" :size="14" /> {{ generating ? "出题中…" : "开始出题" }}
            </button>
          </template>
        </div>
        <KpSelectModal
          :open="kpOpen"
          :chapters="chapters"
          :kps="knowledgePoints"
          :initial-selected="selectedKpIds"
          @close="kpOpen = false"
          @confirm="onKpConfirm"
        />
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { generateQuestions, QUESTION_DIFFICULTY_LABELS } from "../api";
import type { Chapter, KnowledgePoint, Question, QuestionDifficulty } from "../api";
import { courseTypeList, type CourseQuestionTypeEntry } from "../utils/questionTypes";
import { useCourseStore } from "../stores/course";
import KpSelectModal from "./KpSelectModal.vue";
import AppIcon from "./AppIcon.vue";

const courseStore = useCourseStore();
const courseQTypes = computed<CourseQuestionTypeEntry[]>(() => courseTypeList(courseStore.currentCourse));

const props = defineProps<{
  open: boolean;
  courseId: number;
  knowledgePoints: KnowledgePoint[];
  chapters: Chapter[];
}>();

const emit = defineEmits<{
  (e: "close"): void;
  /** 生成成功（父组件把新题并入题库；与 practice 互斥触发一次） */
  (e: "generated", list: Question[]): void;
  /** 生成后直接开刷 */
  (e: "practice", list: Question[]): void;
}>();

const kpOpen = ref(false);
const selectedKpIds = ref<number[]>([]);
const qType = ref("single");
const difficulty = ref<QuestionDifficulty>("easy");
const count = ref(3);
const generating = ref(false);
const error = ref("");
const created = ref<Question[]>([]);

// 打开时重置本轮状态（题型/难度/数量偏好保留）
watch(
  () => props.open,
  (v) => {
    if (!v) return;
    selectedKpIds.value = [];
    generating.value = false;
    error.value = "";
    created.value = [];
  },
);

function onKpConfirm(ids: number[]) {
  selectedKpIds.value = ids;
  kpOpen.value = false;
}

async function gen() {
  if (!props.courseId || selectedKpIds.value.length === 0 || generating.value) return;
  generating.value = true;
  error.value = "";
  try {
    const list = await generateQuestions(props.courseId, {
      kpIds: selectedKpIds.value,
      count: count.value,
      qType: qType.value,
      difficulty: difficulty.value,
    });
    created.value = list;
    emit("generated", list);
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    generating.value = false;
  }
}

/** 生成完关闭弹窗（题目已入题库，留在筛选结果里） */
function keep() {
  close();
}

function practice() {
  emit("practice", created.value);
  close();
}

function close() {
  emit("close");
}
</script>
