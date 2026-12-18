# Talos II 实施计划

状态：已计划（待进入实施）
目标目录：`C:\DEV\develop\talos-ii`
计划日期：2026-12-18

## 1. 定位（已拍板）

- **新仓从零开始**：`C:\DEV\develop\talos-ii`，不复用 `Talos-CLI` 的 fork 关系、历史、包名。
- **路线：fork pi 做发行版**（不是只做扩展包）。只 fork `coding-agent` 的品牌层，`pi-ai / pi-agent-core / pi-tui` 直接依赖，不复制源码。
- **架构形态**：薄 fork + `talos-pack`（你的三个能力的扩展包），合成为一个可分发的发行版。
- **数据迁移：明确不做**。最大用户就是作者本人，不为一次性迁移投入时间。

## 2. 刚需只有三项（TUI 搁置）

| # | 能力 | 体验目标 | 优先级 |
|---|---|---|---|
| 1 | **权限系统**：确定性规则（HARD/SOFT、Bash 解析、路径/命令检查）+ LLM judge | 能规训指令遵循差的模型；危险操作先拦再问 | 最高 |
| 2 | **BYOK / Provider Wizard**：交互式添加自定义网关/模型 + 探测 | 不用手改 `models.json`；加完立即用 | 高 |
| 3 | **Web Search（三源）**：Tavily + DeepSeek + omp 式 keyless 链 | 主源稳定、免费源兜底、无配置也能搜（需用户显式开 keyless） | 高 |
| — | 全套 Talos TUI | **搁置**。只留主题能力（后续）| 不做 |
| — | subagent | **待评估**，一期不立项 | 不做 |

## 3. 仓库骨架

```text
C:\DEV\develop\talos-ii\
  package.json                    # 根包，维护 monorepo 元信息
  package.json                    # 必填：name/version/bin/piConfig
  README.md                       # 定位 + 安装 + 构建
  docs\
    plan.md                       # 本文件
    upstream.md                   # 上游基线与同步策略
    decisions.md                  # 决策记录（含已确认的临时选型）
  pnpm-workspace.yaml
  .gitignore
  packages\
    talos-cli\                    # fork 入口：只改品牌/默认目录/更新命令/默认资源
    talos-pack\                   # 能力包：permission-judge + provider-wizard + web-search
  scripts\
    dev-start.mjs                 # 本地一键启动 / smoke
```

**原则**：fork 面最小。`talos-cli` 只动三处：包名/bin/`piConfig`、默认 agent 目录、更新/分享 URL。所有差异化放在 `talos-pack`。

## 4. Fork 策略

- **历史**：从 `earendil-works/pi-mono` 克隆完整历史，再推新仓（不是 GitHub Fork），保留 `upstream` remote。
- **基线**：以 npm 当次最新 pi（当前 `1.10.0`）为镜像基准，打 tag `talos-base-pi-1.10.0`。
- **Delta 约束**：
  - 只改 `packages/coding-agent` 的品牌/目录/更新/默认资源；
  - 不改 `pi-ai`、`pi-agent-core`、`pi-tui` 的 API/协议/会话格式；
  - 所有能力放 `talos-pack`，不要进 fork 核心。
- **同步**：每次开 `sync/pi-x.y.z` 分支合入上游，跑三包 smoke 后再进 `main`。

### 关键品牌改动点（`packages/coding-agent/src/config.ts` 一带的抽象）

- `name` → `@pakiknowledge/talos`（或你选定的 CLI 包名）
- `bin.talos`
- `piConfig.name: "talos"`、`piConfig.configDir: ".talos"`
- 默认目录：`~/.talos/agent`（env 名随产品名变为 `TALOS_CODING_AGENT_DIR`，兼容保留 `PI_*` 别名）
- `PI_SELF_UPDATE_COMMAND` 指到 `@pakiknowledge/talos` 的升级脚手架

## 5. 三个能力的实现设计

### 5.1 permission-judge（最重要）

**形态**：pi 扩展，挂 `tool_call`。

**流程**：

```text
tool_call
  → 确定性规则（危险命令 / 路径 / 进程 / 写入）
  → 需要时 LLM judge（ctx.modelRegistry）
  → deny / ask / allow
```

**不搬 Talos 的**：mavis SPI、host ports、cloud gateway、与现有 TUI 的控制器耦合。

**要搬**（按“最小可移植内核”抽）：

- `dangerous-patterns`、Bash 解析、路径/命令检查；
- judge 的提示词、输出 schema、决策顺序；
- **fail-close**：judge 未配置 → ask（不要静默放行）。

**注意**：judge 调用走 `modelRegistry`，不走 agent session，避免递归触发权限。

**验收**：

- 危险命令 / 高风险写操作被拦；
- judge 未配置时默认 ask；
- 规则回归集（危险 pattern、跨平台路径、shell 危险面）全绿。

### 5.2 provider-wizard

**形态**：pi 扩展，`/provider add` 等命令 + 对话框。

**不做**：再造一个 provider 目录服务。

**要做**：

- 表单：`name / baseUrl / api / apiKey / models`；
- 连接探测：`/models`、capabilities、鉴权（与 Talos 现有探测逻辑对齐）；
- 写入 `models.json`；
- 立即生效：`pi.registerProvider(...)` 或提示 `/reload`。

**要搬**：向导 UI、预设、探测、模型元数据编辑。
**不搬**：mavis model-system、cloud presets、TUI 的大型向导 shell。

