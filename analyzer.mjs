// Zero-dependency Smart Problem & Code Analyzer + Optional OpenAI-compatible LLM Ingest
import { classifyProblem, PROBLEM_TYPES } from './public/classifier.js';

const ALGO_RULES = [
  {
    tag: '链表',
    isTemplateHint: true,
    note: '使用静态数组模拟链表（`e[]` 存值、`ne[]` 存后继指针），避免动态分配开销，单次增删 $O(1)$。',
    test: (c) => /\be\s*\[/.test(c) && /\bne\s*\[/.test(c) && (/\bhead\b/.test(c) || /\bpre\s*\[/.test(c)),
  },
  {
    tag: '双链表',
    extraTags: ['链表', '数组模拟'],
    isTemplateHint: true,
    note: '使用 `0` 和 `1` 作为左右哨兵节点，通过 `pre[]` 与 `ne[]` 维护双向指针，第 $k$ 个插入节点下标为 `k + 1`。',
    test: (c) => /\bpre\s*\[/.test(c) && /\bne\s*\[/.test(c) && /\bidx\s*=\s*2\b/.test(c),
  },
  {
    tag: '数组模拟',
    test: (c) =>
      (/\be\s*\[/.test(c) && /\bne\s*\[/.test(c) && /\bidx\b/.test(c)) ||
      (/\bstk\s*\[/.test(c) && /\btt\b/.test(c)) ||
      (/\bq\s*\[/.test(c) && /\bhh\b/.test(c) && /\btt\b/.test(c)),
  },
  {
    tag: '单调栈',
    extraTags: ['栈与队列'],
    isTemplateHint: true,
    note: '维护栈内元素单调性，每个元素最多入栈、出栈各一次，均摊时间复杂度 $O(n)$。',
    test: (c) =>
      (/while\s*\(\s*tt\b.*stk\s*\[\s*tt\s*\]/.test(c) ||
        /while\s*\([^)]*\.empty\(\)[^)]*\.top\(\)/.test(c) ||
        /while\s+stk\s+and\s+stk\[-1\]/.test(c)),
  },
  {
    tag: '单调队列',
    extraTags: ['栈与队列', '滑动窗口'],
    isTemplateHint: true,
    note: '使用双端队列/数组模拟队头出过期元素、队尾维护单调性，常用于滑动窗口最值，$O(n)$。',
    test: (c) =>
      (/\bhh\b/.test(c) && /\btt\b/.test(c) && /while\s*\(\s*hh\s*<=\s*tt/.test(c)) ||
      (/\bdeque\b/.test(c) && /pop_front/.test(c) && /pop_back/.test(c)),
  },
  {
    tag: '栈与队列',
    test: (c) =>
      /\bstack\s*</.test(c) ||
      /\bqueue\s*</.test(c) ||
      (/\bstk\s*\[/.test(c) && /\btt\b/.test(c)) ||
      (/\bq\s*\[/.test(c) && /\bhh\b/.test(c) && /\btt\b/.test(c)),
  },
  {
    tag: 'KMP',
    extraTags: ['字符串'],
    isTemplateHint: true,
    note: '预处理模式串的 `next`（最长相等前后缀）数组，失配时利用 `j = ne[j]` 回退，线性时间匹配 $O(n + m)$。',
    test: (c) => /while\s*\(\s*j\s*&&\s*[a-zA-Z_]\w*\s*\[[^\]]+\]\s*!=\s*[a-zA-Z_]\w*\s*\[\s*j\s*\+\s*1\s*\]/.test(c),
  },
  {
    tag: 'Trie 树',
    extraTags: ['字符串'],
    isTemplateHint: true,
    note: '字典树通过 `son[p][u]` 共享字符串公共前缀，`cnt[p]` 记录以当前节点结尾的字符串数量。',
    test: (c) => /\bson\s*\[[^\]]+\]\s*\[\s*26\s*\]/.test(c) || /\bTrie\b/.test(c),
  },
  {
    tag: '并查集',
    isTemplateHint: true,
    note: '利用 `find(x)` 路径压缩（`p[x] = find(p[x])`）维护集合连通性，单次查询/合并接近 $O(1)$。',
    test: (c) => /find\s*\([^)]*\).*find\s*\(\s*p\s*\[/.test(c.replace(/\s+/g, ' ')) || /parent\[x\]\s*=\s*find\(parent\[x\]\)/.test(c),
  },
  {
    tag: '堆',
    extraTags: ['栈与队列'],
    note: '使用堆（优先队列）动态维护集合最值，插入与弹出堆顶均为 $O(\\log n)$。',
    test: (c) => /\bpriority_queue\b/.test(c) || /\bheapq\b/.test(c) || (/\bdown\s*\(/.test(c) && /\bup\s*\(/.test(c)),
  },
  {
    tag: '二分查找',
    isTemplateHint: true,
    note: '在满足二段性的区间上不断缩小 `[l, r]`，注意区分 `mid = l + r >> 1`（右边界更新）与 `mid = l + r + 1 >> 1`（左边界更新防死循环）。',
    test: (c) =>
      (/while\s*\(\s*l\s*<\s*r\s*\)/.test(c) && /\bmid\b/.test(c)) ||
      /\blower_bound\b|\bupper_bound\b|\bbisect_left\b|\bbisect_right\b/.test(c),
  },
  {
    tag: '前缀和',
    note: '通过预处理前缀和数组，将区间和查询优化至 $O(1)$。',
    test: (c) => /\bs\s*\[\s*i\s*\]\s*=\s*s\s*\[\s*i\s*-\s*1\s*\]\s*\+/.test(c) || /prefix|preSum/.test(c),
  },
  {
    tag: '差分',
    extraTags: ['前缀和'],
    note: '利用差分数组将区间加减 `[l, r] += c` 优化为单点修改 `b[l] += c, b[r + 1] -= c`，最后求前缀和还原。',
    test: (c) => /\bb\s*\[\s*l\s*\]\s*\+=.*\bb\s*\[\s*r\s*\+\s*1\s*\]\s*-=/.test(c.replace(/\s+/g, ' ')),
  },
  {
    tag: '双指针',
    note: '利用单调性维护左右双指针，避免暴力双重枚举，将时间复杂度降至 $O(n)$。',
    test: (c) =>
      /for\s*\(\s*int\s+i\s*=\s*0\s*,\s*j\s*=\s*0/.test(c) ||
      (/while\s*\(\s*l\s*<\s*r\s*\)/.test(c) && !/\bmid\b/.test(c)) ||
      (/left\s*<\s*right/.test(c) && !/\bmid\b/.test(c)),
  },
  {
    tag: '背包问题',
    extraTags: ['动态规划'],
    note: '动态规划背包模型：注意 0-1 背包一维空间优化需**倒序遍历容量**，完全背包则**正序遍历容量**。',
    test: (c) =>
      /(dp|f)\s*\[\s*j\s*\]\s*=\s*max\s*\(\s*(dp|f)\s*\[\s*j\s*\]\s*,\s*(dp|f)\s*\[\s*j\s*-/.test(c),
  },
  {
    tag: '动态规划',
    note: '定义清晰的状态表示与状态转移方程，按拓扑顺序递推求解最优值。',
    test: (c) => /\bdp\s*\[/.test(c) || /\bf\s*\[[^\]]+\]\s*\[[^\]]+\]/.test(c) || /@lru_cache|@cache/.test(c),
  },
  {
    tag: '最短路',
    extraTags: ['图论'],
    isTemplateHint: true,
    note: '图论最短路模型（Dijkstra / SPFA / Floyd），注意边权正负与重边/自环处理。',
    test: (c) => /\bdijkstra\b|\bspfa\b|\bfloyd\b|\bbellman/i.test(c) || (/\bdist\s*\[/.test(c) && /\b0x3f\b/.test(c)),
  },
  {
    tag: '图论',
    test: (c) => (/\bh\s*\[/.test(c) && /\be\s*\[/.test(c) && /\bne\s*\[/.test(c)) || /\bkruskal\b|\bprim\b|\btopsort\b/i.test(c),
  },
  {
    tag: '二叉树',
    test: (c) => /\bTreeNode\b/.test(c) || (/->left\b/.test(c) && /->right\b/.test(c)) || (/\.left\b/.test(c) && /\.right\b/.test(c)),
  },
  {
    tag: 'DFS/BFS',
    extraTags: ['回溯'],
    note: '使用深度优先搜索（递归回溯）或广度优先搜索（队列按层扩展）遍历状态空间，注意使用 `st[]` / `visited` 去重。',
    test: (c) => /\bvoid\s+dfs\b|\bdef\s+dfs\b|\bbfs\s*\(|\bdx\s*\[\s*4?\s*\]/.test(c),
  },
  {
    tag: '哈希表',
    test: (c) => /\bunordered_map\b|\bunordered_set\b|\bHashMap\b|\bHashSet\b|\bdefaultdict\b|\bCounter\b/.test(c),
  },
  {
    tag: '位运算',
    note: '利用位运算（如 `lowbit(x) = x & -x` 或 `(x >> k) & 1`）高效处理二进制状态。',
    test: (c) => /\blowbit\b|x\s*&\s*-x|>>\s*[a-zA-Z]\s*&\s*1/.test(c),
  },
  {
    tag: '排序',
    extraTags: ['数组'],
    test: (c) => /\bquick_sort\b|\bmerge_sort\b|\bsort\s*\(/.test(c),
  },
  {
    tag: '数学',
    note: '数论/数学技巧（如快速幂、欧几里得 GCD、质数筛等），注意取模与 `long long` 防溢出。',
    test: (c) => /\bqmi\b|\bgcd\s*\(|\bis_prime\b|\bget_primes\b/.test(c),
  },
];

export function detectLanguage(code) {
  const c = String(code || '');
  if (/#include\s*<|using\s+namespace\s+std|std::|vector\s*<|scanf\s*\(|printf\s*\(/.test(c)) {
    if (/iostream|bits\/stdc\+\+|vector|unordered_map|class\s+Solution|using\s+namespace/.test(c)) return 'cpp';
    return 'c';
  }
  if (/^\s*(def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import|class\s+Solution\s*:)/m.test(c) || /print\s*\(/.test(c)) {
    if (!/;\s*$/m.test(c)) return 'python';
  }
  if (/public\s+class\s+|System\.out\.print|ArrayList<|HashMap</.test(c)) return 'java';
  if (/package\s+main|func\s+main\s*\(|fmt\.Print/.test(c)) return 'go';
  if (/fn\s+main\s*\(|let\s+mut\s+|println!/.test(c)) return 'rust';
  if (/const\s+\w+\s*=|function\s+\w+\s*\(|console\.log\(|=>\s*\{/.test(c)) return 'javascript';
  return 'cpp';
}

export function extractMetadataFromText(text, code) {
  const combined = `${text || ''}\n${(code || '').slice(0, 600)}`;
  let platform = '';
  let problemId = '';
  let title = '';
  let url = '';
  let difficulty = '中等';

  // Extract first URL
  const urlMatch = combined.match(/https?:\/\/[^\s<>"')]+/i);
  if (urlMatch) {
    url = urlMatch[0];
    const lower = url.toLowerCase();
    if (lower.includes('acwing.com')) platform = 'AcWing';
    else if (lower.includes('leetcode')) platform = '力扣';
    else if (lower.includes('luogu.com')) {
      platform = '洛谷';
      const m = url.match(/\/problem\/([A-Za-z0-9_]+)/i);
      if (m) problemId = m[1].toUpperCase();
    } else if (lower.includes('nowcoder.com')) platform = '牛客';
    else if (lower.includes('codeforces.com')) {
      platform = 'Codeforces';
      const m = url.match(/\/(?:contest|problemset\/problem)\/(\d+)\/(?:problem\/)?([A-Za-z0-9]+)/i);
      if (m) problemId = `${m[1]}${m[2].toUpperCase()}`;
    } else if (lower.includes('atcoder.jp')) {
      platform = 'AtCoder';
      const m = url.match(/\/tasks\/([A-Za-z0-9_]+)/i);
      if (m) problemId = m[1].toUpperCase();
    }
  }

  // Detect platform from keywords if not found from URL
  if (!platform) {
    if (/acwing/i.test(combined)) platform = 'AcWing';
    else if (/力扣|leetcode|\bLC\s*\d+/i.test(combined)) platform = '力扣';
    else if (/洛谷|luogu|\bP\d{4}\b/i.test(combined)) platform = '洛谷';
    else if (/牛客|nowcoder|\bBM\d+\b|\bNC\d+\b/i.test(combined)) platform = '牛客';
    else if (/codeforces|\bCF\s*\d+[A-Z]/i.test(combined)) platform = 'Codeforces';
    else if (/atcoder|\bABC\d+/i.test(combined)) platform = 'AtCoder';
    else if (/class\s+Solution\b/.test(code || '')) platform = '力扣';
    else platform = 'AcWing';
  }

  // Detect difficulty
  if (/困难|Hard/i.test(text || '')) difficulty = '困难';
  else if (/简单|Easy/i.test(text || '')) difficulty = '简单';
  else if (/中等|Medium/i.test(text || '')) difficulty = '中等';

  // Extract problemId & title from the first meaningful line of user text
  const textLines = String(text || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !/^https?:\/\//i.test(l));

  if (textLines.length > 0) {
    const first = textLines[0]
      .replace(/^(acwing|力扣|leetcode|洛谷|牛客|codeforces|atcoder|cf|lc)\s*[:：]?\s*/i, '')
      .replace(/[（(]\s*(简单|中等|困难|easy|medium|hard)\s*[)）]/gi, '')
      .replace(/\s+(简单|中等|困难|easy|medium|hard)\s*$/gi, '')
      .trim();

    const m = first.match(/^([A-Za-z]{0,4}\d+[A-Za-z]?)\s*[.、:：\-\s]\s*(.+)$/);
    if (m) {
      if (!problemId) problemId = m[1];
      title = m[2].trim().slice(0, 60);
    } else {
      title = first.slice(0, 60);
    }
  }

  // Extract sample input / output if pasted problem statement contains them
  const testCases = [];
  const rawText = String(text || '').replace(/\r\n/g, '\n');
  const sampleMatch = rawText.match(/输入样例[\s\S]*?\n([\s\S]*?)\n\s*输出样例[^\n]*\n([\s\S]*?)(?:\n\n|\n(?:数据范围|提示|样例解释|来源)|$)/);
  if (sampleMatch) {
    testCases.push({
      id: 'tc_auto_1',
      name: '自动提取样例',
      input: sampleMatch[1].trim(),
      expected: sampleMatch[2].trim(),
    });
  }

  return { platform, problemId, title, url, difficulty, testCases };
}

function estimateComplexity(code, tags) {
  const c = String(code || '');
  if (tags.includes('二分查找') && !/for\s*\(/.test(c)) return { time: 'O(log n)', space: 'O(1)' };
  if (tags.includes('排序') || tags.includes('堆') || tags.includes('最短路')) {
    return { time: 'O(n log n)', space: 'O(n)' };
  }
  if (tags.includes('背包问题') || /for\s*\([^)]*\)[^{]*\{[\s\S]{0,160}for\s*\(/.test(c)) {
    return { time: 'O(n * m)', space: 'O(n)' };
  }
  if (tags.includes('链表') || tags.includes('双链表') || tags.includes('单调栈') || tags.includes('单调队列') || tags.includes('双指针') || tags.includes('KMP')) {
    return { time: 'O(n)', space: 'O(n)' };
  }
  return { time: 'O(n)', space: 'O(n)' };
}

function addHelpfulCommentsIfSparse(code, lang, tags) {
  const lines = String(code || '').replace(/\r\n/g, '\n').split('\n');
  const commentPrefix = lang === 'python' ? '#' : '//';
  const existingComments = lines.filter((l) => l.trim().startsWith(commentPrefix)).length;
  // If user already wrote >= 3 comment lines, preserve their code untouched
  if (existingComments >= 3) return code.replace(/\r\n/g, '\n');

  const annotated = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(commentPrefix)) return line;
    if (/ios::sync_with_stdio\s*\(\s*false\s*\)/.test(trimmed)) {
      return `${line} // 关闭同步流，加速 cin/cout 读写`;
    }
    if (/^\s*int\s+find\s*\(\s*int\s+x\s*\)/.test(line)) {
      return `${line} // 并查集查询根节点（含路径压缩）`;
    }
    if (/^\s*void\s+init\s*\(\s*\)/.test(line) && tags.includes('双链表')) {
      return `${line} // 初始化左右哨兵节点：0 为左端点，1 为右端点，idx 从 2 开始`;
    }
    if (/^\s*void\s+add_head\s*\(/.test(line)) {
      return `${line} // 头插法插入新节点`;
    }
    if (/^\s*void\s+add\s*\(/.test(line) && (tags.includes('链表') || tags.includes('双链表'))) {
      return `${line} // 在下标为 k 的节点后插入新节点 x`;
    }
    if (/^\s*void\s+remove\s*\(/.test(line) && (tags.includes('链表') || tags.includes('双链表'))) {
      return `${line} // 删除目标节点并重连指针`;
    }
    if (/^\s*void\s+dfs\s*\(/.test(line)) {
      return `${line} // 深度优先搜索`;
    }
    if (/^\s*(int|void)\s+bfs\s*\(/.test(line)) {
      return `${line} // 广度优先搜索`;
    }
    return line;
  });

  const header = `${commentPrefix} 算法分类：${tags.join(' / ') || '综合练习'}`;
  return `${header}\n${annotated.join('\n')}`;
}

export function analyzeLocally({ text = '', code = '' }) {
  const cleanCode = String(code || '').replace(/\r\n/g, '\n').trim();
  const language = detectLanguage(cleanCode);
  const meta = extractMetadataFromText(text, cleanCode);

  const cls = classifyProblem({
    title: meta.title,
    notes: `${meta.platform} ${text || ''}`,
    code: cleanCode,
  });

  const insights = [];
  for (const rule of ALGO_RULES) {
    if (rule.test(cleanCode) && rule.note) {
      insights.push(`- **${rule.tag}**：${rule.note}`);
    }
  }

  const tags = cls.tags;
  const isTemplate = cls.isTemplate;
  const problemType = cls.problemType;
  const { time, space } = estimateComplexity(cleanCode, tags);

  // Fallback title if user pasted ONLY code with no title
  let title = meta.title;
  if (!title) {
    const mainTag = tags.find((t) => t !== '模板题' && t !== '数组模拟') || problemType || '算法题解';
    title = `${mainTag}练习 (${new Date().toISOString().slice(5, 10)})`;
  }

  const commentedCode = addHelpfulCommentsIfSparse(cleanCode, language, tags);

  const noteLines = [
    `### 考察类型：${problemType}`,
    `- ${cls.reason}`,
    '',
    '### 核心思路（本地智能识别）',
    insights.length > 0
      ? insights.join('\n')
      : '- 通过代码结构自动归档，你可以随时补充本题的核心推导过程与踩坑记录。',
    '',
    '### 复杂度估算',
    `- **时间复杂度**：\`${time}\``,
    `- **空间复杂度**：\`${space}\``,
  ];

  return {
    engine: 'local',
    platform: meta.platform,
    problemId: meta.problemId,
    title,
    url: meta.url,
    difficulty: meta.difficulty,
    problemType,
    typeReason: cls.reason,
    status: '已掌握',
    isTemplate,
    tags,
    timeComplexity: time,
    spaceComplexity: space,
    notes: noteLines.join('\n'),
    language,
    solutionName: tags[0] ? `${tags[0]}解法` : 'AC 代码',
    code: commentedCode,
    testCases: meta.testCases.length > 0 ? meta.testCases : [{ id: 'tc_1', name: '样例 1', input: '', expected: '' }],
  };
}

export async function analyzeWithLLM({ text = '', code = '', imageDataUrl = '', aiConfig }) {
  const baseUrl = String(aiConfig.baseUrl || '').replace(/\/+$/, '');
  const apiKey = String(aiConfig.apiKey || '').trim();
  const model = String(aiConfig.model || '').trim();

  if (!baseUrl || !model) {
    throw new Error('请先在 AI 设置中填写 Base URL 和模型名称');
  }

  const systemPrompt = `你是专业的算法竞赛与刷题笔记整理助手。用户会发给你一道算法题的代码，可能附带题面文字、链接或题面截图。
请你严格只输出一个合法 JSON 对象（不要用 markdown 代码块包裹，不要额外解释），字段如下：
{
  "platform": "力扣" | "牛客" | "洛谷" | "AcWing" | "Codeforces" | "AtCoder" | "其他",
  "problemId": "题号字符串，如 827 或 P1048，无则空字符串",
  "title": "简洁准确的中文题名（不含题号前缀）",
  "url": "原题链接，无则空字符串",
  "difficulty": "简单" | "中等" | "困难",
  "problemType": "贪心" | "模拟" | "动态规划" | "数据结构" | "二分查找" | "双指针" | "搜索" | "图论" | "前缀和与差分" | "排序与分治" | "字符串" | "数学与数论" | "树与二叉树" | "构造与思维",
  "isTemplate": true或false（经典数据结构/算法模板题设为true）,
  "tags": ["专题标签1", "专题标签2"],
  "timeComplexity": "如 O(n)",
  "spaceComplexity": "如 O(n)",
  "language": "cpp" | "python" | "java" | "javascript" | "c" | "go" | "rust",
  "solutionName": "解法简短名称，如 数组模拟双链表",
  "code": "保留用户原逻辑的完整代码，并在关键变量、函数和易错行补上清晰简洁的中文行内注释",
  "notes": "结构化 Markdown 复盘笔记（包含 ### 题目大意、### 核心思路、### 易错点与细节、### 复杂度分析）",
  "testCases": [{"name": "样例 1", "input": "测试输入", "expected": "期望输出"}]
}`;

  const userParts = [];
  const textContent = `【用户补充的题面/链接/说明】：\n${text || '（无）'}\n\n【用户代码】：\n${code || '（无）'}`;
  userParts.push({ type: 'text', text: textContent });

  if (imageDataUrl && /^data:image\//i.test(imageDataUrl)) {
    userParts.push({ type: 'image_url', image_url: { url: imageDataUrl } });
  }

  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: imageDataUrl ? userParts : textContent },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`AI 接口返回 HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }

    const data = await res.json();
    const rawContent = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('AI 返回内容不是合法 JSON');
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const fallback = analyzeLocally({ text, code });

    const validTypes = new Set(PROBLEM_TYPES.map((t) => t.id));
    return {
      engine: `llm (${model})`,
      platform: parsed.platform || fallback.platform,
      problemId: String(parsed.problemId ?? fallback.problemId),
      title: parsed.title || fallback.title,
      url: parsed.url || fallback.url,
      difficulty: ['简单', '中等', '困难'].includes(parsed.difficulty) ? parsed.difficulty : fallback.difficulty,
      problemType: validTypes.has(parsed.problemType) ? parsed.problemType : fallback.problemType,
      status: '已掌握',
      isTemplate: Boolean(parsed.isTemplate),
      tags: Array.isArray(parsed.tags) && parsed.tags.length > 0 ? parsed.tags : fallback.tags,
      timeComplexity: parsed.timeComplexity || fallback.timeComplexity,
      spaceComplexity: parsed.spaceComplexity || fallback.spaceComplexity,
      notes: parsed.notes || fallback.notes,
      language: parsed.language || fallback.language,
      solutionName: parsed.solutionName || fallback.solutionName,
      code: parsed.code || fallback.code,
      testCases:
        Array.isArray(parsed.testCases) && parsed.testCases.length > 0
          ? parsed.testCases.map((tc, i) => ({
              id: `tc_ai_${i + 1}`,
              name: tc.name || `样例 ${i + 1}`,
              input: tc.input ?? '',
              expected: tc.expected ?? '',
            }))
          : fallback.testCases,
    };
  } finally {
    clearTimeout(timer);
  }
}
