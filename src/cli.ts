#!/usr/bin/env node
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer, SERVER_VERSION } from "./server.js";

const usage = "Usage: dot-agents-mcp [--dir project] [--home directory] [--read-only] [--version]";

try {
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      home: { type: "string" },
      "read-only": { type: "boolean" },
      version: { type: "boolean", short: "v" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.version) {
    console.log(SERVER_VERSION);
  } else if (values.help) {
    console.error(usage);
  } else {
    const server = createServer({ dir: values.dir, home: values.home, readOnly: values["read-only"] });
    await server.connect(new StdioServerTransport());
  }
} catch {
  console.error("Could not start dot-agents-mcp. " + usage);
  process.exitCode = 1;
}
