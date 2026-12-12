# AlgoVault — 多平台刷题记录、本地编译与默写复习库

一个**零第三方依赖**、开箱即用的多平台算法刷题记录与复习工作台。支持 **力扣 / AcWing / 洛谷 / 牛客 / Codeforces / AtCoder** 等全平台统一管理，既可作为**本地硬盘持久化 + 本地编译运行**桌面级 Web 应用，也可一键部署到 **GitHub Pages** 作为纯前端静态站随时查阅。

---

## 核心特性

- **⚡ 智能一键入库 (`Ctrl + I`)**：直接粘贴代码（可选附带题面、原题链接或 `Ctrl + V` 贴题面截图），内置**双引擎**：
  - **本地离线引擎（默认免费）**：自动识别语言、平台、题号、25+ 种常见算法标签、模板题标记、测试样例与复杂度，并自动补全关键注释与 Markdown 笔记；
  - **可选大模型 API**：支持一键配置 DeepSeek / 通义千问 / 智谱 GLM / 本地 Ollama（OpenAI 兼容接口），支持直接识图写逐行注释与深度复盘。
- **💻 本地代码编译与多组样例判题 (`F9`)**：
  - 本地模式直接调用本机 `g++`（C++17）、`gcc`、`python`、`node` 编译执行（带 3 秒超时防死循环与 UTF-8 编码保护）；
  - 支持单题保存多组 `(输入样例, 期望输出)`，一次编译批量判题（`AC / WA / CE / RE / TLE` + 耗时 ms）。
- **✍️ 复习默写模式 + 🎲 随机抽题**：
  - 自动隐藏原答案代码，提供空白 IDE 手感代码框（自动缩进、`Shift+Tab`、括号补全、一键插入竞赛快读头）+ 实时计时器；
  - 卡壳可按需「偷看思路笔记」或「行级红绿 Diff 对比原代码」，支持一键通关打卡并点亮热力图。
- **🧩 算法模板库 & 📊 刷题看板**：
  - 26 周 GitHub 风格刷题热力图、连续刷题天数、各平台/难度/专题分布统计与艾宾浩斯复习队列；
  - 独立「算法模板库」收纳常用板子，支持卡片内高亮预览、一键复制与盲抽默写。
- **💾 数据双保险与自由导出**：
  - 本地模式实时增量写入 `data/problems.json`（切回浏览器自动热同步）；
  - 笔记支持 `Ctrl + V` 直接粘贴截图存盘到 `data/images/`；
  - 支持 JSON 合并/覆盖备份、单题导出 Markdown、以及一键生成 `data/notes/*.md` 题解目录（方便放进 Obsidian 或同步 Git）。

---

## 快速开始（本地完整版）

### 环境要求
- **Node.js >= 18**（零 `npm install`，无需 `node_modules`）
- 如需使用本地代码编译功能，确保本机 PATH 中有对应编译器（如 `g++` / `python` / `node`）

### 启动方式
```bash
git clone https://github.com/<你的用户名>/algo-vault.git
cd algo-vault
node server.mjs
```
- **Windows 用户**也可以直接双击根目录下的 `start.bat` 一键启动；
- 启动后浏览器访问：`http://127.0.0.1:3456`。

---

## 部署到 GitHub Pages（在线静态版）

本仓库已内置 `.github/workflows/pages.yml`：
1. 将代码推送到你的 GitHub 仓库的 `main` 分支；
2. 打开仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**；
3. 等待约 30 秒部署完成后，即可通过 `https://<你的用户名>.github.io/<仓库名>/` 随时在线访问（静态模式自动使用浏览器本地存储，并支持通过 JSON 与本地版互导数据）。

---

## 附赠工具：AcWing 历史 AC 批量导出

仓库根目录附带了 [`acwing-exporter.js`](./acwing-exporter.js) 浏览器控制台脚本：
- 在已登录的 AcWing 题库页或课程页按 `F12` 粘贴运行，仅抓取你本人 `Accepted` 的历史题目（含代码、难度、标签与官方样例）并下载为 JSON；
- 回到 AlgoVault 点击 **「备份/导出 → 合并导入」** 即可自动去重入库。

---

## 目录结构

```text
algo-vault/
├── server.mjs               # 零依赖 Node.js 本地服务（持久化 / 编译运行 / 图片上传 / AI 代理）
├── analyzer.mjs             # 本地离线算法识别引擎 + 可选 OpenAI 兼容大模型客户端
├── start.bat                # Windows 一键启动脚本
├── acwing-exporter.js       # AcWing 历史 AC 题目浏览器导出脚本
├── public/                  # 纯前端静态站（可独立部署 GitHub Pages）
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── storage.js
│   ├── highlighter.js
│   └── markdown.js
└── data/                    # 本地个人数据目录（已加入 .gitignore，不会泄露隐私）
    ├── problems.json        # 刷题记录数据库
    ├── ai-config.json       # 可选 AI 接口与 Key 配置
    ├── images/              # 笔记粘贴的本地截图
    └── notes/               # 一键导出的独立 Markdown 题解
```

## License

[MIT](./LICENSE)
