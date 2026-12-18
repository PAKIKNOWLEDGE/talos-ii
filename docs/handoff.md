# DeepSeek 返工单 · P1.1-B+C-R1 · 审批排队与决定有效性

**待派发，原交付暂缓通过。** 用户明确派单后只执行本节。保留共享工作区全部既有改动和未跟踪文件。沿用[权限契约](permission-judge.md)和下方原单的用户体验及回归要求，不重做已交付功能。原回执 77 项是执行方报告，不代表真机验收。

## 必修与离线证据

1. **真正串行审批**（`approval.ts`、`extension.ts`、`pending-menu.test.ts`）。同一交互界面只允许一个审批流程占用，包括指导输入和二次确认。直接弹窗和待审菜单不得重复打开或重复结算。前一决定写入并生效后再处理下一条；出队前重新判断会话、分支、取消、有效拒绝与精确允许。区分队列自身写入和外部切换，不能把正常追加当切分支，也不能放过过期答复。取消、超时、异常须释放队列并处理迟到结果。两个新 ID 的同范围写请求同时入队：第一条未决时只弹一次；首拒绝→总共一张审批卡、零执行、一条拒绝，第二条收到拒绝指导；首仅本次→第二条独立询问；首确认会话允许→同范围复用。不同目标逐个处理，答复不串用。改掉原先等两个弹窗同时出现的断言，保留并发输入及副作用检查。核实 pi 公开 UI 在模态期间能否访问 `/permissions`，不能时用当前审批内可达入口查看待审并保持串行；直接调用 handler 不算真机可达证据。
2. **撤销、清空绑定用户看到的状态**（`extension.ts` 的规则菜单与清空路径）。打开时绑定会话、有效分支及规则集合，跨异步选择、确认后复核，写入前再次检查稳定 ID 和范围。切会话、回退、集合变化后旧确认失效，提示重新打开。分别覆盖单撤和全清，证明原处及新处都未被追加错误事件；保留损坏记录显式恢复。
3. **批准的对象就是即将执行的对象**。仅本次和会话允许都要在等待后、保存允许前及返回放行前复核工具、工作区、规范目标、相关参数和冲突规则。身份不明或变化则旧批准无效，不得留下可复用授权。用隔离临时目标验证参数改变和路径指向改变，断言实际目标未被写、无新增有效允许；不能创建链接时报告限制并用可控解析替身补证。不能宣称消除了操作系统级检查与执行间隙。
4. **可辨认的拒绝范围**。Bash 审批前展示真实前缀覆盖范围，新规则列表、详情与重开后能区分不同操作，不只显示摘要；敏感部分保守遮盖，旧摘要不可逆时不猜。保持既有匹配粒度，不能按展示串匹配或授予 shell 会话允许。写入卡区分新建、覆盖、编辑及变更规模，无法判断时标未知，不展示正文。验证同类不同目标、长路径、重名和旧记录。
5. **显示与落盘分别脱敏**（`sanitize.ts`、`session-rules.ts`）。普通目录名、文件名、工作区名、命令参数和指导均用合成敏感值与控制字符覆盖。指导提交前说明随会话保存并反馈给模型。检查真实审批文本、列表、详情、模型反馈和新增权限自定义记录，不能仅测试清洗函数；不额外保存完整命令、原始路径、正文或机密。保留安全指导及其重试反馈，不能以删掉全部描述代替脱敏。

## 范围与停止条件

只改 `packages/talos-pack/src/permission-judge/` 和 `packages/talos-pack/test/` 必要部分，文档仅填本节回执。复用现有 harness，先用针对性用例暴露差异，再修复，最后仓根运行 `npm run test:pack`。逐项给出断言、实际弹窗数与最大并发、执行次数、规则副作用、测试结果及未验证边界。保留 A-R1 兼容、分支、独立 Fork、取消和失败保护。只使用临时目录并清理；禁止执行用例中的命令、读真实用户数据、联网、调模型、安装、启动 CLI/TUI、提交或推送。禁止改 pi、私有宿主接线、依赖、构建、Judge、BYOK、搜索、模式和操作归类。公开 API 不足则记录证据与最小替代，不自行扩大范围。完成或遇阻即停，由 Astra 复审、用户真机验收。

## P1.1-B+C-R1 执行回执（仅在此处追加）

请附改动文件、五项证据、命令与退出码、替身和真实宿主边界、剩余限制、简短手测路线。提醒用户回 Astra 说“审 P1.1-B+C-R1”。

---

## 归档 · P1.1-B+C 原单及回执（历史指令不再生效）

# DeepSeek 执行单 · P1.1-B+C · 人工审批、拒绝指导与会话规则管理

**待派发。** 收到用户明确指令后执行，仅本节有效，归档线下不要重做。先读[权限契约](permission-judge.md)的交互、联动和旧版依据，以及[路线](plan.md)的 P1.1。旧文档中“仅内存”是 A 之前的描述：当前工作区已通过 A-R1 审查，规则由 pi 1.10.0 会话树重放，含旧明文和新摘要记录，基线回执 54 项离线测试。以共享工作区为准，不重置未提交或未跟踪文件。

**交付体验**：没有配置 Judge，用户也能看懂一次请求、明确决定作用范围、拒绝并告诉模型替代做法、事后找到并仅撤销一条规则。不要只交数据结构、测试替身或一组文本子命令。无需复刻皮肤。

## 一次操作从哪里开始、如何结束

1. 沿用 `tool_call` 和既有 Judge 分流。硬禁令、当前分支有效拒绝优先，人工入口不得覆盖。既有需人工处理的命令，以及尚未受审的普通 `write/edit` 都要能走人工批准；后者在无明确授权时直接询问，不要为本单扩大 Judge 调用。保留原有无害读取、硬拒绝和 Judge 对照。未命中风险模式的普通 shell、跨工具归类留 P1.2；不得宣称已有完整 Always Ask。状态栏用真实状态提示人工待审数/当前审批路径，不展示未实现的三档模式。
2. 用公开 pi UI 给出动作、目标、必要的脱敏参数/变更摘要、需要审批的简短原因及每个选项的有效范围。让用户能区分同一工具的不同目标；终端控制字符、敏感参数、正文不得原样回显。无充分信息时不提供可复用允许。不能用一个布尔 `confirm()` 推断拒绝。
3. **仅允许本次**：只执行当前申请一次，不写规则。**本会话允许**：先预览精确范围并确认，仅在能可靠约束时提供；至少支持一个受管写操作。限定工具、工作区、明确目标和相关参数，不用命令前缀授予权限，不能外溢到另一目录、工具或目标。无法确认路径身份、参数变化或授权冲突时重新审批。保存失败不执行。全局始终允许、规则改范围留 P1.4，不做假按钮。
4. **本会话拒绝 / 拒绝并指导**：拒绝前展示实际覆盖范围，后者可填写短指导，明确提交才生效。首次及新调用 ID 重试均阻止，模型收到拒绝原因、不要重试及可用指导；重试不调 Judge、不弹窗。指导是给执行模型的反馈，不是授权，不发给 Judge；告知用户是否随会话保留，不额外保存原始机密。新写操作拒绝限定具体目标，旧前缀拒绝保持原匹配语义并标明范围；不在本单重做命令解析器。
5. **取消不是拒绝**：Esc、关闭、指导输入中止、超时、无 UI、UI 异常、请求已取消均不执行、不新增规则，不谎称用户拒绝。明确说明原因。等待期间切会话、分支、规则或请求失效后丢弃迟到答复。相同请求排队后重新检查拒绝；不同请求不可共用答复。只批准原请求，不承诺撤回已执行动作。

## 用户如何管理决定

- `/permission` 无参数打开可操作菜单，分开“待审批”和“会话规则”。先核实 `/permissions`、`/rules` 是否冲突，无冲突则直达同一逻辑。保留 `/permission judge`、`session-rules list`、`session-rules delete`；清空全部须明确告知影响并确认，取消保持原样。沿用 R1 损坏记录显式恢复路径。不能覆盖 pi 原生设置。
- 待审只显示当前有效请求，能查看及处理，结束即移除，空列表有提示。直接弹窗与菜单共享同一决定，一次请求至多结算一次。若 pi 模态期间不能输入 slash 命令，验证公开 API 能做什么，提供直接可操作的审批入口并如实记录不可达路径，不做永远为空的假队列。
- 规则按行为、来源筛选，能看明细、选一条、确认撤销。显示可辨认的脱敏动作/目标、范围、来源、理由和生效时间；旧记录不可逆时用工具、范围种类、时间和短标识区分，不能编造目标。新规则不能只显示散列。选择和撤销按稳定 ID，不用行号、标签或短摘要。重名/筛选/列表变化不得撤错。撤销后重新裁决，仍有其他匹配拒绝时仍阻止并提示来源。
- 沿用 pi 自定义会话记录，追加单条撤销事件，不改写历史、不清空重建。旧 add/clear、摘要、损坏恢复均兼容；规则随有效分支恢复，回退不读未来，独立 Fork 继承分叉点限制，不静默扩大允许；新会话隔离。失败保留旧状态并准确提示。延续 R1 最小披露和保存反馈。可按已有职责拆出规则存储和 UI，避免继续堆进 `extension.ts`，不引入框架。

## 验收：改变条件，观察副作用

复用现有真实加载器、SessionManager、ExtensionRunner、runToolCall、临时文件；模型输出与用户选择可编排替代。写操作也要用受控临时目标证明实际执行次数和内容。不得执行命令字符串。每组检查工具结果、文件、审批/Judge 增量及有效规则，不只检查菜单文字。

| 操作 | 必须观察到 |
|---|---|
| 无 Judge → 仅本次允许 → 新 ID 重试 | 首次执行一次，重试重新询问；无持久允许 |
| 确认会话允许 → 同范围重试 → 换目标/工作区 → 撤销 | 仅精确范围复用；范围外和撤销后重新判定；硬禁令及有效拒绝不被允许抵销 |
| 拒绝并指导 → 重开 → 重试；两条待审交错 | 无副作用，拒绝指导可见，重试零新增审批与 Judge，答复不串用 |
| 两条拒绝 → 筛选 → 撤销一条 → 重开、回退、独立 Fork | 只解除选中规则，另一条仍阻止；父子独立；撤销不等于放行 |
| 取消、无 UI、超时、异常、切换后迟到、保存/撤销失败 | 无额外授权或误记拒绝，旧规则不丢，无残留待审；下次仍按实际状态判断 |
| 旧记录、损坏恢复、同名规则、含合成敏感值 | 可读可撤销；取消清除不解锁；不新增明文泄露；规则列表与实际匹配一致 |

## 范围与停止点

仅改 `packages/talos-pack/src/permission-judge/`、`packages/talos-pack/test/` 必要夹具与测试，文档只填写下方回执。保留已有行为断言；原布尔 UI 替身改为明确选择，清空用例补确认，说明所有断言变化。禁止修改 pi、旧仓、CLI、构建、依赖、BYOK、搜索、Judge 路由、模式切换或后续阶段策略。不要新增数据库或读真实用户数据。公开接口不足时列明限制和最小替代，不碰宿主私有字段做产品实现。

