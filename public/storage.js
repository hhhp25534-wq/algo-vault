// Dual-mode storage: Local Node API (data/problems.json) with seamless localStorage fallback

const LOCAL_KEY = 'algovault_problems_v1';
const THEME_KEY = 'algovault_theme_v1';

export const PLATFORMS = [
  { id: '力扣', label: '力扣 LeetCode', color: '#f59e0b' },
  { id: '牛客', label: '牛客 NowCoder', color: '#10b981' },
  { id: '洛谷', label: '洛谷 Luogu', color: '#3b82f6' },
  { id: 'AcWing', label: 'AcWing', color: '#06b6d4' },
  { id: 'Codeforces', label: 'Codeforces', color: '#ec4899' },
  { id: 'AtCoder', label: 'AtCoder', color: '#8b5cf6' },
  { id: '其他', label: '其他平台', color: '#64748b' },
];

export const DIFFICULTIES = ['简单', '中等', '困难'];

export const STATUSES = [
  { id: '已掌握', label: '已掌握', color: '#10b981' },
  { id: '需复习', label: '需复习', color: '#f59e0b' },
  { id: '错题', label: '错题本', color: '#ef4444' },
  { id: '未完成', label: '未完成', color: '#64748b' },
];

export const PRESET_TAGS = [
  '模板题', '数组', '数组模拟', '哈希表', '双指针', '滑动窗口', '链表',
  '栈与队列', '单调栈', '单调队列', '二叉树', 'DFS/BFS', '二分查找', '贪心',
  '动态规划', '背包问题', '回溯', '图论', '最短路', '并查集', '前缀和', '差分', '位运算', '字符串', '数学'
];

export const CODE_SNIPPETS = [
  {
    id: 'cpp_acm',
    lang: 'cpp',
    label: 'C++ 竞赛快读头 (ACM/AcWing/洛谷)',
    code: `#include <iostream>
#include <vector>
#include <string>
#include <algorithm>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

    
    return 0;
}
`,
  },
  {
    id: 'cpp_lc',
    lang: 'cpp',
    label: 'C++ 力扣本地调试模板 (含 main)',
    code: `#include <iostream>
#include <vector>
#include <string>
#include <unordered_map>
#include <algorithm>
using namespace std;

class Solution {
public:
    
};

int main() {
    Solution sol;
    
    return 0;
}
`,
  },
  {
    id: 'py_acm',
    lang: 'python',
    label: 'Python 算法快读模板',
    code: `import sys

def solve():
    input = sys.stdin.readline
    

if __name__ == '__main__':
    solve()
`,
  },
  {
    id: 'js_acm',
    lang: 'javascript',
    label: 'JavaScript (Node.js) 标准输入模板',
    code: `const fs = require('fs');
const tokens = fs.readFileSync(0, 'utf8').trim().split(/\\s+/);
let ptr = 0;
const next = () => tokens[ptr++];

`,
  },
];

// Spaced repetition intervals in days
const REVIEW_INTERVALS = [1, 3, 7, 14, 30, 60];

export function generateId() {
  return 'p_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
}

