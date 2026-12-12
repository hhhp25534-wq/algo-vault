import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { StringDecoder } from 'node:string_decoder';
import { fileURLToPath } from 'node:url';
import { analyzeLocally, analyzeWithLLM } from './analyzer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'problems.json');
const NOTES_DIR = path.join(DATA_DIR, 'notes');
const IMAGES_DIR = path.join(DATA_DIR, 'images');
const AI_CONFIG_FILE = path.join(DATA_DIR, 'ai-config.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
};

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

// Serialize file writes to avoid race conditions
let writeQueue = Promise.resolve();
function enqueueWrite(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

async function readStore() {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { problems: parsed, updatedAt: new Date().toISOString() };
    }
    return {
      problems: Array.isArray(parsed.problems) ? parsed.problems : [],
      updatedAt: parsed.updatedAt || new Date().toISOString(),
    };
  } catch (err) {
    if (err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

async function writeStore(problems) {
  await ensureDataDir();
  const payload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    problems,
  };
  const tmpFile = `${DATA_FILE}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(payload, null, 2), 'utf-8');
  await fs.rename(tmpFile, DATA_FILE);
  return payload;
}

function sanitizeFileName(name) {
  const cleaned = String(name || 'untitled')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
    .slice(0, 80);
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(cleaned)) {
    return `_${cleaned}`;
  }
  return cleaned || 'untitled';
}

function problemToMarkdown(p) {
  const isTpl = p.isTemplate || (p.tags || []).includes('模板题');
  const lines = [
    `# ${p.problemId ? `[${p.problemId}] ` : ''}${p.title}${isTpl ? ' 🧩' : ''}`,
    '',
    `- **平台**：${p.platform || '其他'}`,
    `- **难度**：${p.difficulty || '未知'}`,
    `- **状态**：${p.status || '已掌握'}`,
    `- **专题标签**：${(p.tags || []).join(', ') || '无'}`,
    `- **复杂度**：时间 \`${p.timeComplexity || '-'}\` / 空间 \`${p.spaceComplexity || '-'}\``,
    p.url ? `- **原题链接**：${p.url}` : null,
    `- **记录时间**：${(p.createdAt || '').slice(0, 10)} | **最近复习**：${(p.lastReviewedAt || p.updatedAt || '').slice(0, 10)}（已复习 ${p.reviewCount || 0} 次）`,
    '',
    '## 思路与笔记',
    '',
    p.notes || '_暂无笔记_',
    '',
  ].filter((v) => v !== null);

  const solutions = Array.isArray(p.solutions) && p.solutions.length > 0
    ? p.solutions
    : [{ name: '题解代码', language: p.language || 'cpp', code: p.code || '' }];

  solutions.forEach((sol, idx) => {
    lines.push(`## ${sol.name || `解法 ${idx + 1}`} (${sol.language || 'text'})`);
    lines.push('');
    lines.push(`\`\`\`${sol.language || ''}`);
    lines.push(sol.code || '');
    lines.push('```');
    lines.push('');
  });

  return lines.join('\n');
}

async function exportAllMarkdownToDisk(problems) {
  await fs.mkdir(NOTES_DIR, { recursive: true });
  const written = [];
  for (const p of problems) {
    const plat = sanitizeFileName(p.platform || 'Other');
    const pid = sanitizeFileName(p.problemId || p.id.slice(0, 6));
    const title = sanitizeFileName(p.title || 'problem');
    const fileName = `${plat}_${pid}_${title}.md`;
    const fullPath = path.join(NOTES_DIR, fileName);
    await fs.writeFile(fullPath, problemToMarkdown(p), 'utf-8');
    written.push(fileName);
  }
  return { dir: NOTES_DIR, count: written.length, files: written };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 20 * 1024 * 1024) {
      throw new Error('请求内容过大 (>20MB)');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? JSON.parse(raw) : {};
}

const SUPPORTED_RUNNERS = ['cpp', 'c', 'python', 'javascript'];
const MAX_OUTPUT_BYTES = 256 * 1024;

function normalizeOutput(str) {
  return String(str || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, ''))
    .join('\n')
    .trim();
}

