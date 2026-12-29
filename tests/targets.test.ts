import { join } from "node:path";
import { TARGETS } from "dot-agents-cli";
import { describe, expect, it } from "vitest";
import { allTargets, configPath, fixture } from "./client.js";

const expected = [
  "claude", "codex", "cursor", "windsurf", "cline", "copilot",
  "antigravity", "aider", "roo", "continue", "zed", "amazonq",
];

describe.each(["memory", "stdio"] as const)("%s target selection", mode => {
  it("advertises all 12 target IDs on both MCP tools", async () => {
    const { client } = await fixture(allTargets, mode);
    const { tools } = await client.listTools();
    expect(TARGETS).toEqual(expected);
    for (const name of ["agents_sync", "agents_status"]) {
      expect(tools.find(tool => tool.name === name)?.inputSchema.properties).toMatchObject({
        target: { type: "string", enum: expected },
        targets: { type: "array", minItems: 1, maxItems: 12, items: { type: "string", enum: expected } },
      });
    }
  });

  it("previews and writes only the requested outputs and reports their health", async () => {
    const { ok, read, put } = await fixture(allTargets, mode);
    const targets = ["aider", "zed"];
    const preview = await ok("agents_sync", { targets, dryRun: true });
    expect(preview).toMatchObject({
      changed: 3, backups: 0,
      files: [{ path: "CONVENTIONS.md" }, { path: ".aider.conf.yml", redacted: true }, { path: ".rules" }],
    });
    await expect(read(".rules")).rejects.toMatchObject({ code: "ENOENT" });
    await expect(read(".agents/.manifest.json")).rejects.toMatchObject({ code: "ENOENT" });
    expect(await ok("agents_sync", { targets })).toMatchObject({ changed: 3 });
    expect(await ok("agents_status", { targets })).toMatchObject({ synced: true });
    expect(await ok("agents_status")).toMatchObject({ synced: false });
    await put("CONVENTIONS.md", "Manual rule");
    expect(await ok("agents_status", { targets })).toMatchObject({ synced: false });
    expect(await ok("agents_sync", { target: "zed" })).toMatchObject({ changed: 0, backups: 0 });
    expect(await read("CONVENTIONS.md")).toBe("Manual rule");
    expect(await read(configPath)).toBe(allTargets);
    await expect(read("CLAUDE.md")).rejects.toMatchObject({ code: "ENOENT" });
  });
});

it.each(TARGETS)("supports %s as a single agent for status and sync", async target => {
  const { ok, read } = await fixture();
  expect(await ok("agents_status", { target })).toMatchObject({ synced: false, targets: [{ target, synced: false }] });
  const result = await ok("agents_sync", { targets: [target] });
  expect(result?.changed).toBeGreaterThan(0);
  expect(await ok("agents_status", { targets: [target] })).toMatchObject({
    synced: true, targets: [{ target, synced: true }],
  });
  const manifest = JSON.parse(await read(".agents/.manifest.json")) as { files: Record<string, { target: string }> };
  expect(new Set(Object.values(manifest.files).map(file => file.target))).toEqual(new Set([target]));
  expect(await ok("agents_sync", { target })).toMatchObject({ changed: 0 });
});

it.each([
  { target: "unknown" },
  { targets: ["zed", "unknown"] },
  { targets: [] },
  { targets: ["zed", "zed"] },
  { target: "zed", targets: ["roo"] },
  { targets: ["zed", "cursor"] },
])("rejects invalid or inactive selections %j without writing", async input => {
  const { call, read } = await fixture('[project]\ntargets = ["zed", "roo"]');
  for (const name of ["agents_sync", "agents_status"]) {
    expect((await call(name, input)).isError).toBe(true);
  }
  await expect(read(".rules")).rejects.toMatchObject({ code: "ENOENT" });
  await expect(read(".agents/.manifest.json")).rejects.toMatchObject({ code: "ENOENT" });
});

it("resolves the profile before selecting targets and applicable MCP servers", async () => {
  const { ok, call, read, put } = await fixture([
    "[project]", 'targets = ["cursor"]', "[profiles.work]", 'targets = ["roo", "continue", "amazonq"]',
    "[profiles.work.mcp.servers.build]", 'command = "node"', 'targets = ["roo"]',
  ].join("\n"));
  await put(".agents/profiles/work/policy.md", "Work only");
  expect((await call("agents_sync", { profile: "work", target: "cursor" })).isError).toBe(true);
  expect(await ok("agents_sync", { profile: "work", target: "roo" })).toMatchObject({ changed: 3 });
  expect(await read(".roo/rules/dot-agents.md")).toContain("Work only");
  expect(await ok("agents_status", { profile: "work", target: "roo" })).toMatchObject({
    synced: true, rules: 2, servers: 1, enabledServers: 1, mcpServers: [{ name: "build" }],
  });
  expect(await ok("agents_status", { profile: "work", target: "continue" })).toMatchObject({
    synced: false, servers: 0, enabledServers: 0, mcpServers: [],
  });
  await expect(read(".continue/mcpServers/dot-agents.yaml")).rejects.toMatchObject({ code: "ENOENT" });
});

it("preserves excluded Codex home settings and manifest ownership across partial syncs", async () => {
  const { ok, put, read, home } = await fixture(allTargets + '[mcp.servers.initial]\ncommand = "node"');
  const codex = join(home, ".codex/config.toml");
  await ok("agents_sync", { target: "codex" });
  const before = await read(codex);
  expect(before).toContain("[mcp_servers.initial]");
  await put(configPath, allTargets + '[mcp.servers.replacement]\ncommand = "node"');
  await ok("agents_sync", { target: "antigravity" });
  expect(await read(codex)).toBe(before);
  expect(JSON.parse(await read(".agents/.manifest.json"))).toMatchObject({
    codex: { managedServers: ["initial"] },
    files: { "AGENTS.md": { target: "codex" }, ".agent/mcp_config.json": { target: "antigravity" } },
  });
  await ok("agents_sync", { target: "codex" });
  expect(await read(codex)).not.toContain("[mcp_servers.initial]");
  expect(await read(codex)).toContain("[mcp_servers.replacement]");
});

it("keeps target selection subject to read-only mode", async () => {
  const { ok, call } = await fixture(allTargets, "read-only");
  expect(await ok("agents_sync", { target: "amazonq", dryRun: true })).toMatchObject({ changed: 1 });
  expect((await call("agents_sync", { targets: ["amazonq"] })).isError).toBe(true);
});
