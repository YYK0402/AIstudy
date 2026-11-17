<template>
  <div class="page">
    <div class="page-title"><h1>刷题练习</h1><div class="desc">筛选 · 组卷 · 即时批改</div></div>

    <div v-if="!currentCourseId()" class="card">
      <div class="empty-state"><span class="ico"><AppIcon name="folder" :size="28" /></span> 请先在「课程主页」选择或创建一个课程</div>
    </div>

    <template v-else>
      <div v-if="practicing" class="card quiz-card">
        <!-- ===== 成绩单 ===== -->
        <div v-if="quizSummary && !reviewing" class="quiz-summary">
          <div class="qs-score">
            <div class="qs-num" :class="{ pass: summaryPct >= 60, fail: summaryPct < 60 }">{{ summaryPct }}</div>
            <div class="qs-label">得分率</div>
          </div>
          <div class="qs-main">
          <div class="qs-stats">
            <span class="qs-stat ok">答对 {{ quizSummary.correct }}</span>
            <span class="qs-stat bad">答错 {{ quizSummary.total - quizSummary.correct }}</span>
            <span class="qs-stat faint">共 {{ quizSummary.total }} 题</span>
            <template v-if="quizSummary.essayCount">
              <span class="qs-stat faint">简答均分 {{ quizSummary.essayAvg }}</span>
            </template>
          </div>
          <div class="qn-grid" aria-label="题号导航">
            <button
              v-for="(r, i) in answeredResults"
              :key="i"
              class="qn"
              :class="{ ok: r.isCorrect, bad: !r.isCorrect, marked: quizList[i] && markedIds.has(quizList[i].id) }"
              :title="(r.isCorrect ? '答对' : '答错') + '，点击查看'"
              @click="startReviewAt(i)"
            >{{ i + 1 }}</button>
          </div>
          <div v-if="testDoneTitles.length" class="plan-note">✓ 测评任务已自动勾选：{{ testDoneTitles.join("、") }}</div>
          <div class="qs-actions">
            <button class="btn primary" @click="startReviewAt(0)">查看试卷</button>
            <button class="btn ghost" @click="againPractice">再来一轮</button>
            <button class="btn ghost" @click="endPractice">返回题库</button>
          </div>
          </div>
        </div>
        <!-- ===== 试卷回顾（逐题上下切换 + 题号导航阵） ===== -->
        <div v-else-if="quizSummary && reviewing" class="quiz-review">
          <div class="qr-top">
            <span class="qr-title">试卷回顾</span>
            <span class="qr-pos">{{ quizIdx + 1 }} / {{ quizList.length }}</span>
          </div>
          <div class="qn-grid" aria-label="题号导航">
            <button
              v-for="(r, i) in answeredResults"
              :key="i"
              class="qn"
              :class="{ on: i === quizIdx, ok: r.isCorrect, bad: !r.isCorrect, marked: quizList[i] && markedIds.has(quizList[i].id) }"
              :title="r.isCorrect ? '答对' : '答错'"
              @click="goReview(i)"
            >{{ i + 1 }}</button>
          </div>
          <div class="q-title qr-title-text">{{ currentQuestion!.title }}</div>
          <!-- 选项式（单选/判断/多选/自定义选项式）：标出用户作答与正确答案 -->
          <template v-if="isChoiceMode(currentQuestion!.qType)">
            <div
              v-for="(opt, oi) in currentOptions"
              :key="oi"
              class="option"
              :class="{
                picked: reviewUserPicked.includes(opt),
                right: isReviewRight(opt),
                wrong: reviewUserPicked.includes(opt) && !isReviewRight(opt),
              }"
            >
              <span class="d"></span>{{ opt }}
            </div>
          </template>
          <!-- 文章题：全文 + 逐空对错 -->
          <template v-else-if="reviewPassage">
            <div class="pv-blanks">
              <div v-for="b in reviewPassage.perBlank" :key="b.no" class="pv-blank" :class="{ ok: b.right, bad: !b.right }">
                <span class="pv-no">{{ b.no }}</span>
                <span class="pv-user">{{ b.user || "（未作答）" }}</span>
                <span v-if="!b.right" class="pv-ref">正确：{{ b.correct }}</span>
              </div>
            </div>
            <div v-if="reviewResult" class="judge-line" :class="reviewResult.isCorrect ? 'ok' : 'bad'">
              {{ reviewResult.isCorrect ? "✓ 全部答对" : "✗ " + reviewResult.feedback }}
            </div>
          </template>
          <!-- 简答 / 翻译 / 自由填空：我的作答 + 判分结果 + 参考答案 -->
          <template v-else>
            <div class="review-essay">
              <div class="s t-faint">我的作答</div>
              <div class="essay-answered">{{ reviewResult?.userAnswer || "（未作答 / 未判分）" }}</div>
              <div v-if="reviewResult" class="essay-feedback">
                <div class="score" :class="{ pass: reviewResult.isCorrect, fail: !reviewResult.isCorrect }">{{ reviewResult.score }} 分</div>
                <div v-if="reviewResult.feedback" class="fb">{{ reviewResult.feedback }}</div>
                <div class="ref">{{ getAnswerLabel() }}：{{ currentQuestion!.answer }}</div>
              </div>
            </div>
          </template>
          <div v-if="currentQuestion!.analysis" class="analysis">{{ displayAnalysis(currentQuestion!) }}</div>
          <div class="review-actions">
            <div style="display:flex;gap:8px">
              <button class="btn ghost" :disabled="quizIdx === 0" @click="goReview(quizIdx - 1)">上一题</button>
              <button class="btn ghost" :disabled="quizIdx >= quizList.length - 1" @click="goReview(quizIdx + 1)">下一题</button>
              <button class="btn ghost" @click="askModalOpen = true">
                <AppIcon name="spark" :size="14" /> AI 问答
              </button>
            </div>
            <button class="btn primary" @click="reviewing = false">返回成绩单</button>
          </div>
        </div>
        <!-- ===== 答题卡 ===== -->
        <template v-else>
          <div class="quiz-top">
            <div class="quiz-progress">
              <span class="qp-count">{{ quizIdx + 1 }}<span class="qp-sep">/</span>{{ quizList.length }}</span>
              <div class="bar"><div class="fill" :style="{ width: ((quizIdx + 1) / quizList.length * 100) + '%' }"></div></div>
            </div>
            <button
              class="mark-btn"
              :class="{ on: currentQuestion && markedIds.has(currentQuestion.id) }"
              :title="currentQuestion && markedIds.has(currentQuestion.id) ? '取消标记' : '标记本题'"
              @click="toggleMark"
            >☆</button>
          </div>
          <div class="q-card">
            <div class="q-head">
              <span class="tag" :class="currentQuestion!.qType"><span class="d"></span>{{ qTypeLabel(currentQuestion!.qType) }}</span>
              <span v-for="name in kpNames(currentQuestion!)" :key="name" class="tag-plain">{{ name }}</span>
            </div>
            <div class="q-title">{{ currentQuestion!.title }}</div>
            <!-- 单选式（单选/判断/自定义单选）：点选即判 -->
            <template v-if="qTypeMode(currentQuestion!.qType) === 'single'">
              <div role="radiogroup" :aria-label="`第 ${quizIdx + 1} 题选项`">
                <div
                  v-for="(opt, oi) in currentOptions"
                  :key="opt"
                  ref="optionEls"
                  class="option"
                  role="radio"
                  :aria-checked="pickedSingle === opt"
                  :tabindex="oi === optionFocusIdx ? 0 : -1"
                  :class="{
                    picked: pickedSingle === opt,
                    right: revealed && opt === currentQuestion!.answer,
                    wrong: revealed && pickedSingle === opt && !quizResult!.isCorrect,
                  }"
                  @click="pickOption(opt, oi)"
                  @keydown="onOptionKeydown($event, oi)"
                >
                  <span class="d"></span>{{ opt }}
                </div>
              </div>
            </template>
            <!-- 多选式（多选/自定义多选）：勾选后提交 -->
            <template v-else-if="qTypeMode(currentQuestion!.qType) === 'multiple'">
              <div role="listbox" aria-multiselectable="true" :aria-label="`第 ${quizIdx + 1} 题选项`">
                <div
                  v-for="(opt, oi) in currentOptions"
                  :key="opt"
                  ref="optionEls"
                  class="option"
                  role="option"
                  :aria-selected="pickedMulti.includes(opt)"
                  :tabindex="oi === optionFocusIdx ? 0 : -1"
                  :class="{
                    picked: pickedMulti.includes(opt),
                    right: revealed && isRightOption(opt),
                    wrong: revealed && pickedMulti.includes(opt) && !isRightOption(opt),
                  }"
                  @click="toggleMulti(opt, oi)"
                  @keydown="onOptionKeydown($event, oi)"
                >
                  <span class="d"></span>{{ opt }}
                </div>
              </div>
            </template>
            <!-- 文章题（带空位）：全文 + 按题型填法 -->
            <template v-else-if="isPassage && currentBlanks.length > 0">
              <!-- 词形/单空填空：逐空输入 -->
              <template v-if="currentQuestion!.qType === 'fill'">
                <div class="pv-blanks">
                  <div
                    v-for="b in currentBlanks"
                    :key="b.no"
                    class="pv-blank"
                    :class="revealed ? (revealedBlank(b.no) ? 'ok' : 'bad') : {}"
                  >
                    <span class="pv-no">{{ b.no }}</span>
                    <input
                      v-if="!revealed"
                      class="pv-input"
                      :value="passageUser[b.no] ?? ''"
                      :placeholder="b.hint ? `（${b.hint} 的适当形式）` : '填写此空'"
                      :aria-label="`第 ${b.no} 空`"
                      :disabled="submitting || gradingAll"
                      @input="onPassageInput(b.no, $event)"
                    />
                    <span v-else class="pv-user">{{ (passageUser[b.no] ?? '').trim() || '（未作答）' }}</span>
                    <span v-if="revealed && !revealedBlank(b.no)" class="pv-ref">正确：{{ correctBlank(b.no) }}</span>
                  </div>
                </div>
              </template>
              <!-- 选择填空：点空位 → 点词池 -->
              <template v-else-if="currentQuestion!.qType === 'banked'">
                <div class="pv-blanks">
                  <button
                    v-for="b in currentBlanks"
                    :key="b.no"
                    type="button"
                    class="pv-chip"
                    :class="{
                      picked: passagePick === b.no,
                      used: !!passageUser[b.no],
                      ok: revealed && revealedBlank(b.no),
                      bad: revealed && !revealedBlank(b.no),
                    }"
                    :disabled="!!quizResult || gradingAll"
                    :aria-label="`第 ${b.no} 空${passageUser[b.no] ? '，已填 ' + passageUser[b.no] : ''}`"
                    @click="toggleBlankPick(b.no)"
                  >{{ b.no }}{{ passageUser[b.no] ? " " + passageUser[b.no] : "" }}</button>
                </div>
                <div v-if="!revealed" class="pv-pool" aria-label="词池">
                  <button
                    v-for="w in poolWords"
                    :key="w"
                    type="button"
                    class="pv-word"
                    :class="{ used: isPoolUsed(w), dim: passagePick != null && !isPoolUsed(w) ? '' : '' }"
                    :disabled="isPoolUsed(w)"
                    @click="pickPoolWord(w)"
                  >{{ w }}</button>
                </div>
              </template>
              <!-- 完形：点空位 → 四选一 -->
              <template v-else>
                <div class="pv-blanks">
                  <button
                    v-for="(b, bi) in currentBlanks"
                    :key="b.no"
                    type="button"
                    class="pv-chip"
                    :class="{
                      picked: passagePop === b.no,
                      used: !!passageUser[b.no],
                      ok: revealed && revealedBlank(b.no),
                      bad: revealed && !revealedBlank(b.no),
                    }"
                    :disabled="!!quizResult || gradingAll"
                    :aria-label="`第 ${b.no} 空${passageUser[b.no] ? '，已选 ' + passageUser[b.no] : ''}`"
                    @click="toggleBlankPick(b.no)"
                  >{{ b.no }}{{ passageUser[b.no] ? " " + passageUser[b.no] : "" }}</button>
                </div>
                <div v-if="passagePop != null && !revealed" class="pv-cloze-pop" role="radiogroup" :aria-label="`第 ${passagePop} 空选项`">
                  <span class="pv-cloze-label">{{ passagePop }} 题</span>
                  <button
                    v-for="(opt, oi) in clozePopOptions"
                    :key="oi"
                    type="button"
                    class="pv-word"
                    @click="pickClozeOpt(passagePop, 'ABCD'[oi])"
                  >{{ 'ABCD'[oi] }}. {{ opt }}</button>
                </div>
              </template>
              <div v-if="revealed" class="judge-line" :class="quizResult!.isCorrect ? 'ok' : 'bad'">
                {{ quizResult!.isCorrect ? "✓ 全部答对" : "✗ " + quizResult!.feedback }}
              </div>
            </template>
            <!-- 简答 / 翻译 / 无空位填空 -->
            <template v-else>
              <textarea
                class="essay-input"
                v-model="userAnswer"
                rows="6"
                :aria-label="getInputLabel()"
                :placeholder="getInputPlaceholder()"
                :disabled="!!quizResult || gradingAll"
              />
            </template>
            <div v-if="revealed && qTypeMode(currentQuestion!.qType) === 'essay'" class="essay-feedback">
              <div class="score" :class="{ pass: quizResult!.isCorrect, fail: !quizResult!.isCorrect }">{{ quizResult!.score }} 分</div>
              <div class="fb">{{ quizResult!.feedback || (currentQuestion!.qType === 'translation' ? 'AI 未给出具体点评' : '') }}</div>
              <div class="ref">{{ getAnswerLabel() }}：{{ currentQuestion!.answer }}</div>
            </div>
          </div>

          <div v-if="quizError" class="s t-danger" style="margin:10px 14px 0">
            ✗ {{ quizError }}
            <button v-if="pendingGrading !== null" class="btn sm" style="margin-left:8px" :disabled="submitting" @click="regrade">
              {{ submitting ? "判分中…" : "重新判分" }}
            </button>
          </div>
          <div v-if="unansweredIdx != null" class="s t-danger" style="margin:10px 14px 0">
            ⚠ 第 {{ unansweredIdx + 1 }} 题还未作答
            <button class="btn sm" style="margin-left:8px" @click="void submitAll(true)">仍要交卷</button>
          </div>
          <div v-else-if="isAfterAll && currentAnswered && !quizResult" class="s t-faint" style="margin:10px 14px 0">已作答 · 交卷后统一阅卷出分</div>
          <div v-if="revealed && isChoiceMode(currentQuestion!.qType)" class="judge-line judge-line--in" :class="quizResult!.isCorrect ? 'ok' : 'bad'">
            {{ quizResult!.isCorrect ? "✓ 回答正确" : "✗ 回答错误，答案是 " + currentQuestion!.answer }}
          </div>
          <div v-if="revealed && quizResult!.masteryNotes.length" class="mastery-note" style="margin:0 14px">↓ 掌握度：{{ quizResult!.masteryNotes.join(" · ") }}</div>
          <div v-if="revealed && quizResult!.planNotes.length" class="plan-note" style="margin:0 14px">✓ 计划任务已自动勾选：{{ quizResult!.planNotes.join("、") }}</div>
          <div v-if="revealed && currentQuestion!.analysis" class="analysis" style="margin:0 14px 14px">{{ displayAnalysis(currentQuestion!) }}</div>
          <!-- AI 问答作答前后都可用：作答前求助的会话按「受助」口径标记后续作答 -->
          <div style="display:flex;justify-content:flex-end;margin:0 14px 14px">
            <button class="btn ghost sm" @click="askModalOpen = true">
              <AppIcon name="spark" :size="14" /> AI 问答
            </button>
          </div>

          <div class="quiz-actions">
            <button class="btn ghost" :disabled="quizIdx === 0 || gradingAll" @click="goPrev">上一题</button>
            <template v-if="!quizResult">
              <button
                v-if="primaryLabel"
                class="btn primary"
                :disabled="primaryDisabled"
                @click="primaryAction"
              >{{ primaryLabel }}</button>
              <button v-if="isAfterAll" class="btn primary" :disabled="gradingAll || submitting" @click="nextOrSubmit">
                {{ gradingAll ? `阅卷中 ${gradingDone}/${quizList.length}` : quizIdx + 1 < quizList.length ? "下一题" : "交卷" }}
              </button>
            </template>
            <button v-else class="btn primary" :disabled="submitting" @click="nextQuestion">
              {{ quizIdx + 1 < quizList.length ? "下一题" : "查看成绩单" }}
            </button>
            <button class="btn ghost" :disabled="gradingAll || submitting" @click="endPractice">结束</button>
          </div>
        </template>
      </div>

      <!-- 去自测（?kp=）专属路径：有题直接刷，无题一键生成后自动开刷 -->
      <div v-if="selfTestKp && !practicing" class="card selftest-banner" style="margin-bottom:14px">
        <span class="st-ico">🎯</span>
        <div class="st-main">
          <div class="st-title">自测：{{ selfTestKp.name }}</div>
          <div class="st-meta">
            {{ selfTestKp.chapterName || "未分章" }} · 题库已有 {{ selfTestPool.length }} 道相关题
          </div>
          <div v-if="selfTestError" class="s t-danger">{{ selfTestError }}</div>
        </div>
        <button v-if="selfTestPool.length > 0" class="btn primary" @click="startSelfTest">
          开始刷题（{{ selfTestPool.length }} 题）
        </button>
        <button v-else class="btn primary" :disabled="selfTestBusy" @click="generateSelfTest">
          <AppIcon name="spark" :size="14" /> {{ selfTestBusy ? "出题中…" : "生成自测题并开始" }}
        </button>
        <button class="btn ghost sm" @click="kpChangeOpen = true">换一个</button>
        <button class="st-close" title="关闭" @click="selfTestKpId = null"><AppIcon name="x" :size="14" /></button>
      </div>

      <div v-show="!practicing && !archived" class="card">
        <h3>AI 出题
          <span style="margin-left:auto;font-size:11px;color:var(--as-text-faint)">从已抽取的知识点命题</span>
        </h3>
        <div v-if="knowledgePoints.length === 0" class="empty-state" style="padding:20px 0">
          <span class="ico"><AppIcon name="spark" :size="28" /></span> 暂无知识点，请先上传资料并抽取知识点
        </div>
        <template v-else>
          <GenConfigBar
            :selected-count="selectedKpIds.length"
            :disabled="generating"
            :action-label="generating ? '出题中…' : '开始出题'"
            @select="genKpOpen = true"
            @action="generate"
          >
            <template #options>
              <div class="field">
                <label>题型</label>
                <select v-model="genQType" :disabled="generating" aria-label="题型">
                  <option v-for="t in courseQTypes" :key="t.key" :value="t.key">{{ t.label }}</option>
                </select>
              </div>
              <div class="field">
                <label>难度</label>
                <select v-model="genDifficulty" :disabled="generating" aria-label="难度">
                  <option v-for="(label, key) in QUESTION_DIFFICULTY_LABELS" :key="key" :value="key">{{ label }}</option>
                </select>
              </div>
              <div class="field">
                <label>数量</label>
                <select v-model.number="genCount" :disabled="generating" aria-label="数量">
                  <option v-for="n in 5" :key="n" :value="n">{{ n }} 题</option>
                </select>
              </div>
            </template>
          </GenConfigBar>
          <div v-if="genError" class="s t-danger" style="margin-top:10px">✗ {{ genError }}</div>
          <div v-else-if="genCreated.length > 0" class="gen-done">
            <span class="t-success">✓ 已生成 {{ genCreated.length }} 道题目</span>
            <button class="btn sm primary" @click="practiceGenerated">立即刷题 →</button>
            <button class="btn sm ghost" @click="genCreated = []">收起</button>
          </div>
        </template>
      </div>

      <div v-show="!practicing" class="card">
        <h3>题库
          <span style="margin-left:auto;font-size:11px;color:var(--as-text-faint)">共 {{ questions.length }} 题</span>
          <button v-if="!archived" class="btn ghost sm" @click="importOpen = true" style="margin-left:12px">导入真题</button>
          <button class="btn ghost sm" @click="paperModalOpen = true" style="margin-left:8px">试卷管理</button>
          <button class="btn ghost sm" :disabled="filteredQuestions.length === 0" @click="exportMarkdown" style="margin-left:8px">导出</button>
          <button
            class="btn primary sm"
            :disabled="questions.length === 0"
            :title="questions.length === 0 ? '题库为空：请先选择知识点出题，或导入真题' : '选择题型与范围开始刷题'"
            style="margin-left:8px"
            @click="openSetModal"
          >
            开始刷题
          </button>
        </h3>
        <SkeletonList v-if="loading && questions.length === 0 && knowledgePoints.length === 0" :rows="4" />
        <LoadError
          v-else-if="error && questions.length === 0 && knowledgePoints.length === 0"
          :message="error"
          @retry="load"
        />
        <EmptyState v-else-if="questions.length === 0" compact icon="pencil" text="题库为空。&#10;先在上方「AI 出题」选择知识点生成，或导入已有真题。">
          <button class="btn sm primary" :disabled="!currentCourseId()" @click="scrollToGen">去出题</button>
        </EmptyState>
        <template v-else>
          <div v-if="!archived" class="q-batch-bar">
            <button class="chip" :class="{ on: selectedAll }" @click="toggleSelectAll">
              {{ selectedAll ? "取消全选" : "全选" }}（{{ filteredQuestions.length }}）
            </button>
            <span v-if="selectedIds.size > 0" class="q-batch-count">已选 {{ selectedIds.size }} 题</span>
            <span style="flex:1"></span>
            <button class="btn sm ghost" :disabled="selectedIds.size === 0" @click="batchKpOpen = true">批量绑定知识点</button>
            <button class="btn sm ghost danger" :disabled="selectedIds.size === 0" @click="batchDelete">批量删除</button>
          </div>
          <div class="filter-chips">
            <button class="chip" :class="{ on: filterType === '' }" @click="filterType = ''">全部</button>
            <button
              v-for="t in courseQTypes"
              :key="t.key"
              class="chip"
              :class="{ on: filterType === t.key }"
              @click="filterType = filterType === t.key ? '' : t.key"
            >{{ t.label }}</button>
          </div>
          <div class="q-list">
            <div v-for="q in pagedQuestions" :key="q.id" class="q-fixed">
              <div class="top">
                <label v-if="!archived" class="q-check">
                  <input type="checkbox" :checked="selectedIds.has(q.id)" @change="toggleSelect(q.id)" />
                </label>
                <span class="tag" :class="q.qType"><span class="d"></span>{{ qTypeLabel(q.qType) }}</span>
                <span class="src-tag">{{ questionSourceLabel(q.source) }}</span>
                <span v-for="name in kpNames(q)" :key="name" class="tag-plain">{{ name }}</span>
              </div>
              <div class="title">{{ q.title }}</div>
              <div class="foot">
                <span>{{ QUESTION_DIFFICULTY_LABELS[q.difficulty as QuestionDifficulty] ?? q.difficulty }}</span>
                <span style="margin-left:auto"></span>
                <button v-if="!archived" class="btn sm ghost" @click="editing = q">编辑</button>
                <button class="btn sm ghost" @click="delQ(q)">删除</button>
              </div>
            </div>
          </div>
          <div v-if="questionTotalPages > 1" class="pagination">
            <button class="btn sm ghost" :disabled="questionPage === 1" @click="questionPage--">‹ 上一页</button>
            <span class="pg-info">{{ questionPage }} / {{ questionTotalPages }}</span>
            <button class="btn sm ghost" :disabled="questionPage === questionTotalPages" @click="questionPage++">下一页 ›</button>
          </div>
        </template>
      </div>

      <QuestionEditModal
        :open="editing !== null"
        :question="editing"
        :knowledge-points="knowledgePoints"
        @close="editing = null"
        @saved="onQuestionSaved"
      />
      <QuestionBatchKpModal
        :open="batchKpOpen"
        :ids="[...selectedIds]"
        :knowledge-points="knowledgePoints"
        @close="batchKpOpen = false"
        @saved="onBatchKpSaved"
      />
      <QuestionSetModal
        :open="setModalOpen"
        :questions="questions"
        :knowledge-points="knowledgePoints"
        :chapters="chapters"
        :preset="setPreset"
        :reveal-default="quizRevealDefault"
        :reveal-locked="currentTestContext?.kind === 'exam'"
        @close="onSetModalClose"
        @generated="onQuizGenerated"
      />
      <KpSelectModal
        :open="genKpOpen"
        :chapters="chapters"
        :kps="knowledgePoints"
        :initial-selected="selectedKpIds"
        @close="genKpOpen = false"
        @confirm="onGenKpConfirm"
      />
      <KpSelectModal
        :open="kpChangeOpen"
        :chapters="chapters"
        :kps="knowledgePoints"
        :initial-selected="selfTestKpId != null ? [selfTestKpId] : []"
        @close="kpChangeOpen = false"
        @confirm="onSelfTestKpConfirm"
      />
      <QuestionImportModal
        :open="importOpen"
        :course-id="currentCourseId()"
        :knowledge-points="knowledgePoints"
        @close="importOpen = false"
        @imported="onQuestionsImported"
      />
      <ExamPaperModal
        :open="paperModalOpen"
        :course-id="currentCourseId()"
        :on-quiz-start="beginPractice"
        @close="paperModalOpen = false"
      />
      <AskModal
        :open="askModalOpen"
        :question="currentQuestion"
        @close="askModalOpen = false"
        @asked="markAssisted"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