**验收**：交互式添加网关 → 探测成功 → `/model` 可见 → 重启仍在。

### 5.3 web-search（三源链）

**形态**：`pi.registerTool({ name: "web_search" })`。

**工具参数**：沿用你熟悉的 `query / count / freshness / search_type`。

**链路设计（按 omp 的语义实现，不要直接依赖 omp 代码）**：

```text
web_search
  → 候选链（顺序 fallback）
  → 每个源独立超时（如 60s）
  → 首个可用结果归一返回
  → 记录失败源（错误聚合）
```

**源**：

1. **Tavily**（主、keyed）：最稳定，结果结构干净；
2. **DeepSeek**（keyed）：`POST /v1/tools/search` + `POST /v1/tools/fetch`，可带 `need_content`；
3. **keyless 链**（默认关）：omp 式 keyless 源（Parallel / Exa / Firecrawl / DuckDuckGo / Ecosia / Google / Mojeek / Hacker News / Public Web），由用户显式开启。

**关键取舍**：

- **keyless 默认关**。omp 的 PR #19562 已要求第三方 keyless 必须 opt-in：默认把用户查询送第三方搜索是隐私与 ToS 风险。Talos II 里默认只走 Tavily + DeepSeek；keyless 链由用户在 wizard 或设置里显式开。
- DeepSeek “免费”只是临时窗口（到 2026-10-31 且限特定 harness），不要按免费依赖。
- 不要复制 omp 的实现。只复用其“链 + 超时 + 错误聚合 + query 归一”的语义；每个源自己写 adapter。

**验收**：三源任一可达即返回；失败可降级；结果结构归一（title/url/snippet/summary/rerank 兼容）。

## 6. 启动性能（已知坑）

pi 打开慢的根因多半是：每个扩展走 `jiti` 动态加载 + 包解析 + factory 同步工作。

**对策**：

- 三个扩展**打进一个 pack**，不要拆成 N 个包；
- 预编译成 `.js`，不要每次启动都做 TS transform；
- 重型工作推迟到 `session_start` 或首次调用；
- 关闭版本检查/遥测（`PI_SKIP_VERSION_CHECK=1` 等）；
- 禁用不用的 built-in（mcp / codemode / tool-search / llama.cpp 按需）。

**基准门**：冷/热启动与 TUI 首帧，pack 必须在与 Talos 同功能集可比的量级内，否则先优化再谈发布。

## 7. 实施顺序

| 阶段 | 内容 | 验收门 |
|---|---|---|
| 0 骨架 | monorepo、README、`pnpm-workspace`、`packages/cli` 最小入口、`scripts/dev-start.mjs` | 干净终端可启动并跑 smoke |
| 1 权限 | `permission-judge`（规则 + judge） | 拦截/ask 证据链 + 规则回归 |
| 2 Wizard | `provider-wizard`（向导 + 探测 + 写 `models.json`） | 增删改闭环 |
| 3 搜索 | `web-search`（三源链） | 任一源可达；降级可观测 |
| 4 远期 | TUI 主题、subagent | 等 1–3 完成再立项 |

## 8. 发版与同步门槛

- **版本与上游**：发行版版本独立（`1.0.0` 起），`docs/upstream.md` 记录基于的 pi 版本与 tag。
- **CI**：至少跑 “pin pi 版本 smoke + 三包单测 + 启动基准”；每次上游同步必须重跑。
- **合并门**：非 fork 品牌的 delta 出现跨文件冲突就证明 delta 太大，退回拆包/启动器形态。
- **许可证**：保留上游 MIT + NOTICE；第三方 MIT 扩展 vendor 必须留许可证与版本清单。

## 9. 风险

| 风险 | 触发 | 缓解 |
|---|---|---|
| 上游 1.x 还在变 | provider catalog、`models.json`、thinking level、llama.cpp 频繁改 | pin pi 版本；pack 写兼容范围；CI 多版本 smoke |
| 启动慢 | 多包 + TS 运行时 + factory 同步工作 | 一包 + 预编译 JS + 懒加载 + 关检查 |
| judge 递归 | judge 调用又触发 tool permission | judge 走 `modelRegistry`，不启动 agent session |
| 配置源头 | 向导写不好，`/model` 与 `models.json` 打架 | 只写 `models.json`；扩展只做向导和立即生效 |
| 权限语义漂移 | 规则/分类器移植偏差 | 以现有测试为契约；先 shadow mode 对比 |

## 10. 已确认的临时选型（可复议）

- CLI 名：`talos`；agent 目录：`~/.talos/agent`；
- npm 包名：先用 `@pakiknowledge/talos`（历史包名 `tal0s-code` 已归档，不再复用）；
- subagent：一期不做；
- TUI：一期不做，主题后续；
- 数据迁移：不做。

## 11. 下一步（你确认后我动手）

1. 写 `README.md` + `.gitignore` + `pnpm-workspace.yaml`；
2. 建 `packages/cli` 最小可运行入口；
3. 建 `packages/talos-pack` 空包；
4. 写 `scripts/dev-start.mjs`；
5. 产出第一版可跑的 Talos II（只含骨架与入口），再按 阶段 1→3 逐包填实现。

---

**一句话**：Talos II 不是把 Talos v1 洗干净，而是**换基底**——用薄 fork 拿独立分发，用 `talos-pack` 把你真正要的三件事做出来。
