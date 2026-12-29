import {
  applySyncPlan, MCP_TARGETS, planSync, runStatus, TargetSchema, TARGETS, type TargetName,
} from "dot-agents-cli";
import { z } from "zod";
import { syncSummary } from "./presentation.js";
import { RequestError, type Workspace } from "./workspace.js";

export const targetInputs = {
  target: TargetSchema.optional().describe("One active agent. Omit when using targets."),
  targets: z.array(TargetSchema).min(1).max(TARGETS.length)
    .refine(items => new Set(items).size === items.length, "Targets must be unique.")
    .optional().describe("Active agents to include. Omit both selectors for all configured agents."),
};

interface Selection {
  target?: TargetName;
  targets?: TargetName[];
}

function selectedTargets(input: Selection, active: readonly TargetName[]) {
  if (input.target && input.targets) throw new RequestError("Choose either target or targets.");
  const requested = input.target ? [input.target] : input.targets;
  if (!requested) return undefined;
  for (const name of requested) {
    if (!active.includes(name)) throw new RequestError(`Target "${name}" is not enabled in the current configuration.`);
  }
  return new Set(requested);
}

export async function inspectTargets(ws: Workspace, input: Selection) {
  const status = await runStatus(ws);
  const selected = selectedTargets(input, status.targets.map(item => item.target));
  const targets = status.targets.filter(item => !selected || selected.has(item.target));
  const mcpServers = Object.entries(ws.config.mcp.servers)
    .filter(([, server]) => !selected || (server.targets ?? MCP_TARGETS).some(name => selected.has(name)))
    .map(([name, entry]) => ({
      name, transport: entry.transport, enabled: ws.config.mcp.enabled !== false && entry.enabled,
    }));
  return {
    ...status,
    targets,
    synced: targets.every(item => item.synced),
    servers: mcpServers.length,
    enabledServers: mcpServers.filter(server => server.enabled).length,
    mcpServers,
  };
}

export async function syncTargets(ws: Workspace, input: Selection & { dryRun: boolean }) {
  const plan = await planSync(ws);
  const selected = selectedTargets(input, plan.config.project.targets);
  if (selected) {
    plan.files = plan.files.filter(({ file }) => selected.has(file.target));
    // null tells the SDK to preserve Codex ownership when its home file was excluded.
    if (!selected.has("codex")) plan.codexManagedServers = null;
  }
  return syncSummary(await applySyncPlan(plan, input.dryRun));
}
