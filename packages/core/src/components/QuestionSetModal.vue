<template>
  <Teleport to=".ai-study-app">
  <div class="modal-mask" :class="{ open }" @click.self="close">
    <div class="modal qset-modal">
      <div class="qset-scroll">
        <h2>组卷刷题</h2>
        <div v-if="preset?.title" class="s" style="margin-bottom:12px">
          <span class="tag single"><span class="d"></span>{{ preset.title }}</span>
        </div>
        <div v-if="questions.length === 0">
          <div class="empty-state" style="padding:20px 0">
            <AppIcon name="pencil" :size="28" /> 题库暂无题目，请先「开始出题」
          </div>
        </div>
        <template v-else>
          <div class="field">
            <label>题型</label>
            <div class="qset-row">
              <button class="chip" :class="{ on: qTypes.length === 0 }" @click="qTypes = []">全部</button>
              <button
                v-for="t in courseQTypes"
                :key="t.key"
                class="chip"
                :class="{ on: qTypes.includes(t.key) }"
                @click="toggleQType(t.key)"
              >{{ t.label }}</button>
            </div>
          </div>
          <div class="field">
            <label>难度</label>
            <div class="qset-row">
              <button class="chip" :class="{ on: difficulties.length === 0 }" @click="difficulties = []">全部</button>
              <button
                v-for="(label, key) in QUESTION_DIFFICULTY_LABELS"
                :key="key"
                class="chip"
                :class="{ on: difficulties.includes(key as QuestionDifficulty) }"
                @click="toggleDiff(key as QuestionDifficulty)"
              >{{ label }}</button>
            </div>
          </div>
          <div class="field">
            <label>知识点范围（不勾选 = 整课程）</label>
            <div v-if="knowledgePoints.length === 0" class="qe-empty">暂无知识点</div>
            <KpTreePicker
              v-else
              inline
              :auto-expand="false"
              :chapters="chapters"
              :kps="knowledgePoints"
              v-model="kpIds"
            />
          </div>
          <div class="field">
            <label>手动选题<span class="s t-faint" style="margin-left:6px">勾选后优先于筛选组卷</span></label>
            <div class="qset-row" style="margin-bottom:8px">
              <button class="chip" :class="{ on: manualExpanded }" @click="manualExpanded = !manualExpanded">
                {{ manualExpanded ? "收起" : "展开" }}（已选 {{ manualIds.size }} 题）
              </button>
              <template v-if="manualExpanded">
                <button class="chip" :disabled="manualCandidates.length === 0" @click="selectAllMatched">
                  全选当前筛选（{{ manualCandidates.length }}）
                </button>
                <button class="chip" :disabled="manualIds.size === 0" @click="manualIds = new Set()">清空</button>
              </template>
            </div>
            <div v-if="manualExpanded" class="qset-manual">
              <input v-model="manualSearch" class="qm-search" placeholder="搜索题干…" />
              <div v-if="manualVisible.length === 0" class="qe-empty">当前筛选/搜索下无题目</div>
              <label v-for="q in manualVisible" :key="q.id" class="qm-row">
                <input type="checkbox" :checked="manualIds.has(q.id)" @change="toggleManual(q.id)" />
                <span class="tag" :class="q.qType" style="flex-shrink:0">{{ qTypeLabel(q.qType) }}</span>
                <span class="qm-title">{{ q.title }}</span>
              </label>
            </div>
          </div>
          <div class="mode-grid">
            <div class="field" style="margin-bottom:0">
              <label>题目数量<span v-if="manualOn" class="s t-faint" style="margin-left:6px">手动选题生效，数量不适用</span></label>
              <div class="qset-row" style="margin-bottom:8px">
                <button v-for="n in [5, 10, 20]" :key="n" class="chip" :class="{ on: !countAll && count === n }" :disabled="manualOn" @click="setCount(n)">{{ n }} 题</button>
                <button class="chip" :class="{ on: countAll }" :disabled="manualOn" @click="countAll = true">全部</button>
              </div>
              <input
                type="number"
                v-model.number="count"
                :disabled="countAll || manualOn"
                :min="1"
                :max="Math.max(matched, 50)"
                @input="countAll = false"
              />
            </div>
            <div class="field" style="margin-bottom:0">
              <label>出题顺序</label>
              <div class="qset-row">
                <button class="chip" :class="{ on: random }" @click="random = true">随机</button>
                <button class="chip" :class="{ on: !random }" @click="random = false">顺序</button>
              </div>
            </div>
            <div class="field" style="margin-bottom:0">
              <label>阅卷时机</label>
              <div class="qset-row">
                <button class="chip" :class="{ on: revealMode === 'immediate' }" :disabled="revealLocked" @click="revealMode = 'immediate'">逐题</button>
                <button class="chip" :class="{ on: revealMode === 'afterAll' }" :disabled="revealLocked" @click="revealMode = 'afterAll'">整卷</button>
              </div>
            </div>
          </div>
          <div class="s qset-match" :class="{ warn: pool.length === 0 }">
            <template v-if="manualOn">已手动选题 <b>{{ manualIds.size }}</b> 题（优先于筛选条件）</template>
            <template v-else-if="matched === 0">当前筛选无匹配题目，请调整条件</template>
            <template v-else>
              当前筛选匹配 <b>{{ matched }}</b> 题
              <template v-if="!countAll && count > matched">（不足所选数量，将全出 {{ matched }} 题）</template>
            </template>
          </div>
        </template>
      </div>
      <div class="modal-actions qset-actions">
        <button class="btn ghost" @click="close">取消</button>
        <button class="btn primary" :disabled="pool.length === 0" @click="confirm">
          开始刷题{{ pool.length > 0 ? `（${pool.length} 题）` : "" }}
        </button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  buildQuizList,
  QUESTION_DIFFICULTY_LABELS,
  shuffleList,
} from "../api";
import type { Chapter, KnowledgePoint, Question, QuestionDifficulty } from "../api";
import KpTreePicker from "./KpTreePicker.vue";
import AppIcon from "./AppIcon.vue";
import { courseTypeList, typeLabelOf } from "../utils/questionTypes";
import { useCourseStore } from "../stores/course";

