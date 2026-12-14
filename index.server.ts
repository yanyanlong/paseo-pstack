import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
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
import { manageGlobalSkills } from "./server/global-skills";
import {
  buildActivePotetoModeSystemPrompt,
  buildAwarenessSystemPrompt,
} from "./server/prompts";
import { discoverProviders } from "./server/providers";
import { createPstackAgentTools } from "./server/tools";

export default function contribute(server: PluginServerContext) {
  const settingsHandle = server.registerSettings(pstackSettings);
  const agentTools = createPstackAgentTools(settingsHandle);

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
    const providers = await discoverProviders(paseo);
    return { providers };
  });

  server.handle(buildPromptRpc, async ({ kind, name, userArgs }) => {
    return buildInvocationPrompt(kind, name, userArgs);
  });

  server.handle(syncGlobalSkillsRpc, async ({ action }) => {
    return manageGlobalSkills(action);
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

  return () => {
    removeOpenHook();
  };
}