defineOptions({ name: "QuizView" });

// keep-alive 停用（切到其他页签）时关闭本地弹层，避免 teleport modal 残留在其他页面上方
onDeactivated(() => {
    editing.value = null;
    batchKpOpen.value = false;
    setModalOpen.value = false;
    genKpOpen.value = false;
    kpChangeOpen.value = false;
    importOpen.value = false;
    paperModalOpen.value = false;
    askModalOpen.value = false;
});
import GenConfigBar from "../components/GenConfigBar.vue";
import EmptyState from "../components/EmptyState.vue";
import AppIcon from "../components/AppIcon.vue";
import { onDeactivated, computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useCourseStore } from "../stores/course";
import {
  queryKnowledgePoints,
  queryQuestions,
  deleteQuestion,
  deleteQuestions,
  generateQuestions,
  submitAnswer,
  regradeAnswer,
  GradingFailedError,
  parseQuestionKpIds,
  parseQuestionOptions,
  shuffleList,
  exportQuestionsMarkdown,
  questionSourceLabel,
  queryChapters,
  QUESTION_DIFFICULTY_LABELS,
  completeTestTasks,
  getSettings,
  isPassageType,
} from "../api";
import { formatPassageAnswer, formatPassageAnalysis, gradePassage, parsePassageAnswer, parsePassageBlanks } from "../utils/passage";
import type { PassageBlank } from "../utils/passage";
import { kpsOfChapter } from "../utils/chapterScope";
import { isQuizAnswered, resolveAnswerText, type AnswerState } from "../utils/quizDraft";
import { courseTypeList, typeLabelOf, typeModeOf, type CourseQuestionTypeEntry } from "../utils/questionTypes";
import { capStudySec } from "../constants/study";
import type { Chapter, KnowledgePoint, Question, QuestionDifficulty, TestTaskContext } from "../api";
import type { AnswerResult } from "../api";
import QuestionEditModal from "../components/QuestionEditModal.vue";
import QuestionBatchKpModal from "../components/QuestionBatchKpModal.vue";
import QuestionSetModal from "../components/QuestionSetModal.vue";
import AskModal from "../components/AskModal.vue";
import SkeletonList from "../components/SkeletonList.vue";
import LoadError from "../components/LoadError.vue";
import { useLoad } from "../composables/useLoad";
import { useDataSavedRefresh } from "../composables/useDataSaved";
import QuestionImportModal from "../components/QuestionImportModal.vue";
import KpSelectModal from "../components/KpSelectModal.vue";
import ExamPaperModal from "../components/ExamPaperModal.vue";
import { useConfirm } from "../composables/useConfirm";
import { getBridge } from "@/bridge";

