// Shared zero-dependency Problem Type & Knowledge-Point Classifier
// Used by both frontend (works offline & on GitHub Pages) and backend analyzer.mjs

export const PROBLEM_TYPES = [
  { id: '贪心', label: '贪心', color: '#f59e0b' },
  { id: '模拟', label: '模拟', color: '#06b6d4' },
  { id: '动态规划', label: '动态规划', color: '#8b5cf6' },
  { id: '数据结构', label: '数据结构', color: '#3b82f6' },
  { id: '二分查找', label: '二分查找', color: '#10b981' },
  { id: '双指针', label: '双指针', color: '#14b8a6' },
  { id: '搜索', label: '搜索 (DFS/BFS)', color: '#ec4899' },
  { id: '图论', label: '图论', color: '#f43f5e' },
  { id: '前缀和与差分', label: '前缀和与差分', color: '#6366f1' },
  { id: '排序与分治', label: '排序与分治', color: '#84cc16' },
  { id: '字符串', label: '字符串', color: '#a855f7' },
  { id: '数学与数论', label: '数学与数论', color: '#eab308' },
  { id: '树与二叉树', label: '树与二叉树', color: '#22c55e' },
  { id: '构造与思维', label: '构造与思维', color: '#64748b' },
];

export function getProblemTypeColor(typeId) {
  return PROBLEM_TYPES.find((t) => t.id === typeId)?.color || '#64748b';
}

