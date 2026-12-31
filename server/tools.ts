import { defineAgentTool, type AgentToolDefinition, type PluginSettings } from "@getpaseo/plugin/server";
import { z } from "zod";
import { PstackItemKindSchema } from "../shared/rpc";
import {
  DEFAULT_PSTACK_SETTINGS,
  POTETO_MODE_METADATA_KEY,
  PSTACK_PERSONA_LABEL,
  PSTACK_ROLE_LABEL,
  PSTACK_WORKER_LABEL,
  type PstackSettingsSchema,
  type PstackSettingsValues,
} from "../shared/settings";
import {
  getSpecialPaths,
  queryPstackCatalog,
  readPstackItem,
} from "./corpus";
import { buildWorkerKickoffPrompt } from "./prompts";
import {
  budgetEffortHint,
  discoverProviderCatalog,
  formatRoleModelSummary,
} from "./providers";
import { resolveWorkerRoute } from "./agent-profiles";
import { bindingIssue, roleSlots } from "../shared/profile-routing";

export const PSTACK_PARENT_META_KEY = "pstack.parentAgentId";
export const PSTACK_NOTIFY_META_KEY = "pstack.notifyOnFinish";
export const PSTACK_TITLE_META_KEY = "pstack.workerTitle";

/**
 * Keep every blocking MCP wait safely below common client/provider MCP deadlines
 * (Codex 60s, ACP/Go MCP clients 60s–5m) so tool calls never hit context deadline exceeded.
 */
const MAX_SAFE_WAIT_MS = 45_000;
const DEFAULT_SAFE_WAIT_MS = 25_000;

