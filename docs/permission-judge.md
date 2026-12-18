# Permission-Judge 的验收闭环（当前状态）

状态：**最小可跑核已落地**（规则 + judge + 会话 deny 规则 + `/permission` 命令）
位置：`packages/talos-pack/src/permission-judge/`（`rules.ts` / `judge.ts` / `extension.ts`，含单测）
基底：CLI wrapper + `talos-pack`（不是 pi 源码 fork，见 `docs/plan.md` §1）

## 1. 闭环语义（四条已拍板）

1. **auto 不是无人值守**：所谓 auto 只是“规则先行、judge 分流、必要时弹审批”，
   不是让 agent 无人值守地执行高风险操作。软风险命中后仍走 judge + `ctx.ui.confirm` 审批；
   无 UI（非交互调用）时默认按拒绝处理（fail-closed）。
2. **judge 模型继承 BYOK**：judge 默认复用用户在主对话里已配置的可用模型，
   按成本取**最便宜的可用模型**（judge 决策短，不让昂贵主模型静默处理每次审批），无需二次配置；
   最新加进来的 provider 模型第一次配置后即可出现在可选集合里。
   也支持显式指定 judge 模型（`judgeSelector` / `judgeChoice`），显式选择优先于继承。
3. **judge 可放行、可弹审批，并给出一句话原因**：
   `allow` → 放行工具调用；`ask`（也包括 judge 的 `deny`/`block`，在本层归一为 ask）→ 弹 `ctx.ui.confirm`，
   原因展示给用户；超时（默认 15s）、模型缺失、调用抛错、verdict 解析失败 → 一律 fail-closed 为 ask，
   原因形如 `Judge unavailable; ask.`，且不打印任何密钥。
4. **deny 持久化为会话规则**：用户在审批里拒绝后，落成一条**会话级规则**
   （`SessionRules`，内存中按 `tool + 前缀` 匹配：bash 取命令前两词，路径取前六段路径分量）。
   同一会话内同类调用再撞直接 block，原因是“用户已拒绝…请勿重试”，不再重复弹窗。
   规则只活在当前进程/会话内，**不写盘、不跨会话持久化**。
5. **规则可删**：`/permission session-rules delete` 清空当前会话全部规则；
   `/permission session-rules list` 列出规则；`/permission judge` 查看当前 judge 模型（或“unavailable; ask”）。

## 2. pi 适配与执行顺序

- 入口：pi `tool_call` hook（`pi.on("tool_call", …)`），当前覆盖 `bash` 与 `read/write/edit`。
- 顺序：会话 deny 规则 → 确定性规则（`matchCommand` / `matchPath`，hard 直接 deny、soft 进 judge）→
  LLM judge（`ctx.modelRegistry.complete`，**不起 agent session**，避免 judge 递归触发权限）→
  `ctx.ui.confirm` 审批 → 用户 deny 时写入会话规则并 block。
- judge prompt 为纯 JSON 协议：`{"decision":"allow"|"ask"|"deny","reason":"…"}`；
  解析逻辑在 `judge.ts`，与 pi 解耦。
- 未被规则命中的工具/路径面直接放行：**当前不是全工具 fail-closed**，扩面是后续工作（见 plan §7）。

## 3. 实现边界

- 已在：两档规则表（危险命令/敏感路径等高价值 pattern）、judge 接线与 BYOK 继承、
  会话规则增删查、`ctx.ui.confirm` 审批、无 UI fail-closed、规则/judge/扩展单测。
- 不在：独立状态机、cloud gateway、MCP 披露、written-files 注册等 mavis 耦合；
  规则落盘持久化、跨会话规则共享——**当前 deny 只持久到会话级**（进程内存），
  若以后需要跨会话，必须另行设计存储与删除语义，不得默默写盘。

## 4. 验收方式（当前可跑）

- 软风险 bash 命令：judge 弹审批 → 用户 deny → 再撞同类命令直接 block（“用户已拒绝”），不再弹窗。
- `/permission session-rules delete` 后再撞 → 恢复走 judge/审批流程。
- judge 未配置（无可用模型）→ 默认 ask；无 UI 时拒绝并给出 fail-closed 原因。
- `node scripts/dev-start.mjs --check` 通过（version/help/dist）；pack 单测见 plan §6 注记。
