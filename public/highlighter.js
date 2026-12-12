// Zero-dependency syntax highlighter for common algorithm languages

export const LANGUAGES = [
  { id: 'cpp', label: 'C++' },
  { id: 'python', label: 'Python' },
  { id: 'java', label: 'Java' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'typescript', label: 'TypeScript' },
  { id: 'go', label: 'Go' },
  { id: 'c', label: 'C' },
  { id: 'rust', label: 'Rust' },
  { id: 'sql', label: 'SQL' },
  { id: 'text', label: 'Plain Text' },
];

const KEYWORDS = {
  cpp: new Set([
    'alignas','alignof','and','and_eq','asm','auto','bitand','bitor','bool','break','case','catch','char','char8_t','char16_t','char32_t','class','compl','concept','const','consteval','constexpr','constinit','const_cast','continue','co_await','co_return','co_yield','decltype','default','delete','do','double','dynamic_cast','else','enum','explicit','export','extern','false','float','for','friend','goto','if','inline','int','long','mutable','namespace','new','noexcept','not','not_eq','nullptr','operator','or','or_eq','private','protected','public','register','reinterpret_cast','requires','return','short','signed','sizeof','static','static_assert','static_cast','struct','switch','template','this','thread_local','throw','true','try','typedef','typeid','typename','union','unsigned','using','virtual','void','volatile','wchar_t','while','xor','xor_eq','override','final'
  ]),
  c: new Set([
    'auto','break','case','char','const','continue','default','do','double','else','enum','extern','float','for','goto','if','inline','int','long','register','restrict','return','short','signed','sizeof','static','struct','switch','typedef','union','unsigned','void','volatile','while','_Bool','NULL','true','false'
  ]),
  python: new Set([
    'False','None','True','and','as','assert','async','await','break','class','continue','def','del','elif','else','except','finally','for','from','global','if','import','in','is','lambda','nonlocal','not','or','pass','raise','return','try','while','with','yield','match','case','self'
  ]),
  java: new Set([
    'abstract','assert','boolean','break','byte','case','catch','char','class','const','continue','default','do','double','else','enum','extends','final','finally','float','for','goto','if','implements','import','instanceof','int','interface','long','native','new','package','private','protected','public','return','short','static','strictfp','super','switch','synchronized','this','throw','throws','transient','try','void','volatile','while','true','false','null','var'
  ]),
  javascript: new Set([
    'async','await','break','case','catch','class','const','continue','debugger','default','delete','do','else','export','extends','false','finally','for','function','if','import','in','instanceof','let','new','null','of','return','static','super','switch','this','throw','true','try','typeof','undefined','var','void','while','with','yield'
  ]),
  typescript: new Set([
    'abstract','any','as','async','await','boolean','break','case','catch','class','const','continue','debugger','declare','default','delete','do','else','enum','export','extends','false','finally','for','from','function','get','if','implements','import','in','infer','instanceof','interface','is','keyof','let','module','namespace','never','new','null','number','object','of','private','protected','public','readonly','return','set','static','string','super','switch','symbol','this','throw','true','try','type','typeof','undefined','unique','unknown','var','void','while','with','yield'
  ]),
  go: new Set([
    'break','case','chan','const','continue','default','defer','else','fallthrough','for','func','go','goto','if','import','interface','map','package','range','return','select','struct','switch','type','var','true','false','nil','iota'
  ]),
  rust: new Set([
    'as','async','await','break','const','continue','crate','dyn','else','enum','extern','false','fn','for','if','impl','in','let','loop','match','mod','move','mut','pub','ref','return','self','Self','static','struct','super','trait','true','type','unsafe','use','where','while'
  ]),
  sql: new Set([
    'SELECT','FROM','WHERE','INSERT','INTO','VALUES','UPDATE','SET','DELETE','CREATE','TABLE','DROP','ALTER','JOIN','INNER','LEFT','RIGHT','OUTER','ON','GROUP','BY','ORDER','ASC','DESC','HAVING','LIMIT','OFFSET','AS','AND','OR','NOT','IN','IS','NULL','DISTINCT','COUNT','SUM','AVG','MIN','MAX','CASE','WHEN','THEN','ELSE','END','UNION','ALL','WITH'
  ]),
};