async function readSettingsOrDefault(
  settingsHandle: PluginSettings<typeof PstackSettingsSchema>,
): Promise<PstackSettingsValues> {
  try {
    const state = await settingsHandle.read();
    if (state.status === "ready") {
      return state.values;
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_PSTACK_SETTINGS;
}

function slugifyBranch(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `pstack/${cleaned || "worker"}-${suffix}`;
}

function clampWaitMs(requestedMs: number | undefined): { effectiveMs: number; clamped: boolean } {
  const raw = requestedMs ?? DEFAULT_SAFE_WAIT_MS;
  if (raw > MAX_SAFE_WAIT_MS) {
    return { effectiveMs: MAX_SAFE_WAIT_MS, clamped: true };
  }
  return { effectiveMs: Math.max(1000, raw), clamped: false };
}

function raceWithSignalAndTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ kind: "value"; value: T } | { kind: "timeout" } | { kind: "aborted" }> {
  if (signal?.aborted) {
    return Promise.resolve({ kind: "aborted" });
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (
      result: { kind: "value"; value: T } | { kind: "timeout" } | { kind: "aborted" },
    ) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    };
    const onAbort = () => finish({ kind: "aborted" });
    const timer = setTimeout(() => finish({ kind: "timeout" }), timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });

    promise.then(
      (value) => finish({ kind: "value", value }),
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function readTimelineSummary(
  paseo: Parameters<AgentToolDefinition["execute"]>[1]["paseo"],
  agentId: string,
): Promise<{ lastMessage: string | null; recentActivity: string[] }> {
  let lastMessage: string | null = null;
  const recentActivity: string[] = [];

  try {
    const page = await paseo.agents.ref(agentId).timeline.refetch({
      direction: "tail",
      limit: 12,
    });
    for (let i = page.entries.length - 1; i >= 0; i--) {
      const item = page.entries[i]?.item as
        | { type?: string; text?: string; name?: string; status?: string }
        | undefined;
      if (!item) continue;
      if (!lastMessage && item.type === "assistant_message" && typeof item.text === "string") {
        lastMessage = item.text;
      }
      if (recentActivity.length < 3 && item.type === "tool_call" && typeof item.name === "string") {
        recentActivity.push(`${item.name}${item.status ? ` (${item.status})` : ""}`);
      }
    }
  } catch {
    // timeline read is best-effort
  }

  return { lastMessage, recentActivity: recentActivity.reverse() };
}

export function createPstackAgentTools(
  settingsHandle: PluginSettings<typeof PstackSettingsSchema>,
): AgentToolDefinition[] {
  const pstackCatalogTool = defineAgentTool({
    name: "pstack_catalog",
    title: "Browse pstack catalog",
    description:
      "List or search bundled pstack playbooks (22), craft skills (36), engineering principles (24), subagent personas (2), guides, and the Paseo harness adapter.",
    input: z.object({
      kind: PstackItemKindSchema.optional().describe(
        "Filter by kind: playbook, skill, principle, persona, guide, adapter, or worker",
      ),
      query: z
        .string()
        .optional()
        .describe("Optional search keyword matched against name, title, category, and description"),
    }),
    async execute({ kind, query }) {
      const result = queryPstackCatalog({ kind, query });
      const settings = await readSettingsOrDefault(settingsHandle);
      const lines = [
        `pstack v${result.version} (${result.rootPath})`,
        `Totals: ${result.counts.playbook} playbooks, ${result.counts.skill} skills, ${result.counts.principle} principles, ${result.counts.persona} personas, ${result.counts.guide} guides`,
        `Active budget: ${settings.budget} (${budgetEffortHint(settings.budget)})`,
        `Matching items (${result.items.length}):`,
        ...result.items.map(
          (item) => `- [${item.kind}] ${item.name} (${item.category}): ${item.description}`,
        ),
      ];
      return {
        text: lines.join("\n"),
        structuredContent: {
          rootPath: result.rootPath,
          version: result.version,
          counts: result.counts,
          items: result.items,
        },
      };
    },
  });

  const pstackReadTool = defineAgentTool({
    name: "pstack_read",
    title: "Read pstack item",
    description:
      "Read the full markdown content and absolute local path of a pstack skill, playbook, principle, subagent persona, worker.md contract, guide, or the Paseo harness adapter.",
    input: z.object({
      kind: PstackItemKindSchema.describe(
        "Item kind: playbook, skill, principle, persona, guide, adapter, or worker",
      ),
      name: z
        .string()
        .min(1)
        .describe(
          "Item slug (e.g. 'poteto-mode', 'bug-fix', 'laziness-protocol', 'poteto-agent', 'comment-sicko', 'paseo', 'worker')",
        ),
    }),
    async execute({ kind, name }) {
      const { item, content } = readPstackItem(kind, name);
      return {
        text: `# ${item.title} (${item.kind}: ${item.name})\nPath: ${item.absolutePath}\n\n${content}`,
        structuredContent: {
          item,
          content,
        },
      };
    },
  });

  const pstackConfigTool = defineAgentTool({
    name: "pstack_config",
    title: "Inspect pstack model config",
    description:
      "Read the active Paseo pstack configuration (reasoning budget, per-role provider/model assignments) and optionally list live available Paseo providers and models.",
    input: z.object({
      includeProviders: z
        .boolean()
        .optional()
        .default(true)
        .describe("When true, also queries live available Paseo providers and their models"),
    }),
    async execute({ includeProviders }, { paseo }) {
      const settings = await readSettingsOrDefault(settingsHandle);
      const paths = getSpecialPaths();
      const catalog = includeProviders
        ? await discoverProviderCatalog(paseo)
        : { providers: [], profiles: [] };

      const lines = [
        `# Paseo Pstack Configuration`,
        `PSTACK_ROOT: ${paths.rootPath}`,
        `Paseo adapter: ${paths.adapterPath}`,
        `Reasoning budget: ${settings.budget} (${budgetEffortHint(settings.budget)})`,
        `Default worker permission mode: ${settings.defaultPermissionMode}${settings.applyModeToNewAgents ? " (also applied to new interactive agents)" : ""}`,
        `Default Poteto Mode for new agents: ${settings.defaultPotetoMode}`,
        ``,
        `## Role Models`,
        formatRoleModelSummary(settings),
      ];

      const issues = includeProviders ? roleSlots(settings.roleModels).flatMap(({ target, spec }) => {
        const reason = bindingIssue(spec, catalog.providers, catalog.profiles);
        return reason ? [{ target, spec, reason }] : [];
      }) : [];
      if (includeProviders) {
        if (issues.length) {
          lines.push("", "## Routing issues", ...issues.map((i) => `- ${i.target}: ${i.spec} (${i.reason})`));
        }
        if (catalog.profiles.length > 0) {
          lines.push(``, `## Paseo Agent Profiles`);
          for (const prof of catalog.profiles) {
            const target = prof.model ? `${prof.provider}/${prof.model}` : prof.provider;
            const extras = [prof.thinkingOptionId, prof.modeId].filter(Boolean).join(", ");
            lines.push(
              `- profile:${prof.id} (${prof.name}) -> ${target}${extras ? ` [${extras}]` : ""}` +
                (prof.notes ? " | When to use: " + JSON.stringify(prof.notes) : ""),
            );
          }
        }
        lines.push(``, `## Live Paseo Providers`);
        for (const p of catalog.providers) {
          const status = p.available ? p.status : `${p.status}${p.error ? `: ${p.error}` : ""}`;
          const modelPreview =
            p.models.length > 0
              ? p.models
                  .slice(0, 8)
                  .map((m) => m.spec)
                  .join(", ") + (p.models.length > 8 ? ` (+${p.models.length - 8} more)` : "")
              : "(no models listed)";
          lines.push(`- ${p.id} (${p.label}) [${status}]: ${modelPreview}`);
        }
      }

      return {
        text: lines.join("\n"),
        structuredContent: {
          settings,
          paths,
          providers: catalog.providers,
          profiles: catalog.profiles,
          issues,
        },
      };
    },
  });

  const pstackSpawnWorkerTool = defineAgentTool({
    name: "pstack_spawn_worker",
    title: "Spawn pstack worker agent",
    description:
      "Spawn a Paseo child worker agent for pstack workflows (poteto-agent delegate, comment-sicko reviewer, arena candidate, interrogate adversary, or swarm worker). Automatically prepends worker.md, persona rules, and Paseo harness adapter, resolves the role's configured Paseo provider/model or Agent Profile, supports optional Git worktree isolation, and notifies this agent automatically when the worker finishes (notifyOnFinish=true by default).",
    input: z.object({
      title: z.string().min(1).max(120).describe("Short human-readable worker title"),
      goal: z.string().min(1).describe("The operator's goal for this run"),
      task: z.string().min(1).describe("Concrete self-contained task brief for the worker"),
      persona: z
        .enum(["poteto-agent", "comment-sicko", "general"])
        .optional()
        .default("poteto-agent")
        .describe("Worker persona wrapper"),
      role: z
        .enum([
          "featureRefactoring",
          "bugFix",
          "perfIssue",
          "hillclimb",
          "judgmentProse",
          "swarmWorkers",
          "arenaRunners",
          "arenaCrossJudgePool",
          "interrogateReviewers",
        ])
        .optional()
        .describe("Profile routing role. Defaults to judgmentProse for comment-sicko and featureRefactoring otherwise."),
      seatIndex: z
        .number()
        .int()
        .min(0)
        .optional()
        .default(0)
        .describe("Zero-based panel seat index for arenaRunners / arenaCrossJudgePool / interrogateReviewers"),
      providerModel: z
        .string()
        .optional()
        .describe(
          "Only for user-requested overrides. Omit to honor role bindings and smart matching. Paseo provider/model or profile:<id> override (e.g. 'codex/gpt-5.4', 'profile:my-prof', or 'inherit-parent'). Overrides role config.",
        ),
      isolation: z
        .enum(["workspace", "worktree"])
        .optional()
        .default("workspace")
        .describe("Use 'worktree' for isolated parallel candidates/adversaries in a Git repo"),
      baseBranch: z
        .string()
        .optional()
        .describe("Optional Git base ref when isolation is 'worktree'"),
      readonly: z
        .boolean()
        .optional()
        .default(false)
        .describe("Instructs the worker not to modify repository files"),
      mode: z
        .string()
        .optional()
        .describe(
          "Optional permission mode override: 'inherit', 'default', 'accept-edits', 'auto', 'plan', 'full-access', or a provider-specific modeId. Defaults to plugin settings.",
        ),
      extraContext: z
        .string()
        .optional()
        .describe("Optional file pointers or prior attempt summary"),
      notifyOnFinish: z
        .boolean()
        .optional()
        .default(true)
        .describe(
          "When true (default), Paseo automatically wakes this parent agent with a completion summary when the worker finishes its turn, so you do not need to block or poll.",
        ),
      wait: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "Keep false (recommended) to fan out in parallel and receive automatic finish notifications. If true, waits for at most 45s to stay safely within MCP tool timeouts.",
        ),
      timeoutMs: z
        .number()
        .int()
        .min(1000)
        .max(600000)
        .optional()
        .default(DEFAULT_SAFE_WAIT_MS)
        .describe(
          "Requested wait slice in milliseconds when wait=true (clamped to 45000ms max to prevent MCP deadline errors).",
        ),
    }),
    async execute(input, { agent, paseo, signal }) {
      const state = await settingsHandle.read();
      if (state.status !== "ready") throw new Error(state.error);
      const role = input.role ?? (input.persona === "comment-sicko" ? "judgmentProse" : "featureRefactoring");
      const resolved = await resolveWorkerRoute(paseo, agent, state.values, { ...input, role });

      const kickoffPrompt = buildWorkerKickoffPrompt({
        persona: input.persona,
        goal: input.goal,
        task: input.task,
        readonly: input.readonly,
        extraContext: input.extraContext,
      });

      const labels: Record<string, string> = {
        [PSTACK_WORKER_LABEL]: "true",
        [PSTACK_ROLE_LABEL]: role,
        [PSTACK_PERSONA_LABEL]: input.persona,
      };
      const metadata: Record<string, boolean | string> = {
        [POTETO_MODE_METADATA_KEY]: input.persona === "poteto-agent",
        "pstack.workerRole": role,
        "pstack.workerPersona": input.persona,
        [PSTACK_TITLE_META_KEY]: input.title,
        [PSTACK_PARENT_META_KEY]: agent.id,
        [PSTACK_NOTIFY_META_KEY]: Boolean(input.notifyOnFinish && !input.wait),
        "pstack.workerSource": resolved.source,
        "pstack.workerProvider": resolved.providerSpec,
        ...(resolved.profileId ? {
          "pstack.workerProfile": resolved.profileName ?? resolved.profileId,
          "pstack.workerProfileId": resolved.profileId,
        } : {}),
      };

      const createOptions = {
        config: {
          provider: resolved.providerSpec,
          ...(resolved.modeId ? { modeId: resolved.modeId } : {}),
          ...(resolved.thinkingOptionId ? { thinkingOptionId: resolved.thinkingOptionId } : {}),
          ...(resolved.options ? { options: resolved.options } : {}),
          ...(resolved.systemPrompt ? { systemPrompt: resolved.systemPrompt } : {}),
        },
        cwd: agent.cwd,
        parent: agent.id,
        title: input.title,
        prompt: kickoffPrompt,
        labels,
        metadata,
        ...(input.isolation === "worktree"
          ? {
              worktree: {
                mode: "branch-off" as const,
                newBranch: slugifyBranch(input.title),
                ...(input.baseBranch ? { base: input.baseBranch } : {}),
              },
            }
          : {}),
      };

      const created =
        input.isolation === "workspace" && agent.workspaceId
          ? await paseo.workspaces.ref(agent.workspaceId).agents.create(createOptions)
          : await paseo.agents.create(createOptions);

      let status: string = created.status ?? "running";
      let lastMessage: string | null = null;
      let errorMessage: string | null = null;
      let timedOutSlice = false;

      if (input.wait) {
        const { effectiveMs } = clampWaitMs(input.timeoutMs);
        const raced = await raceWithSignalAndTimeout(
          created.waitForFinish(effectiveMs),
          effectiveMs + 2000,
          signal,
        );
        if (raced.kind === "value") {
          status = raced.value.status;
          lastMessage = raced.value.lastMessage ?? null;
          errorMessage = raced.value.error ?? null;
          if (status === "timeout") {
            timedOutSlice = true;
            status = "running";
          }
        } else {
          timedOutSlice = true;
          status = "running";
        }

        if (timedOutSlice && input.notifyOnFinish) {
          // Turn on auto-notify since the short wait slice ended while the worker is still running.
          void created
            .setMetadata({ [PSTACK_NOTIFY_META_KEY]: true })
            .catch(() => {});
        }
      }

      const summaryLines = [
        `Spawned pstack worker "${input.title}"`,
        `- agentId: ${created.id}`,
        `- workspaceId: ${created.workspaceId ?? "unknown"}`,
        `- cwd: ${created.cwd ?? agent.cwd}`,
        `- provider: ${resolved.providerSpec} (${resolved.source})${resolved.modeId ? ` | mode: ${resolved.modeId}` : ""}`,
        ...(resolved.profileId ? [`- profile: ${resolved.profileName} (profile:${resolved.profileId})`] : []),
        `- persona: ${input.persona} | role: ${role} | isolation: ${input.isolation}`,
        `- status: ${status}`,
      ];
      if (!input.wait && input.notifyOnFinish) {
        summaryLines.push(
          `- completion: automatic notification enabled — end your turn after spawning all workers and you will be woken when they finish, or call pstack_check_workers({ agentIds: [...], wait: false }) for an instant status check.`,
        );
      } else if (timedOutSlice) {
        summaryLines.push(
          `- note: still running after the safe wait slice; automatic completion notification is enabled so you can end your turn without polling.`,
        );
      }
      if (errorMessage) summaryLines.push(`- error: ${errorMessage}`);
      if (lastMessage) summaryLines.push(``, `## Worker Output`, lastMessage);

      return {
        text: summaryLines.join("\n"),
        structuredContent: {
          agentId: created.id,
          workspaceId: created.workspaceId,
          cwd: created.cwd ?? agent.cwd,
          provider: resolved.providerSpec,
          providerSource: resolved.source,
          modeId: resolved.modeId ?? null,
          profileName: resolved.profileName ?? null,
          profileId: resolved.profileId ?? null,
          thinkingOptionId: resolved.thinkingOptionId ?? null,
          persona: input.persona,
          role,
          isolation: input.isolation,
          status,
          stillRunning: timedOutSlice || status === "running" || status === "initializing",
          notifyOnFinish: Boolean(input.notifyOnFinish),
          lastMessage,
          error: errorMessage,
        },
      };
    },
  });

  const pstackCheckWorkersTool = defineAgentTool({
    name: "pstack_check_workers",
    title: "Check or wait on pstack workers",
    description:
      "Inspect status, pending permissions, recent activity, and latest output of Paseo worker agents spawned by pstack_spawn_worker. Prefer wait=false for instant snapshots (workers notify this agent automatically on completion). If wait=true, waits for a safe bounded slice (max 45s per call) so MCP tool calls never time out.",
    input: z.object({
      agentIds: z.array(z.string().min(1)).min(1).max(20).describe("Worker agent IDs to inspect"),
      wait: z
        .boolean()
        .optional()
        .default(false)
        .describe(
          "When true, waits up to a safe slice (max 45s) for currently running workers before returning their snapshot. Prefer wait=false or letting automatic completion notifications wake you.",
        ),
      timeoutMs: z
        .number()
        .int()
        .min(1000)
        .max(600000)
        .optional()
        .default(DEFAULT_SAFE_WAIT_MS)
        .describe(
          "Wait slice in milliseconds when wait=true (automatically clamped to 45000ms max to prevent MCP tool timeouts).",
        ),
    }),
    async execute({ agentIds, wait, timeoutMs }, { paseo, signal }) {
      const { effectiveMs, clamped } = clampWaitMs(timeoutMs);

      const results = await Promise.all(
        agentIds.map(async (agentId) => {
          const handle = paseo.agents.ref(agentId);
          try {
            // 1. Always read current snapshot first so already-settled / permission-blocked workers never block.
            let refreshed = await handle.refresh().catch(() => null);
            let snap = refreshed?.agent ?? null;
            let status: string = snap?.status ?? handle.status ?? "unknown";
            let lastMessage: string | null = null;
            let errorMessage: string | null = snap?.lastError ?? null;
            let pendingPermissionCount = snap?.pendingPermissions?.length ?? 0;
            let timedOutSlice = false;

            const isActivelyRunning =
              (status === "running" || status === "initializing") && pendingPermissionCount === 0;

            // 2. Only wait when requested AND the worker is actively running (not already idle/error/permission).
            if (wait && isActivelyRunning && !signal.aborted) {
              const raced = await raceWithSignalAndTimeout(
                handle.waitForFinish(effectiveMs),
                effectiveMs + 2000,
                signal,
              );

              if (raced.kind === "value") {
                const waited = raced.value;
                if (waited.status === "timeout") {
                  timedOutSlice = true;
                } else {
                  status = waited.status;
                }
                if (waited.lastMessage) lastMessage = waited.lastMessage;
                if (waited.error) errorMessage = waited.error;
              } else {
                timedOutSlice = true;
              }

              refreshed = await handle.refresh().catch(() => refreshed);
              snap = refreshed?.agent ?? snap;
              if (snap?.status) {
                status = snap.status;
              }
              pendingPermissionCount = snap?.pendingPermissions?.length ?? pendingPermissionCount;
              if (!errorMessage && snap?.lastError) {
                errorMessage = snap.lastError;
              }
            }

            // 3. Read recent timeline activity & fallback lastMessage when needed.
            const timeline = await readTimelineSummary(paseo, agentId);
            if (!lastMessage && timeline.lastMessage) {
              lastMessage = timeline.lastMessage;
            }

            const done =
              pendingPermissionCount === 0 &&
              status !== "running" &&
              status !== "initializing" &&
              !timedOutSlice;

            return {
              agentId,
              title: snap?.title ?? null,
              cwd: snap?.cwd ?? handle.cwd,
              provider: snap?.runtimeInfo?.provider ?? null,
              model: snap?.runtimeInfo?.model ?? null,
              profileName: snap?.metadata?.["pstack.workerProfile"] ?? null,
              profileId: snap?.metadata?.["pstack.workerProfileId"] ?? null,
              providerSource: snap?.metadata?.["pstack.workerSource"] ?? null,
              requestedProvider: snap?.metadata?.["pstack.workerProvider"] ?? null,
              status: pendingPermissionCount > 0 ? "waiting_permission" : status,
              done,
              pendingPermissions: pendingPermissionCount,
              recentActivity: timeline.recentActivity,
              lastMessage,
              error: errorMessage,
            };
          } catch (error) {
            return {
              agentId,
              title: null,
              cwd: null,
              provider: null,
              model: null,
              status: "error",
              done: true,
              pendingPermissions: 0,
              recentActivity: [] as string[],
              lastMessage: null,
              error: error instanceof Error ? error.message : String(error),
            };
          }
        }),
      );

      const stillRunningIds = results.filter((r) => !r.done).map((r) => r.agentId);
      const allDone = stillRunningIds.length === 0;

      const headerNotes: string[] = [];
      if (wait && clamped) {
        headerNotes.push(
          `Note: requested timeoutMs=${timeoutMs} was capped to ${effectiveMs}ms to stay safely within MCP tool-call deadlines.`,
        );
      }
      if (!allDone) {
        headerNotes.push(
          `Workers still in progress (${stillRunningIds.length}/${results.length}): ${stillRunningIds.join(", ")}. End your turn to be notified automatically when they finish, or re-check later with wait=false.`,
        );
      }

      const sections = results.map((r) => {
        const header = `### Worker ${r.agentId}${r.title ? ` (${r.title})` : ""}`;
        const meta = `Status: ${r.status} | Done: ${r.done} | Provider: ${r.provider ?? "?"}/${r.model ?? "?"} | CWD: ${r.cwd ?? "?"}`;
        const extras: string[] = [];
        if (r.profileId) extras.push(`Host profile: ${r.profileName} (profile:${r.profileId})`);
        if (r.providerSource) extras.push(`Route: ${r.providerSource} → ${r.requestedProvider}`);
        if (r.pendingPermissions > 0) {
          extras.push(
            `Pending permissions: ${r.pendingPermissions} (worker is paused waiting for approval)`,
          );
        }
        if (!r.done && r.recentActivity.length > 0) {
          extras.push(`Recent activity: ${r.recentActivity.join(" -> ")}`);
        }
        const body = r.error
          ? `Error: ${r.error}`
          : r.lastMessage
            ? r.lastMessage
            : "(no assistant message yet)";
        return [header, meta, ...extras, "", body].join("\n");
      });

      const textParts = headerNotes.length > 0 ? [headerNotes.join("\n"), "", ...sections] : sections;

      return {
        text: textParts.join("\n\n---\n\n"),
        structuredContent: {
          allDone,
          stillRunningIds,
          effectiveWaitMs: wait ? effectiveMs : 0,
          clampedTimeout: wait && clamped,
          workers: results,
        },
      };
    },
  });

  return [
    pstackCatalogTool,
    pstackReadTool,
    pstackConfigTool,
    pstackSpawnWorkerTool,
    pstackCheckWorkersTool,
  ];
}