const courseStore = useCourseStore();
const { confirm } = useConfirm();
const currentCourseId = () => courseStore.currentCourseId;
/** 课程题型清单（4 通用 + 课程附加）与题型名/作答模式解析（课程感知） */
const currentCourse = computed(() => courseStore.currentCourse);
const courseQTypes = computed<CourseQuestionTypeEntry[]>(() => courseTypeList(currentCourse.value));
const qTypeLabel = (qType: string) => typeLabelOf(currentCourse.value, qType);
const qTypeMode = (qType: string) => typeModeOf(currentCourse.value, qType);
const isChoiceMode = (qType: string) => qTypeMode(qType) === "single" || qTypeMode(qType) === "multiple";
/** 课程归档后隐藏出题入口（已有题目仍可练习） */
const archived = computed(() => courseStore.currentCourse?.status === "archived");
const route = useRoute();
const router = useRouter();

const knowledgePoints = ref<KnowledgePoint[]>([]);
const questions = ref<Question[]>([]);
const chapters = ref<Chapter[]>([]);
const selectedKpIds = ref<number[]>([]);
const genKpOpen = ref(false);
const genQType = ref<string>("single");
const genDifficulty = ref<QuestionDifficulty>("easy");
const genCount = ref(3);
const generating = ref(false);
const genError = ref("");
const genCreated = ref<Question[]>([]);
const filterType = ref("");

