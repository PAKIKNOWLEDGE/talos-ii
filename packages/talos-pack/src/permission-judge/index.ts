export { matchCommand, matchPath } from "./rules.js";
export { parseJudgeVerdict, renderJudgePrompt, FAIL_CLOSE } from "./judge.js";
export { createPermissionJudgeExtension, SessionRules } from "./extension.js";
import { createPermissionJudgeExtension } from "./extension.js";
export default createPermissionJudgeExtension();
