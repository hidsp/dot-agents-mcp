import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { expect, onTestFinished } from "vitest";
import { TARGETS } from "dot-agents-cli";
import { createServer } from "../src/server.js";

export const allTargets = "[project]\ntargets = " + JSON.stringify(TARGETS) + "\n";
export const configPath = ".agents/config.toml";

export async function fixture(config = allTargets, mode: "memory" | "stdio" | "read-only" = "memory") {
  const temp = await mkdtemp(join(tmpdir(), "agents-mcp-"));
  const dir = join(temp, "project");
  const home = join(temp, "home");
  const client = new Client({ name: "test-client", version: "1.0.0" });
  const errors: Error[] = [];
  client.onerror = error => errors.push(error);
  const server = createServer({ dir, home, readOnly: mode === "read-only" });
  onTestFinished(async () => {
    await client.close();
    await server.close();
    await rm(temp, { recursive: true, force: true });
  });

  async function put(file: string, value: string) {
    const path = resolve(dir, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, value);
  }
  const read = (file: string) => readFile(resolve(dir, file), "utf8");
  await mkdir(home);
  await put(configPath, config);
  await put(".agents/rules/base.md", "Run tests before merging.\n");
  await put(".agents/skills/check.md", "Review the diff.\n");

  if (mode === "stdio") {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [resolve("dist/cli.js"), "--dir", dir, "--home", home],
      stderr: "pipe",
    });
    await client.connect(transport);
  } else {
    const [remote, local] = InMemoryTransport.createLinkedPair();
    await server.connect(local);
    await client.connect(remote);
  }

  async function call(name: string, args: Record<string, unknown> = {}) {
    return CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  }
  async function ok(name: string, args?: Record<string, unknown>) {
    const result = await call(name, args);
    expect(result.isError, JSON.stringify(result.content)).not.toBe(true);
    expect(result.structuredContent).toBeDefined();
    expect(result.content).toEqual([{ type: "text", text: JSON.stringify(result.structuredContent, null, 2) }]);
    return result.structuredContent;
  }
  return { dir, home, client, put, read, call, ok, errors };
}