function onGenKpConfirm(ids: number[]) {
  selectedKpIds.value = ids;
  genKpOpen.value = false;
}

function practiceGenerated() {
  if (genCreated.value.length === 0) return;
  beginQuiz(shuffleList(genCreated.value));
  genCreated.value = [];
}

// ===== 去自测（?kp=）banner =====
const selfTestKpId = ref<number | null>(null);
const selfTestBusy = ref(false);
const selfTestError = ref("");
const kpChangeOpen = ref(false);
const selfTestKp = computed(() =>
  selfTestKpId.value != null ? knowledgePoints.value.find((k) => k.id === selfTestKpId.value) ?? null : null,
);
const selfTestPool = computed(() =>
  selfTestKpId.value != null
    ? questions.value.filter((q) => parseQuestionKpIds(q).includes(selfTestKpId.value as number))
    : [],
);

function onSelfTestKpConfirm(ids: number[]) {
  kpChangeOpen.value = false;
  selfTestKpId.value = ids.length > 0 ? ids[0] : null;
  selfTestError.value = "";
}

function startSelfTest() {
  if (selfTestPool.value.length === 0) return;
  beginQuiz(shuffleList(selfTestPool.value));
}

/** 无题时一键：AI 生成该 KP 自测题 → 生成完直接开刷 */
async function generateSelfTest() {
  const kp = selfTestKp.value;
  if (!kp || !currentCourseId() || selfTestBusy.value) return;
  selfTestBusy.value = true;
  selfTestError.value = "";
  try {
    const created = await generateQuestions(currentCourseId(), {
      kpIds: [kp.id],
      count: genCount.value,
      qType: genQType.value,
      difficulty: genDifficulty.value,
    });
    if (created.length === 0) {
      selfTestError.value = "AI 未生成题目，请重试或调整下方题型/难度";
      return;
    }
    questions.value = [...created, ...questions.value];
    getBridge().showMessage(`已为「${kp.name}」生成 ${created.length} 题，开始刷题`);
    beginQuiz(shuffleList(created));
  } catch (e) {
    console.error("生成自测题失败:", e);
    selfTestError.value = e instanceof Error ? e.message : String(e);
  } finally {
    selfTestBusy.value = false;
  }
}

const filteredQuestions = computed(() =>
  filterType.value === "" ? questions.value : questions.value.filter((q) => q.qType === filterType.value),
);

// 题库列表分页（50/页）：长题库只渲染当前页
const QUESTION_PAGE_SIZE = 50;
const questionPage = ref(1);
const questionTotalPages = computed(() => Math.max(1, Math.ceil(filteredQuestions.value.length / QUESTION_PAGE_SIZE)));
const pagedQuestions = computed(() =>
  filteredQuestions.value.slice((questionPage.value - 1) * QUESTION_PAGE_SIZE, questionPage.value * QUESTION_PAGE_SIZE),
);
// 筛选变化回第一页；删除导致当前页空时回落
watch(filterType, () => {
  questionPage.value = 1;
});
watch(questionPage, (p) => {
  if (p > questionTotalPages.value) questionPage.value = 1;
});