function runProcess(cmd, args, { cwd, stdin = '', timeoutMs = 3000, env } = {}) {
  return new Promise((resolve) => {
    const start = performance.now();
    const outDecoder = new StringDecoder('utf8');
    const errDecoder = new StringDecoder('utf8');
    let stdout = '';
    let stderr = '';
    let truncated = false;
    let timedOut = false;
    let settled = false;

    let child;
    try {
      child = spawn(cmd, args, {
        cwd,
        env: { ...process.env, ...env },
        windowsHide: true,
      });
    } catch (err) {
      return resolve({
        code: -1,
        stdout: '',
        stderr: err.message || `无法启动 ${cmd}`,
        timeMs: 0,
        timedOut: false,
        spawnError: true,
      });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === 'win32' && child.pid) {
          spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
        } else {
          child.kill('SIGKILL');
        }
      } catch {}
    }, timeoutMs);

    const finish = (code, extraErr = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stdout += outDecoder.end();
      stderr += errDecoder.end();
      const timeMs = Math.round(performance.now() - start);
      if (extraErr) stderr = stderr ? `${stderr}\n${extraErr}` : extraErr;
      if (truncated) stdout += '\n... [输出过长已截断]';
      resolve({ code, stdout, stderr, timeMs, timedOut, spawnError: false });
    };

    child.stdout.on('data', (chunk) => {
      if (stdout.length < MAX_OUTPUT_BYTES) {
        stdout += outDecoder.write(chunk);
        if (stdout.length >= MAX_OUTPUT_BYTES) {
          stdout = stdout.slice(0, MAX_OUTPUT_BYTES);
          truncated = true;
        }
      }
    });

    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_OUTPUT_BYTES) {
        stderr += errDecoder.write(chunk);
        if (stderr.length >= MAX_OUTPUT_BYTES) {
          stderr = stderr.slice(0, MAX_OUTPUT_BYTES);
        }
      }
    });

    child.on('error', (err) => {
      finish(-1, `启动失败 (${cmd}): ${err.message}`);
    });

    child.on('close', (code) => {
      finish(code ?? -1);
    });

    try {
      if (stdin) child.stdin.write(stdin);
      child.stdin.end();
    } catch {}
  });
}

function evaluateSingleRun(runRes, expectedOutput, safeTimeout) {
  if (runRes.timedOut) {
    return {
      status: 'TLE',
      message: `运行超时 (> ${safeTimeout} ms)`,
      stdout: runRes.stdout,
      stderr: runRes.stderr,
      timeMs: runRes.timeMs,
    };
  }
  if (runRes.code !== 0) {
    return {
      status: 'RE',
      message: `运行错误 (退出码 ${runRes.code})`,
      stdout: runRes.stdout,
      stderr: runRes.stderr,
      timeMs: runRes.timeMs,
    };
  }
  const hasExpected = String(expectedOutput || '').trim().length > 0;
  if (hasExpected) {
    const pass = normalizeOutput(runRes.stdout) === normalizeOutput(expectedOutput);
    return {
      status: pass ? 'AC' : 'WA',
      message: pass ? '通过样例 (Accepted)' : '输出与期望不一致 (Wrong Answer)',
      stdout: runRes.stdout,
      stderr: runRes.stderr,
      timeMs: runRes.timeMs,
    };
  }
  return {
    status: 'OK',
    message: '运行成功',
    stdout: runRes.stdout,
    stderr: runRes.stderr,
    timeMs: runRes.timeMs,
  };
}