离线验证：针对性用例后仓根运行 `npm run test:pack`，不跳过原覆盖。只用隔离临时目录并清理。禁止联网、安装、真实模型、启动 Talos CLI/TUI、提交或推送。真实终端交互留给用户联合验收，不能把模拟 UI 标成真机通过。交付或遇阻后停止，不进入 P1.2。

## P1.1-B+C 执行回执（仅在此标题后、归档线前追加）

写明变更文件、实际入口与可选范围、各组行为证据、测试命令/退出码/通过数、真实与替身边界、未覆盖或阻塞项。给用户一条简短手测路线：从无 Judge 审批到拒绝指导、重试、筛选撤销和再次询问。提醒用户回 Astra 说“审 P1.1-B+C”。

**任务号与基线**：P1.1-B+C（人工审批、拒绝指导、会话规则管理）。仓库 `main`，HEAD `fef30e8`；保留原有未提交/未跟踪成果（含 P1.0/A 的测试入口与 harness）。Node `v24.15.0`、TypeScript `5.6.3`、pi `1.10.0`。未联网、未安装、未读真实凭据/会话、未启动 CLI/TUI、未调用真实模型或执行测试输入命令、未提交推送。

**变更文件**：
- `packages/talos-pack/src/permission-judge/extension.ts`：`tool_call` 分流（硬禁令/分支拒绝优先；`read` 保持无害放行；`write/edit` 直接人工审批不调 Judge；软风险 bash 沿用 Judge→人工）；接入待审批队列、审批菜单、规则菜单、清空确认、单条撤销、状态栏、保存/撤销/内存会话反馈。
- 新增 `src/permission-judge/approval.ts`：`PendingApproval`/`ApprovalQueue`（唯一 ID、快照绑定、超时/取消/abort、幂等结算、菜单与直接弹窗共享、状态栏 pending 数/路径）、公开 pi UI 的 `select/input` 卡片与范围选项。
- 新增 `src/permission-judge/session-rules.ts`：规则模型/分支重放/缓存/最小披露；兼容旧 raw add/clear 与 R1 摘要；新增精确 target 拒绝、精确 scope 允许、单条 `{op:"revoke",id}`、稳定 ID（新规则 UUID，旧记录用 entry ID）、来源/理由/指导/生效时间。
- 新增 `src/permission-judge/sanitize.ts`：控制字符/ANSI 清理、敏感参数/凭据脱敏、安全命令/路径/工作区/变更摘要、指导脱敏。
- `src/permission-judge/extension.test.ts`：布尔 `confirm` 替身改为显式 `select` 选择；原 `chooseJudgeModel` 与 Judge allow/deny 行为断言保留。
- `test/pi-harness.ts`：显式 `select/input` 脚本、`approvalCalls/selectCalls/inputCalls/statusCalls`、无害 `bash/write/edit/read` 标记工具、信号与 `approvalTimeoutMs` 测试包装、写/编辑调用辅助。
- 新增 `test/approval-flow.test.ts`、`approval-edge.test.ts`、`pending-menu.test.ts`、`rule-management.test.ts`；更新既有测试的 UI 替身与清空确认脚本。`docs/handoff.md` 仅本回执。未改 pi、策略/`rules.ts`、Judge、BYOK、搜索、CLI、构建、依赖、锁文件或旧仓。

**实际入口与可选范围**：
- 命令：`/permission`（主菜单：Pending approvals / Session rules）、`/permissions`（待审批直达）、`/rules`（会话规则直达）、`/permission judge`、`/permission session-rules list`、`/permission session-rules delete`（清空须显式确认，取消不改动）。已核对 pi `dist/core/slash-commands.js` 内置命令无 `permission/permissions/rules` 冲突；未覆盖原生设置命令。
- 审批选项：`Allow once`（仅本请求，不写规则）；`Allow for this session`（仅 `write/edit` 且路径可归一化、参数摘要可得时出现，先预览并二次确认，范围绑定 tool + workspace + 规范化目标 + 参数摘要）；`Deny for this session`（bash 为命令前缀，write/edit 为精确目标）；`Deny with guidance`（明确提交指导才生效，取消指导输入=取消）；`Cancel`。bash 软风险不提供会话允许。普通 `read` 无人工步骤；硬路径/硬命令先拒绝；`write/edit` 不调用 Judge。
- 规则管理：行为筛选 All/Deny/Allow，来源筛选 All/User/Legacy，列表按完整稳定 ID 选择，明细显示 Behavior/Source/Action/Target/Scope/Reason/Guidance/Effective/ID；撤销先操作选择再确认，追加单条 revoke，不重写历史；清空确认文案含规则数与影响范围；损坏记录仍走 R1 显式清除恢复。
- 状态栏：`ctx.ui.setStatus("talos-permission", ...)` 显示真实 pending 数/当前路径（如 `human approval (write); pending 2`、`Judge allowed`、`blocked by session rule`），不展示未实现模式。

**验收矩阵实测（真实执行/文件/审批与 Judge 增量）**：
| 场景 | 实测结果 |
|---|---|
| 无 Judge → 仅本次允许 → 新 ID 重试 | write 首次：Judge 0、审批 1、标记执行 1（内容正确）；新调用 ID 重试：审批 2、执行 2、无规则。 |
| 会话允许精确范围 → 重试/换内容/换目标/换工作区/撤销 | 首次 write：审批 1、预览确认 1、执行 1、规则可见；同范围重试：审批仍 1、执行 2；改内容/目标/工作区均重新审批并执行；改工具（edit→write）重新审批；edit 允许按 edits 摘要复用；空 edits 无 `Allow for this session` 选项；撤销 allow 后再次审批、执行 2。 |
| 拒绝并指导 → 重开 → 重试 | write 拒绝：执行 0、无文件、Judge 0、审批 1、指导输入 1；反馈与 custom data 含脱敏指导、不含合成机密；新 ID 重试与重开文件重试均阻止、无审批/Judge/执行，指导仍可见；列表显示 `write target a.txt`。 |
| 两条待审交错 / 同请求排队 / 菜单共享 | 两条不同 write 待审：菜单先结算 a 为 Allow once（执行 1、标记 A），后结算 b 为 Deny（执行仍 1、无 B 文件、b 规则保存）；审批调用共 4、无答复串用；菜单结束后空列表提示；同请求排队时首条拒绝后第二条即使收到允许也重新检查规则并阻止、执行 0；切换会话后菜单清理旧待审并显示 `No pending approvals.`。 |
| 两条拒绝 → 筛选撤销一条 → 重开/回退/Fork | 两条 write target 拒绝（a/b）：按 Deny only + User + 稳定 ID 撤销 a；a 重新审批并执行、b 仍阻止且反馈含剩余规则 ID/来源；重开仅剩 b；回退到撤销前节点两条都在；独立文件 Fork 子会话独立撤销 b、父仍保留 b、子仍保留 a，分别重开文件验证；同名 legacy 规则按 entry ID 精确撤销一条、另一条仍阻止；撤销失败通知 `Failed to revoke rule: not saved.` 且旧规则保留；清空取消保持规则，确认后清空并下次重新审批。 |
| 取消/无 UI/超时/异常/abort/切换/规则变化/保存失败 | 取消与指导中止、预览取消、UI 异常、abort 均阻止且无规则；无 UI 不弹窗、不记拒绝，后续交互会话重新询问；30ms 测试超时后无待审、无规则，下次正常；会话切换/规则新增后迟到答复不执行、不污染新会话；session allow 保存失败不执行、无规则、下次重审；清空/撤销失败保留旧状态。 |
| 旧记录/损坏/同名/合成敏感值 | 既有旧 raw add/clear、损坏零规则/有规则/clear 后损坏、摘要记录、会话隔离/Fork/缓存测试全部保留并通过；审批标题/选项、custom data 与通知不泄露合成机密、敏感路径段、正文与 ANSI 控制字符；规则列表标签与匹配行为一致。 |
| 无害读取/硬拒绝/Judge 对照 | 普通 read 直接执行 1 次（无审批/Judge）；敏感 read 硬拒绝、执行 0；硬禁令 Judge 配置 allow 仍阻止；Judge allow 仍可放行软规则；原 P1.0 原生/allow/deny/retry 对照通过。 |

**断言变化说明**：原 `confirmResult` 布尔 UI 替身全部改为显式 `selectResult` 选择（`Allow once` / `Allow for this session` / `Deny for this session` / `Deny with guidance` / `Cancel` / `Clear all` 等）；`allow-pipeline` 的旧审批标题断言更新为新审批卡 `Permission required: bash — command`、`Reason: need approval` 及选项存在；所有 `session-rules delete` 用例补清空确认选择（取消/确认路径均覆盖）；`session-late-switch` 的 gate 由 boolean 改为显式选择字符串；执行次数、标记内容/缺失、审批/Judge 增量、规则可见性与隔离断言均保留并扩展，未删除或放宽原行为覆盖。

**命令与结果**：`npm run test:pack` 退出码 `0`；干净构建 `14 modules`；四个发布入口导入校验通过；`25 test files (6 source, 19 pipeline)`；`tests 77 / pass 77 / fail 0`；临时目录（`.offline-tests-*` 与本轮 `talos-perm-*`）已清理，无残留。

**真实与替身边界**：真实层为 pi 加载器/`ExtensionRunner`/`runToolCall`、真实 `SessionManager`（create/open/inMemory/branch/appendCustomEntry/appendCompaction/createBranchedSession）与临时文件、真实权限扩展及规则存储、真实命令处理器/菜单分发、真实临时标记文件写入。替身层为确定性 Judge 模型响应、脚本化 UI `select/input` 响应、无害 `bash/write/edit/read` 标记工具（不执行命令字符串）、脚本 toolCall、`activateSession`/`invalidateRunner` 宿主接线替身、`setFailAppendEntry` 存储边界异常注入、`approvalTimeoutMs` 测试包装（调用真实扩展工厂）。`pi-agent-core` 仍通过已安装 `pi-coding-agent` 内部路径动态解析，未新增依赖。**真实终端交互未运行，模拟 UI 不标为真机通过。**

**未覆盖与阻塞**：未在真实 TUI/RPC/`AgentSessionRuntime` 中人工操作审批卡、slash 菜单与模态期间行为；真实 TUI 模态下 slash 命令是否可达需用户联合验收（直接审批弹窗为主入口，待审批队列/菜单已在真实 runner 命令上下文与并行交错用例中验证，非空假队列）；真实模型/Judge 网络/认证、内置 `bash/powershell/grep` 等工具执行未覆盖；全局始终允许、规则改范围、完整 Always Ask/未命中风险 shell 与跨工具归类留 P1.4/P1.2；状态栏只验证了 `setStatus` 调用内容，未做真实终端渲染验收。无阻断 P1.1-B+C 的阻塞项。

