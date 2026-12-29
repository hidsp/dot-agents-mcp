import pkg from "../package.json" with { type: "json" };
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig, RULE_PATHS, TARGETS } from "dot-agents-cli";
import { allTargets, fixture } from "./client.js";

describe.each(["memory", "stdio"] as const)("%s MCP transport", mode => {
  it("negotiates capabilities and lists four tools, one resource and one prompt", async () => {
    const { client, errors } = await fixture(allTargets, mode);
    expect(client.getServerVersion()).toMatchObject({ name: "dot-agents-mcp", version: pkg.version });
    expect((await client.listTools()).tools.map(tool => tool.name).sort()).toEqual([
      "agents_add_mcp", "agents_doctor", "agents_status", "agents_sync",
    ]);
    expect((await client.listResources()).resources).toMatchObject([{ uri: "agents://config", mimeType: "application/toml" }]);
    expect((await client.listPrompts()).prompts).toMatchObject([{ name: "audit-agent-setup" }]);
    expect(errors).toEqual([]);
  });

  it("previews, syncs and repairs 12 targets, registers both transports, reads config and audits", async () => {
    const { client, ok, put, read, home, errors } = await fixture(allTargets, mode);
    expect(await ok("agents_status")).toMatchObject({ synced: false, rules: 1, skills: 1, servers: 0 });
    const preview = await ok("agents_sync", { dryRun: true });
    expect(preview).toMatchObject({ dryRun: true, changed: 22, backups: 0 });
    expect(JSON.stringify(preview)).toContain("--- a/CLAUDE.md");
    expect(JSON.stringify(preview)).toContain("+++ b/CLAUDE.md");
    expect(JSON.stringify(preview)).toContain("+Run tests before merging.");
    for (const file of ["CLAUDE.md", ".agents/.manifest.json", ".mcp.json"]) {
      await expect(read(file)).rejects.toMatchObject({ code: "ENOENT" });
    }
    expect(await ok("agents_sync")).toMatchObject({ dryRun: false, changed: 22 });
    expect(await read(".cursor/rules/skill-check.mdc")).toContain("Review the diff.");
    for (const file of ["CLAUDE.md", "AGENTS.md", ".cursor/rules/dot-agents.mdc", ...Object.values(RULE_PATHS)]) {
      expect(await read(file)).toContain("Run tests before merging.");
    }
    expect(await ok("agents_sync")).toMatchObject({ changed: 0, files: [] });
    expect(await ok("agents_status")).toMatchObject({
      synced: true, targets: TARGETS.map(target => ({ target, synced: true })),
    });
    await put(".clinerules", "Manual edit");
    expect(await ok("agents_doctor")).toMatchObject({ healthy: false, issues: [{ category: "drift", path: ".clinerules" }] });
    expect(await read(".clinerules")).toBe("Manual edit");
    expect(await ok("agents_doctor", { fix: true })).toMatchObject({ healthy: true, repairs: { synced: 1 } });
    expect(await read(".clinerules")).toContain("Run tests");

    expect(await ok("agents_add_mcp", { name: "local", command: "node", args: ["tool.js"] }))
      .toMatchObject({ name: "local", transport: "stdio", replaced: false });
    expect(await ok("agents_add_mcp", { name: "docs", transport: "http", url: "https://example.org/mcp" }))
      .toMatchObject({ transport: "http", sync: { changed: 6 } });
    expect(JSON.parse(await read(".mcp.json"))).toMatchObject({
      mcpServers: { local: { command: "node" }, docs: { type: "http", url: "https://example.org/mcp" } },
    });
    expect(await read(".cursor/mcp.json")).toContain("tool.js");
    expect(await read(join(home, ".codex/config.toml"))).toContain("[mcp_servers.docs]");
    expect(await ok("agents_status")).toMatchObject({ synced: true, servers: 2, enabledServers: 2 });
    const resource = await client.readResource({ uri: "agents://config" });
    const item = resource.contents[0];
    const text = item && "text" in item ? item.text : undefined;
    if (typeof text !== "string") throw new Error("Missing TOML resource");
    expect(parseConfig(text).mcp.servers).toMatchObject({ local: { transport: "stdio" }, docs: { transport: "http" } });
    const prompt = await client.getPrompt({ name: "audit-agent-setup" });
    expect(prompt.messages[0]?.role).toBe("user");
    for (const word of ["agents_doctor", "agents_status", "agents_sync", "dryRun: true", "approval"]) {
      expect(JSON.stringify(prompt)).toContain(word);
    }
    expect(errors).toEqual([]);
  }, 15000);
});