async function runUserCode({ language, code, stdin = '', expectedOutput = '', cases = null, timeoutMs = 3000 }) {
  const lang = String(language || '').toLowerCase();
  if (!SUPPORTED_RUNNERS.includes(lang)) {
    return {
      status: 'ERR',
      message: `暂不支持在线运行 ${language}（目前支持 C++ / C / Python / JavaScript）`,
      stdout: '',
      stderr: '',
      timeMs: 0,
      results: [],
    };
  }

  const testCases = Array.isArray(cases) && cases.length > 0
    ? cases
    : [{ name: '样例 1', input: stdin, expected: expectedOutput }];

  const safeTimeout = Math.min(Math.max(Number(timeoutMs) || 3000, 500), 10000);
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), 'algovault-run-'));

  try {
    let execCmd = '';
    let execArgs = [];
    let execEnv = {};
    const exeName = process.platform === 'win32' ? 'main.exe' : './main';

    if (lang === 'cpp' || lang === 'c') {
      const srcFile = lang === 'cpp' ? 'main.cpp' : 'main.c';
      const compiler = lang === 'cpp' ? 'g++' : 'gcc';
      const compileArgs = lang === 'cpp'
        ? ['-std=c++17', '-O2', '-Wall', '-finput-charset=UTF-8', '-fexec-charset=UTF-8', srcFile, '-o', 'main.exe']
        : ['-O2', '-Wall', '-finput-charset=UTF-8', '-fexec-charset=UTF-8', srcFile, '-o', 'main.exe'];

      await fs.writeFile(path.join(workDir, srcFile), code || '', 'utf-8');
      const comp = await runProcess(compiler, compileArgs, { cwd: workDir, timeoutMs: 15000 });
      if (comp.timedOut) {
        return { status: 'CE', message: '编译超时', stdout: comp.stdout, stderr: comp.stderr, timeMs: comp.timeMs, results: [] };
      }
      if (comp.code !== 0) {
        let errText = comp.stderr || '';
        const hasSolutionClass = /class\s+Solution\b/.test(code || '');
        const hasMain = /\bmain\s*\(/.test(code || '');
        if (hasSolutionClass && !hasMain) {
          errText += '\n\n💡 提示：检测到力扣/牛客核心代码模式（仅有 class Solution，缺少 main 函数）。\n如需在本地编译运行，请点击上方「+ 代码模板 -> 力扣 C++ 调试入口」或在底部补充 int main() 调用测试。';
        }
        return { status: 'CE', message: '编译错误 (Compile Error)', stdout: comp.stdout, stderr: errText, timeMs: comp.timeMs, results: [] };
      }
      execCmd = path.join(workDir, exeName);
      execArgs = [];
    } else if (lang === 'python') {
      await fs.writeFile(path.join(workDir, 'main.py'), code || '', 'utf-8');
      execCmd = 'python';
      execArgs = ['main.py'];
      execEnv = { PYTHONIOENCODING: 'utf-8' };
    } else if (lang === 'javascript') {
      await fs.writeFile(path.join(workDir, 'main.js'), code || '', 'utf-8');
      execCmd = process.execPath;
      execArgs = ['main.js'];
    }

    const results = [];
    let totalTimeMs = 0;
    let passedCount = 0;
    let anyExpected = false;
    let firstFailure = null;

    for (let i = 0; i < testCases.length; i++) {
      const tc = testCases[i];
      const tcInput = tc.input ?? tc.stdin ?? '';
      const tcExpected = tc.expected ?? tc.expectedOutput ?? '';
      if (String(tcExpected).trim().length > 0) anyExpected = true;

      const runRes = await runProcess(execCmd, execArgs, {
        cwd: workDir,
        stdin: tcInput,
        timeoutMs: safeTimeout,
        env: execEnv,
      });

      const evaluated = evaluateSingleRun(runRes, tcExpected, safeTimeout);
      totalTimeMs += evaluated.timeMs;
      if (evaluated.status === 'AC' || evaluated.status === 'OK') {
        passedCount++;
      } else if (!firstFailure) {
        firstFailure = { index: i, name: tc.name || `样例 ${i + 1}`, ...evaluated };
      }

      results.push({
        index: i,
        name: tc.name || `样例 ${i + 1}`,
        ...evaluated,
      });
    }

    if (results.length === 1) {
      return { ...results[0], results };
    }

    if (firstFailure) {
      return {
        status: firstFailure.status,
        message: `${firstFailure.name} 未通过 (${passedCount}/${results.length} 通过)`,
        stdout: firstFailure.stdout,
        stderr: firstFailure.stderr,
        timeMs: totalTimeMs,
        results,
      };
    }

    return {
      status: anyExpected ? 'AC' : 'OK',
      message: anyExpected ? `全部 ${results.length} 组样例通过 (Accepted)` : `全部 ${results.length} 组样例运行完成`,
      stdout: results[0]?.stdout || '',
      stderr: results[0]?.stderr || '',
      timeMs: totalTimeMs,
      results,
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function readAiConfig() {
  try {
    const raw = await fs.readFile(AI_CONFIG_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed.enabled),
      baseUrl: String(parsed.baseUrl || ''),
      apiKey: String(parsed.apiKey || ''),
      model: String(parsed.model || ''),
    };
  } catch {
    return { enabled: false, baseUrl: '', apiKey: '', model: '' };
  }
}

async function writeAiConfig(cfg) {
  await ensureDataDir();
  const prev = await readAiConfig();
  const next = {
    enabled: Boolean(cfg.enabled),
    baseUrl: String(cfg.baseUrl || '').trim(),
    apiKey: cfg.apiKey !== undefined && cfg.apiKey !== '' ? String(cfg.apiKey).trim() : (cfg.clearKey ? '' : prev.apiKey),
    model: String(cfg.model || '').trim(),
  };
  await fs.writeFile(AI_CONFIG_FILE, JSON.stringify(next, null, 2), 'utf-8');
  return next;
}

async function saveUploadedImage(dataUrl) {
  const match = String(dataUrl || '').match(/^data:image\/(png|jpeg|jpg|gif|webp);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('不支持的图片格式（仅支持 PNG / JPG / GIF / WebP）');
  }
  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 10 * 1024 * 1024) {
    throw new Error('图片大小不能超过 10MB');
  }
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  const fileName = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  await fs.writeFile(path.join(IMAGES_DIR, fileName), buf);
  return `/user-images/${fileName}`;
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;

    // API routes
    if (pathname === '/api/health' && req.method === 'GET') {
      const store = await readStore();
      return sendJson(res, 200, {
        ok: true,
        mode: 'local-file',
        dataFile: DATA_FILE,
        updatedAt: store?.updatedAt || null,
        count: store?.problems?.length ?? 0,
        runners: SUPPORTED_RUNNERS,
      });
    }

    if (pathname === '/api/run' && req.method === 'POST') {
      const body = await readBody(req);
      const result = await runUserCode({
        language: body.language,
        code: body.code,
        stdin: body.stdin,
        expectedOutput: body.expectedOutput,
        cases: body.cases,
        timeoutMs: body.timeoutMs,
      });
      return sendJson(res, 200, result);
    }

    if (pathname === '/api/upload-image' && req.method === 'POST') {
      const body = await readBody(req);
      const url = await saveUploadedImage(body.dataUrl);
      return sendJson(res, 200, { ok: true, url });
    }

    if (pathname === '/api/ai-config' && req.method === 'GET') {
      const cfg = await readAiConfig();
      return sendJson(res, 200, {
        enabled: cfg.enabled,
        baseUrl: cfg.baseUrl,
        model: cfg.model,
        hasApiKey: Boolean(cfg.apiKey),
      });
    }

    if (pathname === '/api/ai-config' && req.method === 'PUT') {
      const body = await readBody(req);
      const saved = await writeAiConfig(body);
      return sendJson(res, 200, {
        ok: true,
        enabled: saved.enabled,
        baseUrl: saved.baseUrl,
        model: saved.model,
        hasApiKey: Boolean(saved.apiKey),
      });
    }

    if (pathname === '/api/ai-ingest' && req.method === 'POST') {
      const body = await readBody(req);
      const text = String(body.text || '');
      const code = String(body.code || '');
      const imageDataUrl = String(body.imageDataUrl || '');
      const attachImage = Boolean(body.attachImage);

      let result;
      let fallbackReason = '';
      const cfg = await readAiConfig();

      if (cfg.enabled && cfg.baseUrl && cfg.model && !body.forceLocal) {
        try {
          result = await analyzeWithLLM({ text, code, imageDataUrl, aiConfig: cfg });
        } catch (err) {
          fallbackReason = err.message || '大模型调用失败，已自动降级为本地引擎';
          result = analyzeLocally({ text, code });
        }
      } else {
        result = analyzeLocally({ text, code });
      }

      if (attachImage && imageDataUrl) {
        try {
          const imgUrl = await saveUploadedImage(imageDataUrl);
          result.notes = `${result.notes || ''}\n\n### 题面截图\n![题面截图](${imgUrl})`;
        } catch {}
      }

      return sendJson(res, 200, { ok: true, fallbackReason, result });
    }

    if (pathname === '/api/problems' && req.method === 'GET') {
      const store = await readStore();
      if (!store) {
        return sendJson(res, 200, { initialized: false, problems: [] });
      }
      return sendJson(res, 200, { initialized: true, ...store });
    }

    // Incremental single-problem upsert (prevents overwriting externally added problems)
    if (pathname === '/api/problem' && req.method === 'POST') {
      const body = await readBody(req);
      const problem = body.problem;
      if (!problem || !problem.id) {
        return sendJson(res, 400, { error: 'problem with id is required' });
      }
      const saved = await enqueueWrite(async () => {
        const store = (await readStore()) || { problems: [] };
        const list = store.problems;
        const idx = list.findIndex((p) => p.id === problem.id);
        if (idx >= 0) {
          list[idx] = problem;
        } else {
          list.unshift(problem);
        }
        return writeStore(list);
      });
      return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt, problems: saved.problems });
    }

    // Incremental single-problem delete
    if (pathname === '/api/problem/delete' && req.method === 'POST') {
      const body = await readBody(req);
      if (!body.id) {
        return sendJson(res, 400, { error: 'id is required' });
      }
      const saved = await enqueueWrite(async () => {
        const store = (await readStore()) || { problems: [] };
        const list = store.problems.filter((p) => p.id !== body.id);
        return writeStore(list);
      });
      return sendJson(res, 200, { ok: true, updatedAt: saved.updatedAt, problems: saved.problems });
    }

    // Batch save / import (merge or replace)
    if (pathname === '/api/problems' && req.method === 'PUT') {
      const body = await readBody(req);
      if (!Array.isArray(body.problems)) {
        return sendJson(res, 400, { error: 'problems must be an array' });
      }
      const mode = body.mode || 'replace';
      const saved = await enqueueWrite(async () => {
        if (mode === 'merge') {
          const store = (await readStore()) || { problems: [] };
          const map = new Map(store.problems.map((p) => [p.id, p]));
          for (const item of body.problems) {
            if (item && item.id) map.set(item.id, item);
          }
          return writeStore(Array.from(map.values()));
        }
        return writeStore(body.problems);
      });
      return sendJson(res, 200, {
        ok: true,
        updatedAt: saved.updatedAt,
        count: saved.problems.length,
        problems: saved.problems,
      });
    }

    if (pathname === '/api/export-markdown' && req.method === 'POST') {
      const body = await readBody(req);
      const problems = Array.isArray(body.problems) ? body.problems : (await readStore())?.problems || [];
      const result = await exportAllMarkdownToDisk(problems);
      return sendJson(res, 200, { ok: true, ...result });
    }

    // Serve uploaded user images from data/images/
    if (pathname.startsWith('/user-images/')) {
      const imgName = path.basename(decodeURIComponent(pathname));
      const imgPath = path.join(IMAGES_DIR, imgName);
      try {
        const ext = path.extname(imgPath).toLowerCase();
        const content = await fs.readFile(imgPath);
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'public, max-age=86400',
        });
        return res.end(content);
      } catch {
        res.writeHead(404);
        return res.end('Image not found');
      }
    }

    // Static file serving
    let relPath = pathname === '/' ? '/index.html' : decodeURIComponent(pathname);
    const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(PUBLIC_DIR, safePath);

    try {
      const stat = await fs.stat(filePath);
      if (stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
    } catch {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  } catch (err) {
    console.error('[AlgoVault Error]', err);
    sendJson(res, 500, { error: err.message || 'Internal Server Error' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n  AlgoVault 刷题记录站已启动！`);
  console.log(`  访问地址: http://${HOST}:${PORT}`);
  console.log(`  数据文件: ${DATA_FILE}\n`);
});
