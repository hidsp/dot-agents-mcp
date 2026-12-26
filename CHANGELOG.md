# Changelog

## [0.1.0] - 2026-12-26

Initial release of the ESM stdio server for Node.js 20 and later.

- Inspect six coding agent targets with `agents_status` and check or repair drift with `agents_doctor`.
- Apply `agents_sync` or preview unified diffs with sensitive MCP fields masked.
- Register stdio and HTTP servers using `agents_add_mcp` with duplicate protection and credential placeholders.
- Read a redacted TOML view at `agents://config` and request `audit-agent-setup` for a guided review.
- Select a workspace and Codex home, serialize requests, and enforce read-only sessions.
- Exercise the official MCP SDK over in-memory and stdio transports on Node 20 and 22.