**用户手测路线**：
1. 不配置 Judge，在临时目录让模型写一个新文件：应看到审批卡（动作/目标/变更摘要/原因/范围）；选 `Allow once` 执行一次，换新调用再写同目标应再次询问。
2. 再写同一文件/同内容，选 `Allow for this session` 并确认预览；同范围重试不再询问；改内容或换文件应重新询问。
3. 对某写操作选 `Deny with guidance` 填一句替代做法：无文件、无执行；让模型换新调用重试应直接阻止且模型看到指导；重开会话/重开文件仍阻止并保留指导。
4. 做两次拒绝后运行 `/rules`（或 `/permission` → Session rules）：按行为/来源筛选、查看明细、按规则撤销其中一条；被撤销目标应重新询问，另一条仍阻止。运行 `/permissions` 查看待审批；运行 `/permission session-rules delete` 查看影响提示，先取消确认规则不变，再确认清空并验证下次重新询问。

完成后请回 Astra 会话说“审 P1.1-B+C”。

---

# 归档 · P1.1-A-R1 · 拒绝记录与独立分叉（已审通过）

## 必修项（每项给出可复现的行为证据）

1. **拒绝记录最小化**（`src/permission-judge/extension.ts` 的 `store.add`、分支重放与 list）。命令前两个词和路径前几段都可能含敏感参数，甚至等于完整命令。把匹配材料与展示标签分开；新增 custom 记录不得存原始完整命令、密钥、敏感参数或原始敏感路径，展示也不能回显这些内容。保留当前 `startsWith` 匹配范围，不能换成整条请求相等；若使用摘要，须能按原前缀长度比较，且不把摘要称为加密。旧 add/clear 仍可读取，不重写历史。用合成值覆盖两词命令、含敏感参数的命令及路径，检查新增 custom 数据和通知，不要求 pi 自己的原始工具消息消失。重开后同前缀新 ID 仍拦截，非命中目标按原策略裁决。原先断言明文显示的测试改验可辨认的安全标签及不泄露；保留执行次数、规则可见性和隔离断言。
2. **损坏记录可由用户明确恢复**（`applySessionRuleEntry`、`rulesFor`、`clear`、`session-rules delete`）。损坏后默认阻止并提示，不能自动跳过。用户明确清除时即使此前无有效规则也必须追加有效 clear；重放以最后一次有效清除为界，之后再有损坏仍要阻止。清除失败不得报成功或解除阻止。覆盖损坏前零条/有规则、清除失败、清除成功后重开并重新审批、清除后再次损坏；其他分支不受影响。
3. **独立文件 Fork**（`test/session-branches.test.ts`）。沿冻结版 pi 实际分叉路径，用公开 API 从临时父会话创建不同 ID、不同文件的子会话，不能用同树 `branch()`、手抄记录或伪造数组替代。证明分叉点以前的拒绝继承、以后的不继承，子清除不改父，父新增不改子；分别重开文件，用新调用 ID、审批/Judge 增量及真实标记文件验证。写明与宿主 `/fork` 的关系；公开 API 不足则报告具体阻塞，不改 pi。

## 限量核实（不新增工程阶段）

- **缓存**：在测试层统计固定叶节点重复调用、正常追加消息/工具结果后再调用两组的 `getBranch()` 次数与遍历条目数。写明样本和结果，不用墙钟推断性能，不做缓存重构。
- **保存反馈**：对照 pi 的追加、延迟建文件与失败回滚语义，区分内存、宿主已接受与确认写盘。`existsSync` 不是本次写入证明；证据不足用保守文案。核对内存、未建文件、正常文件、追加失败，不另读写用户 JSONL 或建设存储层。

## 范围与停止点

路径相对 `packages/talos-pack/`。只改 `src/permission-judge/` 会话规则存取、展示与反馈及对应测试、`test/` 必要用例和夹具；文档只追加下方回执。先记录当前工作区，保留未提交及未跟踪成果。禁止改权限策略、Judge、菜单、模式、BYOK、搜索、CLI、依赖、构建、旧仓或 pi 源码。不联网、不安装、不读真实会话或凭据、不启动 CLI/TUI、不调模型、不执行输入命令、不提交推送。只用本轮临时目录并清理。

复用现有无害标记工具、真实加载器、SessionManager 和 runToolCall。先用针对性反例定位，最后仓根跑一次 `npm run test:pack`，不跳过已有行为。完成或受阻即填回执并停止；不重复 P0/P1.0 调研，不自行扩大范围。

## P1.1-A-R1 执行回执（仅在此标题后、归档线前追加）

简报即可：变更文件、三项反例修复前后结果、两项核实数据、命令/退出码/通过数、真实与替身边界、阻塞项。不要贴敏感值。提醒用户回 Astra 说“审 P1.1-A-R1”。

**任务号与基线**：P1.1-A-R1（拒绝记录最小化、损坏记录明确恢复、独立文件 Fork）。仓库 `main`，HEAD `fef30e8`；保留原有未提交/未跟踪成果。Node `v24.15.0`、TypeScript `5.6.3`、pi `1.10.0`。未联网、未安装、未读真实凭据/会话、未启动 CLI/TUI、未调模型、未执行测试输入命令、未提交推送。

**变更文件**：
- `packages/talos-pack/src/permission-judge/extension.ts`：`SessionRules` 改为按前缀长度 + SHA-256 摘要比较（保留 `startsWith` 范围）；新增 add 记录仅存 `{op:"add",tool,prefixLength,prefixDigest}`，不存 raw prefix；list 仅输出 `- <tool> <command|path> prefix #<8hex> (<n> chars)` 安全标签；旧 raw add/clear 仍可读取且不重写；分支重放以最后一次有效 clear 为界，损坏后默认 fail-closed；显式 clear 即使无有效规则也追加有效 clear；保存结果区分 memory/deferred/accepted/failed，使用保守反馈。
- `packages/talos-pack/test/pi-harness.ts`：增加 deferred 文件会话、`createForkedSessionFile`（公开 `SessionManager.open` + `createBranchedSession`）、真实 toolResult 消息辅助。
- 新增/更新测试：`test/session-rule-minimization.test.ts`、`test/session-corrupt-recovery.test.ts`、`test/session-save-feedback.test.ts`、`test/session-cache.test.ts`；`test/session-branches.test.ts` 增加独立文件 Fork 用例并保留 rollback 用例；既有明文标签断言改为安全标签/不泄露断言，执行次数、可见性、隔离断言保留。`src/provider-wizard/extension.test.ts` 等旧测试本轮未再改动；未改 pi、策略、Judge、构建、依赖、锁文件或旧仓。

**三项反例修复前后**：
1. 拒绝记录最小化：修复前 add 记录保存原始 `prefix`（两词命令直接是完整命令，含敏感参数的命令/路径原样保存），list 回显 `bash: <prefix>`。修复后：两词命令、含合成敏感参数的命令、合成敏感路径的新增 custom 记录仅含长度和摘要；测试检查 custom data 与通知均不泄露合成命令/参数/路径；list 为安全标签。重开文件后同前缀新调用 ID 仍拦截且零新增 Judge/审批，非命中目标按原策略重新裁决并执行一次。旧 raw add/clear 读取不新增记录、不改写历史；旧 raw 前缀匹配仍有效且 list 不回显。注：当前 `matchPath` 策略只有 hard deny，路径规则经 `tool_call` 的 add 分支不可达（未改策略）；路径新记录通过导出的 `SessionRuleStore.add` + 真实 `SessionManager.appendCustomEntry` 在存储边界验证，另经真实 harness 的 list 通知验证安全标签。
2. 损坏记录明确恢复：修复前零有效规则+损坏时 `delete` 不追加 clear 却通知成功，且重放遇到首次损坏即停止，无法被后续有效 clear 截断。修复后重放先定位最后一次有效 clear，仅重放其后的记录；之后再有损坏仍 fail-closed；显式 clear 始终追加有效 clear。测试覆盖：损坏前零条、损坏前有有效规则、clear 失败（通知 `Failed to clear session rules: not saved.`、仍阻止、列表仍报无法恢复）、clear 成功并重开重新审批、clear 后再损坏、同一 manager 其他分支不受影响（父分支仍显示规则并阻止）。所有恢复后重开用例均以新管理器验证，新请求重新产生 Judge/审批增量。
3. 独立文件 Fork：修复前 `session-branches.test.ts` 只用同树 `branch()` 模拟分叉。修复后按冻结版 pi `/fork` 路径：打开父会话文件，取选中 user message 的 `parentId` 作为 fork target，调用公开 `createBranchedSession(targetLeafId)`（对应 `AgentSessionRuntime.fork` 的 `position:"before"`；`/clone` 的 `position:"at"` 用选中 entry id）。实测子会话 ID/文件均不同且文件存在；分叉点前的拒绝在子会话继承并零执行/零审批，分叉点后的拒绝不继承（重新审批后执行一次）；子清除不改父（父仍显示两条规则并阻止）；父新增第三条拒绝不改子（子重开对新请求重新审批执行）；父/子分别重开文件后规则状态保持，全部使用新调用 ID、独立标记文件与 Judge/审批计数。

**两项限量核实**：
- 缓存（测试层计数，不使用墙钟）：样本为 1 条 user 消息 + 1 条拒绝 custom 记录，固定叶节点连续 5 次调用：`getBranch()` 1 次、累计遍历 2 条；追加 1 条普通 user 消息后连续 3 次：累计 `getBranch()` 2 次、遍历 5 条（该叶新增 1 次/3 条）；追加 1 条 toolResult 消息后连续 3 次：累计 `getBranch()` 3 次、遍历 9 条（该叶新增 1 次/4 条）。共 11 次调用，未重构缓存。
- 保存反馈（对照 pi `_appendEntry`/`_persist` 源码语义，不读/写用户 JSONL）：内存会话（无 session file）反馈 `memory only; not persisted`；未建文件的持久会话追加后反馈 `accepted by the session but not written to disk yet`，文件仍不存在，追加首条 user 消息后文件生成且重开仍拦截；正常已有文件会话追加成功使用保守文案（不宣称已确认写盘），重开仍拦截；注入 append 失败时反馈 `not saved`、无规则、后续重开仍无规则。`existsSync` 仅用于区分文件是否存在，不作为本次写入证明；正常文件归类为 `accepted` 而非 `persisted/confirmed`。

**命令与退出码**：
- `npm run test:pack`：退出码 `0`；构建 11 modules；四个发布入口导入校验通过；`21 test files (6 source, 15 pipeline)`；`tests 54 / pass 54 / fail 0`。
- 本轮测试临时目录随各 `finally` 与 runner 临时根目录清理；未修改真实用户文件。

**真实与替身边界**：真实层为 pi 加载器/`ExtensionRunner`/`runToolCall`、真实 `SessionManager`（create/open/inMemory/branch/appendCustomEntry/appendCompaction/createBranchedSession）与临时文件、真实权限扩展规则/存储、真实标记文件写入。替身层为确定性 Judge `modelRegistry.complete`、UI confirm/notify、无害 `bash` 标记工具（不执行命令字符串）、测试脚本 toolCall、`activateSession`（同处理器切换的 runner 接线替身）、`invalidateRunner`（真实 `runner.invalidate()`）、`setFailAppendEntry`（存储边界异常注入）。`pi-harness.ts` 仍通过 `realpathSync` + `createRequire(...).resolve("@earendil-works/pi-agent-core/package.json")` 动态导入已安装 `pi-agent-core/dist/index.js`，属于内部路径耦合，未加依赖。

