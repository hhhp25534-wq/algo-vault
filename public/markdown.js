import { escapeHtml, highlightCode } from './highlighter.js?v=7';

function formatMathHtml(rawExpr) {
  let s = escapeHtml(rawExpr);

  // Common LaTeX commands -> clean Unicode / typography
  const replacements = [
    [/\\rightarrow|\\to\b/g, '→'],
    [/\\leftarrow/g, '←'],
    [/\\Rightarrow/g, '⇒'],
    [/\\Leftarrow/g, '⇐'],
    [/\\Leftrightarrow|\\iff\b/g, '⇔'],
    [/\\le\b|\\leq\b/g, '≤'],
    [/\\ge\b|\\geq\b/g, '≥'],
    [/\\ne\b|\\neq\b/g, '≠'],
    [/\\approx\b/g, '≈'],
    [/\\times\b/g, '×'],
    [/\\cdot\b/g, '·'],
    [/\\pm\b/g, '±'],
    [/\\infty\b/g, '∞'],
    [/\\ldots\b|\\cdots\b|\\dots\b/g, '…'],
    [/\\in\b/g, '∈'],
    [/\\notin\b/g, '∉'],
    [/\\subseteq\b/g, '⊆'],
    [/\\subset\b/g, '⊂'],
    [/\\cup\b/g, '∪'],
    [/\\cap\b/g, '∩'],
    [/\\sum\b/g, '∑'],
    [/\\prod\b/g, '∏'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\theta\b/g, 'θ'],
    [/\\Theta\b/g, 'Θ'],
    [/\\Omega\b/g, 'Ω'],
    [/\\pi\b/g, 'π'],
    [/\\lfloor\b/g, '⌊'],
    [/\\rfloor\b/g, '⌋'],
    [/\\lceil\b/g, '⌈'],
    [/\\rceil\b/g, '⌉'],
    [/\\\{/g, '{'],
    [/\\\}/g, '}'],
    [/\\,|\\;|\\:|\\!/g, ' '],
  ];
  for (const [re, rep] of replacements) {
    s = s.replace(re, rep);
  }

  // \text{...}, \mathrm{...}, \mathbf{...}
  s = s.replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^}]*)\}/g, '<span style="font-style:normal;">$1</span>');

  // \frac{a}{b} -> (a / b)
  s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1 / $2)');
  // \sqrt{x} -> √(x)
  s = s.replace(/\\sqrt\{([^}]*)\}/g, '√($1)');

  // Upright math functions (\max, \min, \log, \ln, \gcd, \bmod)
  s = s.replace(/\\(max|min|log|ln|sin|cos|tan|gcd|lcm|mod|bmod)\b/g, '<span style="font-style:normal;">$1</span>');

  // Subscripts & superscripts
  s = s.replace(/_\{([^}]+)\}/g, '<sub>$1</sub>');
  s = s.replace(/_([A-Za-z0-9])/g, '<sub>$1</sub>');
  s = s.replace(/\^\{([^}]+)\}/g, '<sup>$1</sup>');
  s = s.replace(/\^([A-Za-z0-9])/g, '<sup>$1</sup>');

  return s;
}

function renderInline(text) {
  let s = escapeHtml(text);

  // Protect inline code spans first
  const slots = [];
  const hold = (html) => {
    const idx = slots.length;
    slots.push(html);
    return `\u0000SLOT${idx}\u0000`;
  };

  s = s.replace(/`([^`]+)`/g, (_, code) => hold(`<code class="md-inline-code">${code}</code>`));

  // Protect inline math $...$ (so _ and * inside math are never treated as italic/bold)
  s = s.replace(/\$([^$\n]+?)\$/g, (_, expr) => hold(`<span class="md-math">${formatMathHtml(expr)}</span>`));

  // Images ![alt](url)
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
    if (/^(https?:\/\/|\/|data:image\/)/i.test(url)) {
      return hold(`<img class="md-img" src="${url}" alt="${alt}" loading="lazy" />`);
    }
    return alt;
  });

  // Links [text](url)
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => {
    if (/^(https?:\/\/|\/|#)/i.test(url)) {
      return hold(`<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
    }
    return label;
  });

  // Bold, italic, strikethrough
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_]+)__/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~]+)~~/g, '<del>$1</del>');
  s = s.replace(/(?<!\*)\*([^*]+)\*(?!\*)/g, '<em>$1</em>');

  // Restore protected slots
  s = s.replace(/\u0000SLOT(\d+)\u0000/g, (_, idx) => slots[Number(idx)]);
  return s;
}

export function renderMarkdown(md) {
  if (!md || !md.trim()) {
    return '<p class="md-empty">暂无笔记，点击右上角「编辑」或「分屏」记录你的解题思路、复杂度分析或粘贴截图。</p>';
  }

  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Fenced code blocks (supports c++, c#, etc.)
    const fenceMatch = line.match(/^```([^\s`]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'text';
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing fence
      const highlighted = highlightCode(codeLines.join('\n'), lang);
      html.push(
        `<div class="md-code-block"><div class="md-code-lang">${escapeHtml(lang)}</div><pre><code>${highlighted}</code></pre></div>`
      );
      continue;
    }

    // Block math $$...$$
    if (line.trim().startsWith('$$')) {
      const mathLines = [];
      if (line.trim().length > 4 && line.trim().endsWith('$$')) {
        mathLines.push(line.trim().slice(2, -2));
        i++;
      } else {
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        i++;
      }
      html.push(`<div class="md-math-block">${formatMathHtml(mathLines.join('\n'))}</div>`);
      continue;
    }

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})\s*$/.test(line.trim())) {
      html.push('<hr />');
      i++;
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith('>')) {
      const quoteLines = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        quoteLines.push(lines[i].replace(/^>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${renderMarkdown(quoteLines.join('\n'))}</blockquote>`);
      continue;
    }

    // Table
    if (line.includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])) {
      const parseRow = (row) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim()) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] || '')}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<div class="md-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list (with optional task checkbox & sub-bullet indentation)
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        const indent = (lines[i].match(/^(\s*)/) || ['', ''])[1].length;
        const content = lines[i].replace(/^\s*[-*+]\s+/, '');
        const taskMatch = content.match(/^\[([ xX])\]\s+(.*)$/);
        const subStyle = indent >= 2 ? ' style="margin-left:18px;list-style-type:circle;"' : '';
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x';
          items.push(
            `<li class="md-task"${subStyle}><input type="checkbox" disabled ${checked ? 'checked' : ''} /> <span>${renderInline(taskMatch[2])}</span></li>`
          );
        } else {
          items.push(`<li${subStyle}>${renderInline(content)}</li>`);
        }
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        const content = lines[i].replace(/^\s*\d+\.\s+/, '');
        items.push(`<li>${renderInline(content)}</li>`);
        i++;
      }
      html.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].startsWith('```') &&
      !lines[i].startsWith('#') &&
      !lines[i].startsWith('>') &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    html.push(`<p>${paraLines.map(renderInline).join('<br />')}</p>`);
  }

  return html.join('\n');
}
