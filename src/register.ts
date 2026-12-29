import {
  ENV_NAME_PATTERN, MCP_NAME_PATTERN, McpServerSchema,
  applySyncPlan, planFromConfig, validateConfig,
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
  const { config, original } = workspace;
  const { name, force } = input;
  const server = validateRequest(input);
  const replaced = Object.hasOwn(config.mcp.servers, name);
  if (replaced && !force) throw new RequestError("Name already registered. Use force only for an intentional replacement.");

  // Plan the entire change before writing the config or any output.
  const next = validateConfig({
    ...config, mcp: { servers: { ...config.mcp.servers, [name]: server } },
  });
  const plan = await planFromConfig(workspace, next);
  const result = await applySyncPlan(plan, false, original);
  return { name, transport: server.transport, replaced, sync: syncSummary(result) };
}