export function getLocalDateStr(dateInput = new Date()) {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function isTemplateProblem(problem) {
  if (!problem) return false;
  return Boolean(problem.isTemplate || (problem.tags || []).includes('模板题'));
}

export function normalizeTestCases(problem) {
  if (Array.isArray(problem?.testCases) && problem.testCases.length > 0) {
    return problem.testCases.map((tc, idx) => ({
      id: tc.id || generateId(),
      name: tc.name || `样例 ${idx + 1}`,
      input: tc.input ?? '',
      expected: tc.expected ?? '',
    }));
  }
  return [
    {
      id: generateId(),
      name: '样例 1',
      input: problem?.testInput ?? '',
      expected: problem?.testExpected ?? '',
    },
  ];
}

export function parseProblemUrl(rawUrl) {
  const urlStr = String(rawUrl || '').trim();
  if (!/^https?:\/\//i.test(urlStr)) return null;
  try {
    const u = new URL(urlStr);
    const host = u.hostname.toLowerCase();
    const path = u.pathname;

    if (host.includes('leetcode.cn') || host.includes('leetcode.com')) {
      const m = path.match(/\/problems\/([^/]+)/i);
      return { platform: '力扣', slug: m ? m[1] : '' };
    }
    if (host.includes('luogu.com.cn')) {
      const m = path.match(/\/problem\/([A-Za-z0-9_]+)/i);
      return { platform: '洛谷', problemId: m ? m[1].toUpperCase() : '' };
    }
    if (host.includes('acwing.com')) {
      return { platform: 'AcWing' };
    }
    if (host.includes('nowcoder.com')) {
      const m = path.match(/\/practice\/([A-Za-z0-9]+)/i);
      return { platform: '牛客', problemId: m && m[1].length <= 10 ? m[1] : '' };
    }
    if (host.includes('codeforces.com')) {
      const m1 = path.match(/\/contest\/(\d+)\/problem\/([A-Za-z0-9]+)/i);
      const m2 = path.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/i);
      const m = m1 || m2;
      return { platform: 'Codeforces', problemId: m ? `${m[1]}${m[2].toUpperCase()}` : '' };
    }
    if (host.includes('atcoder.jp')) {
      const m = path.match(/\/tasks\/([A-Za-z0-9_]+)/i);
      return { platform: 'AtCoder', problemId: m ? m[1].toUpperCase() : '' };
    }
  } catch {}
  return null;
}

export function getNextReviewDate(problem) {
  if (problem.status === '未完成') return null;
  const base = new Date(problem.lastReviewedAt || problem.updatedAt || problem.createdAt || Date.now());
  const count = Math.max(0, Number(problem.reviewCount || 0));
  const days = problem.status === '错题'
    ? 1
    : problem.status === '需复习'
    ? REVIEW_INTERVALS[Math.min(count, 2)]
    : REVIEW_INTERVALS[Math.min(count, REVIEW_INTERVALS.length - 1)];
  const next = new Date(base.getTime() + days * 86400000);
  return getLocalDateStr(next);
}

export function isDueForReview(problem) {
  if (problem.status === '错题' || problem.status === '需复习') return true;
  if (problem.status === '未完成') return false;
  const nextDate = getNextReviewDate(problem);
  if (!nextDate) return false;
  return nextDate <= getLocalDateStr();
}

export function getSampleProblems() {
  const now = Date.now();
  const day = 86400000;
  return [
    {
      id: 'sample_lc_1',
      platform: '力扣',
      problemId: '1',
      title: '两数之和',
      url: 'https://leetcode.cn/problems/two-sum/',
      difficulty: '简单',
      status: '已掌握',
      isTemplate: false,
      tags: ['数组', '哈希表'],
      timeComplexity: 'O(n)',
      spaceComplexity: 'O(n)',
      reviewCount: 2,
      createdAt: new Date(now - 5 * day).toISOString(),
      updatedAt: new Date(now - 2 * day).toISOString(),
      lastReviewedAt: new Date(now - 2 * day).toISOString(),
      activityDates: [getLocalDateStr(now - 5 * day), getLocalDateStr(now - 2 * day)],
      notes: `### 核心思路\n使用哈希表记录已经遍历过的元素 \`{值: 下标}\`。`,
      solutions: [
        {
          id: 'sol_1',
          name: '哈希表一次遍历',
          language: 'cpp',
          code: `class Solution {\npublic:\n    vector<int> twoSum(vector<int>& nums, int target) {\n        unordered_map<int, int> idx;\n        for (int i = 0; i < (int)nums.size(); ++i) {\n            int need = target - nums[i];\n            if (idx.count(need)) return {idx[need], i};\n            idx[nums[i]] = i;\n        }\n        return {};\n    }\n};`,
        },
      ],
    },
  ];
}

export class StorageManager {
  constructor() {
    this.mode = 'browser'; // 'local-file' | 'browser'
    this.dataFile = '';
    this.lastUpdatedAt = null;
  }

  async init() {
    try {
      const res = await fetch('/api/problems', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        this.mode = 'local-file';
        this.lastUpdatedAt = data.updatedAt || null;
        try {
          const health = await fetch('/api/health').then((r) => r.json());
          this.dataFile = health.dataFile || 'data/problems.json';
          if (health.updatedAt) this.lastUpdatedAt = health.updatedAt;
        } catch {}

        if (!data.initialized) {
          const localRaw = localStorage.getItem(LOCAL_KEY);
          const initial = localRaw ? JSON.parse(localRaw) : getSampleProblems();
          await this.saveBatch(initial, 'replace');
          return initial;
        }
        localStorage.setItem(LOCAL_KEY, JSON.stringify(data.problems));
        return data.problems;
      }
    } catch {
      // Static / browser-only mode
    }

    this.mode = 'browser';
    const raw = localStorage.getItem(LOCAL_KEY);
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {}
    }
    const samples = getSampleProblems();
    localStorage.setItem(LOCAL_KEY, JSON.stringify(samples));
    return samples;
  }

  // Incremental single-problem save (safe against concurrent external writes!)
  async upsertProblem(problem, fallbackAllProblems) {
    if (this.mode === 'local-file') {
      const res = await fetch('/api/problem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problem }),
      });
      if (!res.ok) throw new Error('保存到本地文件失败');
      const data = await res.json();
      this.lastUpdatedAt = data.updatedAt || this.lastUpdatedAt;
      if (Array.isArray(data.problems)) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(data.problems));
        return data.problems;
      }
    }
    localStorage.setItem(LOCAL_KEY, JSON.stringify(fallbackAllProblems));
    return fallbackAllProblems;
  }

  // Incremental single-problem delete
  async deleteProblem(id, fallbackAllProblems) {
    if (this.mode === 'local-file') {
      const res = await fetch('/api/problem/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      if (!res.ok) throw new Error('删除本地记录失败');
      const data = await res.json();
      this.lastUpdatedAt = data.updatedAt || this.lastUpdatedAt;
      if (Array.isArray(data.problems)) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(data.problems));
        return data.problems;
      }
    }
    localStorage.setItem(LOCAL_KEY, JSON.stringify(fallbackAllProblems));
    return fallbackAllProblems;
  }

  // Batch save / import ('merge' | 'replace')
  async saveBatch(problems, mode = 'replace') {
    if (this.mode === 'local-file') {
      const res = await fetch('/api/problems', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ problems, mode }),
      });
      if (!res.ok) throw new Error('批量保存到本地文件失败');
      const data = await res.json();
      this.lastUpdatedAt = data.updatedAt || this.lastUpdatedAt;
      const finalProblems = Array.isArray(data.problems) ? data.problems : problems;
      localStorage.setItem(LOCAL_KEY, JSON.stringify(finalProblems));
      return finalProblems;
    }
    localStorage.setItem(LOCAL_KEY, JSON.stringify(problems));
    return problems;
  }

  // Hot-sync check when user switches back to browser tab
  async checkRemoteUpdate() {
    if (this.mode !== 'local-file') return null;
    try {
      const health = await fetch('/api/health', { cache: 'no-store' }).then((r) => r.json());
      if (health.updatedAt && health.updatedAt !== this.lastUpdatedAt) {
        const res = await fetch('/api/problems', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          this.lastUpdatedAt = data.updatedAt || health.updatedAt;
          if (Array.isArray(data.problems)) {
            localStorage.setItem(LOCAL_KEY, JSON.stringify(data.problems));
            return data.problems;
          }
        }
      }
    } catch {}
    return null;
  }

  async uploadImage(file) {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('读取图片失败'));
      reader.readAsDataURL(file);
    });

    if (this.mode === 'local-file') {
      const res = await fetch('/api/upload-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '图片上传失败');
      }
      const data = await res.json();
      return data.url;
    }
    return dataUrl;
  }

  async exportMarkdownToDisk(problems) {
    if (this.mode !== 'local-file') {
      throw new Error('仅本地服务模式支持直接写入硬盘目录');
    }
    const res = await fetch('/api/export-markdown', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ problems }),
    });
    if (!res.ok) throw new Error('导出失败');
    return res.json();
  }

  async runCode({ language, code, cases }) {
    if (this.mode !== 'local-file') {
      return {
        status: 'ERR',
        message: '仅本地服务模式支持调用本机编译器（请通过 start.bat 启动）',
        stdout: '',
        stderr: '',
        timeMs: 0,
        results: [],
      };
    }
    const res = await fetch('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language, code, cases }),
    });
    if (!res.ok) {
      throw new Error('编译服务请求失败');
    }
    return res.json();
  }

  async getAiConfig() {
    if (this.mode !== 'local-file') {
      return { enabled: false, baseUrl: '', model: '', hasApiKey: false };
    }
    const res = await fetch('/api/ai-config', { cache: 'no-store' });
    if (!res.ok) return { enabled: false, baseUrl: '', model: '', hasApiKey: false };
    return res.json();
  }

  async saveAiConfig(cfg) {
    if (this.mode !== 'local-file') {
      throw new Error('仅本地服务模式支持保存 AI 接口配置');
    }
    const res = await fetch('/api/ai-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cfg),
    });
    if (!res.ok) throw new Error('保存 AI 设置失败');
    return res.json();
  }

  async smartIngest({ text = '', code = '', imageDataUrl = '', attachImage = true, forceLocal = false }) {
    if (this.mode !== 'local-file') {
      throw new Error('请通过 start.bat 启动本地服务以使用智能一键入库');
    }
    const res = await fetch('/api/ai-ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, code, imageDataUrl, attachImage, forceLocal }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || '智能解析失败');
    }
    return res.json();
  }
}