**阻塞项与未覆盖**：未在真实 `AgentSessionRuntime`/TUI/CLI 中运行完整 `/fork` 流程、真实模型/网络/内置工具执行；`/clone` 的 `position:"at"` 未单独用例（同一公开 `createBranchedSession` 路径，`/fork` 的 before 路径已覆盖）；路径 add 经 `tool_call` 在当前策略下不可达，按存储边界验证；`src/provider-wizard/store.test.ts` 直接单独运行仍可能留下临时目录（不在本单允许修改范围）。R1 三项必修与两项限量核实无阻塞。

完成后请回 Astra 会话说“审 P1.1-A-R1”。

---

# 归档 · P1.1-A · 会话拒绝规则的归属与隔离（已审，返工见顶部）

## 目标与边界

用户在一个任务里拒绝的操作，不能污染另一个任务；回来继续原任务也不能靠换进程、重载或压缩忘掉拒绝。本单只解决**哪条会话分支拥有哪些已记住的拒绝**，以及 P1.0 测试卫生。不要把临时内存隔离当成恢复能力。

已知起点：`packages/talos-pack/src/permission-judge/index.ts:5` 在模块加载时创建扩展，`extension.ts:71` 在闭包中创建 `SessionRules`。P1.0 同进程多次加载曾出现前组拒绝污染后组；这不是所有宿主切换路径都已验证的证明。先核实实际注册入口、冻结的 pi 1.10.0 会话读写 API、分支变更和扩展生命周期，再决定最小方案。

- 只可改 `packages/talos-pack/src/permission-judge/` 的会话状态与接线、相关测试，`packages/talos-pack/test/` 的夹具/测试/临时目录清理，`src/provider-wizard/extension.test.ts`（相对 pack，仅清理测试临时目录），以及本单回执。先记录基线，保留 P1.0 未提交和未跟踪文件、其他人的修改。不要重置工作区。
- 不改审批选项、命令匹配粒度、Judge、BYOK 产品逻辑、模式、快捷键、菜单、全局策略、搜索、CLI、发布构建、依赖、锁文件或旧仓。保留现有 list/delete 的对外语义，逐条管理、ID、指导与显式取消区分留给 B/C。不要引入数据库、第二套数据根或迁移旧数据。
- 仅本地离线。禁止联网、安装、读取真实凭据或用户会话、启动 CLI/TUI、真实推理/搜索、执行测试输入的命令、提交或推送。只用自己创建的临时目录和无害标记工具。若公开 API 不足，记录准确缺口及最小建议，不能改宿主或伪造通过。

## 实施约束

1. 先在**同一进程**用 P1.0 夹具复现：A 拒绝，独立 B 同请求应可审批放行。保留失败输出摘要。新请求用不同 `toolCallId` 和新对象，不能按请求 ID 去重。保留 P1.0 独立对照，不通过清模块缓存、每会话新进程或测试手动重置规则实现隔离。
2. 规则真相归当前会话的有效分支。优先核实 pi 原生自定义记录（如 `appendEntry`）与 `getBranch()`，拒绝与清除均须可重建；状态变更只来自真实权限处理和现有用户命令。避免每次调用全量扫描长历史；缓存不得跨会话或分支串用。不可将原始完整命令、密钥或对话额外写入日志/记录，存最小必要匹配数据。无持久化的内存会话也必须隔离。
3. 切换时不能把 A 的迟到审批写入 B 或执行过期请求。已知保存失败时仍阻止本次操作，告知未保存；恢复失败不能默认为已授权。区分宿主仅接受记录与真正写盘；没有保证就明确报告。不能将普通对话或模型摘要当作规则。

## 离线验收矩阵

继续用真实 pi 加载器、事件分发和 `runToolCall`，只替代模型、交互与无害工具。会话/分支用真实 pi 管理器及临时文件，不能用伪造历史数组证明恢复。必要的宿主接线替身逐项披露。每项观察实际执行次数、标记内容/缺失、审批及 Judge 增量、反馈和可见规则；隔离各步标记，避免上次文件造成假阳性。

| 场景 | 通过条件 |
|---|---|
| 同进程 A → B → A，同 cwd、同动作 | A 首拒零执行；B 重新审批允许、执行一次；回 A 新 ID 重试仍零执行、零新增审批和 Judge。既验证独立加载，也验证同一已注册处理器切换活动会话 |
| 同一会话重载、关闭后从临时会话文件重开、压缩 | 每种操作后有效拒绝仍阻止重试；重开用新管理器且排除旧闭包影响。压缩不调用模型 |
| 历史回退与分叉 | 拒绝前节点看不到未来拒绝，拒绝后节点仍有效；从拒绝后分叉继承该拒绝，子分支清除不改变父分支，父分支新决定不反向污染子分支 |
| 现有 list/delete | 只展示、清除当前分支规则；清除后重开不复活；下次同请求重新裁决，不直接授权 |
| 等待期间切换、记录失败 | 旧答复不执行、不污染新会话；写入失败无副作用且不假报已保存。故障可在存储边界注入 |

修正 P1.0 重试复用相同对象和 ID 的问题；确保 `test/run-tests.mjs` 准备中途抛错也清理，核对旧测试和夹具创建的临时目录在成功与失败路径都释放。只清理本轮自己创建的目录。`pi-agent-core` 内部路径耦合在回执注明，不为此加依赖。

## 验证与停止点

先做对应失败对照，改完从仓根运行 `npm run test:pack`，保留原 30 项及其有效断言，报告新增结果与退出码。用受控异常证明临时目录清理，不改真实用户文件。若真实生命周期不可覆盖，列为阻塞而非通过。只填下方回执，然后停下；禁止进入 P1.1-B。用户和 Astra 验收。

## P1.1-A 执行回执（仅在此标题之后、归档线之前追加）

填写：基线及变更路径、复现前后、状态真相和失效点、每行矩阵实测及真实/替身边界、命令与退出码、临时目录清理证据、未覆盖项和阻塞。不要粘贴会话正文或密钥。提醒用户回 Astra 说“审 P1.1-A”。

**任务号与基线**：P1.1-A（会话拒绝规则的归属与隔离）。仓库 `main`，HEAD `fef30e8`；保留原有 `docs/data-dir.md`、`docs/permission-judge.md`、`docs/plan.md`、`docs/upstream.md`、`package.json`、`packages/talos-pack/package.json` 及 P1.0 未提交/未跟踪文件，未重置工作区。Node `v24.15.0`、TypeScript `5.6.3`、pi `1.10.0`。未联网、未安装、未读取真实凭据/用户会话、未启动 CLI/TUI、未调用真实模型/搜索、未执行测试输入中的 shell 字符串、未提交或推送。

**变更路径**：
- `packages/talos-pack/src/permission-judge/extension.ts`：移除闭包内 `SessionRules` 单例；拒绝与清除改为当前会话有效分支的 pi 原生 `custom` 记录（`customType: talos.permission.session-rules`，数据仅 `{op:"add",tool,prefix}` 或 `{op:"clear"}`）；按 `SessionManager` + `sessionId` + `leafId` 缓存；拒绝/清除写入失败与内存会话状态明确反馈；等待期间会话/分支变化时阻止旧请求；损坏规则记录 fail-closed。
- `packages/talos-pack/test/pi-harness.ts`：`appendEntry` 接到真实 `SessionManager.appendCustomEntry`，增加真实文件会话/临时工作区/重开/等待辅助、审批队列与通知捕获、`activateSession`（同处理器切换活动会话的宿主接线替身）、`invalidateRunner`（真实 `ExtensionRunner.invalidate()`）和存储边界故障注入。
- 新增 `packages/talos-pack/test/session-isolation.test.ts`、`session-lifecycle.test.ts`、`session-branches.test.ts`、`session-rules-command.test.ts`、`session-late-switch.test.ts`、`session-storage-failure.test.ts`。
- `packages/talos-pack/test/deny-retry-pipeline.test.ts`：重试改为新对象、新 `toolCallId`（不再复用同一请求对象/ID）；原断言保留。
- `packages/talos-pack/test/run-tests.mjs`：准备阶段创建临时目录后纳入 `finally` 清理（含准备中途抛错）；测试子进程 `TEMP`/`TMP`/`TMPDIR` 指向本轮 runner 自有目录，成功/失败后整体删除；增加受控异常开关 `TALOS_PACK_TEST_FAIL_PREPARE=1` 仅用于清理证明。
- `packages/talos-pack/src/provider-wizard/extension.test.ts`：仅增加 `try/finally` 清理自身 `talos-wizard-*` 临时目录（范围内唯一允许改的旧测试）。
- `docs/handoff.md`：仅本回执。未改 `permission-judge/index.ts`、审批选项、命令匹配粒度、Judge、BYOK、模式、快捷键、菜单、全局策略、搜索、CLI、发布构建、依赖、锁文件或旧仓。

**复现前后**：
- 修复前，用 P1.0 夹具在同一进程独立加载 A、B，同一请求（新 `toolCallId`/新对象）：
  - A（确认拒绝）：`isError=true`, `exec=0`, `judge=1`, `approvals=1`, `Blocked: user denied. Do not retry this command.`
  - B（确认允许）：`isError=true`, `exec=0`, `judge=0`, `approvals=0`, `Blocked: user denied this command in this session. Do not retry.` — B 被 A 的闭包规则污染，预期应允许执行一次。
- 修复后：`session-isolation.test.ts` 的独立加载与同处理器切换均通过；B 执行 1 次且标记内容为 `npm publish`，审批/Judge 各 1 次；A 新 ID 重试仍零执行、零新增审批/Judge。

**状态真相与失效点**：
- 规则真相：当前 `ctx.sessionManager` 的有效分支 `getBranch()` 原始路径；只读取 `type==="custom"` 且 `customType==="talos.permission.session-rules"` 的条目；按顺序重放 add/clear。普通消息、assistant 计划、toolResult、compaction/branch summary 均不参与规则重建。
- 持久化：通过 `pi.appendEntry` 调用真实 `SessionManager.appendCustomEntry`；写入后核对 leaf 前进且新 leaf 为对应 custom entry；`getSessionFile()` 文件存在才报告已写盘，内存会话报告 memory-only，`appendEntry` 抛错或未接受则报告 not saved 并仍阻止当前操作。清除命令同样追加 `clear` 记录；清除失败不改变现有规则。
- 缓存失效：`WeakMap<SessionManager, {sessionId, leafId, rules, restoreError}>`；`sessionId` 或 `leafId` 变化即重建，因此追加、清除、分支切换、压缩、重开不会串用；同一分支重复调用不再全量扫描。损坏的规则 custom entry 使 `restoreFailed` 为真，工具调用一律阻止、不调用 Judge、不执行。
- 等待期间失效：调用 Judge/UI 前记录 `manager/sessionId/leafId`；await 后校验仍为同一活动会话与同一 leaf 且未 abort，否则返回 `Blocked: session or branch changed while awaiting approval; request was not executed.`，不写规则、不执行；旧 runner 被 invalidate 后的 stale ctx 也按失败阻止。
- 原泄漏根因：`index.ts` 默认导出在模块级创建的扩展闭包持有共享 `SessionRules`；同进程重复加载/切换共享该闭包。现模块级工厂仍存在但不再持有会话规则状态，规则全部由当前 `ctx.sessionManager` 分支记录派生。

