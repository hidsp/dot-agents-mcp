# Changelog

## [0.2.2] - 2026-12-29

- Use CLI ^1.4.2 for backup protection, stale skill cleanup and stable Continue output. Stage MCP registration with target writes and preserve the original configuration on failure.

## [0.2.1] - 2026-12-29

- Test against the CLI 1.4.0 SDK and include Cursor skill output paths in managed-path checks.
- Expand CI to Linux, macOS and Windows on Node 20, 22 and 24; clarify release compatibility.

## [0.2.0] - 2026-12-29

- Support all 12 dot-agents CLI 1.3.0 targets in the `agents_status` and `agents_sync` schemas. Use `target` for one agent or `targets` for a list. Omitting both keeps the existing behavior.
- Scope sync, dry runs and drift reports to the selected agents while preserving other outputs, backups and Codex ownership. Reject invalid or inactive selections before writing.
- Accept `profile` on status, sync and doctor. Mask profile credentials and YAML previews and check the new managed paths for links.
- Report the package version through `--version` and the MCP handshake. Test schema discovery and sync over both stdio and in-memory transports.
- Pin the CLI release archive in the lockfile and distribute the tested MCP tarball through GitHub Releases.

## [0.1.0] - 2026-12-26

Initial release of the ESM stdio server for Node.js 20 and later.

- Inspect six coding agent targets with `agents_status` and check or repair drift with `agents_doctor`.
- Apply `agents_sync` or preview unified diffs with sensitive MCP fields masked.
- Register stdio and HTTP servers using `agents_add_mcp` with duplicate protection and credential placeholders.
- Read a redacted TOML view at `agents://config` and request `audit-agent-setup` for a guided review.
- Select a workspace and Codex home, serialize requests, and enforce read-only sessions.
- Exercise the official MCP SDK over in-memory and stdio transports on Node 20 and 22.
