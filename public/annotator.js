// Zero-dependency Inline Solution Comment Generator & Safe Comment Stripper
// Works offline in both local server mode and GitHub Pages static mode

import { classifyProblem } from './classifier.js?v=10';

function getCommentPrefix(lang = 'cpp') {
  const l = String(lang || 'cpp').toLowerCase();
  if (l === 'python' || l === 'py') return '#';
  if (l === 'sql') return '--';
  return '//';
}

// Count meaningful comment lines (ignoring pure empty markers)
export function countCommentLines(code, lang = 'cpp') {
  const prefix = getCommentPrefix(lang);
  const lines = String(code || '').replace(/\r\n/g, '\n').split('\n');
  let count = 0;
  let inBlock = false;
  const isCStyle = prefix === '//';

  for (const raw of lines) {
    const t = raw.trim();
    if (!t) continue;
    if (isCStyle && inBlock) {
      count++;
      if (t.includes('*/')) inBlock = false;
      continue;
    }
    if (isCStyle && t.startsWith('/*')) {
      count++;
      if (!t.includes('*/')) inBlock = true;
      continue;
    }
    if (t.startsWith(prefix)) {
      count++;
      continue;
    }
    // Check inline comment outside strings
    const idx = findInlineCommentIndex(raw, prefix);
    if (idx >= 0 && raw.slice(idx + prefix.length).trim().length >= 2) {
      count++;
    }
  }
  return count;
}

export function hasInlineSolution(code, lang = 'cpp') {
  return countCommentLines(code, lang) >= 2;
}

// Find start index of an inline comment while safely ignoring quotes/strings
function findInlineCommentIndex(line, prefix) {
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const prev = i > 0 ? line[i - 1] : '';
    if (ch === '\\' && (inSingle || inDouble || inTemplate)) {
      i++;
      continue;
    }
    if (!inDouble && !inTemplate && ch === "'" && prev !== '\\') {
      inSingle = !inSingle;
      continue;
    }
    if (!inSingle && !inTemplate && ch === '"' && prev !== '\\') {
      inDouble = !inDouble;
      continue;
    }
    if (!inSingle && !inDouble && ch === '`') {
      inTemplate = !inTemplate;
      continue;
    }
    if (!inSingle && !inDouble && !inTemplate) {
      if (line.slice(i, i + prefix.length) === prefix) {
        return i;
      }
    }
  }
  return -1;
}

// Safely strip all comments from code while preserving strings and code formatting
export function stripCodeComments(code, lang = 'cpp') {
  const prefix = getCommentPrefix(lang);
  const isCStyle = prefix === '//';
  const src = String(code || '').replace(/\r\n/g, '\n');

  let out = '';
  let i = 0;
  const n = src.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < n) {
    const ch = src[i];
    const next = src[i + 1] || '';

    // Handle string literals verbatim
    if (inSingle || inDouble || inTemplate) {
      out += ch;
      if (ch === '\\' && i + 1 < n) {
        out += src[i + 1];
        i += 2;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      i++;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      i++;
      continue;
    }
    if (ch === '`' && isCStyle) {
      inTemplate = true;
      out += ch;
      i++;
      continue;
    }

    // Block comment /* ... */
    if (isCStyle && ch === '/' && next === '*') {
      const end = src.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }

    // Single-line comment
    if (src.slice(i, i + prefix.length) === prefix) {
      const nl = src.indexOf('\n', i);
      i = nl === -1 ? n : nl;
      continue;
    }

    out += ch;
    i++;
  }

  // Clean trailing spaces on each line and collapse excess blank lines caused by removed comment blocks
  const cleanedLines = out.split('\n').map((l) => l.replace(/[ \t]+$/, ''));
  const compact = [];
  let blankRun = 0;
  for (const line of cleanedLines) {
    if (line === '') {
      blankRun++;
      if (compact.length > 0 && blankRun <= 1) compact.push('');
    } else {
      blankRun = 0;
      compact.push(line);
    }
  }
  while (compact.length > 0 && compact[compact.length - 1] === '') compact.pop();
  return compact.join('\n');
}

