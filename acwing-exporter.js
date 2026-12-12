/**
 * AlgoVault — AcWing 历史已通过题目 & AC 代码一键批量导出脚本
 *
 * 使用方法：
 * 1. 用你平时已登录 AcWing 的浏览器打开以下任意页面：
 *    - 方式 A（推荐，扫总题库）：https://www.acwing.com/problem/
 *    - 方式 B（扫某门课，如算法基础课）：https://www.acwing.com/activity/content/11/ （点进「打卡」题目列表页）
 * 2. 按 F12 打开开发者工具 -> 切到「Console (控制台)」标签页
 *    （如果首次粘贴浏览器提示 allow pasting，输入 allow pasting 回车即可）
 * 3. 复制本文件全部代码粘贴进控制台，按回车运行！
 * 4. 运行结束后浏览器会自动下载 `acwing_algovault_export.json`
 * 5. 回到 AlgoVault -> 左下角「💾 备份/导出」-> 点击「合并导入」选择该文件即可（也可以把文件发给 AI 批量补全思路笔记）！
 */

(async function exportAcWingToAlgoVault() {
  if (!location.hostname.includes('acwing.com')) {
    alert('请先在浏览器打开 https://www.acwing.com 并登录账号后再运行此脚本！');
    return;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parser = new DOMParser();

  async function fetchDoc(url) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) throw new Error(`HTTP ${res.status} on ${url}`);
    const html = await res.text();
    return { html, doc: parser.parseFromString(html, 'text/html') };
  }

  function mapLanguage(rawLang) {
    const s = (rawLang || '').toLowerCase();
    if (s.includes('c++') || s.includes('g++')) return 'cpp';
    if (s === 'c' || s.includes('gcc')) return 'c';
    if (s.includes('py')) return 'python';
    if (s.includes('java') && !s.includes('script')) return 'java';
    if (s.includes('js') || s.includes('javascript') || s.includes('node')) return 'javascript';
    if (s.includes('go')) return 'go';
    if (s.includes('rust')) return 'rust';
    return 'cpp';
  }

  function decodeJsEscapedString(raw) {
    try {
      return JSON.parse(`"${raw.replace(/"/g, '\\"')}"`);
    } catch {
      return raw
        .replace(/\\r\\n/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\\t/g, '\t')
        .replace(/\\"/g, '"')
        .replace(/\\'/g, "'")
        .replace(/\\\\/g, '\\')
        .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
    }
  }

  function extractCodeFromDetail(html, doc) {
    // 1. Check inline script variables (AcWing Ace Editor often initializes from `code = "..."` or `editor.setValue(...)`)
    const patterns = [
      /\bcode\s*=\s*"((?:\\.|[^"\\])*)"/,
      /\bcode\s*=\s*'((?:\\.|[^'\\])*)'/,
      /\.setValue\(\s*"((?:\\.|[^"\\])*)"/,
      /\.setValue\(\s*'((?:\\.|[^'\\])*)'/,
    ];
    for (const re of patterns) {
      const m = html.match(re);
      if (m && m[1] && m[1].length > 5) {
        return decodeJsEscapedString(m[1]).replace(/\r\n/g, '\n').trim();
      }
    }

    // 2. Check DOM containers (<pre>, #code_editor, textarea)
    const el =
      doc.querySelector('#code_editor') ||
      doc.querySelector('pre code') ||
      doc.querySelector('pre') ||
      doc.querySelector('textarea');
    if (el && el.textContent.trim().length > 5) {
      return el.textContent.replace(/\r\n/g, '\n').trim();
    }
    return '';
  }

  // Step 1: Collect solved problem URLs
  const solvedLinks = new Map(); // contentUrl -> { hintId, hintTitle, hintDiff }

  if (location.pathname.startsWith('/activity/content/')) {
    console.log('🔍 检测到 AcWing 课程页面，正在严格筛选本页「已通过 (AC)」的题目...');
    document.querySelectorAll('a[href*="/problem/content/"]').forEach((a) => {
      // Only inspect the tightest single-problem row (never an outer chapter div containing multiple problems)
      let row = a.closest('tr, li') || a.parentElement;
      if (row && row.querySelectorAll('a[href*="/problem/content/"]').length > 1) {
        row = a.parentElement;
      }
      const passed =
        row &&
        row.querySelectorAll('a[href*="/problem/content/"]').length === 1 &&
        (row.querySelector('[title*="已通过"], .glyphicon-ok, .fa-check') ||
          /已通过/.test(row.textContent || ''));
      if (passed) {
        const m = a.getAttribute('href').match(/\/problem\/content\/(?:description\/)?(\d+)\//);
        if (m) {
          const cleanUrl = `https://www.acwing.com/problem/content/${m[1]}/`;
          solvedLinks.set(cleanUrl, { cid: m[1], hintTitle: a.textContent.trim() });
        }
      }
    });
  } else {
    const rangeInput = prompt(
      '请输入要扫描的 AcWing 题库页码范围（只会导出带绿勾且有 Accepted 提交记录的题，例如 1-20）：',
      '1-20'
    );
    if (!rangeInput) return;
    const [startStr, endStr] = rangeInput.split('-').map((s) => s.trim());
    const startPage = Math.max(1, parseInt(startStr, 10) || 1);
    const endPage = Math.max(startPage, parseInt(endStr || startStr, 10) || startPage);

    for (let page = startPage; page <= endPage; page++) {
      console.log(`📄 正在扫描题库第 ${page}/${endPage} 页（仅筛选已 AC 题目）...`);
      try {
        const { doc } = await fetchDoc(`https://www.acwing.com/problem/${page}/`);
        doc.querySelectorAll('tbody tr').forEach((tr) => {
          const firstTd = tr.querySelector('td');
          const passed =
            firstTd?.querySelector('[title*="已通过"], .glyphicon-ok, .fa-check') ||
            tr.querySelector('span[title="已通过这道题目"]');
          if (!passed) return;
          const link = tr.querySelector('a[href*="/problem/content/"]');
          if (!link) return;
          const m = link.getAttribute('href').match(/\/problem\/content\/(\d+)\//);
          if (!m) return;
          const tds = Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.trim());
          const diff = tds.find((t) => ['简单', '中等', '困难'].includes(t)) || '中等';
          const pid = tds.find((t) => /^\d+$/.test(t)) || '';
          const cleanUrl = `https://www.acwing.com/problem/content/${m[1]}/`;
          solvedLinks.set(cleanUrl, {
            cid: m[1],
            hintId: pid,
            hintTitle: link.textContent.trim(),
            hintDiff: diff,
          });
        });
      } catch (e) {
        console.warn(`扫描第 ${page} 页出错:`, e.message);
      }
      await sleep(300);
    }
  }

  console.log(`✅ 共发现 ${solvedLinks.size} 道已通过题目，开始拉取题目详情与 AC 代码...`);
  if (solvedLinks.size === 0) {
    alert('未扫描到已通过的题目！请确认已登录 AcWing，或在题库页扩大页码范围。');
    return;
  }

  const exportedProblems = [];
  let idx = 0;

  for (const [probUrl, meta] of solvedLinks.entries()) {
    idx++;
    try {
      const { doc: pDoc } = await fetchDoc(probUrl);

      // Title & Problem ID (e.g. "826. 单链表")
      const rawHeading =
        pDoc.querySelector('.problem-content-title, h1, title')?.textContent.trim() ||
        meta.hintTitle ||
        '未命名题目';
      const titleClean = rawHeading.replace(/\s*-\s*AcWing.*$/i, '').trim();
      const idMatch = titleClean.match(/^(\d+)\s*[.、]\s*(.+)$/);
      const problemId = idMatch ? idMatch[1] : meta.hintId || meta.cid;
      const title = idMatch ? idMatch[2].trim() : titleClean;

      // Difficulty
      let difficulty = meta.hintDiff || '中等';
      const bodyText = pDoc.body.textContent || '';
      if (!meta.hintDiff) {
        if (bodyText.includes('难度：') || bodyText.includes('难度:')) {
          if (pDoc.querySelector('.label-success')) difficulty = '简单';
          else if (pDoc.querySelector('.label-warning')) difficulty = '中等';
          else if (pDoc.querySelector('.label-danger')) difficulty = '困难';
        }
      }

      // Tags & Source (e.g. 模板题)
      const tags = new Set();
      pDoc.querySelectorAll('.problem-algorithm-tag, .badge, .label, a[href*="tag"]').forEach((el) => {
        const t = el.textContent.trim();
        if (t && t.length <= 12 && !['简单', '中等', '困难', 'AcWing'].includes(t) && !/^\d/.test(t)) {
          tags.add(t);
        }
      });

      // Extract Sample Input / Output from problem <pre> blocks
      const pres = Array.from(pDoc.querySelectorAll('pre')).map((el) => el.textContent.replace(/\r\n/g, '\n').trim());
      const testCases = [
        {
          id: `tc_acw_${problemId}_1`,
          name: '官方样例',
          input: pres[0] || '',
          expected: pres[1] || '',
        },
      ];

      // Submission tab URL
      const subTab = pDoc.querySelector('a[href*="/problem/content/submission/"]');
      const subUrl = subTab
        ? new URL(subTab.getAttribute('href'), 'https://www.acwing.com').href
        : `https://www.acwing.com/problem/content/submission/${meta.cid}/`;

      await sleep(280);
      const { doc: sDoc } = await fetchDoc(subUrl);

      let acCode = '';
      let acLang = 'cpp';
      let acDateIso = new Date().toISOString();

      const rows = Array.from(sDoc.querySelectorAll('tbody tr'));
      // Strictly match ONLY Accepted submission rows (never fallback to WA/TLE rows!)
      const acRow = rows.find((r) => /\bAccepted\b/i.test(r.textContent));

      if (!acRow) {
        console.log(`[${idx}/${solvedLinks.size}] ⏭️ 跳过 [${problemId}] ${title}（未找到你本人的 Accepted 提交记录）`);
        continue;
      }

      const detailAnchor = acRow.querySelector('a[href*="code_detail"]');
      const tds = Array.from(acRow.querySelectorAll('td')).map((td) => td.textContent.trim());
      const langCell = tds.find((t) => /c\+\+|python|java|gcc|go|rust|javascript/i.test(t));
      if (langCell) acLang = mapLanguage(langCell);

      const dateCell = tds.find((t) => /\d{4}-\d{2}-\d{2}/.test(t));
      if (dateCell) {
        const dm = dateCell.match(/\d{4}-\d{2}-\d{2}/);
        if (dm) acDateIso = new Date(`${dm[0]}T12:00:00`).toISOString();
      }

      if (detailAnchor) {
        const detailUrl = new URL(detailAnchor.getAttribute('href'), 'https://www.acwing.com').href;
        await sleep(280);
        const { html: dHtml, doc: dDoc } = await fetchDoc(detailUrl);
        acCode = extractCodeFromDetail(dHtml, dDoc);
      }

      const tagList = Array.from(tags).slice(0, 6);
      const isTemplate = tagList.includes('模板题');
      const dayStr = acDateIso.slice(0, 10);

      exportedProblems.push({
        id: `acwing_${problemId}`,
        platform: 'AcWing',
        problemId: String(problemId),
        title,
        url: probUrl,
        difficulty,
        status: '已掌握',
        isTemplate,
        tags: tagList,
        timeComplexity: '',
        spaceComplexity: '',
        reviewCount: 0,
        createdAt: acDateIso,
        updatedAt: acDateIso,
        lastReviewedAt: acDateIso,
        activityDates: [dayStr],
        notes: '',
        testCases,
        testInput: testCases[0].input,
        testExpected: testCases[0].expected,
        solutions: [
          {
            id: `sol_acw_${problemId}_1`,
            name: 'AC 代码',
            language: acLang,
            code: acCode,
          },
        ],
      });

      console.log(`[${idx}/${solvedLinks.size}] ✅ 已导出: [${problemId}] ${title} (${acLang}, 代码长度 ${acCode.length})`);
    } catch (err) {
      console.warn(`[${idx}/${solvedLinks.size}] ⚠️ 导出失败 (${probUrl}):`, err.message);
    }
    await sleep(350);
  }

  const payload = JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      problems: exportedProblems,
    },
    null,
    2
  );

  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `acwing_algovault_export_${exportedProblems.length}.json`;
  a.click();

  console.log(`🎉 全部导出完成！共导出 ${exportedProblems.length} 道 AcWing 题目，已触发浏览器下载。`);
})();