// ===== 刷题模式 =====
const practicing = ref(false);
const quizList = ref<Question[]>([]);
const quizIdx = ref(0);
const userAnswer = ref("");
const pickedMulti = ref<string[]>([]);
/** 单选/判断两步提交：先选中，再点「提交答案」 */
const pickedSingle = ref<string | null>(null);
const quizResult = ref<AnswerResult | null>(null);
const submitting = ref(false);
const quizSummary = ref<{
  total: number;
  correct: number;
  essayCount: number;
  essayAvg: string;
} | null>(null);
/** 成绩单大数字：得分率（%） */
const summaryPct = computed(() => {
  const s = quizSummary.value;
  if (!s || s.total === 0) return 0;
  return Math.round((s.correct / s.total) * 100);
});
interface AnsweredEntry {
  isCorrect: boolean;
  score: string;
  qType: string;
  userAnswer: string;
  feedback: string;
  masteryNotes: string[];
  planNotes: string[];
}
const answeredResults = ref<AnsweredEntry[]>([]);
/** 本轮标记的题 id（☆，本轮内有效，成绩单/回顾题号阵显示） */
const markedIds = ref<Set<number>>(new Set());
/** 文章题逐空作答：空位编号 → 用户填写值/所选字母 */
const passageUser = ref<Record<number, string>>({});
/** 选择填空：当前选中的空位（点空位→点词池两击填入） */
const passagePick = ref<number | null>(null);
/** 完形：当前展开四选项弹层的空位 */
const passagePop = ref<number | null>(null);
/** 本轮阅卷时机：immediate 逐题立即阅卷 / afterAll 整卷交卷后统一阅卷（组卷面板选定或全局默认；模考强制整卷） */
const revealMode = ref<"immediate" | "afterAll">("immediate");
/** 全局默认阅卷时机（设置页 quizRevealMode，组卷面板未指定时的回退） */
const quizRevealDefault = ref<"immediate" | "afterAll">("immediate");
/** 整卷阅卷模式：作答只记录不判分，交卷时统一阅卷 */
const isAfterAll = computed(() => revealMode.value === "afterAll");
/** revealed=true 才展示单题对错/解析（逐题模式提交后即揭晓；整卷模式交卷前无判分） */
const revealed = computed(() => quizResult.value !== null && revealMode.value === "immediate");
/** 整卷模式草稿：题 id → 作答快照 + 累计实际作答秒数（切题快照、回来恢复） */
const answerDrafts = ref<Record<number, { state: AnswerState; sec: number }>>({});
/** 批量阅卷中（禁用全部作答交互）与已完成题数 */
const gradingAll = ref(false);
const gradingDone = ref(0);
/** 交卷检查命中的未作答题（题序号，提示 + 「仍要交卷」入口） */
const unansweredIdx = ref<number | null>(null);
// ===== 回看模式（答完一轮后只读回顾 + 就题 AI 问答） =====
const reviewing = ref(false);
const reviewResult = computed(() => answeredResults.value[quizIdx.value] ?? null);
const reviewUserPicked = computed<string[]>(() => {
  const r = reviewResult.value;
  if (!r || !r.userAnswer) return [];
  return r.userAnswer.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
});
function isReviewRight(opt: string): boolean {
  const q = currentQuestion.value;
  if (!q) return false;
  return q.answer.split(/[,，]/).map((s) => s.trim()).includes(opt);
}
/** 回顾中文章题的逐空判分（回顾阶段永远揭晓） */
const reviewPassage = computed(() => {
  const q = currentQuestion.value;
  const r = reviewResult.value;
  if (!q || !r || !isPassageType(q.qType)) return null;
  return gradePassage(r.userAnswer, q.answer);
});
function startReviewAt(i: number) {
  reviewing.value = true;
  quizIdx.value = Math.min(Math.max(0, i), quizList.value.length - 1);
}
function goReview(i: number) {
  if (i < 0 || i >= quizList.value.length || i === quizIdx.value) return;
  quizIdx.value = i;
}
// ===== 回看 AI 问答（弹窗 AskModal 自管会话；此处只管开关） =====
const askModalOpen = ref(false);
/** 本轮刷题中用过 AI 问答的题目 id（AskModal 每成功一轮记一次）；提交作答时据此标记「受助」口径 */
const assistedQIds = ref(new Set<number>());
function markAssisted(qId: number) {
  const s = new Set(assistedQIds.value);
  s.add(qId);
  assistedQIds.value = s;
}
/** 本轮刷题的测评来源：仅章节组卷（?set=）/结业模考（?exam=1）入口开刷时非空，答完最后一题据此自动勾 test 任务 */
const currentTestContext = ref<TestTaskContext | null>(null);
/** 本轮自动勾掉的测评任务标题（小结展示用） */
const testDoneTitles = ref<string[]>([]);

const quizError = ref("");
/** 简答判分失败后待重新判分的作答记录 id（非 null 时错误提示处显示「重新判分」按钮） */
const pendingGrading = ref<number | null>(null);
const currentQuestion = computed<Question | null>(() => quizList.value[quizIdx.value] ?? null);
const currentOptions = computed(() => (currentQuestion.value ? parseQuestionOptions(currentQuestion.value) : []));

// ===== 文章题（fill 词形/单空、banked 选词、cloze 四选） =====
const isPassage = computed(() => currentQuestion.value != null && isPassageType(currentQuestion.value.qType));
const currentBlanks = computed<PassageBlank[]>(() => {
  const q = currentQuestion.value;
  if (!q || !q.blanks) return [];
  try {
    const v = JSON.parse(q.blanks);
    return Array.isArray(v) ? (v as PassageBlank[]) : [];
  } catch {
    return [];
  }
});
/** 完形：每空 4 选项（二维数组，行序=空位序） */
const clozeRows = computed<string[][]>(() => {
  const q = currentQuestion.value;
  if (!q) return [];
  try {
    const v = JSON.parse(q.options);
    return Array.isArray(v) && v.every((o) => Array.isArray(o)) ? (v as string[][]) : [];
  } catch {
    return [];
  }
});
const clozePopOptions = computed<string[]>(() => {
  if (passagePop.value == null) return [];
  const idx = currentBlanks.value.findIndex((x) => x.no === passagePop.value);
  return clozeRows.value[idx] ?? [];
});
const poolWords = computed<string[]>(
  () => (currentQuestion.value && currentQuestion.value.qType === "banked" ? currentOptions.value : []),
);
function isPoolUsed(w: string): boolean {
  return Object.values(passageUser.value).includes(w);
}
const allPassageFilled = computed(
  () => currentBlanks.value.length > 0 && currentBlanks.value.every((b) => (passageUser.value[b.no] ?? "").trim() !== ""),
);
/** 揭晓后某空是否答对（逐空判分，纯函数即时计算） */
function revealedBlank(no: number): boolean {
  const q = currentQuestion.value;
  if (!q || !q.blanks) return false;
  const map = parsePassageAnswer(userAnswer.value);
  const c = parsePassageAnswer(q.answer);
  const u = map.get(no) ?? "";
  const cv = c.get(no) ?? "";
  return u !== "" && u.trim().toLowerCase() === cv.trim().toLowerCase();
}
function correctBlank(no: number): string {
  const q = currentQuestion.value;
  if (!q) return "";
  return parsePassageAnswer(q.answer).get(no) ?? "";
}
function onPassageInput(no: number, e: Event) {
  const v = (e.target as HTMLInputElement).value;
  passageUser.value = { ...passageUser.value, [no]: v };
}
function toggleBlankPick(no: number) {
  if (quizResult.value || submitting.value || gradingAll.value) return;
  // 已填的空再点一次 = 清空（词池题的词归还）
  if (passageUser.value[no]) {
    const next = { ...passageUser.value };
    delete next[no];
    passageUser.value = next;
    if (passagePick.value === no) passagePick.value = null;
    if (passagePop.value === no) passagePop.value = null;
    return;
  }
  const q = currentQuestion.value;
  if (q?.qType === "cloze") {
    passagePop.value = passagePop.value === no ? null : no;
  } else {
    passagePick.value = passagePick.value === no ? null : no;
  }
}
function pickPoolWord(w: string) {
  const no = passagePick.value;
  if (no == null || quizResult.value || submitting.value || gradingAll.value) return;
  if (isPoolUsed(w)) return;
  passageUser.value = { ...passageUser.value, [no]: w };
  passagePick.value = null;
}
function pickClozeOpt(no: number, letter: string) {
  if (quizResult.value || submitting.value || gradingAll.value) return;
  passageUser.value = { ...passageUser.value, [no]: letter };
  passagePop.value = null;
}
function submitPassage() {
  if (!allPassageFilled.value) return;
  userAnswer.value = formatPassageAnswer(
    currentBlanks.value.map((b) => [b.no, (passageUser.value[b.no] ?? "").trim()] as [number, string]),
  );
  void submitCurrent();
}
function displayAnalysis(q: Question): string {
  return q.blanks ? formatPassageAnalysis(q.analysis) : q.analysis;
}

/** 当前题展示时刻（毫秒）：提交时算答题实际耗时，写入学习时长日志 */
const questionStartAt = ref(0);
function startQuestionTimer() {
  questionStartAt.value = Date.now();
}
function elapsedQuestionSec(): number {
  return questionStartAt.value ? capStudySec((Date.now() - questionStartAt.value) / 1000) : 0;
}

function resetPassageState() {
  passageUser.value = {};
  passagePick.value = null;
  passagePop.value = null;
}

