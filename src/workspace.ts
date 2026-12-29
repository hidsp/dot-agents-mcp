import { lstat, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, relative, resolve, sep } from "node:path";
import {
  AGENTS_DIR, AIDER_CONFIG, BACKUP_DIR, CLAUDE_MARKDOWN, CLAUDE_MCP, CODEX_CONFIG, CODEX_MARKDOWN,
  CONFIG_FILE, CURSOR_MCP, CURSOR_RULE, EXTRA_MCP, MANIFEST_FILE, PROFILES_DIR, RULE_PATHS, RULES_DIR, SKILLS_DIR,
  isErrnoException, isPathInside, loadConfig, loadSkills, skillOutputPath,
  type DotAgentsConfig, type ProjectContext,
} from "dot-agents-cli";

export interface ServerOptions {
  dir?: string;
  home?: string;
  readOnly?: boolean;
}

export class RequestError extends Error {}

export interface Workspace extends ProjectContext {
  config: DotAgentsConfig;
  original: string;
}

function inside(base: string, candidate: string): void {
  if (base !== candidate && !isPathInside(base, candidate)) {
    throw new RequestError("Choose a workspace inside the launch directory.");
  }
}

// Check each component, including dangling links that realpath alone would miss.
async function checkPath(root: string, name: string): Promise<void> {
  const full = resolve(root, name);
  inside(root, full);
  let current = root;
  for (const part of relative(root, full).split(sep)) {
    current = join(current, part);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !(info.isDirectory() || info.isFile())) {
        throw new RequestError("Refusing a linked or special file in a managed path.");
      }
    } catch (error) {
      if (isErrnoException(error, "ENOENT")) return;
      throw error;
    }
  }
}

async function openWorkspace(options: ServerOptions, dir: string): Promise<Workspace> {
  const base = resolve(options.dir ?? process.cwd());
  const requested = resolve(base, dir);
  inside(base, requested);
  const root = await realpath(requested);
  inside(await realpath(base), root);
  const homeDir = resolve(options.home ?? homedir());
  await checkPath(root, join(AGENTS_DIR, CONFIG_FILE));
  let loaded;
  try {
    loaded = await loadConfig(root);
  } catch {
    throw new RequestError("Missing or invalid .agents/config.toml. Initialize with dot-agents init or check its schema.");
  }
  return { root, homeDir, config: loaded.config, original: loaded.text };
}

export async function checkManagedPaths({ root, homeDir, config, profile }: Workspace): Promise<void> {
  const paths = [BACKUP_DIR, MANIFEST_FILE, RULES_DIR, SKILLS_DIR].map(name => join(AGENTS_DIR, name));
  if (profile) paths.push(join(AGENTS_DIR, PROFILES_DIR, profile));
  const rules = join(root, AGENTS_DIR, RULES_DIR);
  for (const rule of config.rules.files) {
    const file = resolve(rules, rule.replaceAll("\\", "/"));
    inside(rules, file);
    paths.push(file);
  }
  for (const target of config.project.targets) {
    switch (target) {
      case "claude":
        paths.push(CLAUDE_MARKDOWN, CLAUDE_MCP);
        break;
      case "cursor":
        paths.push(CURSOR_RULE, CURSOR_MCP);
        break;
      case "codex":
        paths.push(CODEX_MARKDOWN);
        await checkPath(homeDir, CODEX_CONFIG);
        break;
      default:
        paths.push(RULE_PATHS[target]);
        if (target === "aider") paths.push(AIDER_CONFIG);
        if (target === "antigravity" || target === "roo" || target === "continue") paths.push(EXTRA_MCP[target]);
    }
  }
  for (const path of paths) await checkPath(root, path);
  const destinations = config.project.targets.filter(target =>
    target === "claude" || target === "roo" || target === "antigravity" || target === "cursor");
  if (destinations.length === 0) return;
  for (const skill of await loadSkills(root, config)) {
    for (const target of destinations) {
      await checkPath(root, skillOutputPath(target, skill.name));
    }
  }
}

// One queue per server: even disjoint workspaces can share Codex home settings.
export function workspaceQueue(options: ServerOptions) {
  let tail = Promise.resolve();
  return function enqueue<T>(dir: string, write: boolean, work: (ws: Workspace) => Promise<T>): Promise<T> {
    const task = tail.then(async () => {
      if (write && options.readOnly) throw new RequestError("Server is read-only. Use diagnostics or dryRun.");
      const workspace = await openWorkspace(options, dir);
      return work(workspace);
    });
    tail = task.then(() => undefined, () => undefined);
    return task;
  };
}
