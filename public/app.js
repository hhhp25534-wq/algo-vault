import { LANGUAGES, highlightCode, escapeHtml } from './highlighter.js?v=7';
import { renderMarkdown } from './markdown.js?v=7';
import { PROBLEM_TYPES, getProblemTypeColor, classifyProblem } from './classifier.js?v=10';
import { hasInlineSolution, stripCodeComments, autoAnnotateCode } from './annotator.js?v=10';
import {
  PLATFORMS,
  DIFFICULTIES,
  PRESET_TAGS,
  CODE_SNIPPETS,
  StorageManager,
  generateId,
  getLocalDateStr,
  getNextReviewDate,
  isDueForReview,
  isTemplateProblem,
  normalizeTestCases,
  parseProblemUrl,
  problemToMarkdown,
  getSavedTheme,
  saveTheme,
} from './storage.js?v=6';

const storage = new StorageManager();

const state = {
  problems: [],
  view: 'dashboard', // 'dashboard' | 'problems' | 'review' | 'templates' | 'editor' | 'practice'
  previousView: 'dashboard',
  filters: {
    search: '',
    platform: '',
    problemType: '',
    difficulty: '',
    status: '',
    tag: '',
    sort: 'updated',
  },
  editing: null,
  editorDirty: false,
  activeSolutionIdx: 0,
  edCases: [],
  edCaseIdx: 0,
  edRunResults: [],
  mdMode: 'split',
  showCodeSolution: localStorage.getItem('algovault_show_code_sol_v1') !== 'false',
  practice: {
    problemId: null,
    sideMode: 'hidden', // 'hidden' | 'hint' | 'compare'
    diffMode: 'diff', // 'diff' | 'orig'
    refSolIdx: 0,
    cases: [],
    caseIdx: 0,
    runResults: [],
    startedAt: 0,
    timerHandle: null,
  },
  lastRandomId: null,
  ingestImageDataUrl: '',
  aiConfig: { enabled: false, baseUrl: '', model: '', hasApiKey: false },
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function showToast(msg, type = 'info') {
  const wrap = $('#toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function getPlatformColor(platId) {
  return PLATFORMS.find((p) => p.id === platId)?.color || '#64748b';
}

function getDifficultyClass(diff) {
  if (diff === '简单') return 'badge-easy';
  if (diff === '中等') return 'badge-medium';
  return 'badge-hard';
}

function normalizeLf(str) {
  return String(str || '').replace(/\r\n/g, '\n');
}

function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  $('#btn-theme').textContent = theme === 'dark' ? '☀️' : '🌙';
  saveTheme(theme);
}

function setEditorDirty(dirty) {
  state.editorDirty = Boolean(dirty);
  const badge = $('#editor-dirty-badge');
  if (badge) badge.style.display = state.editorDirty ? 'inline' : 'none';
}

// Incremental persistence helpers
async function upsertOneProblem(problem, silent = false) {
  try {
    const idx = state.problems.findIndex((x) => x.id === problem.id);
    const fallback = [...state.problems];
    if (idx >= 0) fallback[idx] = problem;
    else fallback.unshift(problem);

    state.problems = await storage.upsertProblem(problem, fallback);
    updateSidebarCounts();
    if (!silent) showToast('已保存', 'success');
    return true;
  } catch (err) {
    showToast(err.message || '保存失败', 'error');
    return false;
  }
}

async function deleteOneProblem(id) {
  try {
    const fallback = state.problems.filter((p) => p.id !== id);
    state.problems = await storage.deleteProblem(id, fallback);
    updateSidebarCounts();
    return true;
  } catch (err) {
    showToast(err.message || '删除失败', 'error');
    return false;
  }
}

// Navigation with unsaved changes guard
function stopPracticeTimer() {
  if (state.practice.timerHandle) {
    clearInterval(state.practice.timerHandle);
    state.practice.timerHandle = null;
  }
}

function switchView(viewName, { skipDirtyCheck = false } = {}) {
  if (!skipDirtyCheck && state.view === 'editor' && viewName !== 'editor' && state.editorDirty) {
    if (!confirm('当前编辑尚未保存，确定放弃未保存的修改离开吗？')) {
      return false;
    }
    setEditorDirty(false);
  }

  if (viewName !== 'practice') {
    stopPracticeTimer();
  }
  if (viewName !== 'editor' && viewName !== 'practice') {
    state.previousView = viewName;
  }
  state.view = viewName;

  $$('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  $$('.view').forEach((sec) => sec.classList.remove('active'));
  if (viewName === 'dashboard') {
    $('#view-dashboard').classList.add('active');
    renderDashboard();
  } else if (viewName === 'problems' || viewName === 'review' || viewName === 'templates') {
    $('#view-problems').classList.add('active');
    if (viewName === 'review') {
      $('#problems-view-title').textContent = '🔥 复习与错题队列';
      $('#problems-view-sub').textContent = '集中展示错题本、需复习以及到达艾宾浩斯复习节点的题目';
    } else if (viewName === 'templates') {
      $('#problems-view-title').textContent = '🧩 算法模板库（常用板子）';
      $('#problems-view-sub').textContent = '自动收录勾选了「算法板子」或带有 #模板题 标签的题目，支持一键复制与盲抽默写';
    } else {
      $('#problems-view-title').textContent = '📚 全部题库';
      $('#problems-view-sub').textContent = '支持按平台、难度、状态、专题标签组合检索';
    }
    renderProblemsList();
  } else if (viewName === 'editor') {
    $('#view-editor').classList.add('active');
  } else if (viewName === 'practice') {
    $('#view-practice').classList.add('active');
  }
  return true;
}

function updateSidebarCounts() {
  $('#badge-total').textContent = state.problems.length;
  $('#badge-review').textContent = state.problems.filter(isDueForReview).length;
  $('#badge-templates').textContent = state.problems.filter(isTemplateProblem).length;

  const counts = {};
  state.problems.forEach((p) => {
    counts[p.platform] = (counts[p.platform] || 0) + 1;
  });

  $('#sidebar-platforms').innerHTML = PLATFORMS.map((p) => `
    <button class="plat-shortcut" data-plat="${p.id}">
      <span class="plat-dot" style="background:${p.color}"></span>
      <span>${p.id}</span>
      <span class="plat-count">${counts[p.id] || 0}</span>
    </button>
  `).join('');

  $$('.plat-shortcut').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.filters.platform = btn.dataset.plat;
      $('#filter-platform').value = btn.dataset.plat;
      switchView('problems');
    });
  });

  const allTags = new Set();
  state.problems.forEach((p) => (p.tags || []).forEach((t) => allTags.add(t)));
  const currentTag = state.filters.tag;
  $('#filter-tag').innerHTML =
    '<option value="">全部专题</option>' +
    Array.from(allTags)
      .sort()
      .map((t) => `<option value="${escapeHtml(t)}" ${t === currentTag ? 'selected' : ''}>${escapeHtml(t)}</option>`)
      .join('');
}

// Random Draw Helper
function pickRandomAndPractice(pool, emptyMsg = '当前没有可抽查的题目') {
  if (!pool || pool.length === 0) {
    showToast(emptyMsg, 'error');
    return;
  }
  let candidates = pool;
  if (pool.length > 1 && state.lastRandomId) {
    candidates = pool.filter((p) => p.id !== state.lastRandomId);
  }
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  state.lastRandomId = chosen.id;
  showToast(`🎲 已抽中：${chosen.platform} ${chosen.problemId ? '[' + chosen.problemId + '] ' : ''}${chosen.title}`);
  openPractice(chosen.id);
}

// Streak & Heatmap
function getActivityMap() {
  const map = {};
  state.problems.forEach((p) => {
    const dates = new Set(p.activityDates || []);
    if (p.createdAt) dates.add(getLocalDateStr(p.createdAt));
    if (p.lastReviewedAt) dates.add(getLocalDateStr(p.lastReviewedAt));
    dates.forEach((d) => {
      map[d] = (map[d] || 0) + 1;
    });
  });
  return map;
}

