import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  applyProfilesRpc,
  previewProfilesRpc,
  buildPromptRpc,
  catalogRpc,
  providersRpc,
  readItemRpc,
  syncGlobalSkillsRpc,
} from "./shared/rpc";
import {
  DEFAULT_PSTACK_SETTINGS,
  POTETO_MODE_METADATA_KEY,
  PSTACK_WORKER_LABEL,
  pstackSettings,
  type PstackSettingsValues,
} from "./shared/settings";
import {
  buildInvocationPrompt,
  getSpecialPaths,
  loadPstackCatalog,
  queryPstackCatalog,
  readPstackItem,
} from "./server/corpus";
import { applyProfiles, previewProfiles } from "./server/agent-profiles";
import { manageGlobalSkills } from "./server/global-skills";
import {
  buildActivePotetoModeSystemPrompt,
  buildAwarenessSystemPrompt,
} from "./server/prompts";
import {
  discoverProviderCatalog,
  discoverProviders,
  extractProviderId,
  resolveProviderModeId,
} from "./server/providers";
import {
  createPstackAgentTools,
  PSTACK_NOTIFY_META_KEY,
  PSTACK_PARENT_META_KEY,
  PSTACK_TITLE_META_KEY,
} from "./server/tools";

const MAX_NOTIFY_BODY_CHARS = 4000;

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(pstackSettings);
  const agentTools = createPstackAgentTools(settingsHandle);
  const notifiedTurnKeys = new Set<string>();

  // Warm the catalog on startup so any missing corpus error surfaces immediately in plugin logs.
  const initialCatalog = loadPstackCatalog(true);
  console.log(
    `[paseo-pstack] Loaded pstack v${initialCatalog.version} from ${initialCatalog.rootPath} ` +
      `(${initialCatalog.counts.playbook} playbooks, ${initialCatalog.counts.skill} skills, ${initialCatalog.counts.principle} principles)`,
  );

  async function currentSettings(): Promise<PstackSettingsValues> {
    try {
      const state = await settingsHandle.read();
      if (state.status === "ready") return state.values;
    } catch (error) {
      console.error("[paseo-pstack] Failed reading settings:", error);
    }
    return DEFAULT_PSTACK_SETTINGS;
  }

  server.handle(catalogRpc, async (input) => {
    return queryPstackCatalog(input);
  });

  server.handle(readItemRpc, async ({ kind, name }) => {
    return readPstackItem(kind, name);
  });

  server.handle(providersRpc, async (_input, { paseo }) => {
    return discoverProviderCatalog(paseo);
  });

  server.handle(previewProfilesRpc, async ({ action }, { paseo }) =>
    previewProfiles(paseo, await settingsHandle.read(), action),
  );
  server.handle(applyProfilesRpc, (input, { paseo }) =>
    applyProfiles(paseo, () => settingsHandle.read(), input),
  );

  server.handle(buildPromptRpc, async ({ kind, name, userArgs }) => {
    return buildInvocationPrompt(kind, name, userArgs);
  });

  server.handle(syncGlobalSkillsRpc, async ({ action }) => {
    return manageGlobalSkills(action);
  });

  const removeCreateHook = server.addHook("agent.create.before", async ({ request }, { paseo }) => {
    if (request.metadata?.[PSTACK_PARENT_META_KEY]) return;
    const settings = await currentSettings();
    if (!settings.applyModeToNewAgents || settings.defaultPermissionMode === "inherit") {
      return;
    }

    const providerId = extractProviderId(request.config.provider);
    const providers = await discoverProviders(paseo);
    const provider = providers.find((p) => p.id === providerId);
    if (!provider || !provider.modes || provider.modes.length === 0) {
      return;
    }

    // Do not override a non-default mode explicitly chosen by the caller/composer.
    const incomingMode = request.config.modeId;
    if (
      incomingMode &&
      provider.defaultModeId &&
      incomingMode.toLowerCase() !== provider.defaultModeId.toLowerCase()
    ) {
      return;
    }

    const resolvedModeId = resolveProviderModeId(provider, settings.defaultPermissionMode);
    if (!resolvedModeId || resolvedModeId === incomingMode) {
      return;
    }

    return {
      ...request,
      config: {
        ...request.config,
        modeId: resolvedModeId,
      },
    };
  });

  const removeOpenHook = server.addHook("agent.open.before", async ({ request }) => {
    if (request.purpose === "history") return;

    const isPstackWorker = request.labels[PSTACK_WORKER_LABEL] === "true";
    const metaValue = request.metadata[POTETO_MODE_METADATA_KEY];

    // Skip unrelated background helper agents unless explicitly flagged for pstack.
    if (request.background && !isPstackWorker && metaValue !== true) {
      return;
    }

    const settings = await currentSettings();
    const potetoModeActive =
      metaValue === true || (metaValue !== false && settings.defaultPotetoMode);

    const { rootPath } = getSpecialPaths();
    const nextEnv = {
      ...request.env,
      PSTACK_ROOT: rootPath,
    };

    const nextTools =
      request.capabilities.tools && settings.injectTools
        ? [...request.tools, ...agentTools]
        : request.tools;

    let nextPrompt = request.appendSystemPrompt;
    if (request.capabilities.appendSystemPrompt) {
      if (potetoModeActive) {
        nextPrompt = [
          ...(request.appendSystemPrompt ?? []),
          buildActivePotetoModeSystemPrompt(settings),
        ];
      } else if (settings.injectAwareness) {
        nextPrompt = [
          ...(request.appendSystemPrompt ?? []),
          buildAwarenessSystemPrompt(settings),
        ];
      }
    }

    return {
      ...request,
      env: nextEnv,
      tools: nextTools,
      ...(nextPrompt ? { appendSystemPrompt: nextPrompt } : {}),
    };
  });

  // Automatically wake parent agents when a spawned pstack worker completes its turn,
  // eliminating the need for long-blocking MCP wait calls that hit client deadlines.
  const removeTurnAfterHook = server.addHook("agent.turn.after", async (event, { paseo }) => {
    const worker = event.agent;
    if (worker.metadata[PSTACK_NOTIFY_META_KEY] !== true) return;

    const parentAgentId = worker.metadata[PSTACK_PARENT_META_KEY];
    if (typeof parentAgentId !== "string" || !parentAgentId.trim()) return;

    const dedupeKey = `${worker.id}:${event.turnId ?? "latest"}`;
    if (notifiedTurnKeys.has(dedupeKey)) return;
    notifiedTurnKeys.add(dedupeKey);
    if (notifiedTurnKeys.size > 500) {
      const oldest = notifiedTurnKeys.values().next().value;
      if (oldest) notifiedTurnKeys.delete(oldest);
    }

    const workerRef = paseo.agents.ref(worker.id);
    // Clear the one-shot notification flag so subsequent manual turns don't re-notify unexpectedly.
    void workerRef.setMetadata({ [PSTACK_NOTIFY_META_KEY]: false }).catch(() => {});

    let outputText = "";
    try {
      const page = await workerRef.timeline.refetch({
        direction: "tail",
        limit: 1,
        wholeTurns: true,
      });
      const turnEntries = event.turnId
        ? page.entries.filter((entry) => entry.turnId === event.turnId)
        : page.entries;
      const chunks: string[] = [];
      for (const entry of turnEntries) {
        const item = entry.item as { type?: string; text?: string } | undefined;
        if (item?.type === "assistant_message" && typeof item.text === "string" && item.text.trim()) {
          chunks.push(item.text.trim());
        }
      }
      outputText = chunks.join("\n\n");
    } catch (error) {
      console.error("[paseo-pstack] Failed reading finished worker timeline:", error);
    }

    const title =
      typeof worker.metadata[PSTACK_TITLE_META_KEY] === "string"
        ? worker.metadata[PSTACK_TITLE_META_KEY]
        : worker.title ?? worker.id;
    const outcomeKind = event.outcome.kind;
    const truncated = outputText.length > MAX_NOTIFY_BODY_CHARS;
    const preview = truncated
      ? `${outputText.slice(0, MAX_NOTIFY_BODY_CHARS)}\n\n…(truncated; call pstack_check_workers({ agentIds: ["${worker.id}"], wait: false }) for full output)`
      : outputText || "(no assistant message recorded)";

    const message = [
      `[pstack worker ${outcomeKind}] "${title}" (${worker.id})`,
      `Provider: ${worker.provider} | CWD: ${worker.cwd}`,
      ...(worker.metadata["pstack.workerProfile"]
        ? [`Host profile: ${worker.metadata["pstack.workerProfile"]} (${worker.metadata["pstack.workerProfileId"]})`]
        : []),
      ``,
      preview,
    ].join("\n");

    const parentRef = paseo.agents.ref(parentAgentId);
    try {
      await parentRef.send(message, { activeTurnBehavior: "queue" });
    } catch {
      try {
        await parentRef.send(message);
      } catch (sendError) {
        console.error(
          `[paseo-pstack] Failed notifying parent agent ${parentAgentId} for worker ${worker.id}:`,
          sendError,
        );
      }
    }
  });

  return () => {
    removeTurnAfterHook();
    removeOpenHook();
    removeCreateHook();
  };
}
