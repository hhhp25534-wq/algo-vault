# AlgoVault

[简体中文](./README.md) | **English** | 🌐 [Live Demo](https://hhhp25534-wq.github.io/algo-vault/)

A **zero-dependency**, local-first multi-platform algorithm practice tracker, code runner, and spaced-repetition rewrite workbench. Supports **LeetCode, Codeforces, AtCoder, AcWing, Luogu, NowCoder**, and custom platforms.

Runs locally with real disk persistence + native compiler execution (`g++` / `gcc` / `python` / `node`), or deploys directly to **GitHub Pages** as a static web app.

## Screenshots

### Syntax-Highlighted Multi-Solution Editor & Clean Markdown Notes
![AlgoVault Editor & Notes](./docs/screenshots/editor.jpg)

### Focus Rewrite Mode (Hidden Solution + Timer + Line-Level Diff + Batch Judge)
![AlgoVault Rewrite Practice Mode](./docs/screenshots/practice.jpg)

---

## Features

- **⚡ Smart Quick-Ingest (`Ctrl + I`)**: Paste your accepted code (optionally with a problem URL, statement text, or `Ctrl + V` screenshot) to auto-detect language, platform, problem ID, 25+ algorithm topic tags, template status, sample test cases, complexity, and Markdown notes.
  - **Built-in Offline Engine (Free, Zero Setup)**: Works out of the box with instant local heuristic classification.
  - **Optional LLM Engine**: Plug in any OpenAI-compatible API (DeepSeek, Qwen, GLM, OpenAI, or local **Ollama**) to parse screenshots, write line-by-line code comments, and generate in-depth review notes.
- **💻 Native Local Compiler & Multi-Case Judge (`F9`)**:
  - Compiles and executes **C++17 (`g++`)**, **C (`gcc`)**, **Python (`python`)**, and **JavaScript (`node`)** locally with timeout protection and UTF-8 safety.
  - Supports multiple `(stdin, expected output)` test cases per problem with single-compile batch judging (`AC / WA / CE / RE / TLE` + execution time in `ms`).
- **✍️ Rewrite Practice Mode & 🎲 Random Draw**:
  - Hides your saved solution so you can rewrite from scratch in an IDE-like editor (auto-indent, `Shift + Tab`, bracket auto-pairing, one-click boilerplate snippets) with a live timer.
  - Toggle Markdown hints or a live **line-level Diff** against your original AC code whenever stuck.
- **🧩 Algorithm Templates Library & 📊 Dashboard**:
  - 26-week GitHub-style activity heatmap, streak counter, platform/difficulty/topic breakdowns, and spaced-repetition review queue.
  - Dedicated Templates view for pinning classic algorithm templates with inline syntax-highlighted previews and one-click copy/practice.
- **💾 Local-First Storage & Portable Exports**:
  - Incremental disk persistence (`data/problems.json`) with automatic hot-sync on window focus.
  - Paste screenshots directly into Markdown notes (`Ctrl + V` → saved to `data/images/`).
  - Merge/replace JSON backup & restore, single-problem Markdown export, and one-click batch export to `data/notes/*.md` (Obsidian / Git friendly).

---

## Quick Start (Full Local Mode)

### Prerequisites
- **Node.js >= 18** (zero `npm install`, no `node_modules`)
- Optional local compilers in `PATH` for code execution (`g++`, `gcc`, `python`, `node`)

### Run Locally
```bash
git clone https://github.com/HHHP25534-WQ/algo-vault.git
cd algo-vault
node server.mjs
```
- **Windows users** can simply double-click `start.bat`.
- Open `http://127.0.0.1:3456` in your browser.

---

## Deploy to GitHub Pages (Static Web Mode)

This repository includes `.github/workflows/pages.yml` for one-click static deployment:
1. Push to the `main` branch on GitHub.
2. Go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Once deployed, access your live site at `https://<your-username>.github.io/<repo-name>/` (automatically falls back to browser `localStorage` with full JSON import/export compatibility).

---

## Project Structure

```text
algo-vault/
├── server.mjs               # Zero-dependency Node.js server (persistence, runner, image upload, AI proxy)
├── analyzer.mjs             # Offline algorithm classifier + optional OpenAI-compatible LLM client
├── start.bat                # Windows one-click launcher
├── acwing-exporter.js       # Browser console script to export AcWing Accepted submissions
├── public/                  # Static frontend (standalone GitHub Pages deployable)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── storage.js
│   ├── highlighter.js
│   └── markdown.js
└── data/                    # Local user data & secrets (gitignored)
```

## License

[MIT](./LICENSE)