function resetQuestionState() {
  userAnswer.value = "";
  pickedMulti.value = [];
  pickedSingle.value = null;
  quizResult.value = null;
  quizError.value = "";
  pendingGrading.value = null;
  optionFocusIdx.value = 0;
  resetPassageState();
}

/** 整卷模式：从草稿恢复作答（不判分、不揭示） */
function restoreDraftState(s: AnswerState) {
  resetQuestionState();
  pickedSingle.value = s.single;
  pickedMulti.value = [...s.multi];
  userAnswer.value = s.text;
  passageUser.value = { ...s.passage };
}

function emptyState(): AnswerState {
  return { single: null, multi: [], text: "", passage: {} };
}

/** 整卷模式：当前界面作答状态快照 */
function currentAnswerState(): AnswerState {
  return {
    single: pickedSingle.value,
    multi: [...pickedMulti.value],
    text: userAnswer.value,
    passage: { ...passageUser.value },
  };
}

/** 整卷模式：离开本题前把作答 + 实际作答时长累计进草稿 */
function saveDraft() {
  if (!isAfterAll.value || gradingAll.value) return;
  const q = currentQuestion.value;
  if (!q) return;
  const d = answerDrafts.value[q.id];
  answerDrafts.value = {
    ...answerDrafts.value,
    [q.id]: { state: currentAnswerState(), sec: (d?.sec ?? 0) + elapsedQuestionSec() },
  };
}

/** 回到某题：已判分则恢复其作答（只读展示）；整卷模式有草稿则恢复草稿；否则重置 */
function restoreOrReset() {
  const r = answeredResults.value[quizIdx.value];
  const q = currentQuestion.value;
  if (r) {
    restoreAnsweredState(r);
  } else if (isAfterAll.value && q && answerDrafts.value[q.id]) {
    restoreDraftState(answerDrafts.value[q.id].state);
  } else {
    resetQuestionState();
  }
  unansweredIdx.value = null;
  startQuestionTimer();
}

function restoreAnsweredState(r: AnsweredEntry) {
  const q = currentQuestion.value;
  userAnswer.value = r.userAnswer;
  pickedMulti.value = [];
  pickedSingle.value = null;
  resetPassageState();
  if (q) {
    const mode = qTypeMode(q.qType);
    if (mode === "single") pickedSingle.value = r.userAnswer;
    else if (mode === "multiple") {
      pickedMulti.value = r.userAnswer.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    } else if (q.blanks) {
      const map = parsePassageAnswer(r.userAnswer);
      passageUser.value = Object.fromEntries([...map.entries()]);
    }
  }
  quizResult.value = {
    isCorrect: r.isCorrect,
    score: r.score,
    feedback: r.feedback,
    masteryNotes: r.masteryNotes,
    planNotes: r.planNotes,
  };
  quizError.value = "";
  pendingGrading.value = null;
  optionFocusIdx.value = 0;
}

function goPrev() {
  if (quizIdx.value === 0 || gradingAll.value) return;
  saveDraft();
  quizIdx.value--;
  restoreOrReset();
}

/** 整卷模式主操作：下一题（记录草稿）/ 末题=交卷 */
function nextOrSubmit() {
  if (gradingAll.value) return;
  saveDraft();
  if (quizIdx.value + 1 < quizList.value.length) {
    quizIdx.value++;
    restoreOrReset();
  } else {
    void submitAll();
  }
}

/** 当前题是否已作答（整卷模式「已作答」提示用） */
const currentAnswered = computed(() => {
  const q = currentQuestion.value;
  return q ? isQuizAnswered(q, currentAnswerState(), qTypeMode(q.qType)) : false;
});

/** 整卷交卷：检查未作答 → 自动导航过去；全部已答 → 批量阅卷后出成绩单 */
async function submitAll(force = false) {
  if (gradingAll.value) return;
  saveDraft();
  if (!force) {
    const firstUn = quizList.value.findIndex(
      (q) => !isQuizAnswered(q, answerDrafts.value[q.id]?.state ?? emptyState(), qTypeMode(q.qType)),
    );
    if (firstUn >= 0) {
      quizIdx.value = firstUn;
      restoreOrReset();
      // restoreOrReset 会清提示，导航完成后再标记未作答题
      unansweredIdx.value = firstUn;
      return;
    }
  }
  unansweredIdx.value = null;
  gradingAll.value = true;
  gradingDone.value = 0;
  try {
    for (let i = 0; i < quizList.value.length; i++) {
      if (quizIdx.value !== i) {
        quizIdx.value = i;
        restoreOrReset();
      }
      if (!quizResult.value) {
        const q = quizList.value[i];
        const s = answerDrafts.value[q.id]?.state ?? currentAnswerState();
        userAnswer.value = resolveAnswerText(q, s, qTypeMode(q.qType));
        await submitCurrent(answerDrafts.value[q.id]?.sec ?? elapsedQuestionSec());
        if (pendingGrading.value !== null) {
          // 简答 AI 判分失败不中断批量阅卷：记 0 分占位（作答已落盘 graded=false）
          answeredResults.value.push({
            isCorrect: false,
            score: "0",
            qType: q.qType,
            userAnswer: userAnswer.value,
            feedback: "AI 判分失败，本次记 0 分",
            masteryNotes: [],
            planNotes: [],
          });
          pendingGrading.value = null;
          quizError.value = "";
        } else if (!quizResult.value) {
          // 通用失败（submitCurrent 已吞异常并提示）：同样记占位，
          // 保证 answeredResults 与 quizList 逐题对齐，成绩单/回顾不错位
          answeredResults.value.push({
            isCorrect: false,
            score: "0",
            qType: q.qType,
            userAnswer: userAnswer.value,
            feedback: "提交失败，本次记 0 分",
            masteryNotes: [],
            planNotes: [],
          });
          quizError.value = "";
        }
      }
      gradingDone.value++;
    }
  } finally {
    gradingAll.value = false;
  }
  const total = answeredResults.value.length;
  const correct = answeredResults.value.filter((r) => r.isCorrect).length;
  const essays = answeredResults.value.filter((r) => qTypeMode(r.qType) === "essay");
  const essayAvg = essays.length
    ? String(Math.round(essays.reduce((s, r) => s + Number(r.score || 0), 0) / essays.length))
    : "";
  quizSummary.value = { total, correct, essayCount: essays.length, essayAvg };
  void finishTestTasks();
}

function beginQuiz(list: Question[], context: TestTaskContext | null = null, reveal?: "immediate" | "afterAll") {
  quizList.value = [...list];
  quizIdx.value = 0;
  answeredResults.value = [];
  quizSummary.value = null;
  testDoneTitles.value = [];
  currentTestContext.value = context;
  revealMode.value = reveal ?? quizRevealDefault.value;
  reviewing.value = false;
  askModalOpen.value = false;
  assistedQIds.value = new Set();
  markedIds.value = new Set();
  answerDrafts.value = {};
  gradingAll.value = false;
  gradingDone.value = 0;
  unansweredIdx.value = null;
  resetQuestionState();
  startQuestionTimer();
  practicing.value = true;
}

// ===== 组卷面板 =====
const setModalOpen = ref(false);
/** 预填（章节复盘 ?set= / 结业模考）：知识点范围 + 标题；关闭面板后清除 */
const setPreset = ref<{ kpIds: number[]; title: string } | null>(null);

function scrollToGen() {
  document.querySelector(".gen-bar")?.scrollIntoView({ block: "center", behavior: "smooth" });
}

function openSetModal() {
  if (practicing.value) return;
  setPreset.value = null;
  setModalOpen.value = true;
}

function onSetModalClose() {
  setModalOpen.value = false;
  setPreset.value = null;
  // 生成时 close 紧随 generated 触发（beginQuiz 已接管 context 且已在刷题）；仅取消组卷时清空待生效来源
  if (!practicing.value) currentTestContext.value = null;
}

function onQuizGenerated(list: Question[], opts: { revealMode: "immediate" | "afterAll" }) {
  if (list.length === 0) return;
  // 先取出待生效来源，再由 beginQuiz 存为本轮 context
  const ctx = currentTestContext.value;
  currentTestContext.value = null;
  beginQuiz(list, ctx, opts.revealMode);
}

function againPractice() {
  beginQuiz(shuffleList(quizList.value), null, revealMode.value);
}

