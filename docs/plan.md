# Talos II 实施计划（当前状态版）

> 状态：**已落地骨架与三扩展最小可跑核，进入验证与补齐阶段**
> 仓库：`C:\DEV\develop\talos-ii`，分支 `main`（HEAD `923ea62`，另有未跟踪文件 `packages/talos-pack/test-conformance.mjs`）
> 远端：`origin` = `github.com/PAKIKNOWLEDGE/talos-ii`；`upstream` = `github.com/earendil-works/pi-mono`；**当前无 git tag**
> 更新日期：2026-12-18

## 1. 定位（已拍板，含一次形态修正）

- **新仓从零开始**：不复用 `Talos-CLI` 的 fork 关系、历史、包名。旧仓只作行为参考，不迁移数据。
- **形态修正（重要）**：当前实现**不是真源码 fork**，不是把 `packages/coding-agent` 改名复制进仓。实际形态是
  **CLI wrapper + 依赖已发布的 pi 包 + `talos-pack` 扩展包**：
  - `packages/talos-cli`（`@pakiknowledge/talos`，`bin.talos`）依赖 `@earendil-works/pi-coding-agent@1.10.0`（精确 pin），
    运行时设置 Talos 身份环境变量后委托给 pi 的 `dist/bundle/cli.js`，并以 `-e` 注入三个 pack 扩展。
  - `packages/talos-pack`（`@pakiknowledge/talos-pack`）一次承载 permission-judge、provider-wizard、web-search，
    预编译到 `dist/` 后由 pi 以单个 package 加载。
  - 因此文档中“薄 fork”一词只可理解为**薄 wrapper**：不改 pi-ai / pi-agent-core / pi-tui 源码，不复制 coding-agent 源码。
- **数据目录**：全部状态在 `~/.talos/agent`（`TALOS_CODING_AGENT_DIR` 为主，`PI_CODING_AGENT_DIR` 镜像兼容，见 `docs/data-dir.md`）。
- **数据迁移：明确不做**。旧 Talos v1 的 `~/.talos` 与 `Talos-CLI` 仓库保持只读参考，不自动迁移。

## 2. 为什么 Talos 不跟 pi 每日更新

- Talos II 是**冻结的 pi 1.10 风格发行版**，不是 pi 的每日跟随者。
- 升级走**周期性评审 + 合并 PR**：开 `sync/pi-x.y.z` 分支合入上游 → 跑 pack smoke 与三包单测 → 再进 `main`。
- 理由：Talos 的差异化在 pack 与权限语义上，上游频繁改 API/目录/协议时每日跟随只会放大回归面；
  冻结基线使行为可预期、可回滚，出问题时能明确是 Talos 的 delta 还是上游的变更。
- 当前基线：pi `1.10.0`（npm 精确依赖）。**没有**后来在计划里预想的 `talos-base-pi-1.10.0` 标签——
  需要时再按 `docs/upstream.md` 补打，不要在文档里假装它已存在。

## 3. 刚需三项与一期不做

| # | 能力 | 状态 |
|---|---|---|
| 1 | **permission-judge**：确定性规则 + LLM judge | **已落地最小可跑核**（见 `docs/permission-judge.md`） |
| 2 | **provider-wizard**（BYOK）：写 `models.json` + 立即注册 | **已落地最小可跑核**（见 §5） |
| 3 | **web-search**：Tavily → DeepSeek 链 | **已落地 keyed 双源链**；keyless 链未实现（§5） |
| — | 全套 Talos TUI | **一期明确不做**。只留主题能力（后续） |
| — | subagent | **一期明确不做**，不立项 |

## 4. 当前仓库骨架（与实现一致）

```text
C:\DEV\develop\talos-ii\
  package.json                  # 根包 talos-ii（private），dev:start / check / pack:build
  pnpm-workspace.yaml
  packages\
    talos-cli\                  # @pakiknowledge/talos：wrapper，bin/talos.mjs 设置 env 后 spawn pi CLI
    talos-pack\                 # @pakiknowledge/talos-pack：三个扩展，源码 src/ + 预编译 dist/
      src\permission-judge\       rules.ts / judge.ts / extension.ts (+ 单测)
      src\provider-wizard\        extension.ts / store.ts (+ 单测)
      src\web-search\             extension.ts / sources.ts (+ 单测)
  scripts\
    build-pack.mjs              # 预编译 pack 到 dist/
    dev-start.mjs               # 一键启动；--check 做无模型本地 smoke（version/help/dist 存在性）
    install-local.mjs
  docs\                         # 本计划、permission-judge、data-dir、upstream
```

## 5. 三个能力：已落地什么、还没落地什么

### 5.1 permission-judge（已落地）