function computeStreak(activityMap) {
  let streak = 0;
  const d = new Date();
  if (!activityMap[getLocalDateStr(d)]) {
    d.setDate(d.getDate() - 1);
  }
  while (activityMap[getLocalDateStr(d)]) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// Dashboard Render
function renderDashboard() {
  const total = state.problems.length;
  const mastered = state.problems.filter((p) => p.status === '已掌握').length;
  const dueList = state.problems.filter(isDueForReview);
  const tplCount = state.problems.filter(isTemplateProblem).length;
  const activityMap = getActivityMap();
  const streak = computeStreak(activityMap);
  const todayCount = activityMap[getLocalDateStr()] || 0;

  $('#kpi-grid').innerHTML = `
    <div class="kpi-card">
      <div class="kpi-label">累计刷题数</div>
      <div class="kpi-value">${total}</div>
      <div class="kpi-sub">今日活跃 ${todayCount} 题 · 板子 ${tplCount} 个</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">已掌握</div>
      <div class="kpi-value" style="color:var(--success)">${mastered}</div>
      <div class="kpi-sub">掌握率 ${total ? Math.round((mastered / total) * 100) : 0}%</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">待复习 / 错题</div>
      <div class="kpi-value" style="color:var(--warn)">${dueList.length}</div>
      <div class="kpi-sub">错题本 ${state.problems.filter((p) => p.status === '错题').length} 题</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">连续刷题天数</div>
      <div class="kpi-value" style="color:var(--primary)">${streak} <span style="font-size:14px;font-weight:500;">天</span></div>
      <div class="kpi-sub">保持手感，每天至少 1 题</div>
    </div>
  `;

  const totalDays = 26 * 7;
  const today = new Date();
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - totalDays + 1);
  startDate.setDate(startDate.getDate() - startDate.getDay());

  const cells = [];
  const cur = new Date(startDate);
  while (cur <= today) {
    const ds = getLocalDateStr(cur);
    const cnt = activityMap[ds] || 0;
    const lv = cnt === 0 ? 0 : cnt === 1 ? 1 : cnt <= 3 ? 2 : cnt <= 5 ? 3 : 4;
    cells.push(`<div class="hm-cell lv${lv}" title="${ds}：${cnt} 次记录/复习"></div>`);
    cur.setDate(cur.getDate() + 1);
  }
  $('#heatmap-container').innerHTML = `<div class="heatmap-grid">${cells.join('')}</div>`;

  if (dueList.length === 0) {
    $('#dash-review-list').innerHTML = '<div class="empty-state" style="padding:24px;">🎉 太棒了！当前没有待复习的题目。可以点右上角「🎲 随机抽题默写」盲测巩固。</div>';
  } else {
    $('#dash-review-list').innerHTML = dueList.slice(0, 5).map((p) => `
      <div class="review-item">
        <div class="review-item-main" data-open-id="${p.id}">
          <div class="review-item-title">${escapeHtml(p.problemId ? `[${p.problemId}] ` : '')}${escapeHtml(p.title)}</div>
          <div class="review-item-meta">
            <span>${escapeHtml(p.platform)}</span>
            ${p.problemType ? `<span class="badge" style="background:${getProblemTypeColor(p.problemType)}22;color:${getProblemTypeColor(p.problemType)}">🎯 ${escapeHtml(p.problemType)}</span>` : ''}
            <span class="badge badge-status-${p.status}">${p.status}</span>
            <span>已复习 ${p.reviewCount || 0} 次</span>
          </div>
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0;">
          <button class="btn btn-ghost btn-xs" data-practice-id="${p.id}">✍️ 默写</button>
          <button class="btn btn-success-outline btn-xs" data-quick-review="${p.id}">✓ 完成复习</button>
        </div>
      </div>
    `).join('');

    $$('#dash-review-list [data-open-id]').forEach((el) => {
      el.addEventListener('click', () => openEditor(el.dataset.openId));
    });
    $$('#dash-review-list [data-practice-id]').forEach((btn) => {
      btn.addEventListener('click', () => openPractice(btn.dataset.practiceId));
    });
    $$('#dash-review-list [data-quick-review]').forEach((btn) => {
      btn.addEventListener('click', () => markProblemReviewed(btn.dataset.quickReview));
    });
  }

  const platCounts = {};
  const diffCounts = { 简单: 0, 中等: 0, 困难: 0 };
  state.problems.forEach((p) => {
    platCounts[p.platform] = (platCounts[p.platform] || 0) + 1;
    if (diffCounts[p.difficulty] !== undefined) diffCounts[p.difficulty]++;
  });

  const maxP = Math.max(1, total);
  const platRows = PLATFORMS.filter((pl) => platCounts[pl.id] > 0 || total === 0).map((pl) => {
    const cnt = platCounts[pl.id] || 0;
    const pct = Math.round((cnt / maxP) * 100);
    return `
      <div class="bar-row">
        <span class="bar-label">${pl.id}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${pl.color}"></div></div>
        <span class="bar-num">${cnt}</span>
      </div>
    `;
  });

  const diffColors = { 简单: '#10b981', 中等: '#f59e0b', 困难: '#ef4444' };
  const diffRows = DIFFICULTIES.map((d) => {
    const cnt = diffCounts[d];
    const pct = Math.round((cnt / maxP) * 100);
    return `
      <div class="bar-row">
        <span class="bar-label">${d}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:${diffColors[d]}"></div></div>
        <span class="bar-num">${cnt}</span>
      </div>
    `;
  });

  $('#dash-stats-breakdown').innerHTML = `
    ${platRows.join('')}
    <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
    ${diffRows.join('')}
  `;

  const tagCounts = {};
  state.problems.forEach((p) => {
    (p.tags || []).forEach((t) => {
      tagCounts[t] = (tagCounts[t] || 0) + 1;
    });
  });
  const sortedTags = Object.entries(tagCounts).sort((a, b) => b[1] - a[1]);
  if (sortedTags.length === 0) {
    $('#dash-topics').innerHTML = '<span class="muted">暂无专题标签，添加题目时选择标签即可自动统计。</span>';
  } else {
    $('#dash-topics').innerHTML = sortedTags.map(([tag, cnt]) => `
      <button class="topic-pill" data-topic="${escapeHtml(tag)}">
        #${escapeHtml(tag)} <span>${cnt}</span>
      </button>
    `).join('');

    $$('#dash-topics .topic-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.filters.tag = btn.dataset.topic;
        $('#filter-tag').value = btn.dataset.topic;
        switchView('problems');
      });
    });
  }
}

