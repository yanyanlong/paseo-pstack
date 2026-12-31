import type { PstackSettingsValues } from "../shared/settings";
import { getSpecialPaths } from "./corpus";
import { formatRoleModelSummary } from "./providers";

const profileRouting = "For pstack workers, pass role and zero-based seatIndex for panels. Omit providerModel and mode so Host Agent Profiles and task matching apply. Only override for an explicit user choice. Use pstack_config({ includeProviders: true }) to inspect profile IDs, routing notes and health. Report broken bindings instead of silently switching agents.";

export function buildAwarenessSystemPrompt(settings: PstackSettingsValues): string {
  const paths = getSpecialPaths();
  return [
    `# Pstack (Paseo Global Engineering Workflow)`,
    `Pstack is installed globally on this Paseo daemon at \`${paths.rootPath}\` (also in \`$PSTACK_ROOT\`).`,
    `- Use \`pstack_catalog\` to browse/search all 22 playbooks, 36 craft skills (poteto-mode, arena, interrogate, swarm, architect, how, why, sharpen, reframe, blast-radius, no-comments, unslop, tdd, etc.), and 24 engineering principles.`,
    `- Use \`pstack_read\` to load any skill, playbook, principle, persona, or the Paseo harness adapter (\`kind: "adapter"\`, \`name: "paseo"\`).`,
    `- Use \`pstack_config\` to inspect the active reasoning budget (${settings.budget}) and per-role Paseo provider/model mappings.`,
    `- Use \`pstack_spawn_worker\` and \`pstack_check_workers\` to spawn multi-provider Paseo delegates (\`poteto-agent\`, \`comment-sicko\`, \`arena\`, \`interrogate\`, \`swarm\`), optionally isolated in Git worktrees. Workers notify you automatically when they finish (\`notifyOnFinish: true\` by default) — end your turn after fanning out workers instead of blocking in long waits, or call \`pstack_check_workers({ agentIds, wait: false })\` for an instant snapshot.`,
    profileRouting,
    `- When the user invokes a pstack skill or asks for poteto-mode rigor, read the Paseo adapter (${paths.adapterPath}) and the relevant skill/playbook before acting.`,
  ].join("\n");
}

export function buildActivePotetoModeSystemPrompt(settings: PstackSettingsValues): string {
  const paths = getSpecialPaths();
  return [
    `# Poteto Mode ACTIVE (Paseo Pstack)`,
    `Poteto Mode is turned ON for this session. Follow pstack engineering discipline on every turn:`,
    `1. Read \`${paths.adapterPath}\` (or \`pstack_read({ kind: "adapter", name: "paseo" })\`) for Paseo tool/model mappings.`,
    `2. Read \`${paths.potetoModePath}\` (or \`pstack_read({ kind: "skill", name: "poteto-mode" })\`) in full, match each non-trivial task to a playbook, read its steps via \`pstack_read({ kind: "playbook", name: "<slug>" })\`, and track every step.`,
    `3. Read the leaf \`principle-*\` skill via \`pstack_read({ kind: "principle", name: "<slug>" })\` before citing any principle that shaped a decision.`,
    `4. Non-negotiables: restate goal and smallest change first; name the data shape before writing code; prove changes work against the real artifact; keep prose unslopped, short, and declarative; strip unnecessary comments before review; spawn fresh delegates via \`pstack_spawn_worker\` with \`worker.md\` prepended.`,
    `5. Bundled corpus root: \`${paths.rootPath}\` | Worker contract: \`${paths.workerPath}\`.`,
    ``,
    `## Active Paseo Role Models`,
    profileRouting,
    formatRoleModelSummary(settings),
  ].join("\n");
}

export function buildWorkerKickoffPrompt(options: {
  persona: "poteto-agent" | "comment-sicko" | "general";
  goal: string;
  task: string;
  readonly?: boolean;
  extraContext?: string;
}): string {
  const paths = getSpecialPaths();
  const lines: string[] = [
    `Read ${paths.workerPath} before anything else.`,
    ``,
    `Paseo harness adapter: read ${paths.adapterPath} for Paseo-specific mappings (PSTACK_ROOT=${paths.rootPath}).`,
  ];

  if (options.persona === "poteto-agent") {
    lines.push(
      `Persona: poteto-agent. Read ${paths.potetoModePath} in full before doing any work, including its inline Principles index. Read any leaf principle skill you apply.`,
    );
  } else if (options.persona === "comment-sicko") {
    const sickoPath = `${paths.rootPath}/agents/comment-sicko.md`;
    lines.push(
      `Persona: comment-sicko. Read ${sickoPath} in full and follow it strictly. Your very first output line must be: Yes... Ha ha ha... Yes!`,
    );
  }

  if (options.readonly) {
    lines.push(
      `Constraint: READ-ONLY mode. Do not modify, create, or delete repository files. Report findings only.`,
    );
  }

  lines.push(``, `## Goal`, options.goal.trim(), ``, `## Task`, options.task.trim());

  if (options.extraContext?.trim()) {
    lines.push(``, `## Context`, options.extraContext.trim());
  }

  return lines.join("\n");
}