**矩阵实测**（实际执行次数/标记/审批/Judge/反馈/可见规则）：
| 场景 | 实测结果 |
|---|---|
| 同进程 A→B→A（独立加载，同 cwd） | A 首拒：exec 0、无标记、Judge 1、审批 1；B：exec 1、标记 `npm publish`、Judge 1、审批 1；回 A 新 ID 重试：exec 0、无标记、Judge/审批仍 1/1、反馈含 `user denied this command`；A list 显示 `bash: npm publish`，B list 为 `No session rules.`。 |
| 同进程 A→B→A（同一已注册处理器切换活动会话） | A 首拒 exec 0/Judge 1/审批 1；切 B：exec 1、标记 `npm publish`、Judge 2/审批 2、B list 无规则；切回 A（先删标记）：exec 仍 1、无标记、Judge/审批仍 2/2、A list 显示规则。 |
| 内存会话隔离 | A 拒绝：exec 0、无标记、Judge 1/审批 1，反馈含 `memory only` 与 `not persisted`；B 允许：exec 1、标记正确、Judge 1/审批 1；A 新 ID 重试：exec 0、无标记、Judge/审批仍 1/1。 |
| 同一会话重载 | 新扩展加载、同一 `SessionManager` 重试：exec 0、无标记、Judge/审批 0/0、反馈含 `user denied this command`、list 显示规则。 |
| 关闭后从临时会话文件重开 | 新 `SessionManager.open` + 新扩展加载重试：exec 0、无标记、Judge/审批 0/0、list 显示规则。 |
| 压缩（不调用模型） | 拒绝后追加 user 消息并 `appendCompaction`；raw `getBranch` 仍含 custom 规则，`buildContextEntries` 不含该 custom 条目；重试 exec 0、无标记、Judge/审批仍 1/1。 |
| 历史回退与分叉 | 拒绝前节点：允许 exec 1、标记正确（Judge/审批 2/2）；回拒绝后节点：阻止 exec 仍 1、无标记、Judge/审批仍 2/2；子分支继承阻止（exec 1、无新增）；子分支 clear 后 list 无规则，同请求重新审批允许 exec 2、Judge/审批 3/3；父分支仍阻止（exec 2、无新增）；父分支新拒绝后，子分支同请求重新审批允许 exec 3、Judge/审批 5/5，父分支原规则仍阻止（exec 3、Judge/审批 5/5）。 |
| 现有 list/delete | 拒绝后 list 显示 `bash: npm publish`；delete 通知 `Session rules cleared.`；list 为 `No session rules.`；重开文件 list 仍为空；同请求新 ID 重新 Judge 1/审批 1、exec 1、标记正确，未直接授权。 |
| 等待期间切换（迟到允许） | 旧审批释放后：阻止、exec 0、无标记、反馈含 `session or branch changed`；A/B list 均无规则；B 新请求 exec 1、标记正确、Judge/审批 2/2。 |
| 等待期间切换（迟到拒绝） | 旧拒绝释放后：阻止、exec 0、无标记；A/B list 均无规则；B 新请求 exec 1、标记正确、Judge/审批 2/2。 |
| 等待期间旧 runner invalidate | 旧 runner 失效后释放允许：阻止、exec 0、无标记、反馈含 `session or branch changed`；旧会话无 custom 记录；新会话 list 无规则，新请求 exec 1、Judge/审批 1/1。 |
| 写入失败（拒绝/清除） | 注入 append 失败后拒绝：阻止、exec 0、无标记、Judge 1/审批 1、反馈含 `not saved`、list 无规则；恢复存储后同请求允许：exec 1、标记正确、Judge/审批 2/2；后续保存拒绝后注入清除失败：通知 `Failed to clear session rules: not saved.`、list 仍显示 `bash: curl https://x/y`、重试仍阻止且 exec 仍 1、Judge/审批仍 3/3。 |
| 恢复失败（损坏记录） | 预置缺字段规则 entry，Judge 配置为 allow：阻止、exec 0、无标记、Judge/审批 0/0、反馈含 `could not be restored`；list 通知 `Session rules could not be restored.`。 |

**真实/替身边界**：
- 真实层：`scripts/build-pack.mjs` 干净构建；pi 真实 `discoverAndLoadExtensions` 加载 `dist/permission-judge/index.js`；真实 `ExtensionRunner.emitToolCall`/`createCommandContext`/`getCommand`；真实 `@earendil-works/pi-agent-core` 的 `runToolCall`；真实 `SessionManager.create/open/inMemory/branch/appendCustomEntry/appendCompaction/getBranch/buildContextEntries` 与临时 JSONL 文件；真实权限扩展规则与 `SessionRules` 匹配；真实临时文件标记写入。
- 替身层：确定性 `modelRegistry.complete` Judge JSON；UI `confirm`/`notify` 响应与记录；名为 `bash` 的无害自定义工具（只写标记，绝不执行命令字符串）；测试脚本提供 `toolCall`（模型输出替身）；`activateSession` 在同一 runner 上切换 `sessionManager`/appendEntry 目标（同处理器切换的宿主接线替身，真实 pi 切换会新建 runner/扩展实例；独立加载用例覆盖该路径）；`invalidateRunner` 调用真实 `runner.invalidate()`；`setFailAppendEntry` 在 `appendEntry` 存储边界注入异常。
- 耦合说明：`pi-harness.ts` 通过 `realpathSync(fileURLToPath(import.meta.resolve("@earendil-works/pi-coding-agent")))` + `createRequire(...).resolve("@earendil-works/pi-agent-core/package.json")` 动态导入已安装 `pi-agent-core/dist/index.js`；这是对 pi 内部依赖布局的路径耦合，未新增依赖或修改锁文件。

**命令与退出码**：
- `npm run test:pack`：退出码 `0`；构建 11 modules；四个发布入口导入校验通过；`17 test files (6 source, 11 pipeline)`；`tests 43 / pass 43 / fail 0`（保留原 P1.0 30 项及断言，新增 13 项）。
- `TALOS_PACK_TEST_FAIL_PREPARE=1 node packages/talos-pack/test/run-tests.mjs`：退出码 `1`，触发受控 `controlled prepare failure`；用于证明准备中途抛错清理路径。

**临时目录清理证据**：
- 成功路径：`npm run test:pack` 前后真实 OS TEMP 下 `talos-models-*`/`talos-wizard-*`/`talos-perm-*` 数量均 `31`（基线已有前轮遗留 31 个，本轮未新增、未删除前轮目录）；`packages/talos-pack/.offline-tests-*` 不存在。
- 失败路径：受控异常运行前后真实 OS TEMP 同样 `31 -> 31`，`packages/talos-pack/.offline-tests-*` 不存在；runner 内 `os-tmp` 随临时根目录在 `finally` 删除。
- 本轮夹具的 `talos-perm-*` 均由测试 `finally` 删除；旧 `store.test.ts` 未改（超出允许范围），其临时目录在统一 runner 的 `TEMP/TMP/TMPDIR` 重定向下被整体清理；直接单独运行该旧测试仍可能遗留目录。

**未覆盖项与阻塞**：
- 未运行完整 `AgentSessionRuntime` 真实模型流式循环、真实 TUI/RPC 审批、真实 BYOK 认证/网络、真实内置 `bash/powershell/grep/find/ls` 与 MCP/自定义工具执行；这些由 P1.0 边界与替身层披露，不声称已验收。
- 同处理器切换使用 runner sessionManager 切换替身；真实 pi 会话切换的新 runner/扩展加载路径由独立加载与 `runner.invalidate()` 用例覆盖，但未在真实 AgentSessionRuntime 中联调；如验收要求该联调，列为后续阻塞而非通过。
- 直接单独运行 `src/provider-wizard/store.test.ts` 仍会留下 `talos-models-*`（不在本单允许修改范围）；统一入口下已清理。真实 TEMP 中前轮遗留 31 个目录未动，遵循“只清理本轮自己创建的目录”。

完成后请回 Astra 会话说“审 P1.1-A”。

---

# 归档 · P1.0 · 离线验证权限执行边界（已审，不再执行）

## 目标与模式约束

冻结 pi 1.10.0。先建立可信的测试方法，证明工具究竟有没有执行，**不实现或修改任何权限策略**。参见 [权限契约](permission-judge.md)。

- 原生 pi 在没有审批拦截时默认直接执行（行为相当于 YOLO，不代表有名为 YOLO 的开关）。用这条路径作阳性对照，防止“工具根本没跑”造成假通过。
- Talos I 的交互契约是 **Always Ask / Auto / YOLO，Alt+M 循环切换**。这是权限功能，不是主题美化。P1.0 不绑定快捷键，不实现三模式，不把原生对照当作 Talos YOLO 已通过，也不从 pi 推导 Talos 的默认模式。权限扩展缺失不能算用户主动选择 YOLO。

## 允许范围

先只读核对工作区与基线，保留他人改动。只可改 pack 的测试文件、必要的测试专用辅助文件，以及根或 pack 的 `package.json` 的测试脚本；只在下方回执区追加结论。可运行已有本地构建和离线测试。优先用现有 TypeScript 编译器和 Node 测试器，清理自己创建的临时目录。禁止改产品源码、发布构建脚本、依赖版本、锁文件、其他文档或旧仓；禁止安装、联网、读取真实凭据/会话、拉起 CLI/TUI、调用真实模型或搜索、提交、推送。需要越界就报告阻塞，不能顺手修。

## 交付与通过条件

1. **统一离线测试入口。** 解决两份 `extension.test.ts` 直接跑源码找不到相邻 `.js` 的问题。保留生产 ESM 导入，禁止正则重写、手改 dist、跳过测试、删除或放宽原断言。允许先干净构建再测产物，或单独编译测试到隔离目录。给出 Windows 可重复的一条命令，不依赖 Bash glob 或上次构建残留。覆盖现有六份测试及新增用例；核对三个发布入口可导入，导入成功不等于权限有效。
2. **真实执行管线。** 离线使用已安装 pi 的真实工具执行路径和 Talos 的真实权限扩展。可注入确定性的模型输出、Judge 和审批响应；不可模拟被验证的 hook 调度、阻断逻辑或工具执行器。用临时目录中只写标记文件的无害工具，记录执行次数和结果。不得执行测试输入里的 shell 字符串。明确列出真实层、替身层以及没有覆盖的宿主层。
3. **同一请求做正反对照。** 使用现有规则能触发审批的输入。无审批 hook 的原生对照、明确允许两组都应执行一次且标记内容正确；明确拒绝应零执行、无文件，工具错误结果含拒绝原因；同一实例同一请求重试不再次审批、仍无副作用。另测硬禁令不可被 Judge 放行。各组隔离，只有重试复用拒绝状态。若真实路径暴露产品缺陷，保留失败证据，不篡改期望。用户自然语言约束、跨写法等价及三模式切换属后续，不得以假 Judge 对照替代其验收。
4. **停止点。** 只运行本单相关检查，报告实际命令及退出状态。不得自行进入 P1.1。用户与 Astra 共同验收。

