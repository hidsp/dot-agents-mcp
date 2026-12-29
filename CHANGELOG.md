# Changelog

## Unreleased - CLI 1.3.0 compatibility

- Test the 0.1.0 server source with the 12-agent SDK over both transports.
- Accept a profile name for status, sync and doctor. Mask profile credentials and YAML previews.
- Check new managed paths for links and support a standalone `--version` flag.
- Preserve the original npm package and GitHub tag.

## [0.1.0] - 2026-12-26

Initial release of the ESM stdio server for Node.js 20 and later.

- Inspect six coding agent targets with `agents_status` and check or repair drift with `agents_doctor`.
- Apply `agents_sync` or preview unified diffs with sensitive MCP fields masked.
- Register stdio and HTTP servers using `agents_add_mcp` with duplicate protection and credential placeholders.
- Read a redacted TOML view at `agents://config` and request `audit-agent-setup` for a guided review.
- Select a workspace and Codex home, serialize requests, and enforce read-only sessions.
- Exercise the official MCP SDK over in-memory and stdio transports on Node 20 and 22.