- 入口：pi `tool_call` hook；确定性规则（`rules.ts`，hard=deny / soft=ask 两档）先行。
- 规则后走 LLM judge：`ctx.modelRegistry.complete`，默认选**当前可用模型里最便宜的**（BYOK 继承，见 permission 文档）；
  不起 agent session，避免 judge 递归触发权限。
- judge 不可用 / 超时（默认 15s）/ 解析失败 → **fail-closed 为 ask**，无 UI 时默认拒绝。
- 用户 deny 后落为**会话级规则**（`SessionRules`，按 tool+prefix 匹配），同类再撞直接 block 并说明“用户已拒绝”。
- `/permission judge | session-rules list | session-rules delete` 可查看 judge、列出与清空会话规则。
- 覆盖面：`bash` 命令面 + `read/write/edit` 路径面。未覆盖的工具/面不拦截（非 fail-closed 全覆盖）。

### 5.2 provider-wizard（已落地最小闭环）

- 命令形态：**单个 `/provider`**（不是计划早期的 `/provider add|test|list` 三命令）。
- 交互收集 `name / baseUrl / api / apiKey / models` → 探测 `{baseUrl}/models` → 写 `models.json`（upsert）→
  `pi.registerProvider` → `modelRegistry.refresh()`，当次运行可用（提示重启后 `/model` 可见）。
- 无 UI 时拒绝并提示需交互模式。apiKey 可为字面量或 `$ENV` 引用，探测失败时提示手写模型 id 继续。
- 未做：`/provider test|list` 独立命令、capabilities 标注、provider 增删改管理面。

### 5.3 web-search（已落地 keyed 链，keyless 未落地）

- 工具 `web_search`：参数为 `query / limit / recency`（与早期计划的 `count / freshness / search_type` 名称不同，**以实现为准**）。
- 链路：`Tavily → DeepSeek` 顺序 fallback；无 key 的源跳过；失败聚合进 `details.failures`；
  全部失败返回一条 `Error: ...` 文本结果。key 来源 `TAVILY_API_KEY` / `DEEPSEEK_API_KEY`。
- **keyless 链未实现**（duckduckgo 等 adapter 均无）。keyless 默认关的隐私/ToS 立场不变，
  实现时仍须用户显式 opt-in（如 `TALOS_WEB_SEARCH_KEYLESS=1`），不得默认启用。

## 6. 启动与验证（当前可跑状态）

- `node scripts/dev-start.mjs --check`（无模型本地检查）：`talos --version`、`talos --help`、
  pack `dist` 三扩展产物存在性——实测三项通过。
- 单元测试：pack 内含 permission-judge / provider-wizard / web-search 单测
  （`node --test` 在 TS 源码上需经构建解析 `.js` 导入；**直接对源码跑有 2 个文件因模块解析失败**，属运行方式问题，未在本次文档任务内修复）。
- 启动性能基准门（pack 启动 ≤ 1.5× 无扩展基线）**尚未实测记录**；`PI_SKIP_VERSION_CHECK=1`、`PI_TELEMETRY=0`
  已在 wrapper 中默认关闭。

## 7. 还没落地的缺步（按优先级）

1. **补标签与同步记录**：如需 `talos-base-pi-1.10.0` 基线标签应实际打 tag 后再写入 `docs/upstream.md`；
   当前无 tag，不可引用为既成事实。
2. **keyless web-search 链**：明确 opt-in 方式后实现 adapter，不得默认把查询送第三方。
3. **provider 独立 test/list 命令**：当前探测已内嵌在 wizard 流程，独立诊断命令缺失。
4. **judge 覆盖面扩展**：把 10–20 条高价值规则之外的工具/写入面逐步纳入（当前仅 bash + read/write/edit）。
5. **启动基准实测**：冷/热启动计时并记录，对 1.5× 门槛给出证据或优化。
6. **发布**：npm/GitHub 发布不在本计划内；`install-local.mjs` 只做本地安装验证。

## 8. 风险

| 风险 | 缓解 |
|---|---|
| 上游 1.x API/目录变动 | 冻结 1.10.0；升级走周期性 sync PR，不每日跟随 |
| judge 递归 | judge 走 `modelRegistry.complete`，不启动 agent session |
| 配置源头打架 | 只写 `models.json`；扩展只做向导与立即生效 |
| 权限语义漂移 | 以现有单测为契约；扩规则前先跑回归 |
| keyless 隐私/ToS | 默认关；opt-in 才启用；失败软降级 |

---

**一句话**：Talos II = 冻结的 pi 1.10 wrapper + `talos-pack` 三扩展；能跑的是权限核、BYOK 向导、keyed 双源搜索，
缺的是 keyless 链、独立 provider 诊断、启动基准证据与发布。