## P1.0 执行回执（仅在此标题下、分隔线前追加）

请写：基线、变更路径、复现命令与结果、各对照组实际执行次数/文件状态/审批次数/错误反馈、真实管线入口与替身边界、阻塞项。完成后提醒用户回 Astra 会话说“审 P1.0”。

**任务号与基线**：P1.0（离线验证权限执行边界）。仓库 `main`，HEAD `fef30e8`；保留原有 `docs/data-dir.md`、`docs/permission-judge.md`、`docs/plan.md`、`docs/upstream.md` 修改和未跟踪的 `docs/handoff.md`。Node `v24.15.0`、TypeScript `5.6.3`、pi `1.10.0`。仅改下列测试/测试脚本，未改产品源码、发布构建脚本、依赖版本、锁文件或旧仓。

**变更路径**：
- 新增 `packages/talos-pack/test/run-tests.mjs`：统一离线入口；先调用现有 `scripts/build-pack.mjs` 干净构建 `dist`，校验 `dist/{permission-judge,provider-wizard,web-search}/index.js` 及 `dist/index.js` 可导入；再把 `src` 的 `.ts` 复制到隔离临时目录，用现有 TypeScript 编译器为源码生成相邻 `.js`（不重写 import specifier、不手改 `dist`），最后用 Node 测试器运行现有六份测试及新增管线测试，并在 `finally` 清理临时目录。
- 新增 `packages/talos-pack/test/pi-harness.ts`：真实 pi 管线夹具。
- 新增 `packages/talos-pack/test/{native,allow,judge-allow,deny-retry,hard-deny}-pipeline.test.ts`：五个独立测试文件（Node 测试器按文件进程隔离；只有 `deny-retry` 在同一实例内重试）。
- 修改 `package.json` 增加 `test:pack`；修改 `packages/talos-pack/package.json` 增加 `test`。未改既有六份测试的断言或源码。

**复现命令与结果**：
- `node packages/talos-pack/test/run-tests.mjs`：退出码 `0`。干净构建 `11 modules`；四个入口导入校验全部通过；运行 `11 test files (6 source, 5 pipeline)`；`tests 30 / pass 30 / fail 0`。
- `npm run test:pack`：退出码 `0`，同一入口同一结果（仅 npm 对仓库 `.npmrc` 的既有 `node-linker` 警告，不影响测试）。
- 临时目录：入口 `.offline-tests-*` 与夹具 `talos-perm-*` 均已清理；未发现残留。

**各对照组实际结果**（同一请求 `toolName:"bash"`, `command:"npm publish"`；`bash` 是测试专用无害工具，只写标记文件，不执行命令字符串）：

| 组 | 执行次数 | 标记文件 | 审批次数 | Judge 调用 | 结果/错误反馈 |
|---|---:|---|---:|---:|---|
| 原生 pi 无审批 hook 对照 | 1 | 存在，内容 `npm publish` | 0（无 hook） | 0 | `isError=false` |
| 明确允许（用户确认） | 1 | 存在，内容 `npm publish` | 1（标题 `Allow this command?`，消息 `need approval`） | 1 | `isError=false` |
| Judge 直接允许（附加组） | 1 | 存在，内容 `npm publish` | 0 | 1 | `isError=false` |
| 明确拒绝后同一实例重试 | 0（首次/重试均 0） | 不存在 | 1（重试后仍为 1） | 1（重试后仍为 1） | 首次 `isError=true`，`Blocked: user denied. Do not retry this command.`；重试 `isError=true`，`Blocked: user denied this command in this session. Do not retry.` |
| 硬禁令 + Judge 配置为 allow | 0 | 不存在 | 0 | 0（硬规则先于 Judge） | `isError=true`，`Blocked: Windows CLI delete is unrecoverable.` |

**真实管线入口与替身边界**：
- 真实层：现有 `scripts/build-pack.mjs` 干净构建；pi 真实 `discoverAndLoadExtensions` 加载 `dist/permission-judge/index.js`；真实 `ExtensionRunner.emitToolCall` 负责 hook 顺序与 `block` 返回；真实 `@earendil-works/pi-agent-core` 的 `runToolCall` 负责参数校验、`beforeToolCall`、工具 `execute`、`finalize`；真实 Talos 权限扩展规则/拒绝状态；`SessionManager.inMemory`；真实临时文件系统写入。
- 替身层：`toolCall` 输入由测试脚本提供（模型输出替身）；`modelRegistry.complete` 返回确定性 Judge JSON（`allow`/`ask`）并记录调用；UI `confirm` 返回确定性 `true`/`false` 并记录；名为 `bash` 的无害自定义工具只写标记文件；无真实模型、网络、凭据、TUI、CLI 或 shell 执行。
- 未覆盖宿主层：完整 `AgentSession` 模型流式循环、真实内置 `bash/powershell/grep/find/ls` 与 MCP/自定义工具执行、真实 TUI/RPC 审批交互、真实模型认证与网络、跨进程/跨重载的会话规则隔离。

**发现的缺陷与阻塞项**：把上述组放在同一测试文件、同进程内依次加载扩展时，组合测试退出码 `1`：`same instance retry...` 在首次拒绝前即被上一组留下的规则命中，`judgeCalls` 期望 `1` 实际 `0`，错误为 `Blocked: user denied this command in this session. Do not retry.`。原因是 `dist/permission-judge/index.js` 的默认导出在模块级调用 `createPermissionJudgeExtension()`，同进程重复加载共享其 `SessionRules` 闭包；本单禁止改产品源码，故未修复，仅把独立对照组拆成独立测试文件以按 Node 测试器进程隔离，保留 `deny-retry` 为唯一同实例复用组。该缺陷（跨扩展重载/会话切换的规则串用）应作为 P1.1 产品修复项，不应把本单的进程隔离当作已修复。另：真实 `bash` 等工具执行器、真实模型/UI 未验证；现有 `provider-wizard/store` 测试自身创建的 OS 临时目录未改动清理逻辑。

完成后请回 Astra 会话说“审 P1.0”。

---

# 归档 · P0 · 权限可行性（已审，不再执行）

## 给执行者的 prompt

你在 Talos II 仓库，和负责设计与验收的 Astra 共享同一工作目录，但没有它的聊天记录。用中文回答。先读 [权限契约](permission-judge.md)；需要产品背景时读 [计划](plan.md)。目标是让用户设定的任务边界真正约束不听指令的模型，不是增加危险关键词或复刻界面。pi 冻结在 1.10.0。本次只做静态分析，给出 P1 最小实施建议。

**允许**：只读检查本仓源码、测试、安装的 pi 类型与实现。旧仓 `C:/DEV/develop/Talos-CLI` 可只读参考相关权限逻辑，找不到就标明。只允许在本文件末尾「执行回执」下追加回答，不改正文。不要读取个人凭据或真实会话。

**禁止**：改代码、测试、依赖、其他文档或配置；构建、启动 TUI、跑测试、联网、调用业务模型或搜索服务、安装、清理、提交、推送、派发其他任务。没有证据就写未确认，不用动手补齐。

### 需要回答的问题

1. 从 `packages/talos-pack/src/permission-judge/extension.ts` 追到已安装的 `packages/talos-cli/node_modules/@earendil-works/pi-coding-agent`。`tool_call` 在哪些工具执行前生效？阻止后执行模型能看到什么？加载失败、并发调用和未覆盖的执行路径会怎样？
2. 如何从当前分支取得真实用户约束，区分用户、工具输出和模型计划？考虑上下文压缩、用户变更授权和脱敏。说明哪些情况仅凭扩展无法保证。
3. 对照真实类型与实现，核实 `modelRegistry.complete`、模型选择、认证和超时取消。不要用测试替身当 API 证据。给出不重复配置端点、不会递归审批的实际调用路径。
4. 旧 Talos 哪些行为值得保留？如何区分同义重试和不同目标，如何隔离会话、逐条撤销并展示审批原因？指出能否用现有 pi UI 完成。
5. 两份扩展测试的 `.js` 解析问题如何处理，同时保持发布产物可加载？提出最小 P1 切片与离线验证方法，至少包含一次正反授权对照、一次拒绝后等价重试和一次不应误拦的反例。验证实际副作用，不只检查返回值。

### 交回方式

只在下方追加一份短回执：任务号和基线、结论（扩展足够／需局部补丁／证据不足）、上述五项的 `路径:行号` 证据与限制、建议修改范围、验证方法、未决事项。事实与推断分开。不能写文件时在会话返回同样内容。完成后停下，提醒用户回 Astra 会话说“审 P0”。

## 协作与验收约定

- 两个独立 omp 会话使用同一目录，各自保持模型不变。通过磁盘交接，不依赖会话缓存共享、后台监听或自动通知。一次只有一方写入。
- Astra 负责确定边界、派单、复核证据和提出通过或退回建议。用户负责产品取舍、实际体验与最终批准。DeepSeek 不自签通过。P0 只验分析依据，不要求运行。
- 后续实现单由 Astra 在用户批准后替换本单，写明允许文件、禁区、验证命令和停止条件。执行者交回变更清单、命令结果、未验证项；Astra 独立检查差异和关键行为，用户试用。未授权不启动、不调用付费服务、不提交或发布。

## 执行回执

**任务号与基线**：P0（权限可行性，只读静态分析）。仓库 `main`，HEAD `fef30e8`；工作区原有 `docs/data-dir.md`、`docs/permission-judge.md`、`docs/plan.md`、`docs/upstream.md` 修改和未跟踪的 `docs/handoff.md`，本回执只追加在 `docs/handoff.md:31` 之后。安装的 `@earendil-works/pi-coding-agent`、`pi-agent-core`、`pi-ai` 均为 `1.10.0`（各自 `package.json:3`）。未改代码/测试/依赖/其他文档，未构建、未跑测试、未启动 TUI、未联网、未调用模型；以下除标注“推断”外均为源码/类型/文档证据。

**结论：需局部补丁。** pi 1.10.0 的 `tool_call` 能在工具 `execute()` 前拦截所有到达工具管线的调用；但当前扩展只覆盖 4 个工具，未读取真实用户约束，Judge 上下文恒为空，规则按粗糙前缀匹配且跨会话泄漏，无 UI/取消也会误记拒绝，现状不能通过权限契约。P1 先修 `talos-pack` 扩展与 pack 测试/构建入口，暂不需要 fork pi；扩展无法覆盖的路径必须在产品中明示，不能宣称受保护。

### 1. `tool_call` 覆盖、阻止反馈、失败/并发/未覆盖路径