// Get filtered list for problems / review / templates view
function getFilteredProblems() {
  const isReviewView = state.view === 'review';
  const isTemplatesView = state.view === 'templates';
  const q = state.filters.search.trim().toLowerCase();

  const list = state.problems.filter((p) => {
    if (isReviewView && !isDueForReview(p)) return false;
    if (isTemplatesView && !isTemplateProblem(p)) return false;
    if (state.filters.platform && p.platform !== state.filters.platform) return false;
    if (state.filters.problemType && p.problemType !== state.filters.problemType) return false;
    if (state.filters.difficulty && p.difficulty !== state.filters.difficulty) return false;
    if (state.filters.status && p.status !== state.filters.status) return false;
    if (state.filters.tag && !(p.tags || []).includes(state.filters.tag)) return false;
    if (q) {
      const codeText = (p.solutions || []).map((s) => s.code || '').join(' ');
      const hay = `${p.problemId || ''} ${p.title || ''} ${p.platform || ''} ${p.problemType || ''} ${(p.tags || []).join(' ')} ${p.notes || ''} ${codeText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const diffOrder = { 简单: 1, 中等: 2, 困难: 3 };
  const statusOrder = { 错题: 1, 需复习: 2, 未完成: 3, 已掌握: 4 };
  list.sort((a, b) => {
    if (state.filters.sort === 'created') {
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    }
    if (state.filters.sort === 'difficulty') {
      return (diffOrder[b.difficulty] || 0) - (diffOrder[a.difficulty] || 0);
    }
    if (state.filters.sort === 'review') {
      return (statusOrder[a.status] || 9) - (statusOrder[b.status] || 9);
    }
    return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
  });

  return list;
}

function renderProblemsList() {
  const isReviewView = state.view === 'review';
  const isTemplatesView = state.view === 'templates';
  const list = getFilteredProblems();

  if (list.length === 0) {
    $('#problems-list').innerHTML = `
      <div class="card empty-state">
        <div style="font-size:32px;margin-bottom:8px;">📭</div>
        <div>${isTemplatesView ? '暂无算法模板，在编辑页勾选「🧩 算法板子」或打上 #模板题 标签即可收录' : '没有找到符合条件的题目记录'}</div>
      </div>
    `;
    return;
  }

  $('#problems-list').innerHTML = list.map((p) => {
    const platColor = getPlatformColor(p.platform);
    const langs = Array.from(new Set((p.solutions || []).map((s) => s.language))).join(' / ');
    const nextRev = getNextReviewDate(p);
    const isTpl = isTemplateProblem(p);
    const firstSol = (p.solutions || [])[0];

    const tplPreviewHtml = isTemplatesView && firstSol
      ? `
        <div class="tpl-code-preview">
          <div class="tpl-code-bar">
            <span>${escapeHtml(firstSol.name || '标准板子')} (${escapeHtml(firstSol.language)})</span>
            <button class="btn btn-ghost btn-xs" data-copy-tpl="${p.id}">📋 复制板子代码</button>
          </div>
          <pre><code>${highlightCode(normalizeLf(firstSol.code || ''), firstSol.language)}</code></pre>
        </div>
      `
      : '';

    return `
      <div class="problem-card" style="${isTemplatesView ? 'flex-direction:column;align-items:stretch;' : ''}">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
          <div class="problem-card-left" data-open-id="${p.id}">
            <div class="problem-title-row">
              <span class="badge" style="background:${platColor}22;color:${platColor}">${escapeHtml(p.platform)}</span>
              <span class="problem-title">${escapeHtml(p.problemId ? `[${p.problemId}] ` : '')}${escapeHtml(p.title)}</span>
              ${p.problemType ? `<span class="badge" style="background:${getProblemTypeColor(p.problemType)}22;color:${getProblemTypeColor(p.problemType)}">🎯 ${escapeHtml(p.problemType)}</span>` : ''}
              ${isTpl ? '<span class="badge" style="background:var(--primary-soft);color:var(--primary);">🧩 板子</span>' : ''}
              <span class="badge ${getDifficultyClass(p.difficulty)}">${escapeHtml(p.difficulty)}</span>
              <span class="badge badge-status-${p.status}">${escapeHtml(p.status)}</span>
            </div>
            <div class="problem-sub-row">
              ${(p.tags || []).map((t) => `<span class="tag-chip">#${escapeHtml(t)}</span>`).join('')}
              ${langs ? `<span>💻 ${escapeHtml(langs)}</span>` : ''}
              ${p.timeComplexity ? `<span>⏱ ${escapeHtml(p.timeComplexity)}</span>` : ''}
              <span>🕒 更新于 ${(p.updatedAt || '').slice(0, 10)}</span>
              ${nextRev ? `<span>📅 下次复习 ${nextRev}</span>` : ''}
            </div>
          </div>
          <div class="problem-actions">
            ${p.url ? `<a class="btn btn-ghost btn-xs" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" title="打开原题">↗</a>` : ''}
            <button class="btn btn-ghost btn-xs" data-practice-id="${p.id}" title="隐藏原代码从头默写并编译自测">✍️ 默写</button>
            ${isReviewView ? `<button class="btn btn-success-outline btn-xs" data-quick-review="${p.id}">✓ 复习完成</button>` : ''}
            <button class="btn btn-ghost btn-xs" data-open-id="${p.id}">查看 / 编辑</button>
          </div>
        </div>
        ${tplPreviewHtml}
      </div>
    `;
  }).join('');

  $$('#problems-list [data-open-id]').forEach((el) => {
    el.addEventListener('click', () => openEditor(el.dataset.openId));
  });
  $$('#problems-list [data-practice-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openPractice(btn.dataset.practiceId);
    });
  });
  $$('#problems-list [data-quick-review]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      markProblemReviewed(btn.dataset.quickReview);
    });
  });
  $$('#problems-list [data-copy-tpl]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const target = state.problems.find((x) => x.id === btn.dataset.copyTpl);
      const code = target?.solutions?.[0]?.code || '';
      try {
        await navigator.clipboard.writeText(code);
        showToast(`已复制「${target.title}」板子代码`, 'success');
      } catch {
        showToast('复制失败', 'error');
      }
    });
  });
}

async function markProblemReviewed(id) {
  const target = state.problems.find((p) => p.id === id);
  if (!target) return;
  const updated = JSON.parse(JSON.stringify(target));
  const nowIso = new Date().toISOString();
  const today = getLocalDateStr();
  updated.reviewCount = (updated.reviewCount || 0) + 1;
  updated.lastReviewedAt = nowIso;
  updated.updatedAt = nowIso;
  if (updated.status === '错题' || updated.status === '需复习') {
    updated.status = '已掌握';
  }
  const dates = new Set(updated.activityDates || []);
  dates.add(today);
  updated.activityDates = Array.from(dates);

  await upsertOneProblem(updated, true);
  showToast(`已打卡复习「${updated.title}」（累计 ${updated.reviewCount} 次）`, 'success');
  if (state.view === 'dashboard') renderDashboard();
  else if (['problems', 'review', 'templates'].includes(state.view)) renderProblemsList();
}

// Multi-Case Tabs Manager (shared logic for Editor & Practice)
function renderCaseTabs({ containerSel, cases, activeIdx, results, onSelect, onAdd, onDelete }) {
  const wrap = $(containerSel);
  wrap.innerHTML =
    cases
      .map((tc, idx) => {
        const res = results?.[idx];
        const dotHtml = res ? `<span class="case-dot st-${res.status}"></span>` : '';
        return `
          <div class="case-tab ${idx === activeIdx ? 'active' : ''}" data-cidx="${idx}">
            ${dotHtml}
            <span>${escapeHtml(tc.name || `样例 ${idx + 1}`)}</span>
            ${cases.length > 1 ? `<button type="button" class="case-del" data-cdel="${idx}" title="删除此样例">×</button>` : ''}
          </div>
        `;
      })
      .join('') +
    `<button type="button" class="btn btn-ghost btn-xs" data-cadd="1" title="新增一组测试样例">+ 样例</button>`;

  wrap.querySelectorAll('.case-tab').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      if (e.target.dataset.cdel !== undefined) return;
      onSelect(Number(tab.dataset.cidx));
    });
  });
  wrap.querySelectorAll('[data-cdel]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onDelete(Number(btn.dataset.cdel));
    });
  });
  wrap.querySelector('[data-cadd]').addEventListener('click', onAdd);
}

// Editor Logic
function createBlankProblem() {
  const nowIso = new Date().toISOString();
  return {
    id: generateId(),
    platform: '力扣',
    problemId: '',
    title: '',
    url: '',
    difficulty: '中等',
    problemType: '',
    status: '已掌握',
    isTemplate: false,
    tags: [],
    timeComplexity: '',
    spaceComplexity: '',
    reviewCount: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
    lastReviewedAt: nowIso,
    activityDates: [getLocalDateStr()],
    notes: '',
    testCases: [{ id: generateId(), name: '样例 1', input: '', expected: '' }],
    solutions: [{ id: generateId(), name: '解法一', language: 'cpp', code: '' }],
  };
}

function openEditor(id = null) {
  if (state.view === 'editor' && state.editorDirty) {
    if (!confirm('当前编辑尚未保存，确定放弃修改并打开另一道题吗？')) return;
  }

  if (id) {
    const found = state.problems.find((p) => p.id === id);
    if (!found) return;
    state.editing = JSON.parse(JSON.stringify(found));
    if (!state.editing.solutions || state.editing.solutions.length === 0) {
      state.editing.solutions = [{ id: generateId(), name: '解法一', language: 'cpp', code: '' }];
    }
    $('#editor-mode-title').textContent = `编辑：${found.title || '未命名题目'}`;
    $('#btn-editor-delete').style.display = 'inline-flex';
    $('#btn-editor-reviewed').style.display = 'inline-flex';
    $('#btn-editor-practice').style.display = 'inline-flex';
  } else {
    state.editing = createBlankProblem();
    if (state.view === 'templates') {
      state.editing.isTemplate = true;
      state.editing.tags = ['模板题'];
    }
    $('#editor-mode-title').textContent = '新建刷题记录';
    $('#btn-editor-delete').style.display = 'none';
    $('#btn-editor-reviewed').style.display = 'none';
    $('#btn-editor-practice').style.display = 'inline-flex';
  }

  state.activeSolutionIdx = 0;
  state.edCases = normalizeTestCases(state.editing);
  state.edCaseIdx = 0;
  state.edRunResults = [];
  if (!id) {
    // New blank problem: always start editable
    state.showCodeSolution = true;
  }
  populateEditorFields({ autoFillIfEmpty: Boolean(id) });
  setEditorDirty(false);
  switchView('editor', { skipDirtyCheck: true });
}

function syncEdActiveCase() {
  const tc = state.edCases[state.edCaseIdx];
  if (!tc) return;
  tc.input = $('#ed-stdin').value;
  tc.expected = $('#ed-expected').value;
}

function loadEdActiveCase() {
  const tc = state.edCases[state.edCaseIdx] || { name: '样例 1', input: '', expected: '' };
  $('#ed-stdin').value = tc.input || '';
  $('#ed-expected').value = tc.expected || '';

  const res = state.edRunResults[state.edCaseIdx];
  $('#ed-stdout-label').textContent = `运行结果 (${tc.name || `样例 ${state.edCaseIdx + 1}`})`;
  if (res) {
    const isErr = ['CE', 'RE', 'TLE', 'ERR'].includes(res.status);
    $('#ed-stdout').className = `io-output${isErr ? ' err' : ''}`;
    const parts = [];
    if (res.stdout) parts.push(res.stdout);
    if (res.stderr) parts.push((parts.length ? '\n--- stderr ---\n' : '') + res.stderr);
    $('#ed-stdout').textContent = parts.join('') || '(无输出)';
  } else {
    $('#ed-stdout').className = 'io-output';
    $('#ed-stdout').textContent = '按 F9 或点击「运行全部样例」使用本机编译器执行...';
  }
}

function refreshEdCaseTabs() {
  renderCaseTabs({
    containerSel: '#ed-case-tabs',
    cases: state.edCases,
    activeIdx: state.edCaseIdx,
    results: state.edRunResults,
    onSelect: (idx) => {
      syncEdActiveCase();
      state.edCaseIdx = idx;
      refreshEdCaseTabs();
      loadEdActiveCase();
    },
    onAdd: () => {
      syncEdActiveCase();
      state.edCases.push({
        id: generateId(),
        name: `样例 ${state.edCases.length + 1}`,
        input: '',
        expected: '',
      });
      state.edCaseIdx = state.edCases.length - 1;
      setEditorDirty(true);
      refreshEdCaseTabs();
      loadEdActiveCase();
    },
    onDelete: (idx) => {
      if (state.edCases.length <= 1) return;
      state.edCases.splice(idx, 1);
      state.edRunResults.splice(idx, 1);
      state.edCases.forEach((c, i) => {
        if (/^样例 \d+$/.test(c.name)) c.name = `样例 ${i + 1}`;
      });
      state.edCaseIdx = Math.max(0, Math.min(state.edCaseIdx, state.edCases.length - 1));
      setEditorDirty(true);
      refreshEdCaseTabs();
      loadEdActiveCase();
    },
  });
}

function setNotesMode(mode) {
  const safeMode = mode === 'edit' ? 'edit' : 'preview';
  state.mdMode = safeMode;
  $('#notes-body').className = `notes-body mode-${safeMode}`;
  const btn = $('#btn-toggle-notes-edit');
  if (btn) {
    btn.textContent = safeMode === 'edit' ? '✓ 完成预览' : '✏️ 编辑笔记';
    btn.classList.toggle('btn-primary', safeMode === 'edit');
    btn.classList.toggle('btn-ghost', safeMode !== 'edit');
  }
}

function populateEditorFields({ autoFillIfEmpty = false } = {}) {
  const p = state.editing;
  $('#ed-platform').value = p.platform || '力扣';
  $('#ed-problemId').value = p.problemId || '';
  $('#ed-title').value = p.title || '';
  $('#ed-difficulty').value = p.difficulty || '中等';
  $('#ed-type').value = p.problemType || '';
  $('#ed-status').value = p.status || '已掌握';
  $('#ed-is-template').checked = isTemplateProblem(p);
  $('#ed-url').value = p.url || '';
  $('#ed-time').value = p.timeComplexity || '';
  $('#ed-space').value = p.spaceComplexity || '';
  $('#ed-notes').value = normalizeLf(p.notes || '');
  $('#ed-tag-input').value = '';
  $('#ed-run-status').textContent = '';
  $('#ed-run-status').className = 'run-status';

  // Always default to clean Preview mode (no raw Markdown source clutter)
  setNotesMode('preview');

  updateUrlLink();
  renderEditorTags();
  renderSolutionTabs();
  loadActiveSolution({ autoFillIfEmpty });
  refreshEdCaseTabs();
  loadEdActiveCase();
  updateMarkdownPreview();
}

function updateUrlLink() {
  const url = $('#ed-url').value.trim();
  const link = $('#ed-url-open');
  if (/^https?:\/\//i.test(url)) {
    link.href = url;
    link.style.display = 'inline-flex';
  } else {
    link.style.display = 'none';
  }
}

function renderEditorTags() {
  const tags = state.editing.tags || [];
  $('#ed-tags-list').innerHTML = tags.map((t) => `
    <span class="tag-chip">
      #${escapeHtml(t)}
      <button type="button" data-remove-tag="${escapeHtml(t)}">×</button>
    </span>
  `).join('');

  $$('[data-remove-tag]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editing.tags = state.editing.tags.filter((x) => x !== btn.dataset.removeTag);
      setEditorDirty(true);
      renderEditorTags();
    });
  });
}

function addTagToEditing(rawTag) {
  const tag = rawTag.trim();
  if (!tag) return;
  if (!state.editing.tags.includes(tag)) {
    state.editing.tags.push(tag);
    setEditorDirty(true);
    renderEditorTags();
  }
}

function renderSolutionTabs() {
  const sols = state.editing.solutions;
  const wrap = $('#solution-tabs');
  wrap.innerHTML =
    sols.map((s, idx) => `
      <div class="sol-tab ${idx === state.activeSolutionIdx ? 'active' : ''}" data-sol-idx="${idx}">
        <span class="sol-tab-name" title="双击重命名">${escapeHtml(s.name)}</span>
        ${sols.length > 1 ? `<button class="sol-tab-close" data-del-sol="${idx}" title="删除此解法">×</button>` : ''}
      </div>
    `).join('') +
    `<button class="btn btn-ghost btn-xs" id="btn-add-sol" title="添加多解法">+ 解法</button>`;

  $$('.sol-tab').forEach((el) => {
    const idx = Number(el.dataset.solIdx);
    el.addEventListener('click', (e) => {
      if (e.target.dataset.delSol !== undefined) return;
      syncCurrentSolution();
      state.activeSolutionIdx = idx;
      renderSolutionTabs();
      loadActiveSolution();
    });
    el.addEventListener('dblclick', () => {
      const nextName = prompt('重命名解法标签：', sols[idx].name);
      if (nextName && nextName.trim()) {
        sols[idx].name = nextName.trim();
        setEditorDirty(true);
        renderSolutionTabs();
      }
    });
  });

  $$('[data-del-sol]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.delSol);
      if (sols.length <= 1) return;
      sols.splice(idx, 1);
      state.activeSolutionIdx = Math.max(0, state.activeSolutionIdx - (idx <= state.activeSolutionIdx ? 1 : 0));
      setEditorDirty(true);
      renderSolutionTabs();
      loadActiveSolution();
    });
  });

  $('#btn-add-sol').addEventListener('click', () => {
    syncCurrentSolution();
    const curLang = sols[state.activeSolutionIdx]?.language || 'cpp';
    sols.push({
      id: generateId(),
      name: `解法 ${sols.length + 1}`,
      language: curLang,
      code: '',
    });
    state.activeSolutionIdx = sols.length - 1;
    setEditorDirty(true);
    renderSolutionTabs();
    loadActiveSolution();
  });
}

function syncCurrentSolution() {
  const sol = state.editing?.solutions[state.activeSolutionIdx];
  if (!sol) return;
  sol.language = $('#ed-lang').value;
  // Never overwrite stored commented code when user is viewing stripped read-only pure code
  if (state.showCodeSolution) {
    sol.code = normalizeLf($('#ed-code').value);
  }
}

function updateCodeSolToggleUI() {
  const btn = $('#btn-toggle-code-sol');
  const banner = $('#code-pure-banner');
  const codeEl = $('#ed-code');
  if (!btn || !banner || !codeEl) return;

  if (state.showCodeSolution) {
    btn.textContent = '💡 题解：开';
    btn.classList.add('btn-primary');
    btn.classList.remove('btn-ghost');
    banner.style.display = 'none';
    codeEl.readOnly = false;
  } else {
    btn.textContent = '🙈 题解：关';
    btn.classList.remove('btn-primary');
    btn.classList.add('btn-ghost');
    banner.style.display = 'flex';
    codeEl.readOnly = true;
  }
}

function loadActiveSolution({ autoFillIfEmpty = false } = {}) {
  const sol = state.editing.solutions[state.activeSolutionIdx];
  const lang = sol.language || 'cpp';
  $('#ed-lang').value = lang;

  let rawCode = normalizeLf(sol.code || '');
  let autoFilled = false;

  if (state.showCodeSolution && autoFillIfEmpty && rawCode.trim().length > 0 && !hasInlineSolution(rawCode, lang)) {
    rawCode = autoAnnotateCode(rawCode, lang, {
      title: state.editing.title,
      notes: state.editing.notes,
      problemType: state.editing.problemType,
      tags: state.editing.tags,
      timeComplexity: state.editing.timeComplexity,
      spaceComplexity: state.editing.spaceComplexity,
    });
    sol.code = rawCode;
    autoFilled = true;
  }

  $('#ed-code').value = state.showCodeSolution ? rawCode : stripCodeComments(rawCode, lang);
  updateCodeSolToggleUI();
  updateCodeHighlight();

  if (autoFilled) {
    setEditorDirty(true);
    showToast('💡 检测到原代码缺少题解注释，已自动为你补全题解（按 Ctrl+S 可保存）', 'success');
  }
}

function updateCodeHighlight() {
  const code = $('#ed-code').value;
  const lang = $('#ed-lang').value;
  const codeEl = $('#code-highlight code');
  codeEl.innerHTML = highlightCode(code, lang) + (code.endsWith('\n') ? ' ' : '\n');

  const lines = code.split('\n').length;
  let gutter = '';
  for (let i = 1; i <= lines; i++) gutter += i + '\n';
  $('#code-gutter').textContent = gutter;
}

function updateMarkdownPreview() {
  $('#ed-notes-preview').innerHTML = renderMarkdown($('#ed-notes').value);
}

async function saveCurrentEditor() {
  if (!state.editing) return false;
  syncCurrentSolution();
  syncEdActiveCase();

  // Commit any un-pressed tag text in #ed-tag-input (Bug Fix #2)
  const pendingTag = $('#ed-tag-input').value.trim();
  if (pendingTag) {
    addTagToEditing(pendingTag);
    $('#ed-tag-input').value = '';
  }

  const title = $('#ed-title').value.trim();
  if (!title) {
    showToast('请先输入题目名称', 'error');
    $('#ed-title').focus();
    return false;
  }

  const nowIso = new Date().toISOString();
  const today = getLocalDateStr();
  const p = state.editing;
  p.platform = $('#ed-platform').value;
  p.problemId = $('#ed-problemId').value.trim();
  p.title = title;
  p.difficulty = $('#ed-difficulty').value;
  p.problemType = $('#ed-type').value;
  p.status = $('#ed-status').value;
  // Auto-classify problemType on save if user left it blank
  if (!p.problemType) {
    const autoCls = classifyProblem({
      title: p.title,
      notes: p.notes,
      code: (p.solutions || []).map((s) => s.code || '').join('\n'),
      existingTags: p.tags || [],
    });
    p.problemType = autoCls.problemType;
    $('#ed-type').value = p.problemType;
  }
  p.isTemplate = $('#ed-is-template').checked;
  p.url = $('#ed-url').value.trim();
  p.timeComplexity = $('#ed-time').value.trim();
  p.spaceComplexity = $('#ed-space').value.trim();
  p.notes = $('#ed-notes').value;
  p.testCases = JSON.parse(JSON.stringify(state.edCases));
  p.testInput = state.edCases[0]?.input ?? '';
  p.testExpected = state.edCases[0]?.expected ?? '';
  p.updatedAt = nowIso;

  const dates = new Set(p.activityDates || []);
  dates.add(today);
  p.activityDates = Array.from(dates);

  const savedOk = await upsertOneProblem(JSON.parse(JSON.stringify(p)));
  if (!savedOk) return false;

  setEditorDirty(false);
  $('#editor-mode-title').textContent = `编辑：${p.title}`;
  $('#btn-editor-delete').style.display = 'inline-flex';
  $('#btn-editor-reviewed').style.display = 'inline-flex';
  $('#btn-editor-practice').style.display = 'inline-flex';
  return true;
}

// Batch Multi-Case Code Execution
async function executeMultiCase({ lang, code, cases, statusEl, btnEl, onResults }) {
  if (!code.trim()) {
    showToast('请先输入代码再运行', 'error');
    return;
  }

  const origText = btnEl.textContent;
  btnEl.disabled = true;
  btnEl.textContent = '⏳ 编译运行中...';
  statusEl.textContent = '正在执行...';
  statusEl.className = 'run-status';

  try {
    const res = await storage.runCode({ language: lang, code, cases });
    const timePart = typeof res.timeMs === 'number' && res.timeMs > 0 ? ` · ${res.timeMs} ms` : '';
    statusEl.textContent = `[${res.status}] ${res.message}${timePart}`;
    statusEl.className = `run-status st-${res.status}`;

    const caseResults = Array.isArray(res.results) && res.results.length > 0
      ? res.results
      : cases.map((_, i) => (i === 0 ? res : null));

    onResults(caseResults, res);
  } catch (err) {
    statusEl.textContent = '[ERR] 运行失败';
    statusEl.className = 'run-status st-ERR';
    onResults([{ status: 'ERR', stdout: '', stderr: err.message || '请求本地编译接口失败' }], null);
  } finally {
    btnEl.disabled = false;
    btnEl.textContent = origText;
  }
}

// Line-level LCS Diff
function computeLineDiff(origText, newText) {
  const a = normalizeLf(origText).split('\n');
  const b = normalizeLf(newText).split('\n');
  const m = a.length;
  const n = b.length;

  if (m * n > 250000) {
    return [
      ...a.map((line) => ({ type: 'del', text: line })),
      ...b.map((line) => ({ type: 'add', text: line })),
    ];
  }

  const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const out = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i++;
    } else {
      out.push({ type: 'add', text: b[j] });
      j++;
    }
  }
  while (i < m) out.push({ type: 'del', text: a[i++] });
  while (j < n) out.push({ type: 'add', text: b[j++] });
  return out;
}

function formatElapsed(ms) {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

function updatePracticeHighlight() {
  const code = $('#pr-code').value;
  const lang = $('#pr-lang').value;
  $('#pr-code-highlight code').innerHTML = highlightCode(code, lang) + (code.endsWith('\n') ? ' ' : '\n');
  const lines = code.split('\n').length;
  let gutter = '';
  for (let i = 1; i <= lines; i++) gutter += i + '\n';
  $('#pr-code-gutter').textContent = gutter;
}

function syncPrActiveCase() {
  const tc = state.practice.cases[state.practice.caseIdx];
  if (!tc) return;
  tc.input = $('#pr-stdin').value;
  tc.expected = $('#pr-expected').value;
}

function loadPrActiveCase() {
  const tc = state.practice.cases[state.practice.caseIdx] || { name: '样例 1', input: '', expected: '' };
  $('#pr-stdin').value = tc.input || '';
  $('#pr-expected').value = tc.expected || '';

  const res = state.practice.runResults[state.practice.caseIdx];
  $('#pr-stdout-label').textContent = `运行结果 (${tc.name || `样例 ${state.practice.caseIdx + 1}`})`;
  if (res) {
    const isErr = ['CE', 'RE', 'TLE', 'ERR'].includes(res.status);
    $('#pr-stdout').className = `io-output${isErr ? ' err' : ''}`;
    const parts = [];
    if (res.stdout) parts.push(res.stdout);
    if (res.stderr) parts.push((parts.length ? '\n--- stderr ---\n' : '') + res.stderr);
    $('#pr-stdout').textContent = parts.join('') || '(无输出)';
  } else {
    $('#pr-stdout').className = 'io-output';
    $('#pr-stdout').textContent = '写完后按 F9 或点击「运行全部样例」验证结果...';
  }
}

function refreshPrCaseTabs() {
  renderCaseTabs({
    containerSel: '#pr-case-tabs',
    cases: state.practice.cases,
    activeIdx: state.practice.caseIdx,
    results: state.practice.runResults,
    onSelect: (idx) => {
      syncPrActiveCase();
      state.practice.caseIdx = idx;
      refreshPrCaseTabs();
      loadPrActiveCase();
    },
    onAdd: () => {
      syncPrActiveCase();
      state.practice.cases.push({
        id: generateId(),
        name: `样例 ${state.practice.cases.length + 1}`,
        input: '',
        expected: '',
      });
      state.practice.caseIdx = state.practice.cases.length - 1;
      refreshPrCaseTabs();
      loadPrActiveCase();
    },
    onDelete: (idx) => {
      if (state.practice.cases.length <= 1) return;
      state.practice.cases.splice(idx, 1);
      state.practice.runResults.splice(idx, 1);
      state.practice.cases.forEach((c, i) => {
        if (/^样例 \d+$/.test(c.name)) c.name = `样例 ${i + 1}`;
      });
      state.practice.caseIdx = Math.max(0, Math.min(state.practice.caseIdx, state.practice.cases.length - 1));
      refreshPrCaseTabs();
      loadPrActiveCase();
    },
  });
}

function renderPracticeSide() {
  const p = state.problems.find((x) => x.id === state.practice.problemId);
  if (!p) return;

  const mode = state.practice.sideMode;
  const sideTitle = $('#pr-side-title');
  const sideTools = $('#pr-side-tools');
  const sideBody = $('#pr-side-body');

  $('#btn-pr-hint').classList.toggle('btn-primary', mode === 'hint');
  $('#btn-pr-hint').classList.toggle('btn-ghost', mode !== 'hint');
  $('#btn-pr-compare').classList.toggle('btn-primary', mode === 'compare');
  $('#btn-pr-compare').classList.toggle('btn-ghost', mode !== 'compare');

  if (mode === 'hidden') {
    sideTitle.textContent = '🎯 专注默写中';
    sideTools.style.display = 'none';
    sideBody.innerHTML = `
      <div class="practice-focus-box">
        <div class="practice-focus-icon">🧠</div>
        <div style="font-size:15px;font-weight:600;color:var(--text);">已为你隐藏原题解代码与笔记</div>
        <div style="max-width:350px;">尝试不看答案独立写出完整代码（可用左上角「⚡ 插入模板头」一键生成头文件），写完按 <code>F9</code> 批量跑样例验证。</div>
        <div class="practice-focus-actions">
          <button class="btn btn-ghost btn-sm" id="btn-focus-hint">💡 偷看思路笔记</button>
          <button class="btn btn-ghost btn-sm" id="btn-focus-compare">👀 对比原代码</button>
        </div>
      </div>
    `;
    $('#btn-focus-hint').addEventListener('click', () => {
      state.practice.sideMode = 'hint';
      renderPracticeSide();
    });
    $('#btn-focus-compare').addEventListener('click', () => {
      state.practice.sideMode = 'compare';
      renderPracticeSide();
    });
    return;
  }

  if (mode === 'hint') {
    sideTitle.textContent = '💡 思路与踩坑笔记（代码已隐藏）';
    sideTools.style.display = 'none';
    sideBody.innerHTML = `<div class="md-content">${renderMarkdown(p.notes || '')}</div>`;
    return;
  }

  sideTitle.textContent = '👀 原代码对比';
  sideTools.style.display = 'flex';
  const sols = p.solutions || [];
  const sol = sols[state.practice.refSolIdx] || sols[0] || { name: '原代码', language: 'cpp', code: '' };

  if (state.practice.diffMode === 'orig') {
    sideBody.innerHTML = `
      <div class="diff-legend"><span>参考解法：<strong>${escapeHtml(sol.name)}</strong> (${escapeHtml(sol.language)})</span></div>
      <pre class="orig-code-pre"><code>${highlightCode(normalizeLf(sol.code || ''), sol.language)}</code></pre>
    `;
  } else {
    const diff = computeLineDiff(sol.code || '', $('#pr-code').value);
    const linesHtml = diff
      .map((d) => {
        const prefix = d.type === 'del' ? '- ' : d.type === 'add' ? '+ ' : '  ';
        return `<div class="diff-line ${d.type}">${escapeHtml(prefix + d.text)}</div>`;
      })
      .join('');
    sideBody.innerHTML = `
      <div class="diff-legend">
        <span style="color:var(--danger);">- 红色：原 AC 代码</span>
        <span style="color:var(--success);">+ 绿色：你本次默写</span>
      </div>
      <div class="diff-view">${linesHtml}</div>
    `;
  }
}

function openPractice(id) {
  const p = state.problems.find((x) => x.id === id);
  if (!p) return;

  stopPracticeTimer();
  state.practice.problemId = p.id;
  state.practice.sideMode = 'hidden';
  state.practice.diffMode = 'diff';
  state.practice.refSolIdx = 0;
  state.practice.cases = normalizeTestCases(p);
  state.practice.caseIdx = 0;
  state.practice.runResults = [];
  state.practice.startedAt = Date.now();

  $('#pr-title').textContent = `${p.problemId ? `[${p.problemId}] ` : ''}${p.title}`;
  const platColor = getPlatformColor(p.platform);
  $('#pr-badges').innerHTML = `
    <span class="badge" style="background:${platColor}22;color:${platColor}">${escapeHtml(p.platform)}</span>
    <span class="badge ${getDifficultyClass(p.difficulty)}">${escapeHtml(p.difficulty)}</span>
  `;

  const urlBtn = $('#pr-url-open');
  if (p.url && /^https?:\/\//i.test(p.url)) {
    urlBtn.href = p.url;
    urlBtn.style.display = 'inline-flex';
  } else {
    urlBtn.style.display = 'none';
  }

  const sols = p.solutions || [];
  $('#pr-ref-sol').innerHTML = sols
    .map((s, idx) => `<option value="${idx}">${escapeHtml(s.name || `解法 ${idx + 1}`)}</option>`)
    .join('');

  $('#pr-lang').value = sols[0]?.language || 'cpp';
  $('#pr-code').value = '';
  $('#pr-run-status').textContent = '';
  $('#pr-run-status').className = 'run-status';

  updatePracticeHighlight();
  refreshPrCaseTabs();
  loadPrActiveCase();
  renderPracticeSide();

  $('#pr-timer').textContent = '⏱ 00:00';
  state.practice.timerHandle = setInterval(() => {
    $('#pr-timer').textContent = `⏱ ${formatElapsed(Date.now() - state.practice.startedAt)}`;
  }, 1000);

  switchView('practice', { skipDirtyCheck: true });
  $('#pr-code').focus();
}

// IDE-like Code Editor Enhancements: Auto-indent, Shift+Tab, Multi-line indent, Bracket Auto-Pair
const PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
const CLOSERS = new Set([')', ']', '}', '"', "'"]);

function attachSmartCodeEditor(textarea, onChanged) {
  textarea.addEventListener('keydown', (e) => {
    const val = textarea.value;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;

    // Tab / Shift+Tab
    if (e.key === 'Tab') {
      e.preventDefault();
      if (start !== end && val.slice(start, end).includes('\n')) {
        // Multi-line indent / unindent
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const block = val.slice(lineStart, end);
        const lines = block.split('\n');
        const transformed = e.shiftKey
          ? lines.map((l) => l.replace(/^( {1,4}|\t)/, ''))
          : lines.map((l) => '    ' + l);
        const joined = transformed.join('\n');
        textarea.value = val.slice(0, lineStart) + joined + val.slice(end);
        textarea.selectionStart = lineStart;
        textarea.selectionEnd = lineStart + joined.length;
      } else if (e.shiftKey) {
        const lineStart = val.lastIndexOf('\n', start - 1) + 1;
        const prefix = val.slice(lineStart, start);
        const m = prefix.match(/^( {1,4}|\t)/);
        if (m) {
          const rmLen = m[0].length;
          textarea.value = val.slice(0, lineStart) + val.slice(lineStart + rmLen);
          textarea.selectionStart = textarea.selectionEnd = Math.max(lineStart, start - rmLen);
        }
      } else {
        textarea.value = val.slice(0, start) + '    ' + val.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 4;
      }
      onChanged();
      return;
    }

    // Enter with smart auto-indent
    if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const lineBefore = val.slice(lineStart, start);
      const baseIndent = (lineBefore.match(/^[ \t]*/) || [''])[0];
      const trimmedBefore = lineBefore.trimEnd();
      const prevChar = trimmedBefore.slice(-1);
      const nextChar = val[end] || '';

      if (prevChar === '{' && nextChar === '}') {
        const insert = `\n${baseIndent}    \n${baseIndent}`;
        textarea.value = val.slice(0, start) + insert + val.slice(end);
        const cursor = start + 1 + baseIndent.length + 4;
        textarea.selectionStart = textarea.selectionEnd = cursor;
      } else {
        const extra = prevChar === '{' || prevChar === ':' ? '    ' : '';
        const insert = `\n${baseIndent}${extra}`;
        textarea.value = val.slice(0, start) + insert + val.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + insert.length;
      }
      onChanged();
      return;
    }

    // Skip over existing closing bracket/quote
    if (!e.ctrlKey && !e.metaKey && !e.altKey && start === end && CLOSERS.has(e.key) && val[start] === e.key) {
      if ((e.key === '"' || e.key === "'") && val[start - 1] === '\\') return;
      e.preventDefault();
      textarea.selectionStart = textarea.selectionEnd = start + 1;
      return;
    }

    // Auto-pair opening bracket/quote
    if (!e.ctrlKey && !e.metaKey && !e.altKey && PAIRS[e.key]) {
      const close = PAIRS[e.key];
      if (start !== end) {
        e.preventDefault();
        const selected = val.slice(start, end);
        textarea.value = val.slice(0, start) + e.key + selected + close + val.slice(end);
        textarea.selectionStart = start + 1;
        textarea.selectionEnd = end + 1;
        onChanged();
        return;
      }
      const nextCh = val[start] || '';
      if (!/[A-Za-z0-9_]/.test(nextCh)) {
        if ((e.key === '"' || e.key === "'") && /[A-Za-z0-9_\\]/.test(val[start - 1] || '')) return;
        e.preventDefault();
        textarea.value = val.slice(0, start) + e.key + close + val.slice(end);
        textarea.selectionStart = textarea.selectionEnd = start + 1;
        onChanged();
      }
    }
  });
}

// Paste / Upload Image into Markdown Notes
async function insertImageIntoNotes(file) {
  const area = $('#ed-notes');
  const placeholder = `![上传图片中...]()`;
  const pos = area.selectionStart ?? area.value.length;
  area.value = area.value.slice(0, pos) + placeholder + area.value.slice(pos);
  updateMarkdownPreview();

  try {
    const imgUrl = await storage.uploadImage(file);
    const mdTag = `![截图](${imgUrl})`;
    area.value = area.value.replace(placeholder, mdTag);
    setEditorDirty(true);
    updateMarkdownPreview();
    showToast('图片已保存并插入笔记', 'success');
  } catch (err) {
    area.value = area.value.replace(placeholder, '');
    updateMarkdownPreview();
    showToast(err.message || '图片保存失败', 'error');
  }
}

// Window focus hot-sync (Bug Fix #1: zero-F5 sync when external agent adds problems!)
let syncingNow = false;
async function checkExternalUpdates() {
  if (syncingNow) return;
  syncingNow = true;
  try {
    const fresh = await storage.checkRemoteUpdate();
    if (fresh) {
      const prevLen = state.problems.length;
      state.problems = fresh;
      updateSidebarCounts();
      if (state.view === 'dashboard') renderDashboard();
      else if (['problems', 'review', 'templates'].includes(state.view)) renderProblemsList();
      const diff = fresh.length - prevLen;
      showToast(diff > 0 ? `🔄 已自动同步题库（新增 ${diff} 题）` : '🔄 已自动同步最新题库', 'success');
    }
  } finally {
    syncingNow = false;
  }
}

// Setup UI & Event Listeners
function setupUI() {
  const platOptions = PLATFORMS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  $('#ed-platform').innerHTML = platOptions;
  $('#filter-platform').innerHTML = '<option value="">全部平台</option>' + platOptions;

  const typeOptions = PROBLEM_TYPES.map((t) => `<option value="${t.id}">🎯 ${t.label}</option>`).join('');
  $('#ed-type').innerHTML = '<option value="">未分类（保存自动识别）</option>' + typeOptions;
  $('#filter-type').innerHTML = '<option value="">全部考察类型</option>' + typeOptions;

  const langOptions = LANGUAGES.map((l) => `<option value="${l.id}">${l.label}</option>`).join('');
  $('#ed-lang').innerHTML = langOptions;
  $('#pr-lang').innerHTML = langOptions;

  const snippetOptions =
    '<option value="">⚡ 插入模板头...</option>' +
    CODE_SNIPPETS.map((s) => `<option value="${s.id}">${escapeHtml(s.label)}</option>`).join('');
  $('#ed-snippet').innerHTML = snippetOptions;
  $('#pr-snippet').innerHTML = snippetOptions;

  $('#ed-preset-tags').innerHTML = PRESET_TAGS.map(
    (t) => `<button type="button" class="preset-tag-btn" data-preset="${t}">+ ${t}</button>`
  ).join('');
  $$('.preset-tag-btn').forEach((btn) => {
    btn.addEventListener('click', () => addTagToEditing(btn.dataset.preset));
  });

  // Nav & Random Draw
  $$('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('#btn-new-problem').addEventListener('click', () => openEditor(null));
  $('#btn-goto-review').addEventListener('click', () => switchView('review'));

  $('#btn-dash-random').addEventListener('click', () => {
    const due = state.problems.filter(isDueForReview);
    const pool = due.length > 0 ? due : state.problems;
    pickRandomAndPractice(pool, '题库还是空的，先添加一道题吧！');
  });
  $('#btn-list-random').addEventListener('click', () => {
    const pool = getFilteredProblems();
    pickRandomAndPractice(pool, '当前筛选列表下没有可默写的题目');
  });

  $('#dash-search').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.filters.search = e.target.value;
      $('#filter-search').value = e.target.value;
      switchView('problems');
    }
  });

  // Filters
  $('#filter-search').addEventListener('input', (e) => {
    state.filters.search = e.target.value;
    renderProblemsList();
  });
  $('#filter-platform').addEventListener('change', (e) => {
    state.filters.platform = e.target.value;
    renderProblemsList();
  });
  $('#filter-type').addEventListener('change', (e) => {
    state.filters.problemType = e.target.value;
    renderProblemsList();
  });
  $('#btn-batch-classify').addEventListener('click', async () => {
    let updatedCount = 0;
    for (const p of state.problems) {
      if (!p.problemType) {
        const cls = classifyProblem({
          title: p.title,
          notes: p.notes,
          code: (p.solutions || []).map((s) => s.code || '').join('\n'),
          existingTags: p.tags || [],
        });
        p.problemType = cls.problemType;
        p.tags = Array.from(new Set([...(p.tags || []), ...cls.tags])).slice(0, 6);
        updatedCount++;
      }
    }
    if (updatedCount === 0) {
      showToast('所有题目都已经标注了考察类型！', 'info');
      return;
    }
    state.problems = await storage.saveBatch(state.problems, 'replace');
    updateSidebarCounts();
    renderProblemsList();
    showToast(`🧠 已自动识别并补全 ${updatedCount} 道题的考察类型与知识点！`, 'success');
  });
  $('#filter-difficulty').addEventListener('change', (e) => {
    state.filters.difficulty = e.target.value;
    renderProblemsList();
  });
  $('#filter-status').addEventListener('change', (e) => {
    state.filters.status = e.target.value;
    renderProblemsList();
  });
  $('#filter-tag').addEventListener('change', (e) => {
    state.filters.tag = e.target.value;
    renderProblemsList();
  });
  $('#filter-sort').addEventListener('change', (e) => {
    state.filters.sort = e.target.value;
    renderProblemsList();
  });
  $('#btn-clear-filters').addEventListener('click', () => {
    state.filters = { search: '', platform: '', problemType: '', difficulty: '', status: '', tag: '', sort: 'updated' };
    $('#filter-search').value = '';
    $('#filter-platform').value = '';
    $('#filter-type').value = '';
    $('#filter-difficulty').value = '';
    $('#filter-status').value = '';
    $('#filter-tag').value = '';
    $('#filter-sort').value = 'updated';
    renderProblemsList();
  });

  // Editor dirty tracking on metadata inputs
  ['#ed-platform', '#ed-problemId', '#ed-title', '#ed-difficulty', '#ed-type', '#ed-status', '#ed-is-template', '#ed-time', '#ed-space', '#ed-stdin', '#ed-expected'].forEach((sel) => {
    $(sel).addEventListener('input', () => setEditorDirty(true));
    $(sel).addEventListener('change', () => setEditorDirty(true));
  });

  $('#btn-ed-classify').addEventListener('click', () => {
    if (!state.editing) return;
    syncCurrentSolution();
    const cls = classifyProblem({
      title: $('#ed-title').value,
      notes: $('#ed-notes').value,
      code: (state.editing.solutions || []).map((s) => s.code || '').join('\n'),
      existingTags: state.editing.tags || [],
    });
    $('#ed-type').value = cls.problemType;
    state.editing.problemType = cls.problemType;
    cls.tags.forEach((t) => {
      if (!state.editing.tags.includes(t)) state.editing.tags.push(t);
    });
    if (cls.isTemplate) {
      $('#ed-is-template').checked = true;
      state.editing.isTemplate = true;
    }
    renderEditorTags();
    setEditorDirty(true);
    showToast(`🎯 识别为「${cls.problemType}」：${cls.reason}`, 'success');
  });

  // Auto-detect Platform & ID from URL (Feature #6)
  $('#ed-url').addEventListener('input', () => {
    setEditorDirty(true);
    updateUrlLink();
    const parsed = parseProblemUrl($('#ed-url').value);
    if (parsed) {
      let changed = false;
      if (parsed.platform && $('#ed-platform').value !== parsed.platform) {
        $('#ed-platform').value = parsed.platform;
        changed = true;
      }
      if (parsed.problemId && !$('#ed-problemId').value.trim()) {
        $('#ed-problemId').value = parsed.problemId;
        changed = true;
      }
      if (changed) {
        showToast(`🔗 已自动识别平台：${parsed.platform}${parsed.problemId ? ' (' + parsed.problemId + ')' : ''}`);
      }
    }
  });

  $('#ed-tag-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTagToEditing(e.target.value);
      e.target.value = '';
    }
  });

  // Editor Topbar actions
  $('#btn-editor-back').addEventListener('click', () => switchView(state.previousView || 'problems'));
  $('#btn-editor-save').addEventListener('click', saveCurrentEditor);
  $('#btn-editor-practice').addEventListener('click', async () => {
    if (!state.editing) return;
    const ok = await saveCurrentEditor();
    if (ok) openPractice(state.editing.id);
  });
  $('#btn-editor-delete').addEventListener('click', async () => {
    if (!state.editing) return;
    if (!confirm(`确定要删除「${state.editing.title || '此记录'}」吗？此操作不可撤销。`)) return;
    const ok = await deleteOneProblem(state.editing.id);
    if (ok) {
      setEditorDirty(false);
      showToast('已删除记录');
      switchView(state.previousView || 'problems', { skipDirtyCheck: true });
    }
  });
  $('#btn-editor-reviewed').addEventListener('click', async () => {
    const ok = await saveCurrentEditor();
    if (!ok || !state.editing) return;
    await markProblemReviewed(state.editing.id);
    const updated = state.problems.find((p) => p.id === state.editing.id);
    if (updated) {
      state.editing = JSON.parse(JSON.stringify(updated));
      $('#ed-status').value = state.editing.status;
      setEditorDirty(false);
    }
  });
  $('#btn-editor-export-md').addEventListener('click', () => {
    syncCurrentSolution();
    const p = {
      ...state.editing,
      platform: $('#ed-platform').value,
      problemId: $('#ed-problemId').value.trim(),
      title: $('#ed-title').value.trim() || '未命名题目',
      difficulty: $('#ed-difficulty').value,
      status: $('#ed-status').value,
      isTemplate: $('#ed-is-template').checked,
      url: $('#ed-url').value.trim(),
      timeComplexity: $('#ed-time').value.trim(),
      spaceComplexity: $('#ed-space').value.trim(),
      notes: $('#ed-notes').value,
    };
    downloadFile(`${p.platform}_${p.problemId || 'note'}_${p.title}.md`, problemToMarkdown(p), 'text/markdown;charset=utf-8');
  });

  // Editor Code Area + Snippet Inserter + Runner
  const codeArea = $('#ed-code');
  const codePre = $('#code-highlight');
  const gutter = $('#code-gutter');

  codeArea.addEventListener('input', () => {
    setEditorDirty(true);
    updateCodeHighlight();
  });
  codeArea.addEventListener('scroll', () => {
    codePre.scrollTop = codeArea.scrollTop;
    codePre.scrollLeft = codeArea.scrollLeft;
    gutter.scrollTop = codeArea.scrollTop;
  });
  attachSmartCodeEditor(codeArea, () => {
    setEditorDirty(true);
    updateCodeHighlight();
  });

  $('#ed-lang').addEventListener('change', () => {
    setEditorDirty(true);
    syncCurrentSolution();
    updateCodeHighlight();
  });

  function setCodeSolutionVisible(visible) {
    if (!state.editing) return;
    if (state.showCodeSolution) {
      syncCurrentSolution();
    }
    state.showCodeSolution = Boolean(visible);
    localStorage.setItem('algovault_show_code_sol_v1', String(state.showCodeSolution));
    loadActiveSolution({ autoFillIfEmpty: state.showCodeSolution });
  }

  $('#btn-toggle-code-sol').addEventListener('click', () => {
    setCodeSolutionVisible(!state.showCodeSolution);
  });
  $('#btn-restore-code-sol').addEventListener('click', () => {
    setCodeSolutionVisible(true);
  });

  $('#ed-snippet').addEventListener('change', (e) => {
    const snip = CODE_SNIPPETS.find((s) => s.id === e.target.value);
    e.target.value = '';
    if (!snip) return;
    if (!state.showCodeSolution) {
      setCodeSolutionVisible(true);
    }
    if (codeArea.value.trim() && !confirm('当前代码框非空，要用所选代码模板替换当前内容吗？')) return;
    $('#ed-lang').value = snip.lang;
    codeArea.value = snip.code;
    setEditorDirty(true);
    syncCurrentSolution();
    updateCodeHighlight();
    codeArea.focus();
  });

  $('#btn-copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(codeArea.value);
      showToast('代码已复制到剪贴板', 'success');
    } catch {
      showToast('复制失败，请手动 Ctrl+C', 'error');
    }
  });

  $('#btn-ed-run').addEventListener('click', () => {
    syncEdActiveCase();
    executeMultiCase({
      lang: $('#ed-lang').value,
      code: codeArea.value,
      cases: state.edCases,
      statusEl: $('#ed-run-status'),
      btnEl: $('#btn-ed-run'),
      onResults: (caseResults) => {
        state.edRunResults = caseResults;
        const firstFailIdx = caseResults.findIndex((r) => r && !['AC', 'OK'].includes(r.status));
        if (firstFailIdx >= 0) state.edCaseIdx = firstFailIdx;
        refreshEdCaseTabs();
        loadEdActiveCase();
      },
    });
  });

  $('#btn-ed-runner-toggle').addEventListener('click', () => {
    const io = $('#ed-runner-io');
    const collapsed = io.classList.toggle('collapsed');
    $('#btn-ed-runner-toggle').textContent = collapsed ? '展开' : '收起';
  });

  // Markdown Notes + Paste Image
  $('#ed-notes').addEventListener('input', () => {
    setEditorDirty(true);
    updateMarkdownPreview();
  });
  $('#ed-notes').addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      const file = imgItem.getAsFile();
      if (file) insertImageIntoNotes(file);
    }
  });
  $('#input-note-img').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) insertImageIntoNotes(file);
    e.target.value = '';
  });

  $('#btn-toggle-notes-edit').addEventListener('click', () => {
    const next = state.mdMode === 'edit' ? 'preview' : 'edit';
    setNotesMode(next);
    if (next === 'edit') $('#ed-notes').focus();
  });

  $('#btn-insert-tpl').addEventListener('click', () => {
    const tpl = `### 题目大意\n简要概括输入输出和核心约束。\n\n### 核心思路\n1. 思路步骤一\n2. 思路步骤二\n\n### 踩坑与边界条件\n- 空数组 / 单元素 / 溢出（注意 \`long long\`）\n\n### 复杂度分析\n- 时间复杂度：$O(n)$\n- 空间复杂度：$O(1)$\n`;
    const area = $('#ed-notes');
    area.value = area.value.trim() ? area.value + '\n\n' + tpl : tpl;
    setEditorDirty(true);
    updateMarkdownPreview();
    setNotesMode('edit');
    area.focus();
  });

  // Practice / Rewrite Mode controls
  $('#btn-pr-back').addEventListener('click', () => switchView(state.previousView || 'problems'));
  $('#btn-pr-hint').addEventListener('click', () => {
    state.practice.sideMode = state.practice.sideMode === 'hint' ? 'hidden' : 'hint';
    renderPracticeSide();
  });
  $('#btn-pr-compare').addEventListener('click', () => {
    state.practice.sideMode = state.practice.sideMode === 'compare' ? 'hidden' : 'compare';
    renderPracticeSide();
  });
  $('#pr-ref-sol').addEventListener('change', (e) => {
    state.practice.refSolIdx = Number(e.target.value) || 0;
    renderPracticeSide();
  });
  $$('#pr-diff-mode button').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('#pr-diff-mode button').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.practice.diffMode = btn.dataset.dmode;
      renderPracticeSide();
    });
  });

  const prCode = $('#pr-code');
  const prPre = $('#pr-code-highlight');
  const prGutter = $('#pr-code-gutter');
  const onPrChanged = () => {
    updatePracticeHighlight();
    if (state.practice.sideMode === 'compare' && state.practice.diffMode === 'diff') {
      renderPracticeSide();
    }
  };
  prCode.addEventListener('input', onPrChanged);
  prCode.addEventListener('scroll', () => {
    prPre.scrollTop = prCode.scrollTop;
    prPre.scrollLeft = prCode.scrollLeft;
    prGutter.scrollTop = prCode.scrollTop;
  });
  attachSmartCodeEditor(prCode, onPrChanged);

  $('#pr-lang').addEventListener('change', updatePracticeHighlight);
  $('#pr-snippet').addEventListener('change', (e) => {
    const snip = CODE_SNIPPETS.find((s) => s.id === e.target.value);
    e.target.value = '';
    if (!snip) return;
    if (prCode.value.trim() && !confirm('要用所选模板头替换当前默写内容吗？')) return;
    $('#pr-lang').value = snip.lang;
    prCode.value = snip.code;
    onPrChanged();
    prCode.focus();
  });

  $('#btn-pr-reset').addEventListener('click', () => {
    if (prCode.value.trim() && !confirm('确定清空当前默写内容重新开始吗？')) return;
    prCode.value = '';
    onPrChanged();
    prCode.focus();
  });
  $('#btn-pr-copy').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prCode.value);
      showToast('默写代码已复制', 'success');
    } catch {
      showToast('复制失败', 'error');
    }
  });
  $('#btn-pr-run').addEventListener('click', () => {
    syncPrActiveCase();
    executeMultiCase({
      lang: $('#pr-lang').value,
      code: prCode.value,
      cases: state.practice.cases,
      statusEl: $('#pr-run-status'),
      btnEl: $('#btn-pr-run'),
      onResults: (caseResults) => {
        state.practice.runResults = caseResults;
        const firstFailIdx = caseResults.findIndex((r) => r && !['AC', 'OK'].includes(r.status));
        if (firstFailIdx >= 0) state.practice.caseIdx = firstFailIdx;
        refreshPrCaseTabs();
        loadPrActiveCase();
      },
    });
  });

  $('#btn-pr-save-sol').addEventListener('click', async () => {
    const found = state.problems.find((x) => x.id === state.practice.problemId);
    if (!found) return;
    syncPrActiveCase();
    const code = normalizeLf(prCode.value);
    if (!code.trim()) {
      showToast('默写代码为空，无法保存', 'error');
      return;
    }
    const updated = JSON.parse(JSON.stringify(found));
    updated.solutions = updated.solutions || [];
    updated.solutions.push({
      id: generateId(),
      name: `默写 (${getLocalDateStr().slice(5)})`,
      language: $('#pr-lang').value,
      code,
    });
    // Always save edited test cases (including cleared empty strings - Bug Fix #5)
    updated.testCases = JSON.parse(JSON.stringify(state.practice.cases));
    updated.testInput = state.practice.cases[0]?.input ?? '';
    updated.testExpected = state.practice.cases[0]?.expected ?? '';
    updated.updatedAt = new Date().toISOString();

    await upsertOneProblem(updated, true);
    $('#pr-ref-sol').innerHTML = updated.solutions
      .map((s, idx) => `<option value="${idx}">${escapeHtml(s.name)}</option>`)
      .join('');
    showToast('已将本次默写另存为新解法！', 'success');
  });

  $('#btn-pr-pass').addEventListener('click', async () => {
    const found = state.problems.find((x) => x.id === state.practice.problemId);
    if (!found) return;
    syncPrActiveCase();
    const elapsed = formatElapsed(Date.now() - state.practice.startedAt);
    const updated = JSON.parse(JSON.stringify(found));
    const nowIso = new Date().toISOString();
    const today = getLocalDateStr();

    updated.testCases = JSON.parse(JSON.stringify(state.practice.cases));
    updated.testInput = state.practice.cases[0]?.input ?? '';
    updated.testExpected = state.practice.cases[0]?.expected ?? '';
    updated.reviewCount = (updated.reviewCount || 0) + 1;
    updated.lastReviewedAt = nowIso;
    updated.updatedAt = nowIso;
    if (updated.status === '错题' || updated.status === '需复习') {
      updated.status = '已掌握';
    }
    const dates = new Set(updated.activityDates || []);
    dates.add(today);
    updated.activityDates = Array.from(dates);

    await upsertOneProblem(updated, true);
    showToast(`🎉 默写通关「${updated.title}」！本次用时 ${elapsed}`, 'success');
    switchView(state.previousView || 'review', { skipDirtyCheck: true });
  });

  // Theme toggle
  $('#btn-theme').addEventListener('click', () => {
    const cur = document.documentElement.getAttribute('data-theme');
    applyTheme(cur === 'dark' ? 'light' : 'dark');
  });

  // Backup Modal (Merge & Replace)
  const modal = $('#modal-backup');
  $('#btn-backup').addEventListener('click', () => {
    $('#backup-mode-desc').textContent =
      storage.mode === 'local-file'
        ? `当前运行在本地文件模式（实时增量保存 + 切回窗口自动热同步）：${storage.dataFile}`
        : '当前运行在纯前端浏览器模式，数据保存在本地浏览器中，建议定期导出 JSON 备份。';
    $('#backup-disk-md-row').style.display = storage.mode === 'local-file' ? 'flex' : 'none';
    modal.style.display = 'flex';
  });
  $('#btn-close-backup').addEventListener('click', () => (modal.style.display = 'none'));
  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.style.display = 'none';
  });

  $('#btn-export-json').addEventListener('click', () => {
    const payload = JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), problems: state.problems }, null, 2);
    downloadFile(`algovault_backup_${getLocalDateStr()}.json`, payload, 'application/json');
    showToast('已下载 JSON 备份', 'success');
  });

  async function handleJsonImport(file, mode) {
    if (!file) return;
    if (mode === 'replace' && !confirm('⚠️「覆盖恢复」会用备份文件完全替换当前所有记录，确定继续吗？')) {
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const imported = Array.isArray(parsed) ? parsed : parsed.problems;
      if (!Array.isArray(imported)) throw new Error('无效的 JSON 格式');

      imported.forEach((item) => {
        if (!item.id) item.id = generateId();
      });

      if (mode === 'replace') {
        state.problems = await storage.saveBatch(imported, 'replace');
        showToast(`覆盖恢复成功！共载入 ${state.problems.length} 条记录`, 'success');
      } else {
        const byId = new Map(state.problems.map((p) => [p.id, p]));
        const byPlatPid = new Map();
        state.problems.forEach((p) => {
          if (p.platform && p.problemId) {
            byPlatPid.set(`${p.platform}::${p.problemId}`, p);
          }
        });
        let added = 0;
        let skippedDup = 0;
        imported.forEach((item) => {
          const key = item.platform && item.problemId ? `${item.platform}::${item.problemId}` : null;
          const existing = byId.get(item.id) || (key ? byPlatPid.get(key) : null);
          if (existing) {
            // Preserve existing rich notes/solutions, fill missing URL or testCases if empty
            if (!existing.url && item.url) existing.url = item.url;
            if ((!existing.notes || !existing.notes.trim()) && item.notes) existing.notes = item.notes;
            skippedDup++;
          } else {
            byId.set(item.id, item);
            if (key) byPlatPid.set(key, item);
            added++;
          }
        });
        state.problems = await storage.saveBatch(Array.from(byId.values()), 'replace');
        showToast(`合并导入成功！新增 ${added} 道 AC 题${skippedDup ? `（跳过已有重复 ${skippedDup} 道）` : ''}`, 'success');
      }
      updateSidebarCounts();
      modal.style.display = 'none';
      switchView(state.view, { skipDirtyCheck: true });
    } catch (err) {
      showToast('导入失败：' + err.message, 'error');
    }
  }

  $('#input-import-json').addEventListener('change', async (e) => {
    await handleJsonImport(e.target.files?.[0], 'merge');
    e.target.value = '';
  });
  $('#input-replace-json').addEventListener('change', async (e) => {
    await handleJsonImport(e.target.files?.[0], 'replace');
    e.target.value = '';
  });

  $('#btn-export-all-md').addEventListener('click', () => {
    const allMd = state.problems.map(problemToMarkdown).join('\n\n---\n\n');
    downloadFile(`algovault_notes_${getLocalDateStr()}.md`, allMd, 'text/markdown;charset=utf-8');
    showToast('已下载 Markdown 合集', 'success');
  });

  $('#btn-export-disk-md').addEventListener('click', async () => {
    try {
      const res = await storage.exportMarkdownToDisk(state.problems);
      showToast(`已成功导出 ${res.count} 个 .md 文件到 data/notes/`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Smart Quick-Ingest Modal
  const ingestModal = $('#modal-ingest');
  const aiCfgModal = $('#modal-ai-cfg');

  function updateIngestEngineBadge() {
    const badge = $('#ing-engine-badge');
    const hint = $('#ing-hint');
    if (state.aiConfig.enabled && state.aiConfig.baseUrl && state.aiConfig.model) {
      badge.textContent = `🤖 大模型：${state.aiConfig.model}`;
      hint.textContent = '已启用大模型 API 解析（支持看图识别、逐行注释与深度笔记；若调用失败会自动降级本地引擎）。';
    } else {
      badge.textContent = '⚡ 本地离线引擎';
      hint.textContent = '默认零配置本地秒级识别；在右上角「⚙️ AI 设置」填入大模型 API 后可直接看图解析。';
    }
  }

  function setIngestImage(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      state.ingestImageDataUrl = reader.result;
      $('#ing-img-preview').src = state.ingestImageDataUrl;
      $('#ing-img-preview-wrap').style.display = 'flex';
      showToast('已载入题面截图', 'success');
    };
    reader.readAsDataURL(file);
  }

  function clearIngestImage() {
    state.ingestImageDataUrl = '';
    $('#ing-img-preview').src = '';
    $('#ing-img-preview-wrap').style.display = 'none';
  }

  async function openSmartIngestModal() {
    state.aiConfig = await storage.getAiConfig();
    updateIngestEngineBadge();
    ingestModal.style.display = 'flex';
    $('#ing-code').focus();
  }

  $('#btn-smart-ingest').addEventListener('click', openSmartIngestModal);
  $('#btn-close-ingest').addEventListener('click', () => (ingestModal.style.display = 'none'));
  ingestModal.addEventListener('click', (e) => {
    if (e.target === ingestModal) ingestModal.style.display = 'none';
  });

  // Allow pasting screenshot anywhere inside ingest modal
  ingestModal.addEventListener('paste', (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((it) => it.type.startsWith('image/'));
    if (imgItem) {
      e.preventDefault();
      const file = imgItem.getAsFile();
      if (file) setIngestImage(file);
    }
  });
  $('#ing-img-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) setIngestImage(file);
    e.target.value = '';
  });
  $('#btn-ing-clear-img').addEventListener('click', clearIngestImage);

  function buildProblemFromIngest(res) {
    const nowIso = new Date().toISOString();
    const today = getLocalDateStr();
    const cases =
      Array.isArray(res.testCases) && res.testCases.length > 0
        ? res.testCases
        : [{ id: generateId(), name: '样例 1', input: '', expected: '' }];

    return {
      id: generateId(),
      platform: res.platform || 'AcWing',
      problemId: res.problemId || '',
      title: res.title || '未命名题目',
      url: res.url || '',
      difficulty: res.difficulty || '中等',
      problemType: res.problemType || '',
      status: res.status || '已掌握',
      isTemplate: Boolean(res.isTemplate),
      tags: Array.isArray(res.tags) ? res.tags : [],
      timeComplexity: res.timeComplexity || '',
      spaceComplexity: res.spaceComplexity || '',
      reviewCount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
      lastReviewedAt: nowIso,
      activityDates: [today],
      notes: res.notes || '',
      testCases: cases,
      testInput: cases[0]?.input ?? '',
      testExpected: cases[0]?.expected ?? '',
      solutions: [
        {
          id: generateId(),
          name: res.solutionName || 'AC 代码',
          language: res.language || 'cpp',
          code: normalizeLf(res.code || ''),
        },
      ],
    };
  }

  async function runSmartIngest(mode) {
    const text = $('#ing-text').value.trim();
    const code = $('#ing-code').value.trim();
    if (!code && !text && !state.ingestImageDataUrl) {
      showToast('请至少粘贴一段代码（或题面/截图）', 'error');
      return;
    }

    const btnSave = $('#btn-ing-save');
    const btnPrev = $('#btn-ing-preview');
    const prevSaveText = btnSave.textContent;
    const prevPrevText = btnPrev.textContent;
    btnSave.disabled = true;
    btnPrev.disabled = true;
    btnSave.textContent = '⏳ 正在智能识别...';
    btnPrev.textContent = '⏳ 识别中...';

    try {
      const resp = await storage.smartIngest({
        text,
        code,
        imageDataUrl: state.ingestImageDataUrl,
        attachImage: $('#ing-attach-img').checked,
      });

      if (resp.fallbackReason) {
        showToast(`大模型调用失败（${resp.fallbackReason}），已自动用本地引擎完成识别`, 'info');
      }

      const problem = buildProblemFromIngest(resp.result);

      if (mode === 'save') {
        // Deduplicate by platform + problemId if already exists
        if (problem.platform && problem.problemId) {
          const existing = state.problems.find(
            (p) => p.platform === problem.platform && p.problemId === problem.problemId
          );
          if (existing) {
            problem.id = existing.id;
            problem.createdAt = existing.createdAt;
            problem.reviewCount = existing.reviewCount || 0;
            problem.activityDates = Array.from(new Set([...(existing.activityDates || []), getLocalDateStr()]));
          }
        }
        const ok = await upsertOneProblem(problem, true);
        if (ok) {
          ingestModal.style.display = 'none';
          $('#ing-text').value = '';
          $('#ing-code').value = '';
          clearIngestImage();
          const tagHint = problem.tags.length ? ` · 分类：${problem.tags.join('/')}` : '';
          showToast(`🚀 已自动入库「${problem.platform} ${problem.problemId ? '[' + problem.problemId + '] ' : ''}${problem.title}」${tagHint}`, 'success');
          if (state.view === 'dashboard') renderDashboard();
          else if (['problems', 'review', 'templates'].includes(state.view)) renderProblemsList();
        }
      } else {
        // Open pre-filled in Editor for review/tweaks
        ingestModal.style.display = 'none';
        $('#ing-text').value = '';
        $('#ing-code').value = '';
        clearIngestImage();

        state.editing = problem;
        state.activeSolutionIdx = 0;
        state.edCases = normalizeTestCases(problem);
        state.edCaseIdx = 0;
        state.edRunResults = [];
        $('#editor-mode-title').textContent = `智能识别预览：${problem.title}`;
        $('#btn-editor-delete').style.display = 'none';
        $('#btn-editor-reviewed').style.display = 'none';
        $('#btn-editor-practice').style.display = 'inline-flex';
        populateEditorFields();
        setEditorDirty(true);
        switchView('editor', { skipDirtyCheck: true });
        showToast(`⚡ 识别完成（${resp.result.engine}），确认无误后按 Ctrl+S 保存`, 'success');
      }
    } catch (err) {
      showToast(err.message || '智能识别失败', 'error');
    } finally {
      btnSave.disabled = false;
      btnPrev.disabled = false;
      btnSave.textContent = prevSaveText;
      btnPrev.textContent = prevPrevText;
    }
  }

  $('#btn-ing-save').addEventListener('click', () => runSmartIngest('save'));
  $('#btn-ing-preview').addEventListener('click', () => runSmartIngest('preview'));

  // AI Settings Modal
  const AI_PRESETS = {
    deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
    qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-vl-max' },
    zhipu: { baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4v-flash' },
    ollama: { baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5-coder:7b' },
  };

  $('#btn-open-ai-cfg').addEventListener('click', async () => {
    const cfg = await storage.getAiConfig();
    state.aiConfig = cfg;
    $('#aicfg-enabled').checked = Boolean(cfg.enabled);
    $('#aicfg-url').value = cfg.baseUrl || '';
    $('#aicfg-model').value = cfg.model || '';
    $('#aicfg-key').value = '';
    $('#aicfg-key-status').textContent = cfg.hasApiKey ? '（已保存 Key）' : '（未设置）';
    aiCfgModal.style.display = 'flex';
  });
  $('#btn-close-ai-cfg').addEventListener('click', () => (aiCfgModal.style.display = 'none'));
  aiCfgModal.addEventListener('click', (e) => {
    if (e.target === aiCfgModal) aiCfgModal.style.display = 'none';
  });
  $$('[data-ai-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = AI_PRESETS[btn.dataset.aiPreset];
      if (!p) return;
      $('#aicfg-enabled').checked = true;
      $('#aicfg-url').value = p.baseUrl;
      $('#aicfg-model').value = p.model;
    });
  });
  $('#btn-save-ai-cfg').addEventListener('click', async () => {
    try {
      const saved = await storage.saveAiConfig({
        enabled: $('#aicfg-enabled').checked,
        baseUrl: $('#aicfg-url').value,
        model: $('#aicfg-model').value,
        apiKey: $('#aicfg-key').value,
      });
      state.aiConfig = saved;
      updateIngestEngineBadge();
      aiCfgModal.style.display = 'none';
      showToast('AI 引擎设置已保存', 'success');
    } catch (err) {
      showToast(err.message || '保存失败', 'error');
    }
  });

  // Global keyboard shortcuts & unload guard & focus hot-sync
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (state.view === 'editor') {
        e.preventDefault();
        saveCurrentEditor();
      }
    }
    if (e.key === 'F9') {
      if (state.view === 'editor') {
        e.preventDefault();
        $('#btn-ed-run').click();
      } else if (state.view === 'practice') {
        e.preventDefault();
        $('#btn-pr-run').click();
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      openSmartIngestModal();
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (state.view === 'dashboard') {
        $('#dash-search').focus();
      } else {
        if (switchView('problems')) $('#filter-search').focus();
      }
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.view === 'editor' && state.editorDirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  window.addEventListener('focus', checkExternalUpdates);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkExternalUpdates();
  });
}

// Bootstrap
async function init() {
  applyTheme(getSavedTheme());
  setupUI();

  state.problems = await storage.init();

  const pill = $('#storage-pill');
  const label = $('#storage-label');
  if (storage.mode === 'local-file') {
    pill.classList.remove('browser');
    label.textContent = '本地文件实时同步';
  } else {
    pill.classList.add('browser');
    label.textContent = '浏览器存储模式';
  }

  updateSidebarCounts();
  switchView('dashboard', { skipDirtyCheck: true });
}

init();
