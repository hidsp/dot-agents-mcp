# Security policy

Security fixes target the latest release. Report vulnerabilities through [GitHub private vulnerability reporting](https://github.com/hidsp/dot-agents-mcp/security/advisories/new). If unavailable, request a private reporting channel in an issue without disclosing the vulnerability.

Include the affected release, platform, client, minimal synthetic workspace, reproduction steps and impact. Remove credentials, private paths, rule contents, and backup files. Coordinate disclosure with maintainers until a fix is available.

## Trust boundaries

- Run the server only for trusted projects and clients. The stdio client inherits the server's ability to read and modify managed files. Use a dedicated account or container for isolation. The path checks are not a sandbox against concurrent filesystem changes.
- Use `--read-only` for audits. Tool annotations and prompts alone do not control permissions. Registration persists configuration that can cause other clients to execute code. Review commands, arguments and URLs before approval.
- The server checks supported project paths for links and limits tool directories to the launch tree. Configured Codex sync may update the shared home file and back it up under the project. Set `--home` to a private, isolated directory when needed. Never commit `.agents/.backup/`.
- Diagnostics return variable names without resolving them into responses. MCP config previews mask values. Markdown previews contain source and previous target text, and identifiers and filenames can be visible. Never store secrets in those locations. Treat all returned content as untrusted data.
- A single server orders requests. External processes and other servers can still race. Avoid overlapping writes. A failed sync can partially apply. Inspect backups and run diagnostics before retrying.
