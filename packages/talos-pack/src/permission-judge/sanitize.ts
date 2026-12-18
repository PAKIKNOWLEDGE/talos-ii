import { createHash } from "node:crypto";
import { basename, relative, resolve } from "node:path";

const SENSITIVE_PATH_WORD = /\.ssh|id_(?:rsa|dsa|ecdsa|ed25519)|shadow|gshadow|sudoers|private|priv|secret|credential|creds|identity|ssh|\.key\b|\.p12\b|\.pfx\b|keychain|\/proc\//i;

function hash(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function sanitizeControl(text: string, maxLength = 500): string {
  const withoutAnsi = text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "");
  const cleaned = withoutAnsi
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim();
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1)}…` : cleaned;
}

export function sanitizeLine(text: string, maxLength = 200): string {
  return sanitizeControl(text.replace(/\s+/g, " "), maxLength);
}

export function redactSensitiveText(text: string): string {
  let out = text;
  out = out.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[redacted private key]");
  out = out.replace(/\b([a-z][a-z0-9+.-]*:\/\/)([^/\s@]+)@/gi, "$1[redacted]@");
  out = out.replace(/\b([?&](?:token|key|secret|password|passwd|access_token|api_key|sig)=)[^&\s]+/gi, "$1[redacted]");
  out = out.replace(
    /\b((?:--?)?(?:token|secret|password|passwd|api[_-]?key|access[_-]?key|authorization|auth|bearer|credential)(?:\s*[:=]\s*|\s+))(?:Bearer\s+)?[^\s"']+/gi,
    "$1[redacted]",
  );
  out = out.replace(/\b(?:sk|pk|ghp|gho|ghs|github_pat|xoxb|xoxp|AKIA)[A-Za-z0-9_-]{8,}\b/g, "[redacted]");
  out = out.replace(/\b[A-Za-z0-9_-]*(?:TOKEN|SECRET|PASSWORD|PASSWD|APIKEY|CREDENTIAL)[A-Za-z0-9_-]*\b/gi, "[redacted]");
  out = out.replace(/\b[A-Za-z0-9_-]{24,}\b/g, "[redacted]");
  return out;
}

export function sanitizeGuidance(text: string): string {
  return sanitizeLine(redactSensitiveText(sanitizeControl(text, 500)), 500);
}

export function safeCommandSummary(command: string): string {
  return sanitizeLine(redactSensitiveText(sanitizeControl(command, 500)), 160);
}

export function safePathDisplay(cwd: string, rawPath: string, normalizedPath?: string, digest?: string): string {
  const base = normalizedPath ?? resolve(cwd, rawPath);
  const rel = relative(cwd, base) || ".";
  const displaySource = rel.startsWith("..") ? base : rel;
  if (SENSITIVE_PATH_WORD.test(displaySource) || /[\x00-\x1f\x7f]/.test(rawPath)) {
    return `path (redacted) #${(digest ?? hash(base)).slice(0, 8)}`;
  }
  return sanitizeLine(displaySource.replace(/\\/g, "/"), 120);
}

export function safeWorkspaceLabel(cwd: string, normalizedWorkspace?: string): string {
  const base = normalizedWorkspace ?? resolve(cwd);
  const name = basename(base);
  if (!name || SENSITIVE_PATH_WORD.test(name)) {
    return `workspace (redacted) #${hash(base).slice(0, 8)}`;
  }
  return `workspace "${sanitizeLine(name, 60)}"`;
}
