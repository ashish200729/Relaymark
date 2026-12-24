// Copies this project's AI sessions into ai/sessions with private data removed.
//
// Raw session files hold more than the conversation: the tools also log the
// author's email, account details and saved notes about unrelated projects.
// So this keeps only conversation rows, then redacts secrets and private terms.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "ai", "sessions");
const claudeDir = join(homedir(), ".claude", "projects", root.replace(/[^a-zA-Z0-9]/g, "-"));
const codexDir = join(homedir(), ".codex", "sessions");
const termsFile = join(root, ".private-terms");

if (!existsSync(termsFile)) {
  console.error("Missing .private-terms. Create it with one private word or phrase per line, then run this again.");
  process.exit(1);
}

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:sk|pk|rk)[-_][A-Za-z0-9_-]{16,}/g,
  /\bwhsec_[A-Za-z0-9+/=_-]{16,}/g,
  /\b(?:gh[opsur]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g,
  /\b(?:re|npg|vcp|vca|xox[abprs])[-_][A-Za-z0-9_-]{16,}/g,
  /\bAKIA[A-Z0-9]{16}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /(?<=\b[a-z][a-z0-9+]*:\/\/[^\s:/@]+:)[^\s@/]+(?=@)/g,
  /(?<=\bBearer )[A-Za-z0-9._~+/=-]{16,}/g,
  /(?<=session_token=)[^\s"';\\]{10,}/g,
];

// Every address but the made-up ones.
const EMAIL = /\b[\w.%+-]+@(?!(?:[\w-]+\.)*example\.(?:com|org|net)\b)[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|dev|ai|co|in)\b/gi;

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const privateTerms = readFileSync(termsFile, "utf8")
  .split("\n")
  .map((line) => line.trim())
  .filter(Boolean)
  .map((term) => new RegExp(`(?<![A-Za-z0-9])${escapeRegex(term)}(?![A-Za-z0-9])`, "gi"));

const envValues = readdirSync(root)
  .filter((name) => name.startsWith(".env") && name !== ".env.example")
  .flatMap((name) => readFileSync(join(root, name), "utf8").split("\n"))
  .map((line) => line.match(/^\s*(?:export\s+)?\w+\s*=\s*["']?(.*?)["']?\s*$/)?.[1] ?? "")
  .filter((value) => value.length >= 12 && !value.includes("localhost"));

function redactText(text) {
  let result = text.replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, "[tool context removed]");
  for (const value of envValues) result = result.replaceAll(value, "[secret]");
  for (const pattern of SECRET_PATTERNS) result = result.replace(pattern, "[secret]");
  result = result.replace(EMAIL, "[email]");
  for (const pattern of privateTerms) result = result.replace(pattern, "[private]");
  return result.replaceAll(homedir(), "~");
}

function redact(value) {
  if (typeof value === "string") return redactText(value);
  if (Array.isArray(value)) return value.map(redact);
  // Screenshots can show a whole desktop, with everything else that is open on it.
  if (value?.type === "image") return { type: "text", text: "[image removed]" };
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [redactText(key), redact(item)]));
  }
  return value;
}

function keepClaudeRow(row) {
  if (row.type !== "user" && row.type !== "assistant") return null;
  const { type, uuid, parentUuid, timestamp, isSidechain, message } = row;
  return { type, uuid, parentUuid, timestamp, isSidechain, message };
}

function keepCodexRow(row) {
  if (row.type === "session_meta") {
    const { id, timestamp, cwd, cli_version } = row.payload;
    return { type: row.type, timestamp: row.timestamp, payload: { id, timestamp, cwd, cli_version } };
  }
  if (row.type !== "response_item") return null;
  const { role, content } = row.payload;
  if (role === "developer" || role === "system") return null;
  const firstText = Array.isArray(content) ? (content[0]?.text ?? "") : "";
  const isInjected = /^(?:# AGENTS\.md|<[a-z_]+>)/i.test(firstText);
  return role === "user" && isInjected ? null : row;
}

function findJsonl(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith(".jsonl"))
    .map((name) => join(dir, name));
}

// The last line can be half-written while a session is still open.
function parseRows(file) {
  return readFileSync(file, "utf8").split("\n").filter(Boolean).flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

function isInProject(cwd) {
  return cwd === root || Boolean(cwd?.startsWith(`${root}/`));
}

function codexCwd(file) {
  return parseRows(file).find((row) => row.type === "session_meta")?.payload?.cwd;
}

function exportSession(file, outPath, keepRow) {
  const rows = parseRows(file);
  const kept = rows.map(keepRow).filter(Boolean);
  if (kept.length === 0) return;
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, kept.map((row) => JSON.stringify(redact(row))).join("\n") + "\n");
  console.log(`${relative(root, outPath)}: kept ${kept.length} of ${rows.length} rows`);
}

for (const file of findJsonl(claudeDir)) {
  exportSession(file, join(outDir, "claude", relative(claudeDir, file)), keepClaudeRow);
}
for (const file of findJsonl(codexDir).filter((file) => isInProject(codexCwd(file)))) {
  exportSession(file, join(outDir, "codex", basename(file)), keepCodexRow);
}