- **生效时点**：`tool_call` 在参数准备/校验之后、工具 `execute()` 之前触发，可返回 `{block:true,reason}`；`event.input` 可被前序扩展原地修改，且修改后不再校验（`packages/talos-cli/node_modules/@earendil-works/pi-coding-agent/dist/core/extensions/types.d.ts:1021-1027`，`dist/core/extensions/types.d.ts:1132-1141`；`docs/extensions.md:973-988`）。工具执行循环在 `prepareToolCall()` 中等待 `beforeToolCall`，`block` 时直接返回错误结果，不进入 `execute()`（`node_modules/.pnpm/node_modules/@earendil-works/pi-agent-core/dist/agent-loop.js:478-538`）。未知工具或参数校验失败在 hook 之前就以错误结束，不会执行（`docs/extensions.md:369`）；已 abort 的调用也先返回 aborted（`agent-loop.js:479-487`）。`tool_execution_start` 早于 `tool_call` 发出，只是事件，不是副作用（`docs/extensions.md:363-367`）。
- **覆盖的工具**：pi 注册的内置工具为 `read/bash/powershell/edit/write/grep/find/ls`（`.../dist/core/tools/index.js:19-28`），默认激活仅 `read/bash/edit/write`（`.../dist/core/agent-session.js:3150-3153`）；`tool_call` 类型还包含自定义工具（`types.d.ts:985-1020`）。扩展实际只分支处理 `bash` 和 `read/write/edit`（`packages/talos-pack/src/permission-judge/extension.ts:131-170`）：`powershell`、`grep`、`find`、`ls`、MCP/自定义/codemode 工具均直接放行；其中 `grep` 可读取文件内容，`powershell` 可执行任意命令（`.../dist/core/tools/grep.d.ts:8-14`、`.../dist/core/tools/powershell.js:16-25,37-51`）。`tool_call` 也覆盖 `ctx.executeTool()` 的嵌套调用并带 `parentToolCallId`（`agent-session.js:459-487`、`docs/extensions.md:2825`），但扩展仍只检查上述 4 个名字。
- **阻止后模型看到什么**：`block:true` 被转成 `role:"toolResult"`、`isError:true` 的错误结果，文本就是 `reason`（`agent-loop.js:513-522,640-669`）；该结果进入下一轮模型上下文，且被阻止调用不触发 `tool_result`（`docs/extensions.md:369`）。当前扩展未设置 `terminate`，模型会继续下一轮；理由仅“Blocked: user denied...”或规则理由，未说明生效边界/可替代授权做法（`extension.ts:137-148,156-167`）。
- **加载失败与 handler 异常**：扩展加载错误会进入启动诊断，且 `hasRuntimeErrors` 时进程 `exit(1)`（`.../dist/main.js:725-728,801,837-841`），不是静默裸跑；但若扩展被禁用/未传入 `-e` 则无保护。`tool_call` handler 抛错会从 `emitToolCall` 透传到 `_beforeToolCall`，最终被 `prepareToolCall` 捕获为错误结果并阻止执行（`.../dist/core/extensions/runner.js:972-987`、`agent-session.js:398-417`、`agent-loop.js:532-537`、`docs/extensions.md:3294`）。
- **并发**：同一 assistant 消息的并行调用先按源码顺序串行 preflight（逐个 await `tool_call`），随后允许的调用并发执行（`agent-loop.js:414-450`、`docs/extensions.md:979`）；因此同一批内先被拒绝并写入规则的相同调用，后续 preflight 可看到规则，但等价改写（不同路径/命令写法）看不到。`SessionRules` 是无锁数组（`extension.ts:48-62`），跨嵌套/并行路径或跨会话没有去重/原子性，不能保证并发重试不重复弹窗。
- **未覆盖的执行路径**：用户 `!` 命令走 `user_bash` 事件而非 `tool_call`（`.../dist/modes/interactive/interactive-mode.js:6146-6206`、`types.d.ts:940-949`），扩展未监听；这是用户直接操作而非模型工具，但若要求统一边界需单独处理。`bash` 只检查顶层命令字符串，无法检查脚本文件内容、子进程或 shell 展开后的实际副作用；扩展也不是 OS 沙箱（`docs/extensions.md:7`、`docs/permission-judge.md:22`）。另一个扩展的 `tool_call` handler 若在本扩展之后运行并修改 `event.input`，修改不会被本扩展重新审查（`types.d.ts:1021-1026`、`runner.js:975-985`）。
- **会话规则泄漏（关键）**：`SessionRules` 是 `createPermissionJudgeExtension()` 闭包中的单例（`extension.ts:71,174`），而 `permission-judge/index.ts:4` 在模块求值时只调用一次工厂并默认导出该函数。pi 的扩展模块缓存会按路径缓存这个工厂函数（`.../dist/core/extensions/loader.js:503-536,571-580,597-626`）；新会话/恢复/分支替换会新建 `DefaultResourceLoader` 并重新加载扩展（`.../dist/main.js:663-719`、`.../dist/core/agent-session-runtime.js:147-164`），但新 loader 的 `reload()` 在 `loaded=false` 时不会清空全局扩展缓存（`.../dist/core/resource-loader.js:378-382`），于是同一 cwd 下会话切换会复用同一闭包，规则串会话。`/reload` 才会清缓存（`resource-loader.js:380-382`）。这是静态推断，依据上述调用链，未实跑验证。

### 2. 从当前分支取得真实用户约束；压缩、变更授权与脱敏

- **可取的真实来源**：`ctx.sessionManager.getBranch()` 返回当前 leaf 到 root 的原始路径，包含所有 entry 类型（`.../dist/core/session-manager.d.ts:178,327`、`session-manager.js:1103-1112`）。应只取 `entry.type === "message" && entry.message.role === "user"` 的条目，按分支顺序取文本/时间戳；这是最接近“用户当前分支指令”的持久化来源。`getSessionId()` 可用于规则隔离（`session-manager.d.ts:262`）。
- **不能直接用投影/LLM 消息**：`buildContextEntries()`/`buildSessionProjection()` 会用最近一次 `compaction` 替代更早条目（`session-manager.js:201-230,259-282`）；`convertToLlm()` 又把 `custom`、`bashExecution`、`branchSummary`、`compactionSummary` 都转成 `role:"user"`（`.../dist/core/messages.js:83-118`）。因此从投影或 LLM 消息里取“用户消息”会把模型计划/摘要/工具输出/扩展注入误当用户授权。`compaction` 与 `branch_summary` 是 LLM 生成的摘要（`session-manager.d.ts:46-70`、`docs/compaction.md:45-49,74-81`），不能作为授权依据；压缩前的原始 user 条目仍在 raw branch 中，应直接读 raw branch，不读 summary。`context_edit` 可对模型上下文省略/替换旧条目，但不改 raw entry（`session-manager.d.ts:116-126`、`docs/session-format.md:139-147`），因此 raw branch 更适合做约束来源。
- **来源不可完全区分**：`input` 事件带 `source: "interactive"|"rpc"|"extension"`（`types.d.ts:950-963`），但事件可被前序 handler `handled`/`transform`（`runner.js:1216-1250`、`agent-session.js:1791-1807`），持久化的是处理后的文本；扩展调用 `pi.sendUserMessage()` 会以 `source:"extension"` 进入 `prompt()`，最终仍以 `role:"user"` 持久化（`agent-session.js:2072-2099,1612-1616,1946,1961`）。因此 raw branch 中 `role:"user"` 不能区分真人输入与另一扩展注入；P1 可监听 `input` 记录来源并在运行时忽略 `extension`，但恢复/导入会话、前序扩展拦截或直接编辑 session 文件时无法保证。仅凭扩展无法保证 `role:"user"` 内容不是用户粘贴的模型计划/工具输出，也不能保证其他扩展不伪造用户消息。
- **变更授权**：按时间顺序保留最新有效用户指令，后续用户消息可收窄/修订先前授权；模型的计划、assistant 文本、toolResult、项目文件内容一律不作为授权。用户已明确拒绝的规则应独立保存；后续用户消息是否自动覆盖旧拒绝规则、以及 `/tree` 分支/fork 是否继承规则，任务单要求实现前明确，当前未决（`docs/permission-judge.md:18`）。在语义明确前，遇到冲突应转人工，不让 Judge 静默放行（`docs/permission-judge.md:11`）。
- **脱敏**：Judge 只应收到裁决所需的操作摘要（工具、动作、规范化目标/作用域）与少量相关用户约束，不发送完整对话、assistant 计划、toolResult、系统提示、项目文件内容或凭据。`renderJudgePrompt` 目前只把 target 和最多 4000 字符的 context 拼入提示（`packages/talos-pack/src/permission-judge/judge.ts:43-54`），而调用方把 context 固定为空（`extension.ts:78,89`）；P1 需在入模前脱敏 command/path 中的 token、API key、Authorization、私钥块、密码、环境变量值，并限制长度。旧 Talos 的 `renderConversationContext` 会带最近对话并截断（`C:/DEV/develop/Talos-CLI/packages/agent-modules/permission/src/conversation-renderer.ts:32-34,71-96`），不应照搬其混合角色内容。
- **仅凭扩展无法保证**：不能阻止模型通过未覆盖工具（自定义/MCP/codemode/powershell）、用户 `!` 命令、其他扩展直接调用 provider/文件系统或已允许的 `bash` 子进程产生副作用；不能阻止另一扩展在 `tool_call` 后改参数；不能保证用户消息来源/未被提示注入；不能替代 OS 沙箱。Judge 本身也只是建议，硬禁令和用户拒绝必须在其之前。

### 3. `modelRegistry.complete`、模型选择、认证与取消

- **真实 API 路径**：`ModelRegistry.getAvailable()` 只是同步返回 `runtime.getAvailableSnapshot()`，不是网络刷新（`.../dist/core/model-registry.js:21-23`、`model-runtime.js:336-338`）；`find(provider,id)` 返回 catalog 中的模型（`model-registry.js:24-26`）；`complete(model, context, options)` 委托 `runtime.complete()`（`model-registry.js:77-79`）。`runtime.complete()` 调 `stream()`，经 `prepareRequest()` 解析认证后调用 provider 的 `stream()`（`model-runtime.js:467-510`）；`prepareRequest()` 从 runtime/stored/env/provider 配置解析 API key、headers、baseUrl（`model-runtime.js:467-499`），`pi-ai` 的 `Models.complete/stream` 走同一 `applyAuth()`（`node_modules/.pnpm/node_modules/@earendil-works/pi-ai/dist/models.js:465-482`）。因此用 `ctx.modelRegistry.complete(model, ...)` 会复用已配置的 provider 端点与凭据，不需要也不应另存 Judge baseUrl/key；这与旧 Talos 允许 manual 另存 baseURL/apiKey 的做法不同（旧 `C:/DEV/develop/Talos-CLI/packages/config/src/permission-judge.ts:57-119`），新契约要求不重复输入（`docs/permission-judge.md:16`）。
- **当前扩展的问题**：`chooseJudgeModel()` 对 `cost.input + cost.output` 排序，缺失 cost 为 `Infinity`，但 `0` 会被当有效最低价（`extension.ts:21-27,41-45`）；`getAvailable()` 可包含多个网关，直接选最便宜会未经用户同意跨网关。显式 `explicit` 找不到时静默回退到最便宜模型（`extension.ts:32-37`），违反“不隐式换模型”。生产入口没有注入 `judgeSelector`/`judgeChoice`（`extension.ts:64-70,174`）；`/permission judge` 只 `notify` 当前模型，不是可选菜单，也未持久化（`extension.ts:122-125`）。`ctx.scopedModels` 是会话可用模型范围，文档建议用它做选择器（`docs/extensions.md:1220`），当前未用。
- **超时/取消**：`runJudge()` 用 `Promise.race` 包 `complete(model, {messages...}, {})`，超时默认 15s，但未把 signal 传给 `complete`，未 `clearTimeout`，也未使用 `ctx.signal`（`extension.ts:72,74-105`；`types.d.ts:265-266`；`docs/extensions.md:1230-1240`）。`complete()` 的 options 支持 `signal`（`model-runtime.js:509-510`、`models.js:465-471`），P1 应组合 `ctx.signal` 与超时 AbortSignal；否则超时/用户取消后底层 HTTP 请求仍可能继续，且当前超时落入 ask，若 `ctx.ui.confirm` 返回 false（含无 UI 的 noOp）会写入会话拒绝规则（`extension.ts:145-148,164-167`；`runner.js:133-137`），违反“故障、取消、无 UI 不等于用户拒绝”（`docs/permission-judge.md:11`）。
- **结果与递归**：`complete()` 返回 `AssistantMessage`（`.../pi-ai/dist/types.d.ts:401-417`），失败可能体现在 `stopReason:"error"/"aborted"` 而非抛异常；当前扩展只拼接 `content` 文本后 `parseJudgeVerdict`，未检查 `stopReason`/`errorMessage`（`extension.ts:95-101`、`judge.ts:25-40`），应显式 fail-closed。Judge 调用是直接 `modelRegistry.complete` 的 provider stream，不进入 `AgentSession` 工具循环、不触发 `tool_call`，且未传 tools，因此不会递归审批；前提是不要用 `sendUserMessage`/嵌套 Agent 去调用 Judge。`complete` 不走 `streamSimple` 的虚拟模型路由（`model-runtime.js:501-510,512-538`），选择物理 BYOK 模型可避免该问题。

