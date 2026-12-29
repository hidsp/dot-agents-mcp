import { parse as parseToml } from "smol-toml";
import {
  generateUnifiedDiff, serializeConfig, type AppliedFile, type DoctorReport,
  type DotAgentsConfig, type McpServerConfig, type SyncResult,
} from "dot-agents-cli";

const hidden = "[redacted]";

function placeholders(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [
    key, /^(?:Bearer )?\$\{[A-Za-z_][A-Za-z_0-9]*\}$/.test(value) ? value : hidden,
  ]));
}

// Never serialize the SDK's raw plan, which includes previous files and the entire home config.
export function resourceToml(config: DotAgentsConfig): string {
  const view = structuredClone(config);
  const servers: Partial<McpServerConfig>[] = [
    ...Object.values(view.mcp.servers),
    ...Object.values(view.profiles ?? {}).flatMap(profile => Object.values(profile.mcp?.servers ?? {})),
  ];
  for (const server of servers) {
    if (server.env) server.env = placeholders(server.env);
    if (server.headers) server.headers = placeholders(server.headers);
    if (server.args) server.args = server.args.map(() => hidden);
    if (server.url) server.url = "https://redacted.invalid/";
    if (server.command) server.command = hidden;
    if (server.cwd) server.cwd = hidden;
    if (server.description) server.description = hidden;
  }
  return serializeConfig(view);
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// Preview names and field presence only. Old target files can contain credentials
// unrelated to the current project, especially the shared Codex configuration.
function serverOutline(content: string, toml: boolean): string {
  if (!content) return "";
  try {
    const doc: unknown = toml ? parseToml(content) : JSON.parse(content);
    const servers = record(doc) ? doc[toml ? "mcp_servers" : "mcpServers"] : null;
    if (!record(servers)) return hidden;
    return Object.entries(servers).sort(([a], [b]) => a.localeCompare(b))
      .map(([name, value]) => JSON.stringify(name) + ": " +
        (record(value) ? Object.keys(value).sort().join(", ") : hidden)).join("\n") + "\n";
  } catch {
    return hidden;
  }
}

function preview({ file, previousContent }: AppliedFile) {
  const masked = file.kind === "json" || file.kind === "toml" || file.kind === "yaml";
  const render = (text: string) => masked ? serverOutline(text, file.kind === "toml") : text;
  const before = render(previousContent ?? "");
  const after = render(file.content);
  const diff = generateUnifiedDiff(file.displayPath, before, after);
  return { redacted: masked, diff, ...(diff ? {} : { note: "Only hidden values or line endings changed." }) };
}

export function syncSummary(result: SyncResult) {
  const changes = result.files.filter(item => item.action !== "unchanged");
  return {
    dryRun: result.dryRun,
    changed: result.changed,
    backups: result.backups.length,
    files: changes.map(item => ({
      target: item.file.target,
      path: item.file.displayPath,
      action: item.action,
      ...(result.dryRun ? preview(item) : {}),
    })),
  };
}

export function doctorSummary(report: DoctorReport) {
  return {
    ...report,
    healthy: report.issues.length === 0,
    issues: report.issues.map(issue => issue.category === "executable"
      ? { ...issue, message: "Configured executable is missing or not executable. Check PATH and permissions." }
      : issue),
  };
}