export function problemToMarkdown(p) {
  const isTpl = isTemplateProblem(p);
  const lines = [
    `# ${p.problemId ? `[${p.problemId}] ` : ''}${p.title}${isTpl ? ' 🧩' : ''}`,
    '',
    `- **平台**：${p.platform || '其他'}`,
    `- **考察类型**：${p.problemType || '未分类'}`,
    `- **难度**：${p.difficulty || '未知'}`,
    `- **状态**：${p.status || '已掌握'}`,
    `- **专题标签**：${(p.tags || []).join(', ') || '无'}`,
    `- **复杂度**：时间 \`${p.timeComplexity || '-'}\` / 空间 \`${p.spaceComplexity || '-'}\``,
    p.url ? `- **原题链接**：${p.url}` : null,
    '',
    '## 思路与笔记',
    '',
    p.notes || '_暂无笔记_',
    '',
  ].filter((x) => x !== null);

  (p.solutions || []).forEach((sol, idx) => {
    lines.push(`## ${sol.name || `解法 ${idx + 1}`} (${sol.language || 'text'})`);
    lines.push('');
    lines.push(`\`\`\`${sol.language || ''}`);
    lines.push(sol.code || '');
    lines.push('```');
    lines.push('');
  });

  return lines.join('\n');
}

export function getSavedTheme() {
  return localStorage.getItem(THEME_KEY) || 'dark';
}

export function saveTheme(theme) {
  localStorage.setItem(THEME_KEY, theme);
}
