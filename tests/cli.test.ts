import pkg from "../package.json" with { type: "json" };
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";

it("ships the Node shebang and keeps help and option errors off stdout", async () => {
  expect((await readFile("dist/cli.js", "utf8")).startsWith("#!/usr/bin/env node\n")).toBe(true);
  for (const flag of ["--help", "--unknown"]) {
    const result = spawnSync(process.execPath, ["dist/cli.js", flag], { encoding: "utf8" });
    expect(result.status).toBe(flag === "--help" ? 0 : 1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain("Usage: dot-agents-mcp");
  }
}, 15000);

it("emits exactly one JSON-RPC response line per initialize request", () => {
  const request = {
    jsonrpc: "2.0", id: 1, method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  };
  const result = spawnSync(process.execPath, ["dist/cli.js"], {
    encoding: "utf8", input: JSON.stringify(request) + "\n", timeout: 5000,
  });
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout.trim().split("\n")).toHaveLength(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    jsonrpc: "2.0", id: 1, result: { serverInfo: { name: "dot-agents-mcp" } },
  });
}, 15000);

it("prints the server version without starting stdio", () => {
  const result = spawnSync(process.execPath, ["dist/cli.js", "--version"], { encoding: "utf8" });
  expect(result.status).toBe(0);
  expect(result.stdout.trim()).toBe(pkg.version);
  expect(result.stderr).toBe("");
});
