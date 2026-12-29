# dot-agents-mcp

[![MCP on npm](https://img.shields.io/npm/v/dot-agents-mcp?label=MCP)](https://www.npmjs.com/package/dot-agents-mcp)
[![CI](https://img.shields.io/github/actions/workflow/status/hidsp/dot-agents-mcp/ci.yml?branch=main&label=CI)](https://github.com/hidsp/dot-agents-mcp/actions/workflows/ci.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-2864b0)](LICENSE)

Ask your editor which agent files are out of date and see the proposed diff before it writes anything. This local [dot-agents](https://github.com/hidsp/dot-agents) server exposes four tools over MCP stdio.

![Install the CLI and MCP server, register the local server with Cursor and discover four tools.](assets/terminal.gif)

<details>
<summary>Connect Cursor and test the server · Copy commands</summary>

Use Node.js 20 or newer in a fresh, trusted project. This example installs both packages globally.

```sh
npm i -g dot-agents-cli dot-agents-mcp
dot-agents init --preset minimal --target cursor
dot-agents mcp add local --command dot-agents-mcp
dot-agents mcp test local
```

The test starts the server over stdio. Look for `1 of 1 passed` and four tools. Restart Cursor to load the generated `.cursor/mcp.json`.

</details>

For audits, start the server with `--read-only`. In a trusted workspace, the [same tools](#tools) can apply changes, repair drift and register MCP servers.

## Quick start

For a project-local installation with Node.js 20 or newer, install the [CLI](https://github.com/hidsp/dot-agents/releases/tag/v1.4.2) and [MCP server](https://github.com/hidsp/dot-agents-mcp/releases/tag/v0.2.2) together. Version 0.2.2 stages server registration and target updates together.

```sh
npm install --save-dev \
  https://github.com/hidsp/dot-agents/releases/download/v1.4.2/dot-agents-cli-1.4.2.tgz \
  https://github.com/hidsp/dot-agents-mcp/releases/download/v0.2.2/dot-agents-mcp-0.2.2.tgz
npx dot-agents-mcp --version
```

1. If the project has no `.agents/config.toml`, run `npx dot-agents init --preset team`. Review the imported sources and generated files.
2. Add the matching client entry below. Restart the client and confirm it lists four tools.
3. Try the built-in `audit-agent-setup` prompt, or ask "Check sync health, preview changes, and wait for approval before writing."

The process uses its working directory as the workspace root. Set `--dir` to the project path if your client starts elsewhere. For an audit-only connection append `"--read-only"` to the arguments. There is no network listener. Standard output is reserved for MCP JSON-RPC during a session.

## Connect a client

Launch from the project root. Merge entries into the existing tables. Keep unrelated servers. Use the same JSON structure for other clients that accept `mcpServers`, including Windsurf and Cline.

### Claude Code / `.mcp.json`

```json
{
  "mcpServers": {
    "dot-agents": {
      "command": "node",
      "args": ["node_modules/dot-agents-mcp/dist/cli.js", "--dir", "."]
    }
  }
}
```

### Cursor / `.cursor/mcp.json`

```json
{
  "mcpServers": {
    "dot-agents": {
      "command": "node",
      "args": ["node_modules/dot-agents-mcp/dist/cli.js", "--dir", "."]
    }
  }
}
```

### Codex / `~/.codex/config.toml`

```toml
[mcp_servers.dot-agents]
command = "node"
args = ["node_modules/dot-agents-mcp/dist/cli.js", "--dir", "."]
```

**Keep the connection across syncs.** If the project generates these client files, declare the connection in `.agents/config.toml` too. Otherwise the next sync can overwrite a hand-added entry in a generated file. Check for an existing entry first.

```toml
[mcp.servers.dot-agents]
command = "node"
args = ["node_modules/dot-agents-mcp/dist/cli.js", "--dir", "."]
```

## Tools

Every tool accepts an optional `dir`. It defaults to `"."` and may select a project beneath the launch root. Each returns structured content and the same JSON as text. A rejected request sets `isError`. A completed diagnostic with issues returns `healthy: false`.

| Tool | Additional input | Result |
| --- | --- | --- |
| `agents_status` | Optional `profile` and `target` or `targets` | Per-target sync health, rule and skill counts, MCP server names, transports and enabled counts |
| `agents_doctor` | Optional `profile`, `fix` defaults to `false` | Drift, missing executables, unset variable names, and repair results |
| `agents_sync` | Optional `profile` and `target` or `targets`, `dryRun` defaults to `false` | Change and backup counts, affected paths, actions, and unified preview diffs when requested |
| `agents_add_mcp` | `name`, `transport` and transport options below | Registration and sync summary. A duplicate name requires `force: true` |

### Select agents for one request

Omit the selectors to use every agent enabled by the project or profile. Pass `target` for one agent or `targets` for a nonempty list of distinct IDs from the [agent table](#dot-agents-ecosystem). The tools reject unknown or inactive targets and requests that supply both selectors. A selection leaves `.agents/config.toml` unchanged.

For example, check Roo Code in a project where it is enabled. Send these arguments to `agents_status`.

```json
{ "target": "roo" }
```

To preview just the Antigravity and Continue outputs of a configured `work` profile, call `agents_sync` with these arguments.

```json
{ "profile": "work", "targets": ["antigravity", "continue"], "dryRun": true }
```

After reviewing the preview, repeat the same request with `dryRun` set to `false`. Only selected outputs and their manifest entries change. Excluded Codex settings retain their ownership information. The SDK still validates the full active configuration before filtering. Status reports sync health and applicable MCP servers for the selection, with rule and skill counts for the active workspace.

### Inspect and repair

Call `agents_sync` with `{"dryRun":true}` before applying a change. Markdown diffs show actual rule and skill text. MCP JSON and shared Codex TOML previews compare server names and field names, excluding values and unrelated settings. A change limited to hidden fields can produce an empty diff with a note.

Use `agents_doctor` with `{"fix":true}` to re-sync, restore missing source directories, remove unchanged manifest-owned outputs for removed targets, and run diagnostics again. It cannot supply credentials or install missing executables. Edit rules in `.agents/rules/` with your editor, then sync. This server does not expose a general file writer.

`agents_status`, `agents_sync` and `agents_doctor` also accept a `profile` name. All 12 agents receive rules when selected. Claude Code, Cursor, Google Antigravity and Roo Code receive skills. These four plus OpenAI Codex CLI and Continue receive MCP settings. YAML previews are masked.

### Register a local server

```json
{
  "name": "docs",
  "transport": "stdio",
  "command": "node",
  "args": ["scripts/docs-server.js"],
  "env": { "DOCS_TOKEN": "${DOCS_TOKEN}" }
}
```

### Register a remote server

```json
{
  "name": "search",
  "transport": "http",
  "url": "https://example.org/mcp",
  "headers": { "Authorization": "Bearer ${SEARCH_TOKEN}" }
}
```

`stdio` is the default. Environment and header values must be variable placeholders. Headers also accept a `Bearer ` prefix. Use HTTP(S) endpoints without credentials, queries or fragments. Registration enables MCP sync and rewrites TOML using the upstream serializer, which can remove comments. It never runs the command or contacts the endpoint. Clients can run registered commands later. Review every proposed command and endpoint.

## Resource and prompt

- `agents://config` reads the launch project's validated config as normalized TOML. It masks launch commands, arguments, URLs, working directories, server descriptions, and literal environment and header values. It retains variable references and project settings. Do not write this display view back to disk.
- `audit-agent-setup` asks the client to inspect, preview, obtain approval, repair, and verify. Approval instructions in a prompt are guidance. Use `--read-only` to enforce a write restriction.

## Scope and safety

`dot-agents-mcp [--dir project] [--home directory] [--read-only]`

Use `dot-agents-mcp --version` to print the package version without starting a session.

- `--home` selects the home used for shared Codex settings. It defaults to the process user's home. Use a separate home for isolated testing. Passing a home through tool arguments is unsupported.
- The server serializes operations within one process, including reads, because projects can share Codex settings. Avoid concurrent external edits. Separate processes do not share a lock.
- Writes use the upstream backup and per-file atomic replacement behavior. A failed multi-file sync may require another sync. Inspect `.agents/.backup/` locally and keep it out of version control.
- Use only trusted workspaces. This is a local tool with the permissions of its host. See [SECURITY.md](SECURITY.md).

## Development

```sh
git clone https://github.com/hidsp/dot-agents-mcp.git
cd dot-agents-mcp
bash scripts/install.sh
npm run typecheck
npm run lint
npm test
npm run build
node dist/cli.js --dir . --read-only
```

The install script uses `npm ci`. The lockfile pins the CLI release archive and checks its integrity. Use `npm ci` directly on systems without Bash.

`npm test` builds the CLI before running Vitest. Tests use the official SDK client over linked in-memory transports and a spawned stdio process, with isolated project and home directories. CI checks Node 20, 22 and 24 on Linux, Windows and macOS. The tag workflow checks the version, tests the package and attaches a tarball to a draft GitHub release. npm publication is separate.

### Embed in a TypeScript host

```ts
import { createServer } from "dot-agents-mcp";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = createServer({ dir: process.cwd(), readOnly: true });
await server.connect(new StdioServerTransport());
```

## dot-agents Ecosystem

[![CLI on npm](https://img.shields.io/npm/v/dot-agents-cli?label=CLI)](https://www.npmjs.com/package/dot-agents-cli)
[![CLI in HOL Registry](https://img.shields.io/badge/HOL_Registry-CLI-1a7f64)](https://hol.org/registry/plugins)
[![MCP on Glama](https://img.shields.io/badge/Glama-MCP-6750a4)](https://glama.ai/mcp/servers/@hidsp/dot-agents-mcp)
[![Indexed on TensorBlock MCP Index](https://mcp-index.tensorblock.co/v1/servers/github-hidsp-dot-agents-mcp-9844960d/badge.svg)](https://www.tensorblock.co/mcp/servers/github-hidsp-dot-agents-mcp-9844960d)
[MCP Inspector](https://glama.ai/mcp/inspector)

| Project | Role |
| --- | --- |
| [dot-agents](https://github.com/hidsp/dot-agents) | CLI and TypeScript SDK for rules, skills, profiles and MCP configuration |
| [dot-agents-mcp](https://github.com/hidsp/dot-agents-mcp) | Companion MCP server for inspection, previews and repairs over stdio |
| [dot-agents-starter-fullstack](https://github.com/hidsp/dot-agents-starter-fullstack) | Next.js and TypeScript starter with project rules and CI checks |
| [dot-agents-pack-security](https://github.com/hidsp/dot-agents-pack-security) | Installable security rules, audit skill and disabled scanner template |

**CLI 1.4.2** supports 12 agents. The companion server is **dot-agents-mcp 0.2.2**.

| Agent | Target | Rule file |
| --- | --- | --- |
| Claude Code | `claude` | `CLAUDE.md` |
| OpenAI Codex CLI | `codex` | `AGENTS.md` |
| Cursor | `cursor` | `.cursor/rules/dot-agents.mdc` |
| Windsurf | `windsurf` | `.windsurfrules` |
| Cline | `cline` | `.clinerules` |
| GitHub Copilot | `copilot` | `.github/copilot-instructions.md` |
| Google Antigravity | `antigravity` | `.agent/rules/dot-agents.md` |
| Aider | `aider` | `CONVENTIONS.md` |
| Roo Code | `roo` | `.roo/rules/dot-agents.md` |
| Continue | `continue` | `.continue/rules/dot-agents.md` |
| Zed AI | `zed` | `.rules` |
| Amazon Q Developer | `amazonq` | `.amazonq/rules/dot-agents.md` |

[CLI commands](https://github.com/hidsp/dot-agents#cli-reference) include `init`, `sync`, `status`, `diff`, `doctor --fix`, `install <source>`, `update`, `profile list`, `profile create <name>`, `add mcp <name> --command <cmd>` and `completion <shell>`. Use `--profile <name>` with `sync`, `status`, `diff` or `doctor`. The last three also support `--json`.

## License

[MIT](LICENSE)