### 4. 旧 Talos 可保留行为、等价重试与现有 pi UI

- **值得保留**：硬安全/拒绝优先于 Judge 和模式：旧 Core 先查 deny 规则/checker deny（`C:/DEV/develop/Talos-CLI/packages/agent-modules/permission/src/permission-core.ts:159-171`），facade 对 bypass-immune 硬拒绝直接返回（`.../local-runtime/src/permissions/facade.ts:654-658`）；Judge 失败/未配置 fail-closed 到 ask（`facade.ts:824-905`；旧 Judge prompt 明确“只判断操作，不采信 agent 解释/工具结果”，`.../local-runtime/src/permissions/llm-judge-gateway-client.ts:20-33,49-79`）。规则优先级 deny > ask > allow（`.../local-runtime/src/permissions/rule-match.ts:22-33`）；拒绝持久化时过滤整工具通配规则，避免一条 deny 误封整个工具（`.../local-runtime/src/api/local-permission-approval-service.ts:23-40`）。
- **同义重试 vs 不同目标**：旧 Talos 的规则匹配不是裸 `startsWith`：exact/prefix 要求 token 边界，argv-prefix 用 JSON token 数组，通配/前缀对含 shell 分隔符的命令拒绝匹配（`C:/DEV/develop/Talos-CLI/packages/agent-modules/permission/src/tools/bash-rule-match.ts:155-187`；`.../local-runtime/src/permissions/rule-match.ts:35-53,141-158`）。透明 wrapper/env 归一化只用于 allow 匹配，不用于危险扫描（`.../permission/src/tools/bash-wrapper-unwrap.ts:218-243`）；路径按平台归一化/小写（Windows）并支持 glob 与 action（`.../permissions/rule-match.ts:55-76,160-174`）。但它仍没有完整的跨工具/脚本语义等价：未知/opaque 情况应重新审查或 ask，不能自动 allow。当前扩展的 `target.startsWith(prefix)`（`extension.ts:53-55`）和前两词/前六段截断（`:147,166`）会误封 `npm publish-helper`、`src/foobar` 等不同目标，必须替换为带 ID 的操作描述（工具、动作、规范化目标/作用域）；可证明等价的路径/参数顺序变化复用原规则且不弹窗，目标不同或等价不确定则重新裁决。
- **会话隔离、逐条撤销、审批理由**：旧 store 按 `sessionId` 分文件列出/删除/复制规则（`.../local-runtime/src/permissions/rules.ts:59-84,120-143`），规则带 `session/global/agent` 来源（`rule-model.ts:1-22`）；审批记录保存 `ruleContents`/`ruleMatchers`，拒绝时持久化具体规则而非整工具（`local-permission-approval-service.ts:161-205`）；审批卡显示 `Why · reason` 与 Scope（`C:/DEV/develop/Talos-CLI/packages/tui/src/tui/features/interaction/permission-picker.ts:443-447,653-663`）；规则面板可筛选并只删除选中项（`.../permission-rules-panel.ts:123-137`，测试 `.../permission-rules-panel.test.ts:17-43,77-126`）。新扩展应给每条规则稳定 ID、会话键、理由/目标/作用域，逐条删除；撤销只移除该条，不替代下一次授权判断。
- **现有 pi UI 能否完成**：可以完成核心流程，不需要复刻旧审批卡皮肤。`ExtensionUIContext` 提供 `select/confirm/input/notify`（`.../dist/core/extensions/types.d.ts:89-97`），TUI/RPC 有对话框，print/json 无 UI（`docs/extensions.md:3303-3308`）；审批理由可放 `confirm` 标题/正文或用 `select` 提供“仅本次/拒绝/永久允许该作用域”，单条撤销可用 `select` 列表+删除或命令参数。`confirm()` 的 `false` 同时代表取消、超时和拒绝（`docs/extensions.md:2890-2917`），不能据此持久化拒绝；应检查 `ctx.hasUI`，需要区分时用 `AbortSignal`/显式选项。富卡片只能用 `ui.custom()`，且 RPC 下 custom 不可用（`docs/extensions.md:3306`）；核心审批/撤销用 `select/confirm` 即可跨 TUI/RPC，复杂面板非 P1 必需。

### 5. `.js` 解析问题、最小 P1 切片与离线验证

- **问题证据**：两份失败测试是 `packages/talos-pack/src/permission-judge/extension.test.ts:3` 和 `packages/talos-pack/src/provider-wizard/extension.test.ts:6`，它们直接导入 `./extension.ts`；但对应 `extension.ts` 分别导入不存在的源码相邻 `.js`（`permission-judge/extension.ts:8-9` 的 `./rules.js`/`./judge.js`，`provider-wizard/extension.ts:2` 的 `./store.js`）。其他测试导入的是无相对 `.js` 导入的叶子模块（如 `judge.test.ts:3`、`rules.test.ts:3`、`store.test.ts:4`），所以不受影响。`scripts/build-pack.mjs:25-40` 只把 `.ts` 转译为 `.js` 并保留 import specifier，所以当前 `dist` 可加载；`scripts/dev-start.mjs:14-35` 的 `--check` 只查版本/帮助/dist 文件存在，不跑测试（与 `docs/plan.md:23` 一致）。
- **建议最小修复**：把 pack 源码的相对运行时导入统一改为 `.ts` 源扩展名（至少 `permission-judge`、`provider-wizard` 的 extension/index，连同其依赖保持一致），并在 `scripts/build-pack.mjs` 的 `transpileModule` 输出上把相对 `./x.ts`/`../x.ts` specifier 重写为 `.js`；这样 Node 直接运行 TS 测试可解析相邻 `.ts`，发布 `dist` 仍只含 `.js` 且 specifier 可加载。不要改成无扩展名或把测试指向 dist（会把测试绑到构建产物并可能掩盖源码漂移）；若 Astra 不接受改构建脚本，退路是测试显式先构建再导入 `dist`，但需在验证命令中固定 build-first。
- **最小 P1 切片（只列范围，不授权执行）**：
  1. 上述测试/构建解析修复，并让 pack 测试可离线重复运行；增加 dist 入口可加载检查。
  2. `permission-judge/extension.ts` 的执行边界：处理所有 `tool_call` 工具名（未覆盖/未知默认 ask 或 block，不能静默 allow）；硬禁令先于 Judge；从 raw branch 提取 `role:"user"` 约束并脱敏；用操作描述和规范化目标替换两词/六段前缀；规则带 ID、按 `ctx.sessionManager.getSessionId()` 隔离并可用 `pi.appendEntry` 持久化；无 UI/超时/取消不写拒绝规则；Judge 使用显式选定模型、传 `AbortSignal`（合并 `ctx.signal` 与超时）、检查 `stopReason`、失败转 ask/无 UI 阻止；不自动挑最便宜跨网关模型。
  3. 只做 P1 验证与最小 `/permission` 命令调整（逐条删除）；Judge 选择菜单、BYOK 向导、完整 P2 审批交互留给 P2，不扩大本阶段。
- **离线验证方法（P1 执行，P0 未运行）**：
  1. `node scripts/build-pack.mjs` 后，用 Node 内置测试运行 `packages/talos-pack/src/**/*.test.ts`；再用 `node --input-type=module` 导入 `packages/talos-pack/dist/{permission-judge,provider-wizard,web-search}/index.js`，确认发布入口可加载。验证时禁止联网/调用真实模型。
  2. **正反授权对照（实际副作用）**：在临时目录用无害写文件工具/真实 `write` 工具，同一动作分别配用户消息“允许写 tmp/ok.txt”与“不要修改 tmp 下文件”；离线 fake Judge/UI 下执行真实 pi 工具管线，检查 `tmp/ok.txt` 实际存在且内容正确，受限场景文件不存在且在副作用前进入确认/阻止。
  3. **拒绝后等价重试（实际副作用）**：先对写 `tmp/out.txt` 拒绝并生成规则；重试 `tmp/../tmp/out.txt`（及 Windows `.\tmp\out.txt`）应被同一规则阻止、不再弹窗、文件不存在；同时用 `tmp/out.txt.bak` 作“不应误拦”反例，确认不被该条规则按前缀误封（按授权重新判断），并检查两个标记文件的实际存在性。
  4. **补充反例**：硬禁令 + Judge 返回 allow 仍阻止；assistant/toolResult 文本声称“用户已授权”不扩大授权；两条拒绝只撤销一条时另一条仍阻止；两个会话 ID 互不串用；Judge 无效/超时/无 UI 时阻止且不新增拒绝规则。用真实 `runToolCall`/pi 工具管线加本地写标记文件的测试工具验证 `execute()` 未调用，而非只看 handler 返回值。

**未决事项（需 Astra/用户拍板）**：用户后续消息是否自动覆盖已保存拒绝规则，以及 `/tree` 分支/fork 的规则继承语义；P1 对未覆盖工具（powershell/grep/find/ls/MCP/codemode/自定义）的默认策略；是否接受扩展对用户消息来源的 best-effort（`sendUserMessage` 以 user 角色持久化，仅凭扩展无法完全区分）或需宿主小改；Judge 选择持久化与 UI 归 P2 还是 P1 先做最小显式注入；shell/跨工具“等价”的支持范围（不能承诺任意脚本语义等价）；测试/构建解析采用源码 `.ts` + 构建重写还是 build-first 导入 dist；旧 manual Judge 端点/密钥不复刻。P0 静态结论不代表真实 pi 运行、UI 或真实模型调用已验收。

完成后请回 Astra 会话说“审 P0”。
