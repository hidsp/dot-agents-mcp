import { symlink, unlink } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { allTargets, configPath, fixture } from "./client.js";

it("reports missing PATH executables and variable names without secret values, including after fix", async () => {
  const { ok, call } = await fixture(allTargets + [
    "[mcp.servers.test]",
    'command = "missing-tool-unique"',
    'env = { FIRST = "${TEST_SET}", SECOND = "${TEST_UNSET}" }',
  ].join("\n"));
  vi.stubEnv("TEST_SET", "private-credential");
  vi.stubEnv("TEST_UNSET", undefined);
  try {
    const report = await ok("agents_doctor", { fix: true });
    expect(report).toMatchObject({
      healthy: false,
      checked: { servers: 1, envReferences: 2 },
      issues: [{ category: "env", variable: "TEST_UNSET" }, { category: "executable", server: "test" }],
    });
    const data = JSON.stringify(await call("agents_doctor"));
    expect(data).not.toContain("private-credential");
    expect(data).not.toContain("TEST_SET");
  } finally {
    vi.unstubAllEnvs();
  }
});

it("masks literal secrets from both sides of config diffs, the resource, and tool responses", async () => {
  const { client, call, put, home } = await fixture(allTargets + [
    "[mcp.servers.local]",
    'command = "node"',
    'args = ["private-argument"]',
    'env = { TOKEN = "private-env", REF = "${SOME_TOKEN}" }',
    "[mcp.servers.docs]",
    'transport = "http"',
    'url = "https://example.org/private-url"',
    'headers = { Authorization = "private-header" }',
  ].join("\n"));
  await put(join(home, ".codex/config.toml"), 'unrelated = "private-home"');
  await put(".mcp.json", '{"mcpServers":{"old":{"command":"private-command"}}}');
  const config = await client.readResource({ uri: "agents://config" });
  expect(JSON.stringify(config)).toContain("${SOME_TOKEN}");
  const preview = await call("agents_sync", { dryRun: true });
  expect(JSON.stringify(preview)).toContain("--- a/.mcp.json");
  expect(JSON.stringify(preview)).toContain("redacted");
  const results = [config, preview, await call("agents_status"), await call("agents_doctor"), await call("agents_sync")];
  expect(JSON.stringify(results)).not.toContain("private-");
});

it("does not echo invalid config text or local paths in MCP errors", async () => {
  const { call, dir, client } = await fixture("secret = 'do-not-echo");
  const error = await call("agents_doctor");
  expect(error.isError).toBe(true);
  expect(JSON.stringify(error)).not.toContain("do-not-echo");
  expect(JSON.stringify(error)).not.toContain(dir);
  await expect(client.readResource({ uri: "agents://config" })).rejects.toThrow("Missing or invalid");
});

it("checks nested workspaces and rejects requests outside the launch root", async () => {
  const { put, ok, call, home } = await fixture();
  await put("child/" + configPath, '[project]\ntargets = ["windsurf"]');
  expect(await ok("agents_status", { dir: "child" })).toMatchObject({ targets: [{ target: "windsurf" }] });
  for (const dir of ["..", home]) {
    expect((await call("agents_sync", { dir })).isError).toBe(true);
  }
  expect((await call("agents_status")).isError).not.toBe(true);
});

it("refuses a linked target parent and a linked rule source", async () => {
  const { dir, call, home, put, read } = await fixture();
  await symlink(home, join(dir, ".github"), "junction");
  expect((await call("agents_sync")).isError).toBe(true);
  await expect(read(join(home, "copilot-instructions.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await unlink(join(dir, ".github"));
  await put(configPath, allTargets + '[rules]\nfiles = ["linked/rule.md"]');
  await put(join(home, "rule.md"), "private");
  await symlink(home, join(dir, ".agents/rules/linked"), "junction");
  expect((await call("agents_sync", { dryRun: true })).isError).toBe(true);
});

it("permits previews but enforces read-only mode on every mutation", async () => {
  const { ok, call, read } = await fixture(allTargets, "read-only");
  expect(await ok("agents_sync", { dryRun: true })).toMatchObject({ dryRun: true });
  expect(await ok("agents_doctor")).toMatchObject({ healthy: false });
  expect((await call("agents_doctor", { fix: true })).isError).toBe(true);
  expect((await call("agents_sync")).isError).toBe(true);
  expect((await call("agents_add_mcp", { name: "test", command: "node" })).isError).toBe(true);
  expect(await read(configPath)).toBe(allTargets);
  await expect(read("CLAUDE.md")).rejects.toMatchObject({ code: "ENOENT" });
});

it("only removes unmodified orphan outputs on repair", async () => {
  const { ok, put, read } = await fixture();
  await ok("agents_sync");
  await put(configPath, '[project]\ntargets = ["cline"]');
  await put("AGENTS.md", "Edited");
  const report = await ok("agents_doctor", { fix: true });
  expect(report).toMatchObject({ repairs: { preserved: ["AGENTS.md"], removed: expect.arrayContaining([".windsurfrules"]) } });
  expect(await read("AGENTS.md")).toBe("Edited");
  await expect(read(".windsurfrules")).rejects.toMatchObject({ code: "ENOENT" });
});

it("scopes reports and repairs to a profile without revealing profile or YAML credentials", async () => {
  const { ok, read, put, client, call } = await fixture([
    '[project]', 'targets = ["zed"]', '[profiles.ci]', 'targets = ["continue"]',
    '[profiles.ci.mcp.servers.test]', 'command = "node"', 'args = ["private-arg"]',
    'env = { TOKEN = "private-token" }',
  ].join("\n"));
  const file = ".continue/mcpServers/dot-agents.yaml";
  await put(".agents/profiles/ci/policy.md", "Run checks.");
  await put(file, "previous: private-value");
  const resource = await client.readResource({ uri: "agents://config" });
  expect(JSON.stringify(resource)).not.toContain("private-");
  const profile = "ci";
  const preview = await ok("agents_sync", { profile, dryRun: true });
  expect(JSON.stringify(preview)).not.toContain("private-");
  expect(preview?.files).toContainEqual(expect.objectContaining({ path: file, redacted: true }));
  expect(await ok("agents_status", { profile })).toMatchObject({
    rules: 2, enabledServers: 1, targets: [{ target: "continue", synced: false }],
  });
  expect(await ok("agents_doctor", { profile, fix: true })).toMatchObject({ healthy: true });
  expect(await read(".continue/rules/dot-agents.md")).toContain("Run checks.");
  await expect(read(".rules")).rejects.toMatchObject({ code: "ENOENT" });
  expect((await call("agents_sync", { profile: "unknown" })).isError).toBe(true);
});

it.each([".agent", ".roo", ".continue", ".aider.conf.yml"])("refuses linked %s paths", async path => {
  const { dir, call, home, read } = await fixture();
  await symlink(home, join(dir, path), "junction");
  expect((await call("agents_sync")).isError).toBe(true);
  await expect(read("CLAUDE.md")).rejects.toMatchObject({ code: "ENOENT" });
});

it("rejects linked Cursor skill output paths before preview or sync", async () => {
  const { dir, call, home, put, read } = await fixture(allTargets + '\n[skills]\nenabled = true\n');
  await put(".cursor/rules/unrelated.md", "Keep this.");
  await symlink(home, join(dir, ".cursor/rules/skill-check.mdc"), "junction");
  expect((await call("agents_sync", { dryRun: true })).isError).toBe(true);
  expect((await call("agents_sync")).isError).toBe(true);
  expect(await read(".cursor/rules/unrelated.md")).toBe("Keep this.");
});
