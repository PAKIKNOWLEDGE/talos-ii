# Permission-Judge 的验收闭环（Phase 1）

状态：已定义（实现中）
位置：`packages/talos-pack/src/permission-judge/`

## 1. 最小 UX 闭环

1. **auto 不是无人值守**：judge 分流，必要时弹审批。
2. **judge 模型继承 BYOK**：主对话里刚配好的模型，第一次配置后自动出现在 judge 菜单里，无二次配置。
3. **judge 可放行、可弹审批**，并给出一句话原因。
4. **deny 落成规则**：用户拒绝后落为 session 规则；同类再撞直接 block，并返回“用户已拒绝”类反馈。
5. **规则可取消**：会话级规则可通过 TUI/命令删除。

## 2. pi 适配

- `tool_call` hook 为入口
- 确定性规则先行
- LLM judge 调用走 `ctx.modelRegistry.complete`（不要起 agent session）
- TUI 审批走 `ctx.ui.confirm`；无 UI 时按默认策略 fail-close

## 3. Phase 1 的实现边界

- 只做**最小可跑核**：`rules.ts` + `judge.ts` + `extension.ts` + `rules.test.ts`
- 不实现：独立状态机、cloud gateway、MCP 披露、written-files 注册等 mavis 耦合
- 先把 10–20 条高价值规则做稳，再按命中率扩表

## 4. 验收方式

- 用 LOVE 场景回归：首次启动进程 → judge 弹审批；用户 deny 后再撞 → 直接 block；
- judge 未配置 → 默认 ask（fail-close）；
- 规则可增可删；`pi list` 可见扩展、`pi config` 可停用。
