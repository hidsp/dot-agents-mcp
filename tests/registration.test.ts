import { join } from "node:path";
import { loadConfig } from "dot-agents-cli";
import { expect, it } from "vitest";
import { allTargets, configPath, fixture } from "./client.js";

it("serializes concurrent stdio and HTTP updates without losing a registration", async () => {
  const { dir, ok } = await fixture();
  await Promise.all([
    ok("agents_add_mcp", { name: "local", command: "node", env: { KEY: "${SERVICE_KEY}" } }),
    ok("agents_add_mcp", { name: "docs", transport: "http", url: "https://example.org", headers: { Authorization: "Bearer ${AUTH}" } }),
  ]);
  const { config } = await loadConfig(dir);
  expect(config.mcp.servers).toMatchObject({
    local: { env: { KEY: "${SERVICE_KEY}" } }, docs: { headers: { Authorization: "Bearer ${AUTH}" } },
  });
  expect(await ok("agents_status")).toMatchObject({ servers: 2, synced: true });
});

it("requires explicit replacement even when changing transports", async () => {
  const { call, ok, read } = await fixture();
  const data = { name: "example", command: "node" };
  await ok("agents_add_mcp", data);
  const before = await read(configPath);
  const http = { name: "example", transport: "http", url: "https://example.org/mcp" };
  expect((await call("agents_add_mcp", http)).isError).toBe(true);
  expect(await read(configPath)).toBe(before);
  expect(await ok("agents_add_mcp", { ...http, force: true })).toMatchObject({ replaced: true });
  expect(await ok("agents_add_mcp", { ...data, force: true })).toMatchObject({ replaced: true });
});

it.each([
  ["invalid name", { name: "../escape", command: "node" }],
  ["missing command", { name: "demo" }],
  ["unsupported transport", { name: "demo", transport: "sse", url: "https://example.org" }],
  ["mixed fields", { name: "demo", transport: "http", command: "node", url: "https://example.org" }],
  ["credentials in URL", { name: "demo", transport: "http", url: "https://user:pass@example.org" }],
  ["non-HTTP URL", { name: "demo", transport: "http", url: "ftp://example.org" }],
  ["raw env value", { name: "demo", command: "node", env: { TOKEN: "secret" } }],
  ["raw HTTP header", { name: "demo", transport: "http", url: "https://example.org", headers: { Key: "secret" } }],
  ["unknown field", { name: "demo", command: "node", replace: true }],
] as const)("rejects %s without modifying the workspace", async (_reason, data) => {
  const { call, read } = await fixture();
  expect((await call("agents_add_mcp", data)).isError).toBe(true);
  expect(await read(configPath)).toBe(allTargets);
  await expect(read(".agents/.manifest.json")).rejects.toMatchObject({ code: "ENOENT" });
});

it("restores original TOML if enabling MCP reveals a malformed Codex config", async () => {
  const original = allTargets + "# preserve this comment\n[mcp]\nenabled = false\n";
  const { home, put, call, read } = await fixture(original);
  await put(join(home, ".codex/config.toml"), "invalid = [");
  expect((await call("agents_add_mcp", { name: "demo", command: "node" })).isError).toBe(true);
  expect(await read(configPath)).toBe(original);
  await expect(read("CLAUDE.md")).rejects.toMatchObject({ code: "ENOENT" });
});
