import {
  ENV_NAME_PATTERN, MCP_NAME_PATTERN, McpServerSchema, addMcpServer,
  applySyncPlan, atomicWriteFile, getConfigPath, planSync, saveConfig, validateConfig,
  type SyncPlan,
} from "dot-agents-cli";
import { z } from "zod";
import { syncSummary } from "./presentation.js";
import { RequestError, type Workspace } from "./workspace.js";

const variable = /^\$\{[A-Za-z_][A-Za-z0-9_]*\}$/;
const header = /^(?:Bearer )?\$\{[A-Za-z_][A-Za-z0-9_]*\}$/;

export const registration = z.strictObject({
  name: z.string().regex(MCP_NAME_PATTERN).max(128),
  transport: z.enum(["stdio", "http"]).default("stdio"),
  command: z.string().trim().min(1).regex(/^[^\r\n\0]+$/).optional(),
  args: z.array(z.string().regex(/^[^\0]*$/)).optional(),
  env: z.record(z.string().regex(ENV_NAME_PATTERN), z.string().regex(variable))
    .optional().describe("stdio environment placeholders, for example TOKEN = ${TOKEN}"),
  url: z.string().url().optional(),
  headers: z.record(z.string().regex(/^[A-Za-z0-9_-]+$/), z.string().regex(header))
    .optional().describe("HTTP header placeholders, optionally prefixed with Bearer "),
  force: z.boolean().default(false).describe("Explicitly replace an existing name"),
});

type Registration = z.infer<typeof registration>;

function validateRequest(input: Registration) {
  const { name, transport, command, args, env, url, headers } = input;
  if (name === "constructor" || name === "prototype") throw new RequestError("Reserved server name.");
  if (transport === "stdio") {
    if (!command || url !== undefined || headers !== undefined) {
      throw new RequestError("stdio needs command and accepts args and env only.");
    }
  } else {
    if (!url || command !== undefined || args !== undefined || env !== undefined) {
      throw new RequestError("http needs url and accepts headers only.");
    }
    const endpoint = new URL(url);
    if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password ||
        endpoint.search || endpoint.hash || /[\r\n]/.test(url)) {
      throw new RequestError("Use HTTP(S) without embedded credentials, query strings, or fragments.");
    }
  }
  return McpServerSchema.parse({ transport, command, args, env, url, headers });
}

export async function registerMcp(workspace: Workspace, input: Registration) {
  const { config, root, original } = workspace;
  const { name, force } = input;
  const server = validateRequest(input);
  const replaced = Object.hasOwn(config.mcp.servers, name);
  if (replaced && !force) throw new RequestError("Name already registered. Use force only for an intentional replacement.");

  // Check existing rules, manifest, and shared settings before committing a change.
  await planSync(workspace);
  if (server.transport === "stdio" && server.command) {
    await addMcpServer({
      root, name, command: server.command, args: server.args, force,
      env: Object.entries(server.env).map(([key, value]) => key + "=" + value),
    });
  } else {
    // The upstream addMcpServer helper only builds stdio entries in 1.0.
    const next = validateConfig({
      ...config, mcp: { servers: { ...config.mcp.servers, [name]: server } },
    });
    await saveConfig(root, next);
  }

  let plan: SyncPlan;
  try {
    plan = await planSync(workspace);
  } catch {
    // No target has been written yet. Preserve comments and formatting on rollback.
    await atomicWriteFile(getConfigPath(root), original);
    throw new RequestError("Unable to plan sync. The original config was restored.");
  }
  try {
    const result = await applySyncPlan(plan);
    return { name, transport: server.transport, replaced, sync: syncSummary(result) };
  } catch {
    throw new RequestError("Registration saved but sync failed. Check permissions and run agents_doctor before retrying sync.");
  }
}