/** 组卷预填入口：?set=<章节id>（章节复盘）/ ?exam=1（结业模考，全课程知识点） */
async function enterPresetSet() {
  const setRaw = route.query.set;
  const examRaw = route.query.exam;
  if ((setRaw == null || setRaw === "") && (examRaw == null || examRaw === "")) return;
  const clearQuery = () => router.replace({ path: "/quiz" });
  if (practicing.value) {
    clearQuery();
    return;
  }
  try {
    if (examRaw != null && examRaw !== "") {
      // 结业模考覆盖全课程题目（含未绑定知识点的题），故不按知识点过滤
      if (questions.value.length === 0) {
        getBridge().showMessage("课程暂无题目，无法进行结业模考", 4000, "error");
        return;
      }
      currentTestContext.value = { kind: "exam" };
      setPreset.value = { kpIds: [], title: `结业模考 · 全课程` };
      setModalOpen.value = true;
      return;
    }
    const chId = Number(Array.isArray(setRaw) ? setRaw[0] : setRaw);
    if (!Number.isFinite(chId) || chId <= 0 || !currentCourseId()) return;
    const allChapters = await queryChapters(currentCourseId());
    const ch = allChapters.find((c) => c.id === chId);
    if (!ch) {
      getBridge().showMessage("章节不存在，可能已被删除", 4000, "error");
      return;
    }
    const kpIds = kpsOfChapter(knowledgePoints.value, allChapters, ch.id).map((k) => k.id);
    if (kpIds.length === 0) {
      getBridge().showMessage("本章暂无知识点，无法组卷", 4000, "error");
      return;
    }
    currentTestContext.value = { kind: "chapter-test", chapterId: chId };
    setPreset.value = { kpIds, title: `章节组卷 · ${ch.name}` };
    setModalOpen.value = true;
  } catch (e) {
    console.error("组卷预填失败:", e);
    getBridge().showMessage(e instanceof Error ? e.message : "组卷预填失败", 4000, "error");
  } finally {
    clearQuery();
  }
}

/** 学习页「去自测」带入 ?kp=：显示自测 banner（有题直接刷 / 无题一键生成后开刷） */
function enterKpPractice() {
  const raw = route.query.kp;
  if (raw == null || raw === "") return;
  const kpId = Number(Array.isArray(raw) ? raw[0] : raw);
  const clearQuery = () => router.replace({ path: "/quiz" });
  if (!Number.isFinite(kpId) || kpId <= 0) {
    clearQuery();
    return;
  }
  if (practicing.value) {
    clearQuery();
    return;
  }
  selfTestKpId.value = kpId;
  selfTestError.value = "";
  clearQuery();
}

function endPractice() {
  practicing.value = false;
  quizList.value = [];
  quizSummary.value = null;
  quizError.value = "";
  reviewing.value = false;
  askModalOpen.value = false;
  setPreset.value = null;
  currentTestContext.value = null;
  testDoneTitles.value = [];
}

const optionEls = ref<HTMLElement[]>([]);
const optionFocusIdx = ref(0);

/** 单选/判断：逐题模式点选即判；整卷模式只记录选择（可反复改，交卷时统一阅卷） */
function pickOption(opt: string, oi?: number) {
  if (quizResult.value || submitting.value || gradingAll.value) return;
  pickedSingle.value = opt;
  if (oi !== undefined) optionFocusIdx.value = oi;
  if (!isAfterAll.value) {
    userAnswer.value = opt;
    void submitCurrent();
  }
}

function toggleMark() {
  if (gradingAll.value) return;
  const q = currentQuestion.value;
  if (!q) return;
  const next = new Set(markedIds.value);
  if (next.has(q.id)) next.delete(q.id);
  else next.add(q.id);
  markedIds.value = next;
}

/** 底部主按钮（逐题模式）：多选取提交 / 简答翻译提交 / 文章题提交本篇；整卷模式主操作恒为「下一题/交卷」 */
const primaryLabel = computed(() => {
  const q = currentQuestion.value;
  if (!q || isAfterAll.value) return "";
  if (quizResult.value) return quizIdx.value + 1 < quizList.value.length ? "下一题" : "查看成绩单";
  const mode = qTypeMode(q.qType);
  if (mode === "multiple") return submitting.value ? "提交中…" : "提交答案";
  if (mode === "essay") return submitting.value ? "AI 阅卷中…" : "提交（AI 阅卷）";
  if (isPassage.value && currentBlanks.value.length > 0) return submitting.value ? "提交中…" : "提交本篇";
  // 无空位标记的文章题：走文本框作答，同样需要提交
  if (mode === "passage") return submitting.value ? "提交中…" : "提交答案";
  return "";
});
const primaryDisabled = computed(() => {
  const q = currentQuestion.value;
  if (!q || isAfterAll.value || quizResult.value) return true;
  const mode = qTypeMode(q.qType);
  if (mode === "multiple") return pickedMulti.value.length === 0 || submitting.value;
  if (mode === "essay") return !userAnswer.value.trim() || submitting.value;
  if (isPassage.value && currentBlanks.value.length > 0) return !allPassageFilled.value || submitting.value;
  if (mode === "passage") return !userAnswer.value.trim() || submitting.value;
  return true;
});
function primaryAction() {
  const q = currentQuestion.value;
  if (!q) return;
  if (quizResult.value) {
    nextQuestion();
    return;
  }
  if (qTypeMode(q.qType) === "multiple") {
    submitMulti();
    return;
  }
  if (isPassage.value && currentBlanks.value.length > 0) {
    submitPassage();
    return;
  }
  submitCurrent();
}

function onOptionKeydown(e: KeyboardEvent, oi: number): void {
  if (quizResult.value) return;
  const opts = currentOptions.value;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const next = e.key === "ArrowDown" ? (oi + 1) % opts.length : (oi - 1 + opts.length) % opts.length;
    optionFocusIdx.value = next;
    optionEls.value[next]?.focus();
  } else if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    const opt = opts[oi];
    if (currentQuestion.value && qTypeMode(currentQuestion.value.qType) === "multiple") toggleMulti(opt, oi);
    else pickOption(opt, oi);
  }
}

function getInputLabel(): string {
  const q = currentQuestion.value;
  if (!q) return "作答";
  if (q.qType === "cloze") return "填空题作答";
  if (q.qType === "translation") return "翻译题作答";
  return "简答题作答";
}

function getInputPlaceholder(): string {
  const q = currentQuestion.value;
  if (!q) return "写下你的回答…";
  if (q.qType === "cloze") return "填写空缺处的内容…";
  if (q.qType === "translation") return "输入翻译结果…";
  return "写下你的回答…";
}

function getAnswerLabel(): string {
  const q = currentQuestion.value;
  if (!q) return "参考答案";
  if (q.qType === "cloze") return "正确答案";
  if (q.qType === "translation") return "参考译文";
  return "参考答案";
}

function toggleMulti(opt: string, oi?: number) {
  if (quizResult.value || submitting.value || gradingAll.value) return;
  pickedMulti.value = pickedMulti.value.includes(opt)
    ? pickedMulti.value.filter((o) => o !== opt)
    : [...pickedMulti.value, opt];
  if (oi !== undefined) optionFocusIdx.value = oi;
}

function isRightOption(opt: string): boolean {
  if (!quizResult.value || !currentQuestion.value) return false;
  return quizResult.value.isCorrect
    ? currentQuestion.value.answer.split(/[,，]/).map((s) => s.trim()).includes(opt)
    : false;
}

function submitMulti() {
  userAnswer.value = pickedMulti.value.join(",");
  void submitCurrent();
}

async function submitCurrent(secOverride?: number) {
  const q = currentQuestion.value;
  if (!q || quizResult.value) return;
  submitting.value = true;
  try {
    const result = await submitAnswer(q, userAnswer.value, secOverride ?? elapsedQuestionSec(), {
      assisted: assistedQIds.value.has(q.id),
    });
    quizResult.value = result;
    answeredResults.value.push({
      isCorrect: result.isCorrect,
      score: result.score,
      qType: q.qType,
      userAnswer: userAnswer.value,
      feedback: result.feedback,
      masteryNotes: result.masteryNotes,
      planNotes: result.planNotes,
    });
  } catch (e) {
    if (e instanceof GradingFailedError) {
      // 简答题：作答已先落盘（graded=false），保留「重新判分」入口
      pendingGrading.value = e.recordId;
      quizError.value = "判分失败，作答已保存";
    } else {
      console.error("提交作答失败:", e);
      // 在刷题卡片内提示（genError 属于出题卡片，刷题时不可见）
      quizError.value = e instanceof Error ? e.message : String(e);
    }
  } finally {
    submitting.value = false;
  }
}