// Line-level annotation patterns (guaranteed syntactically safe!)
const INLINE_RULES = [
  { re: /ios::sync_with_stdio\s*\(\s*false\s*\)/, tip: '关闭 C/C++ 流同步，加快 cin/cout 读写速度' },
  { re: /cin\.tie\s*\(\s*(nullptr|0|NULL)\s*\)/, tip: '解除 cin 与 cout 绑定，避免每次读入刷新缓冲区' },
  { re: /\bconst\s+int\s+N\s*=/, tip: '定义最大数据规模常量（略大于题面上限防越界）' },
  { re: /\bint\s+head\s*=\s*-1\b/, tip: 'head 为链表头节点下标，-1 表示空链表' },
  { re: /\bpre\s*\[.*\bne\s*\[|\bne\s*\[.*\bpre\s*\[/, tip: '数组模拟双链表：e[] 存值，pre[] 存前驱，ne[] 存后继' },
  { re: /\be\s*\[.*\bne\s*\[/, tip: '静态数组模拟链表/邻接表：e[] 存节点值，ne[] 存下一个节点下标' },
  { re: /\bstk\s*\[/, tip: '静态数组模拟栈，记录栈内元素' },
  { re: /\b(int\s+)?(top|tt)\s*=\s*(-1|0)\b/, tip: '维护栈顶指针位置' },
  { re: /stk\s*\[\s*\+\+(top|tt)\s*\]/, tip: '入栈：栈顶指针先上移再存入元素' },
  { re: /\b(top|tt)\s*--/, tip: '出栈：栈顶指针下移一位' },
  { re: /\bq\s*\[.*\bhh\b|\bhh\s*=\s*0\b/, tip: '数组模拟队列：hh 为队头下标，tt 为队尾下标' },
  { re: /while\s*\(\s*(tt|top)\b.*stk\s*\[\s*(tt|top)\s*\]/, tip: '单调栈核心：弹出破坏单调性的栈顶元素' },
  { re: /while\s*\(\s*hh\s*<=\s*tt\b/, tip: '单调队列/BFS 核心：队头出队或维护队列单调性' },
  { re: /\bvoid\s+init\s*\(\s*\)/, tip: '初始化数据结构状态（如哨兵节点或初始数组）' },
  { re: /\bvoid\s+add_head\s*\(/, tip: '头插法：在链表最前端插入新节点' },
  { re: /\bvoid\s+add\s*\(/, tip: '在指定节点后插入新节点并更新指针' },
  { re: /\bvoid\s+remove\s*\(/, tip: '删除目标节点，直接重连相邻指针跳过它' },
  { re: /\bne\s*\[\s*k\s*\]\s*=\s*ne\s*\[\s*ne\s*\[\s*k\s*\]\s*\]/, tip: '跳过 k 的下一个节点，完成 O(1) 删除' },
  { re: /p\s*\[\s*x\s*\]\s*=\s*find\s*\(\s*p\s*\[\s*x\s*\]\s*\)/, tip: '并查集路径压缩：将节点直接挂到根节点下，均摊 O(1)' },
  { re: /while\s*\(\s*l\s*<\s*r\s*\)/, tip: '二分查找主循环：不断收缩合法区间 [l, r]' },
  { re: /\bmid\s*=\s*\(?\s*l\s*\+\s*r\s*\)?\s*(>>\s*1|\/\s*2)/, tip: '计算中点 mid（防死循环注意是否需要 +1）' },
  { re: /(dp|f)\s*\[\s*j\s*\]\s*=\s*max\s*\(/, tip: '背包/DP 状态转移：在“不选”与“选当前物品”之间取最优' },
  { re: /for\s*\(\s*int\s+j\s*=\s*\w+\s*;\s*j\s*>=\s*\w+\s*;\s*(--j|j--)/, tip: '0-1 背包一维空间优化：必须倒序遍历容量防止重复选取' },
  { re: /\bsort\s*\(/, tip: '先对数据排序，为后续贪心选取/双指针/二分创造单调性' },
  { re: /\bpriority_queue\b|\bheapq\b/, tip: '使用优先队列（堆）动态维护当前最值，单次操作 O(log n)' },
  { re: /\bunordered_map\b|\bHashMap\b|\bdefaultdict\b/, tip: '使用哈希表实现 O(1) 均摊查询与映射' },
  { re: /\bvoid\s+dfs\s*\(|\bdef\s+dfs\s*\(/, tip: '深度优先搜索（DFS）：递归探索当前分支状态' },
  { re: /\b(int|void)\s+bfs\s*\(|\bdef\s+bfs\s*\(/, tip: '广度优先搜索（BFS）：按层扩展，首次到达即最短步数' },
  { re: /\bquick_sort\s*\(/, tip: '快速排序：选定分界点递归划分左右区间' },
  { re: /\bmerge_sort\s*\(/, tip: '归并排序：分治排序左右半段后再双指针合并' },
  { re: /\bfor\s*\(\s*int\s+i\s*=\s*head\s*;\s*i\s*!=\s*-1\s*;\s*i\s*=\s*ne\s*\[\s*i\s*\]\s*\)/, tip: '从头节点 head 沿 ne[] 指针依次遍历整个单链表' },
  { re: /\bfor\s*\(\s*int\s+i\s*=\s*ne\s*\[\s*0\s*\]\s*;\s*i\s*!=\s*1\s*;\s*i\s*=\s*ne\s*\[\s*i\s*\]\s*\)/, tip: '从左哨兵 0 的后继开始遍历，遇到右哨兵 1 结束' },
  { re: /\bwhile\s*\(\s*[a-zA-Z_]\w*\s*--\s*\)/, tip: '按操作/询问次数循环处理每条指令' },
  { re: /\blowbit\b|x\s*&\s*-x/, tip: 'lowbit 技巧：提取二进制最低位的 1' },
  { re: /\bs\s*\[\s*i\s*\]\s*=\s*s\s*\[\s*i\s*-\s*1\s*\]\s*\+/, tip: '递推构造前缀和数组，实现 O(1) 区间求和' },
  { re: /\bb\s*\[\s*l\s*\]\s*\+=/, tip: '差分技巧：区间 [l, r] 加值转化为端点 O(1) 修改' },
];

export function autoAnnotateCode(code, lang = 'cpp', problemMeta = {}) {
  const cleanCode = String(code || '').replace(/\r\n/g, '\n');
  if (!cleanCode.trim()) return cleanCode;

  const prefix = getCommentPrefix(lang);
  const cls = classifyProblem({
    title: problemMeta.title || '',
    notes: problemMeta.notes || '',
    code: cleanCode,
    existingTags: problemMeta.tags || [],
  });

  const pType = problemMeta.problemType || cls.problemType;
  const tagText = Array.from(new Set([...(problemMeta.tags || []), ...cls.tags]))
    .slice(0, 4)
    .join(' / ');
  const timeC = problemMeta.timeComplexity || '见复杂度分析';
  const spaceC = problemMeta.spaceComplexity || '见复杂度分析';

  const headerLines = [
    `${prefix} ==========================================`,
    `${prefix} 【自动题解】${problemMeta.title ? problemMeta.title + ' · ' : ''}考察类型：${pType}`,
    tagText ? `${prefix} 【知识点】${tagText}` : null,
    `${prefix} 【思路摘要】${cls.reason}`,
    `${prefix} 【复杂度】时间 ${timeC} | 空间 ${spaceC}`,
    `${prefix} ==========================================`,
  ].filter(Boolean);

  const usedTips = new Set();
  const lines = cleanCode.split('\n');
  const annotatedLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    // Skip lines that already contain a comment or preprocessor/closing brace only
    if (trimmed.startsWith(prefix) || trimmed.startsWith('/*') || trimmed.startsWith('*') || trimmed.startsWith('#include')) {
      return line;
    }
    if (findInlineCommentIndex(line, prefix) >= 0) {
      return line;
    }
    // Avoid attaching comments after lone braces or macro lines ending with backslash
    if (/^[{}();]+$/.test(trimmed) || trimmed.endsWith('\\')) {
      return line;
    }

    for (const rule of INLINE_RULES) {
      if (!usedTips.has(rule.tip) && rule.re.test(line)) {
        usedTips.add(rule.tip);
        return `${line} ${prefix} ${rule.tip}`;
      }
    }
    return line;
  });

  return `${headerLines.join('\n')}\n${annotatedLines.join('\n')}`;
}