const courseStore = useCourseStore();
const courseQTypes = computed(() => courseTypeList(courseStore.currentCourse));
const qTypeLabel = (key: string) => typeLabelOf(courseStore.currentCourse, key);

const props = defineProps<{
  open: boolean;
  questions: Question[];
  knowledgePoints: KnowledgePoint[];
  chapters: Chapter[];
  /** 预填入口（T2.16 章节复盘 / T2.17 结业模考）：知识点范围与标题 */
  preset?: { kpIds: number[]; title: string } | null;
  /** 阅卷时机默认值（来自全局设置 quizRevealMode） */
  revealDefault?: "immediate" | "afterAll";
  /** 模考强制整卷阅卷：锁定为 afterAll，不可选 */
  revealLocked?: boolean;
  /** 打开时带入的手动选题（页面题库勾选；preset 入口应传空） */
  initialSelectedIds?: number[];
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "generated", list: Question[], opts: { revealMode: "immediate" | "afterAll" }): void;
}>();

const qTypes = ref<string[]>([]);
const difficulties = ref<QuestionDifficulty[]>([]);
const kpIds = ref<number[]>([]);
const count = ref(10);
const countAll = ref(false);
const random = ref(true);
const revealMode = ref<"immediate" | "afterAll">("immediate");
// 手动选题：与页面题库勾选共享来源；勾选后优先于筛选组卷
const manualIds = ref<Set<number>>(new Set());
const manualExpanded = ref(false);
const manualSearch = ref("");

// 打开时重置为默认（整课程），并按预填入口初始化知识点范围 / 手动选题
watch(
  () => props.open,
  (v) => {
    if (!v) return;
    qTypes.value = [];
    difficulties.value = [];
    kpIds.value = props.preset ? [...props.preset.kpIds] : [];
    count.value = 10;
    countAll.value = false;
    random.value = true;
    revealMode.value = props.revealLocked ? "afterAll" : (props.revealDefault ?? "immediate");
    manualIds.value = new Set(props.initialSelectedIds ?? []);
    manualExpanded.value = manualIds.value.size > 0;
    manualSearch.value = "";
  },
);

/** 筛选命中题数（未截数量，用于上限提示） */
const matched = computed(
  () =>
    buildQuizList(props.questions, {
      qTypes: qTypes.value,
      difficulties: difficulties.value,
      kpIds: kpIds.value,
      count: 9999,
      random: false,
    }).length,
);

/** 手动选题区候选：复用上方筛选控件（题型/难度/知识点）作为快筛 */
const manualCandidates = computed(() =>
  buildQuizList(props.questions, {
    qTypes: qTypes.value,
    difficulties: difficulties.value,
    kpIds: kpIds.value,
    count: 9999,
    random: false,
  }),
);

/** 手动选题区展示：候选再按题干搜索过滤 */
const manualVisible = computed(() => {
  const kw = manualSearch.value.trim();
  return kw === "" ? manualCandidates.value : manualCandidates.value.filter((q) => q.title.includes(kw));
});

const manualOn = computed(() => manualIds.value.size > 0);

const pool = computed(() => {
  if (manualOn.value) {
    const list = props.questions.filter((q) => manualIds.value.has(q.id));
    return random.value ? shuffleList(list) : list;
  }
  return buildQuizList(props.questions, {
    qTypes: qTypes.value,
    difficulties: difficulties.value,
    kpIds: kpIds.value,
    count: countAll.value ? matched.value : count.value,
    random: random.value,
  });
});

function toggleManual(id: number) {
  const next = new Set(manualIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  manualIds.value = next;
}

function selectAllMatched() {
  const next = new Set(manualIds.value);
  for (const q of manualCandidates.value) next.add(q.id);
  manualIds.value = next;
}

function toggleQType(t: string) {
  qTypes.value = qTypes.value.includes(t) ? qTypes.value.filter((x) => x !== t) : [...qTypes.value, t];
}

function toggleDiff(d: QuestionDifficulty) {
  difficulties.value = difficulties.value.includes(d)
    ? difficulties.value.filter((x) => x !== d)
    : [...difficulties.value, d];
}

function setCount(n: number) {
  countAll.value = false;
  count.value = n;
}

function close() {
  emit("close");
}

function confirm() {
  if (pool.value.length === 0) return;
  emit("generated", pool.value, { revealMode: revealMode.value });
  close();
}
</script>