/** 简答判分失败后重试：只对已保存的作答重新判分并回填 */
async function regrade() {
  const q = currentQuestion.value;
  if (!q || pendingGrading.value === null) return;
  submitting.value = true;
  try {
    const result = await regradeAnswer(q, pendingGrading.value);
    quizResult.value = result;
    pendingGrading.value = null;
    quizError.value = "";
    answeredResults.value.push({
      isCorrect: result.isCorrect,
      score: result.score,
      qType: q.qType,
      userAnswer: userAnswer.value,
      feedback: result.feedback,
      masteryNotes: result.masteryNotes,
      planNotes: result.planNotes,
    });
  } catch (e) {
    console.error("重新判分失败:", e);
    quizError.value = e instanceof Error ? e.message : String(e);
  } finally {
    submitting.value = false;
  }
}

function nextQuestion() {
  if (quizIdx.value + 1 < quizList.value.length) {
    saveDraft();
    quizIdx.value++;
    // 前进的目标题可能已答过（先回退再前进），需恢复状态而非重置
    restoreOrReset();
  } else {
    const total = answeredResults.value.length;
    const correct = answeredResults.value.filter((r) => r.isCorrect).length;
    const essays = answeredResults.value.filter((r) => qTypeMode(r.qType) === "essay");
    const essayAvg = essays.length
      ? String(Math.round(essays.reduce((s, r) => s + Number(r.score || 0), 0) / essays.length))
      : "";
    quizSummary.value = { total, correct, essayCount: essays.length, essayAvg };
    // 测评入口（?set= / ?exam=1）且全部答完 → 自动勾掉计划里对应的 test 任务
    void finishTestTasks();
  }
}

/** 答完最后一题后勾测评任务；失败只提示，不影响刷题小结 */
async function finishTestTasks() {
  const ctx = currentTestContext.value;
  const courseId = currentCourseId();
  if (!ctx || courseId == null) return;
  try {
    testDoneTitles.value = await completeTestTasks(courseId, ctx);
  } catch (e) {
    console.error("测评任务自动勾选失败:", e);
    getBridge().showMessage(e instanceof Error ? e.message : "测评任务自动勾选失败", 4000, "error");
  }
}

function kpNames(q: Question): string[] {
  const map = new Map(knowledgePoints.value.map((k) => [k.id, k.name]));
  return parseQuestionKpIds(q)
    .map((id) => map.get(id))
    .filter((n): n is string => Boolean(n));
}

const { loading, error, load } = useLoad(async (ctx) => {
  if (!ctx.courseId) {
    knowledgePoints.value = [];
    questions.value = [];
    chapters.value = [];
    return;
  }
  const [kps, qs, chs] = await Promise.all([
    queryKnowledgePoints(ctx.courseId),
    queryQuestions(ctx.courseId),
    queryChapters(ctx.courseId),
  ]);
  if (ctx.isStale()) return;
  knowledgePoints.value = kps;
  questions.value = qs;
  chapters.value = chs;
});

// keep-alive 缓存下切回本页不重挂载：其他页签的数据变更（如「课程内容」页提取题目）按 DATA_SAVED 脏集刷新
useDataSavedRefresh(() => void load());

async function generate() {
  if (!currentCourseId() || selectedKpIds.value.length === 0) return;
  generating.value = true;
  genError.value = "";
  genCreated.value = [];
  try {
    const created = await generateQuestions(currentCourseId(), {
      kpIds: selectedKpIds.value,
      count: genCount.value,
      qType: genQType.value,
      difficulty: genDifficulty.value,
    });
    genCreated.value = created;
    questions.value = [...created, ...questions.value];
  } catch (e) {
    genError.value = e instanceof Error ? e.message : String(e);
  } finally {
    generating.value = false;
  }
}

const editing = ref<Question | null>(null);

async function onQuestionSaved() {
  editing.value = null;
  // getData 返回存活对象引用，api 已改底层值；重新加载列表刷新渲染
  try {
    questions.value = await queryQuestions(currentCourseId());
  } catch (e) {
    console.error("刷新题库失败:", e);
  }
  getBridge().showMessage("题目已保存");
}

// ===== 批量操作 =====
const selectedIds = ref<Set<number>>(new Set());
const batchKpOpen = ref(false);

const selectedAll = computed(
  () => filteredQuestions.value.length > 0 && filteredQuestions.value.every((q) => selectedIds.value.has(q.id)),
);

function toggleSelect(id: number) {
  const next = new Set(selectedIds.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  selectedIds.value = next;
}

function toggleSelectAll() {
  const filteredIds = new Set(filteredQuestions.value.map((q) => q.id));
  if (selectedAll.value) {
    selectedIds.value = new Set([...selectedIds.value].filter((id) => !filteredIds.has(id)));
  } else {
    selectedIds.value = new Set([...selectedIds.value, ...filteredIds]);
  }
}

async function batchDelete() {
  const ids = [...selectedIds.value];
  if (ids.length === 0) return;
  if (!(await confirm({ message: `确定删除选中的 ${ids.length} 道题？相关答题记录与错题将一并清理。`, danger: true, confirmText: "删除" }))) return;
  try {
    const removed = await deleteQuestions(ids);
    questions.value = questions.value.filter((q) => !new Set(ids).has(q.id));
    selectedIds.value = new Set();
    getBridge().showMessage(`已删除 ${removed} 道题`);
  } catch (e) {
    console.error("批量删除失败:", e);
    getBridge().showMessage(e instanceof Error ? e.message : "批量删除失败", 4000, "error");
  }
}

function exportMarkdown() {
  const list = filteredQuestions.value;
  if (list.length === 0) return;
  const md = exportQuestionsMarkdown(list, knowledgePoints.value, courseStore.currentCourse?.name ?? "题库", courseStore.currentCourse);
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  a.href = url;
  a.download = `题库-${courseStore.currentCourse?.name ?? "导出"}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}.md`;
  a.click();
  URL.revokeObjectURL(url);
  getBridge().showMessage(`已导出 ${list.length} 题 Markdown`);
}

// ===== 真题导入 =====
const importOpen = ref(false);
const paperModalOpen = ref(false);

/** 真题试卷开刷：模拟考试语义，强制整卷阅卷（交卷后统一出分） */
function beginPractice(questions: Question[]) {
  beginQuiz(shuffleList(questions), null, "afterAll");
}

async function onQuestionsImported(count: number) {
  importOpen.value = false;
  try {
    questions.value = await queryQuestions(currentCourseId());
    getBridge().showMessage(`已导入 ${count} 道真题，可用批量绑定补充知识点`);
  } catch (e) {
    console.error("刷新题库失败:", e);
  }
}

async function onBatchKpSaved(count: number) {
  try {
    questions.value = await queryQuestions(currentCourseId());
  } catch (e) {
    console.error("刷新题库失败:", e);
  }
  getBridge().showMessage(`已更新 ${count} 道题的知识点绑定`);
}

async function delQ(q: Question) {
  if (!(await confirm({ message: `确定删除题目「${q.title.slice(0, 20)}…」？`, danger: true, confirmText: "删除" }))) return;
  try {
    await deleteQuestion(q.id);
    questions.value = questions.value.filter((x) => x.id !== q.id);
  } catch (e) {
    console.error("删除题目失败:", e);
    getBridge().showMessage(e instanceof Error ? e.message : "删除题目失败", 4000, "error");
  }
}

watch(
  () => courseStore.currentCourseId,
  () => {
    // 切课程视为中断当前练习，避免继续答旧课程的题
    if (practicing.value) {
      endPractice();
      getBridge().showMessage("已切换课程，本次练习已结束");
    }
    genError.value = "";
    genCreated.value = [];
    selectedKpIds.value = [];
    filterType.value = "";
    selectedIds.value = new Set();
    selfTestKpId.value = null;
    void load();
  },
);

onMounted(async () => {
  await load();
  // 深链处理必须在数据加载成功后执行，否则题库为空会误清 query / 误起空练习
  if (error.value === "") {
    enterKpPractice();
    void enterPresetSet();
  }
  getSettings()
    .then((s) => {
      quizRevealDefault.value = s.quizRevealMode ?? "immediate";
    })
    .catch(() => {});
});

watch(
  () => route.query.kp,
  async (v) => {
    if (v == null || v === "") return;
    await load();
    if (error.value === "") enterKpPractice();
  },
);

watch(
  () => [route.query.set, route.query.exam] as const,
  async (v) => {
    if ((v[0] == null || v[0] === "") && (v[1] == null || v[1] === "")) return;
    await load();
    if (error.value === "") void enterPresetSet();
  },
);
</script>