// Detailed knowledge-point rules (tag + primary type mapping + score weights)
const KNOWLEDGE_RULES = [
  {
    tag: '贪心',
    type: '贪心',
    weight: 4,
    reason: '检测到贪心策略特征（排序/优先队列局部最优选择或区间贪心）',
    test: (c, t) =>
      /贪心|局部最优|区间选点|最大不相交区间|区间分组|区间覆盖|合并果子|哈夫曼|排队打水|货仓选址|耍杂技|跳跃游戏|分发饼干|买卖股票/.test(t) ||
      (/\bpriority_queue\s*<[^>]*greater\s*</.test(c) && !/\bdist\s*\[/.test(c)) ||
      (/\bsort\s*\(/.test(c) &&
        !/\bdp\s*\[|\bf\s*\[[^\]]+\]\s*\[/.test(c) &&
        !/\bmid\b/.test(c) &&
        !/\bdfs\s*\(|\bbfs\s*\(/.test(c) &&
        (/\.second\b|\.r\b|\bed\b|\bend\b|\blast\b|\breach\b|\bgreedy\b/i.test(c) || /ans\s*\+\+|res\s*\+\+|cnt\s*\+\+/.test(c))),
  },
  {
    tag: '模拟',
    type: '模拟',
    weight: 4,
    reason: '检测到按指令/规则逐步执行的模拟特征',
    test: (c, t) =>
      /模拟|按题意|螺旋矩阵|日期|高精度|约瑟夫|表达式求值/.test(t) ||
      (/while\s*\(\s*[a-zA-Z_]\w*\s*--\s*\)/.test(c) &&
        /(if\s*\(\s*[a-zA-Z_]\w*\s*==\s*"[^"]+"[\s\S]{0,240}else\s+if\s*\(\s*[a-zA-Z_]\w*\s*==\s*"[^"]+")/.test(c)),
  },
  {
    tag: '双链表',
    extraTags: ['链表', '数组模拟'],
    type: '数据结构',
    isTemplateHint: true,
    weight: 4,
    reason: '检测到双哨兵数组模拟双链表（pre[] / ne[] / idx = 2）',
    test: (c, t) =>
      (/双链表/.test(t) || (/\bpre\s*\[/.test(c) && /\bne\s*\[/.test(c) && /\bidx\s*=\s*2\b/.test(c))),
  },
  {
    tag: '链表',
    extraTags: ['数组模拟'],
    type: '数据结构',
    isTemplateHint: true,
    weight: 3,
    reason: '检测到链表指针操作（head / e[] / ne[] 或 ListNode）',
    test: (c, t) =>
      /单链表|链表|ListNode/.test(t) ||
      /\bListNode\b/.test(c) ||
      (/\be\s*\[/.test(c) && /\bne\s*\[/.test(c) && (/\bhead\b/.test(c) || /\bpre\s*\[/.test(c))),
  },
  {
    tag: '单调栈',
    extraTags: ['栈与队列'],
    type: '数据结构',
    isTemplateHint: true,
    weight: 5,
    reason: '检测到单调栈维护弹出循环',
    test: (c, t) =>
      /单调栈/.test(t) ||
      /while\s*\(\s*(tt|top)\b.*stk\s*\[\s*(tt|top)\s*\]/.test(c) ||
      /while\s*\([^)]*\.empty\(\)[^)]*\.top\(\)/.test(c) ||
      /while\s+stk\s+and\s+stk\[-1\]/.test(c),
  },
  {
    tag: '单调队列',
    extraTags: ['栈与队列', '滑动窗口'],
    type: '数据结构',
    isTemplateHint: true,
    weight: 5,
    reason: '检测到单调队列/滑动窗口双端维护',
    test: (c, t) =>
      /单调队列|滑动窗口/.test(t) ||
      (/\bhh\b/.test(c) && /\btt\b/.test(c) && /while\s*\(\s*hh\s*<=\s*tt/.test(c)) ||
      (/\bdeque\b/.test(c) && /pop_front/.test(c) && /pop_back/.test(c)),
  },
  {
    tag: '栈与队列',
    type: '数据结构',
    isTemplateHint: true,
    weight: 3,
    reason: '检测到栈或队列数据结构操作',
    test: (c, t) =>
      /模拟栈|模拟队列|栈|队列/.test(t) ||
      /\bstack\s*</.test(c) ||
      /\bqueue\s*</.test(c) ||
      (/\bstk\s*\[/.test(c) && (/\btt\b/.test(c) || /\btop\b/.test(c))) ||
      (/\bq\s*\[/.test(c) && (/\bhh\b/.test(c) || /\bfront\b/.test(c)) && (/\btt\b/.test(c) || /\brear\b/.test(c))),
  },
  {
    tag: '数组模拟',
    type: '模拟',
    weight: 2,
    reason: '检测到静态数组模拟数据结构',
    test: (c) =>
      (/\be\s*\[/.test(c) && /\bne\s*\[/.test(c) && /\bidx\b/.test(c)) ||
      (/\bstk\s*\[/.test(c) && (/\btt\b/.test(c) || /\btop\b/.test(c))) ||
      (/\bq\s*\[/.test(c) && (/\bhh\b/.test(c) || /\bfront\b/.test(c)) && (/\btt\b/.test(c) || /\brear\b/.test(c))),
  },
  {
    tag: '并查集',
    type: '数据结构',
    isTemplateHint: true,
    weight: 5,
    reason: '检测到并查集路径压缩 find(x) 结构',
    test: (c, t) =>
      /并查集|连通块|合并集合/.test(t) ||
      /find\s*\([^)]*\).*find\s*\(\s*p\s*\[/.test(c.replace(/\s+/g, ' ')) ||
      /parent\[x\]\s*=\s*find\(parent\[x\]\)/.test(c),
  },
  {
    tag: '堆',
    extraTags: ['栈与队列'],
    type: '数据结构',
    weight: 3,
    reason: '检测到堆/优先队列动态维护最值',
    test: (c, t) =>
      /堆排序|模拟堆|优先队列/.test(t) ||
      /\bpriority_queue\b/.test(c) ||
      /\bheapq\b/.test(c) ||
      (/\bdown\s*\(/.test(c) && /\bup\s*\(/.test(c)),
  },
  {
    tag: '哈希表',
    type: '数据结构',
    weight: 3,
    reason: '检测到哈希表快速查找结构',
    test: (c, t) =>
      /哈希|散列表/.test(t) ||
      /\bunordered_map\b|\bunordered_set\b|\bHashMap\b|\bHashSet\b|\bdefaultdict\b|\bCounter\b/.test(c),
  },
  {
    tag: '背包问题',
    extraTags: ['动态规划'],
    type: '动态规划',
    isTemplateHint: true,
    weight: 6,
    reason: '检测到背包 DP 状态转移（dp[j] = max(dp[j], dp[j - v] + w)）',
    test: (c, t) =>
      /背包|采药/.test(t) ||
      /(dp|f)\s*\[\s*j\s*\]\s*=\s*max\s*\(\s*(dp|f)\s*\[\s*j\s*\]\s*,\s*(dp|f)\s*\[\s*j\s*-/.test(c),
  },
  {
    tag: '动态规划',
    type: '动态规划',
    weight: 5,
    reason: '检测到动态规划状态数组（dp[] / f[][]）与递推转移',
    test: (c, t) =>
      /动态规划|\bDP\b|最长上升|最长公共|编辑距离|状态压缩|区间DP|树形DP|记忆化/i.test(t) ||
      /\bdp\s*\[/.test(c) ||
      /\bf\s*\[[^\]]+\]\s*\[[^\]]+\]/.test(c) ||
      /@lru_cache|@cache/.test(c),
  },
  {
    tag: '最短路',
    extraTags: ['图论'],
    type: '图论',
    isTemplateHint: true,
    weight: 6,
    reason: '检测到图论最短路算法（Dijkstra / SPFA / Floyd）',
    test: (c, t) =>
      /最短路|dijkstra|spfa|floyd|bellman/i.test(t) ||
      /\bdijkstra\b|\bspfa\b|\bfloyd\b|\bbellman/i.test(c) ||
      (/\bdist\s*\[/.test(c) && /\b0x3f\b/.test(c)),
  },
  {
    tag: '图论',
    type: '图论',
    weight: 4,
    reason: '检测到邻接表建图或最小生成树/拓扑排序结构',
    test: (c, t) =>
      /图论|拓扑排序|最小生成树|二分图|强连通|kruskal|prim/i.test(t) ||
      (/\bh\s*\[/.test(c) && /\be\s*\[/.test(c) && /\bne\s*\[/.test(c)) ||
      /\bkruskal\b|\bprim\b|\btopsort\b/i.test(c),
  },
  {
    tag: '二分查找',
    type: '二分查找',
    isTemplateHint: true,
    weight: 5,
    reason: '检测到二分搜索区间收缩（while (l < r) + mid / lower_bound）',
    test: (c, t) =>
      /二分|数的范围|三次方根/.test(t) ||
      (/while\s*\(\s*l\s*<\s*r\s*\)/.test(c) && /\bmid\b/.test(c)) ||
      /\blower_bound\b|\bupper_bound\b|\bbisect_left\b|\bbisect_right\b/.test(c),
  },
  {
    tag: '前缀和',
    type: '前缀和与差分',
    weight: 4,
    reason: '检测到前缀和预处理公式（s[i] = s[i - 1] + a[i]）',
    test: (c, t) =>
      /前缀和/.test(t) ||
      /\bs\s*\[\s*i\s*\]\s*=\s*s\s*\[\s*i\s*-\s*1\s*\]\s*\+/.test(c) ||
      /prefix|preSum/.test(c),
  },
  {
    tag: '差分',
    extraTags: ['前缀和'],
    type: '前缀和与差分',
    weight: 5,
    reason: '检测到差分数组区间修改（b[l] += c, b[r + 1] -= c）',
    test: (c, t) =>
      /差分/.test(t) ||
      /\bb\s*\[\s*l\s*\]\s*\+=.*\bb\s*\[\s*r\s*\+\s*1\s*\]\s*-=/.test(c.replace(/\s+/g, ' ')),
  },
  {
    tag: '双指针',
    type: '双指针',
    weight: 4,
    reason: '检测到双指针同步扫描区间结构',
    test: (c, t) =>
      /双指针|最长连续不重复|子序列/.test(t) ||
      /for\s*\(\s*int\s+i\s*=\s*0\s*,\s*j\s*=\s*0/.test(c) ||
      (/while\s*\(\s*l\s*<\s*r\s*\)/.test(c) && !/\bmid\b/.test(c)) ||
      (/left\s*<\s*right/.test(c) && !/\bmid\b/.test(c)),
  },
  {
    tag: 'KMP',
    extraTags: ['字符串'],
    type: '字符串',
    isTemplateHint: true,
    weight: 6,
    reason: '检测到 KMP 模式匹配与 next 数组回退逻辑',
    test: (c, t) =>
      /\bKMP\b/i.test(t) ||
      /while\s*\(\s*j\s*&&\s*[a-zA-Z_]\w*\s*\[[^\]]+\]\s*!=\s*[a-zA-Z_]\w*\s*\[\s*j\s*\+\s*1\s*\]/.test(c),
  },
  {
    tag: 'Trie 树',
    extraTags: ['字符串', '数据结构'],
    type: '字符串',
    isTemplateHint: true,
    weight: 5,
    reason: '检测到 Trie 字典树（son[p][26]）结构',
    test: (c, t) =>
      /Trie|字典树/i.test(t) ||
      /\bson\s*\[[^\]]+\]\s*\[\s*26\s*\]/.test(c) ||
      /\bTrie\b/.test(c),
  },
  {
    tag: '二叉树',
    type: '树与二叉树',
    weight: 5,
    reason: '检测到二叉树节点左右子树递归/遍历结构',
    test: (c, t) =>
      /二叉树|二叉搜索树|BST|前序|中序|后序|层序/.test(t) ||
      /\bTreeNode\b/.test(c) ||
      (/->left\b/.test(c) && /->right\b/.test(c)) ||
      (/\.left\b/.test(c) && /\.right\b/.test(c)),
  },
  {
    tag: 'DFS/BFS',
    extraTags: ['回溯'],
    type: '搜索',
    weight: 5,
    reason: '检测到深度优先搜索（DFS/回溯）或广度优先搜索（BFS/方向数组）',
    test: (c, t) =>
      /DFS|BFS|深搜|广搜|回溯|全排列|N皇后|迷宫|八数码/i.test(t) ||
      /\bvoid\s+dfs\b|\bdef\s+dfs\b|\bbfs\s*\(|\bdx\s*\[\s*4?\s*\]/.test(c),
  },
  {
    tag: '排序',
    extraTags: ['数组'],
    type: '排序与分治',
    weight: 3,
    reason: '检测到快速排序 / 归并排序 / 分治排序逻辑',
    test: (c, t) =>
      /快速排序|归并排序|逆序对|第k个数|分治/.test(t) ||
      /\bquick_sort\b|\bmerge_sort\b/.test(c),
  },
  {
    tag: '位运算',
    type: '数学与数论',
    weight: 4,
    reason: '检测到二进制位运算（lowbit / 移位按位与）',
    test: (c, t) =>
      /位运算|二进制中1的个数|lowbit/i.test(t) ||
      /\blowbit\b|x\s*&\s*-x|>>\s*[a-zA-Z]\s*&\s*1/.test(c),
  },
  {
    tag: '数学',
    type: '数学与数论',
    weight: 4,
    reason: '检测到数论/数学算法（快速幂、GCD、质数筛、组合数等）',
    test: (c, t) =>
      /质数|约数|欧拉|快速幂|组合数|博弈|数论|容斥|高斯消元/.test(t) ||
      /\bqmi\b|\bgcd\s*\(|\bis_prime\b|\bget_primes\b/.test(c),
  },
];

export function classifyProblem({ title = '', notes = '', code = '', existingTags = [] } = {}) {
  const cleanCode = String(code || '').replace(/\r\n/g, '\n');
  const textContext = `${title || ''}\n${notes || ''}\n${(existingTags || []).join(' ')}`;

  const typeScores = {};
  const typeReasons = {};
  const tagSet = new Set(existingTags || []);
  let isTemplate = /模板题|模拟栈|模拟队列|单链表|双链表|单调栈|单调队列|并查集|堆排序|快速排序|归并排序|KMP|Trie/i.test(textContext);

  for (const rule of KNOWLEDGE_RULES) {
    if (rule.test(cleanCode, textContext)) {
      tagSet.add(rule.tag);
      (rule.extraTags || []).forEach((t) => tagSet.add(t));
      if (rule.type) {
        typeScores[rule.type] = (typeScores[rule.type] || 0) + (rule.weight || 1);
        if (!typeReasons[rule.type] && rule.reason) {
          typeReasons[rule.type] = rule.reason;
        }
      }
      if (rule.isTemplateHint && /AcWing|模板|模拟|单链表|双链表/i.test(textContext)) {
        isTemplate = true;
      }
    }
  }

  // Tie-breaker: if title explicitly mentions a primary type, give it a decisive boost
  const titleStr = String(title || '');
  if (/贪心/.test(titleStr)) typeScores['贪心'] = (typeScores['贪心'] || 0) + 8;
  if (/模拟/.test(titleStr)) typeScores['模拟'] = (typeScores['模拟'] || 0) + 8;
  if (/动态规划|背包|DP/i.test(titleStr)) typeScores['动态规划'] = (typeScores['动态规划'] || 0) + 8;
  if (/二分/.test(titleStr)) typeScores['二分查找'] = (typeScores['二分查找'] || 0) + 8;
  if (/最短路|拓扑|生成树|二分图/.test(titleStr)) typeScores['图论'] = (typeScores['图论'] || 0) + 8;

  // Pick highest scoring primary problemType
  let problemType = '构造与思维';
  let bestScore = 0;
  for (const [tp, score] of Object.entries(typeScores)) {
    if (score > bestScore) {
      bestScore = score;
      problemType = tp;
    }
  }

  if (isTemplate) tagSet.add('模板题');

  const reason =
    bestScore > 0
      ? typeReasons[problemType] || `综合题面与代码特征，判定主考察类型为「${problemType}」`
      : '未命中特定模板特征，归类为「构造与思维」（可手动调整）';

  return {
    problemType,
    tags: Array.from(tagSet).slice(0, 6),
    isTemplate,
    reason,
    scores: typeScores,
  };
}
