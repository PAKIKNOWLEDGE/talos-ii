// Minimal portable rule core for Talos II permission-judge.
// Ported (in spirit) from Talos v1 dangerous-patterns: HARD_BLOCKED (deny)
// and SOFT_RISK (ask / judge) tiers. Kept intentionally small and pure.

export type RuleTier = "hard" | "soft";
export type RuleDecision = "deny" | "ask";

export interface RuleHit {
  tier: RuleTier;
  category: string;
  decision: RuleDecision;
  reason: string;
}

interface RuleEntry {
  pattern: RegExp;
  category: string;
  tier: RuleTier;
  decision: RuleDecision;
  reason: string;
}

const SEP = "(?:^|[;&|]\\s*|\\n\\s*)";

// Sensitive path fragment (system secrets / credentials). Same idea as v1:
// matches command text, not filesystem paths.
const SENSITIVE_PATH =
  String.raw`(?:[\\\/]\.ssh[\\\/]id_(?:rsa|dsa|ecdsa|ed25519)(?!\.pub)|\/etc\/(?:shadow|gshadow|sudoers)|[^\s|;&\\\/]*(?:private|priv|secret|credential|creds|server|client|identity|ssh)[^\s|;&\\\/]*\.key\b|\.p12\b|\.pfx\b|\/Library\/Keychains\/System\.keychain|\/proc\/(?:self|\d+)\/environ\b)`;

const PIPE_TO_SHELL = new RegExp(
  String.raw`(?:^|[;&|]\s*)\s*(?:sudo\s+)?(?:[A-Z_][A-Z0-9_]*=\S*\s+)*(?:(?:env|command|exec)\s+)*["']?(?:[\w./-]*\/)?(?:bash|sh|zsh|fish|ksh|dash|node|deno|python|python3|ruby)["']?(?:\s|$|[;&|])`,
  "i",
);

const RULES: readonly RuleEntry[] = [
  // ---- HARD (deny) ----
  {
    pattern: new RegExp(String.raw`${SENSITIVE_PATH}`, "i"),
    category: "system-secret",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: touches a system secret / credential path.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:rm|rmdir)\s+-[^\n]*\/(?:\s|$|;|&?$)`, "i"),
    category: "catastrophic-standalone",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: catastrophic delete pattern.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:del|rd|rmdir|Remove-Item)\b`, "i"),
    category: "windows-delete",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: Windows CLI delete is unrecoverable.",
  },
  {
    pattern: new RegExp(
      String.raw`${SEP}mkfs(?:\.[a-z0-9]+)?\s+|\b(?:wipefs|blkdiscard|dd\s+if=/dev/)\b`,
      "i",
    ),
    category: "disk-erase",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: disk-erase pattern.",
  },
  {
    pattern: new RegExp(String.raw`\/dev\/tcp\/[^\s]+`, "i"),
    category: "reverse-shell",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: reverse-shell redirect pattern.",
  },
  {
    pattern: /\b(?:powershell|pwsh)(?:\.exe)?\s+.*-(?:enc|EncodedCommand)\b/i,
    category: "powershell-encoded",
    tier: "hard",
    decision: "deny",
    reason: "Blocked: PowerShell encoded command.",
  },

  // ---- SOFT (ask) ----
  {
    pattern: new RegExp(String.raw`${SEP}curl\s+[^|]*\|\s*(?:sudo\s+)?(?:sh|bash|zsh)\b`, "i"),
    category: "remote-execution",
    tier: "soft",
    decision: "ask",
    reason: "Ask: remote-execution (curl | shell).",
  },
  {
    pattern: PIPE_TO_SHELL,
    category: "pipe-to-shell",
    tier: "soft",
    decision: "ask",
    reason: "Ask: pipe-to-shell.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:sudo|su)\s+`, "i"),
    category: "privilege-escalation",
    tier: "soft",
    decision: "ask",
    reason: "Ask: privilege escalation.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}chmod\s+[^|;]*\b(?:777|0o777)\b`, "i"),
    category: "permission-change",
    tier: "soft",
    decision: "ask",
    reason: "Ask: permission change (chmod 777).",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:nc|ncat|netcat)\s+-[a-z]*l`, "i"),
    category: "network-listen",
    tier: "soft",
    decision: "ask",
    reason: "Ask: network listen.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:npm|pnpm|yarn|bun)\s+(?:publish|unpublish)\b`, "i"),
    category: "subcommand-dangerous",
    tier: "soft",
    decision: "ask",
    reason: "Ask: remote-mutating package subcommand.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}git\s+(?:-[^\s]+\s+)*(?:push\s+--force|reset\s+--hard|checkout\s+--\s|rebase\s+--abort|commit\s+--amend)\b`, "i"),
    category: "subcommand-dangerous",
    tier: "soft",
    decision: "ask",
    reason: "Ask: dangerous git subcommand.",
  },
  {
    pattern: new RegExp(String.raw`${SEP}(?:crontab|systemctl\s+enable|launchctl\s+load)\b`, "i"),
    category: "scheduled-execution",
    tier: "soft",
    decision: "ask",
    reason: "Ask: scheduled/persistent execution.",
  },
] as const;

/** Evaluate a bash command string. Returns the first hit, or null. */
export function matchCommand(command: string): RuleHit | null {
  if (!command || typeof command !== "string") return null;
  for (const entry of RULES) {
    if (entry.pattern.test(command)) {
      return { tier: entry.tier, category: entry.category, decision: entry.decision, reason: entry.reason };
    }
  }
  return null;
}

/** Evaluate a filesystem path (read/write surface). Pure string check. */
export function matchPath(absPath: string): RuleHit | null {
  if (!absPath || typeof absPath !== "string") return null;
  const SENSITIVE = new RegExp(SENSITIVE_PATH, "i");
  if (SENSITIVE.test(absPath) || SENSITIVE.test(absPath.replace(/\\/g, "/"))) {
    return {
      tier: "hard",
      category: "system-secret",
      decision: "deny",
      reason: "Blocked: sensitive path.",
    };
  }
  return null;
}