const TYPES = {
  cpp: new Set(['vector','string','unordered_map','unordered_set','map','set','pair','queue','priority_queue','stack','deque','list','array','bitset','size_t','int64_t','uint64_t','ll','vi','pii','TreeNode','ListNode','Solution','std','cin','cout','endl']),
  python: new Set(['int','str','float','bool','list','dict','set','tuple','range','len','enumerate','zip','map','filter','sorted','sum','min','max','abs','print','defaultdict','Counter','deque','heapq','bisect','lru_cache','Optional','List','Dict','TreeNode','ListNode','Solution']),
  java: new Set(['String','Integer','Long','Double','Boolean','Character','Object','List','ArrayList','LinkedList','Map','HashMap','TreeMap','Set','HashSet','Queue','Deque','ArrayDeque','PriorityQueue','Stack','Arrays','Collections','Math','System','TreeNode','ListNode','Solution']),
  javascript: new Set(['Array','Object','String','Number','Boolean','Map','Set','WeakMap','WeakSet','Math','JSON','Promise','console','Infinity','NaN','TreeNode','ListNode']),
  typescript: new Set(['Array','Object','String','Number','Boolean','Map','Set','Record','Partial','Math','JSON','Promise','console','TreeNode','ListNode']),
  go: new Set(['int','int8','int16','int32','int64','uint','uint8','uint16','uint32','uint64','float32','float64','string','bool','byte','rune','error','len','cap','make','append','copy','delete','fmt','sort','math','TreeNode','ListNode']),
  rust: new Set(['i8','i16','i32','i64','i128','isize','u8','u16','u32','u64','u128','usize','f32','f64','bool','char','str','String','Vec','HashMap','HashSet','BTreeMap','BTreeSet','VecDeque','BinaryHeap','Option','Result','Some','None','Ok','Err','Box','Rc','RefCell']),
};

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function highlightCode(code, lang = 'cpp') {
  const normalized = (lang || 'text').toLowerCase();
  const safeLang = normalized === 'py' ? 'python'
    : normalized === 'js' ? 'javascript'
    : normalized === 'ts' ? 'typescript'
    : normalized === 'c++' ? 'cpp'
    : normalized;

  if (safeLang === 'text' || !KEYWORDS[safeLang]) {
    return escapeHtml(code);
  }

  const kwSet = KEYWORDS[safeLang];
  const typeSet = TYPES[safeLang] || new Set();
  const isPython = safeLang === 'python';
  const isSql = safeLang === 'sql';
  const isCStyle = !isPython && !isSql;

  let out = '';
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];
    const next = code[i + 1] || '';

    // Preprocessor for C/C++
    if ((safeLang === 'cpp' || safeLang === 'c') && ch === '#' && (i === 0 || code[i - 1] === '\n')) {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out += `<span class="tok-meta">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }

    // Comments
    if (isCStyle && ch === '/' && next === '/') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out += `<span class="tok-comment">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    if (isCStyle && ch === '/' && next === '*') {
      let end = code.indexOf('*/', i + 2);
      end = end === -1 ? n : end + 2;
      out += `<span class="tok-comment">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    if (isPython && ch === '#') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out += `<span class="tok-comment">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }
    if (isSql && ch === '-' && next === '-') {
      let end = code.indexOf('\n', i);
      if (end === -1) end = n;
      out += `<span class="tok-comment">${escapeHtml(code.slice(i, end))}</span>`;
      i = end;
      continue;
    }

    // Python triple-quoted strings
    if (isPython && ((ch === '"' && code.slice(i, i + 3) === '"""') || (ch === "'" && code.slice(i, i + 3) === "'''"))) {
      const quote = code.slice(i, i + 3);
      let j = i + 3;
      while (j < n && code.slice(j, j + 3) !== quote) {
        if (code[j] === '\\') j += 2;
        else j++;
      }
      j = j < n ? j + 3 : n;
      out += `<span class="tok-string">${escapeHtml(code.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Strings & chars
    if (ch === '"' || ch === "'" || (ch === '`' && (safeLang === 'javascript' || safeLang === 'typescript' || safeLang === 'go'))) {
      const quote = ch;
      let j = i + 1;
      while (j < n && code[j] !== quote) {
        if (code[j] === '\\' && quote !== '`') j += 2;
        else if (code[j] === '\n' && quote !== '`') break;
        else j++;
      }
      if (j < n && code[j] === quote) j++;
      out += `<span class="tok-string">${escapeHtml(code.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch) && (i === 0 || !/[A-Za-z0-9_$]/.test(code[i - 1]))) {
      let j = i;
      if (ch === '0' && (next === 'x' || next === 'X' || next === 'b' || next === 'B')) {
        j += 2;
        while (j < n && /[0-9a-fA-F_]/.test(code[j])) j++;
      } else {
        while (j < n && /[0-9._eE+-]/.test(code[j])) {
          if ((code[j] === '+' || code[j] === '-') && code[j - 1] !== 'e' && code[j - 1] !== 'E') break;
          j++;
        }
      }
      while (j < n && /[uUlLfF]/.test(code[j])) j++;
      out += `<span class="tok-number">${escapeHtml(code.slice(i, j))}</span>`;
      i = j;
      continue;
    }

    // Identifiers / keywords / types / functions
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(code[j])) j++;
      const word = code.slice(i, j);
      const checkWord = isSql ? word.toUpperCase() : word;

      if (kwSet.has(checkWord)) {
        out += `<span class="tok-keyword">${escapeHtml(word)}</span>`;
      } else if (typeSet.has(word)) {
        out += `<span class="tok-type">${escapeHtml(word)}</span>`;
      } else {
        // Check if followed by '(' -> function call
        let k = j;
        while (k < n && code[k] === ' ') k++;
        if (code[k] === '(') {
          out += `<span class="tok-func">${escapeHtml(word)}</span>`;
        } else {
          out += escapeHtml(word);
        }
      }
      i = j;
      continue;
    }

    // Operators
    if (/[+\-*/%=!<>&|^~?:]/.test(ch)) {
      out += `<span class="tok-op">${escapeHtml(ch)}</span>`;
      i++;
      continue;
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}
