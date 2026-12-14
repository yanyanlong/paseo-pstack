import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type {
  PaseoProfileSummary,
  ProviderModelOption,
  ProviderSummary,
} from "../shared/rpc";
import type { PstackBudget, PstackSettingsValues } from "../shared/settings";

type PaseoApi = PluginHandlerContext["paseo"];

interface RawAgentProfile {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  provider: string;
  model?: string;
  modeId?: string;
  thinkingOptionId?: string;
  options?: Record<string, unknown>;
  systemPrompt?: string;
  notes?: string;
}

export interface DiscoveredProviderCatalog {
  providers: ProviderSummary[];
  profiles: PaseoProfileSummary[];
}

export async function discoverRawProfiles(paseo: PaseoApi): Promise<RawAgentProfile[]> {
  try {
    const res = await paseo.config.get();
    const list = (res?.config as { agentProfiles?: unknown } | undefined)?.agentProfiles;
    if (!Array.isArray(list)) return [];
    const profiles: RawAgentProfile[] = [];
    for (const item of list) {
      if (!item || typeof item !== "object") continue;
      const p = item as Record<string, unknown>;
      if (typeof p.id !== "string" || typeof p.name !== "string" || typeof p.provider !== "string") {
        continue;
      }
      profiles.push({
        id: p.id,
        name: p.name,
        ...(typeof p.icon === "string" ? { icon: p.icon } : {}),
        ...(typeof p.color === "string" ? { color: p.color } : {}),
        provider: p.provider,
        ...(typeof p.model === "string" ? { model: p.model } : {}),
        ...(typeof p.modeId === "string" ? { modeId: p.modeId } : {}),
        ...(typeof p.thinkingOptionId === "string" ? { thinkingOptionId: p.thinkingOptionId } : {}),
        ...(p.options && typeof p.options === "object" && !Array.isArray(p.options)
          ? { options: p.options as Record<string, unknown> }
          : {}),
        ...(typeof p.systemPrompt === "string" ? { systemPrompt: p.systemPrompt } : {}),
        ...(typeof p.notes === "string" ? { notes: p.notes } : {}),
      });
    }
    return profiles;
  } catch (error) {
    console.error("[paseo-pstack] Failed to read agentProfiles from daemon config:", error);
    return [];
  }
}

export async function discoverProviders(paseo: PaseoApi): Promise<ProviderSummary[]> {
  const results: ProviderSummary[] = [];
  try {
    const snap = await paseo.providers.snapshot();
    const providers = Array.isArray(snap.entries) ? snap.entries : [];

    for (const provider of providers) {
      if (!provider.enabled) continue;

      const id = String(provider.provider);
      const label =
        typeof provider.label === "string" && provider.label.trim().length > 0
          ? provider.label
          : id;
      const status =
        provider.status === "ready" ||
        provider.status === "loading" ||
        provider.status === "error" ||
        provider.status === "unavailable"
          ? provider.status
          : "unavailable";
      const available = status !== "unavailable" && status !== "error";

      const shownModels = Array.isArray(provider.shownModels)
        ? provider.shownModels.filter((m): m is string => typeof m === "string")
        : undefined;

      const models: ProviderModelOption[] = [];
      const seen = new Set<string>();

      const pushModel = (m: {
        id?: unknown;
        label?: unknown;
        legacy?: unknown;
        isDefault?: unknown;
        isSelectable?: unknown;
        thinkingOptions?: unknown;
      }) => {
        if (m.isSelectable === false) return;
        const modelId = typeof m.id === "string" ? m.id : "";
        if (!modelId || seen.has(modelId)) return;
        seen.add(modelId);
        const modelLabel = typeof m.label === "string" && m.label.trim() ? m.label : modelId;
        const thinkingOptions = Array.isArray(m.thinkingOptions)
          ? m.thinkingOptions
              .filter(
                (t): t is { id: string; label: string; isDefault?: boolean } =>
                  Boolean(t && typeof t === "object" && typeof (t as { id?: unknown }).id === "string"),
              )
              .map((t) => ({
                id: t.id,
                label: typeof t.label === "string" && t.label.trim() ? t.label : t.id,
                ...(typeof t.isDefault === "boolean" ? { isDefault: t.isDefault } : {}),
              }))
          : undefined;

        models.push({
          id: modelId,
          label: modelLabel,
          spec: `${id}/${modelId}`,
          ...(typeof m.legacy === "boolean" ? { legacy: m.legacy } : {}),
          ...(typeof m.isDefault === "boolean" ? { isDefault: m.isDefault } : {}),
          ...(thinkingOptions && thinkingOptions.length > 0 ? { thinkingOptions } : {}),
        });
      };

      const snapModels = Array.isArray(provider.models) ? provider.models : [];
      for (const m of snapModels) {
        pushModel(m);
      }

      if (available && models.length === 0) {
        try {
          const listed = await paseo.providers.listModels(provider.provider);
          const listedModels = Array.isArray(listed.models) ? listed.models : [];
          for (const m of listedModels) {
            pushModel(m);
          }
        } catch {
          // Non-fatal: some providers may not enumerate models cleanly
        }
      }

      results.push({
        id,
        label,
        available,
        status,
        ...(typeof provider.error === "string" && provider.error.trim()
          ? { error: provider.error }
          : {}),
        ...(shownModels && shownModels.length > 0 ? { shownModels } : {}),
        models,
      });
    }
  } catch (error) {
    console.error("[paseo-pstack] Failed to discover providers:", error);
  }

  return results;
}

export async function discoverProviderCatalog(paseo: PaseoApi): Promise<DiscoveredProviderCatalog> {
  const [providers, rawProfiles] = await Promise.all([
    discoverProviders(paseo),
    discoverRawProfiles(paseo),
  ]);
  const profiles: PaseoProfileSummary[] = rawProfiles.map((p) => ({
    id: p.id,
    name: p.name,
    ...(p.icon ? { icon: p.icon } : {}),
    ...(p.color ? { color: p.color } : {}),
    provider: p.provider,
    ...(p.model ? { model: p.model } : {}),
    ...(p.modeId ? { modeId: p.modeId } : {}),
    ...(p.thinkingOptionId ? { thinkingOptionId: p.thinkingOptionId } : {}),
    ...(p.notes ? { notes: p.notes } : {}),
  }));
  return { providers, profiles };
}

export function resolveRoleSpec(
  settings: PstackSettingsValues,
  role: string | undefined,
  seatIndex = 0,
): string {
  const rm = settings.roleModels;
  switch (role) {
    case "featureRefactoring":
    case "feature":
    case "refactoring":
      return rm.featureRefactoring;
    case "bugFix":
    case "bug-fix":
      return rm.bugFix;
    case "perfIssue":
    case "perf-issue":
      return rm.perfIssue;
    case "hillclimb":
      return rm.hillclimb;
    case "judgmentProse":
    case "judgment":
    case "prose":
    case "comment-sicko":
      return rm.judgmentProse;
    case "swarmWorkers":
    case "swarm":
      return rm.swarmWorkers;
    case "arenaRunners":
    case "arena":
      return rm.arenaRunners[seatIndex] ?? rm.arenaRunners[0] ?? "inherit-parent";
    case "arenaCrossJudgePool":
    case "arena-judge":
      return rm.arenaCrossJudgePool[seatIndex] ?? rm.arenaCrossJudgePool[0] ?? "inherit-parent";
    case "interrogateReviewers":
    case "interrogate":
      return rm.interrogateReviewers[seatIndex] ?? rm.interrogateReviewers[0] ?? "inherit-parent";
    default:
      return "inherit-parent";
  }
}

export interface ResolvedWorkerConfig {
  providerSpec: string;
  modeId?: string;
  thinkingOptionId?: string;
  options?: Record<string, unknown>;
  systemPrompt?: string;
  profileName?: string;
  source: string;
}

export async function resolveEffectiveWorkerConfig(
  paseo: PaseoApi,
  callingAgentId: string,
  callingProvider: string,
  requestedSpec: string,
): Promise<ResolvedWorkerConfig> {
  const trimmed = requestedSpec.trim();

  // 1. Paseo Agent Profile ("profile:<id>")
  if (trimmed.startsWith("profile:")) {
    const profileId = trimmed.slice("profile:".length);
    const profiles = await discoverRawProfiles(paseo);
    const profile = profiles.find((p) => p.id === profileId);
    if (profile) {
      const providerSpec = profile.model
        ? `${profile.provider}/${profile.model}`
        : profile.provider;
      return {
        providerSpec,
        ...(profile.modeId ? { modeId: profile.modeId } : {}),
        ...(profile.thinkingOptionId ? { thinkingOptionId: profile.thinkingOptionId } : {}),
        ...(profile.options ? { options: profile.options } : {}),
        ...(profile.systemPrompt ? { systemPrompt: profile.systemPrompt } : {}),
        profileName: profile.name,
        source: `paseo-profile:${profile.name}`,
      };
    }
  }

  // 2. Explicit provider/model spec
  if (trimmed && trimmed !== "inherit-parent" && trimmed !== "auto") {
    return { providerSpec: trimmed, source: "configured" };
  }

  // 3. Inherit parent agent's live runtime configuration
  try {
    const refreshed = await paseo.agents.ref(callingAgentId).refresh();
    const runtime = refreshed?.agent?.runtimeInfo;
    const provider = runtime?.provider || callingProvider;
    const model = runtime?.model;
    const thinkingOptionId = runtime?.thinkingOptionId ?? undefined;
    const modeId = runtime?.modeId ?? undefined;

    if (provider && model) {
      return {
        providerSpec: `${provider}/${model}`,
        ...(thinkingOptionId ? { thinkingOptionId } : {}),
        ...(modeId ? { modeId } : {}),
        source: "parent-runtime",
      };
    }
    if (provider) {
      const providers = await discoverProviders(paseo);
      const match = providers.find((p) => p.id === provider);
      if (match && match.models.length > 0) {
        const preferred = pickPrimaryModel(match);
        return {
          providerSpec: preferred ? preferred.spec : match.models[0].spec,
          source: "parent-provider-default",
        };
      }
      return { providerSpec: provider, source: "parent-provider" };
    }
  } catch {
    // Fallback below
  }

  return { providerSpec: callingProvider, source: "parent-fallback" };
}

export function pickPrimaryModel(provider: ProviderSummary): ProviderModelOption | null {
  if (provider.models.length === 0) return null;
  if (provider.shownModels && provider.shownModels.length > 0) {
    const byId = new Map(provider.models.map((m) => [m.id, m]));
    for (const id of provider.shownModels) {
      const found = byId.get(id);
      if (found) return found;
    }
  }
  const explicitDefault = provider.models.find((m) => m.isDefault);
  if (explicitDefault) return explicitDefault;
  const nonLegacy = provider.models.find((m) => m.legacy !== true);
  return nonLegacy ?? provider.models[0];
}

export function formatRoleModelSummary(settings: PstackSettingsValues): string {
  const rm = settings.roleModels;
  return [
    `budget: ${settings.budget}`,
    `feature, refactoring: ${rm.featureRefactoring}`,
    `bug-fix: ${rm.bugFix}`,
    `perf-issue: ${rm.perfIssue}`,
    `hillclimb: ${rm.hillclimb}`,
    `judgment and prose: ${rm.judgmentProse}`,
    `swarm workers: ${rm.swarmWorkers}`,
    `arena runners: ${rm.arenaRunners.join(", ")}`,
    `arena cross-judge pool: ${rm.arenaCrossJudgePool.join(", ")}`,
    `interrogate reviewers: ${rm.interrogateReviewers.join(", ")}`,
  ].join("\n");
}

export function budgetEffortHint(budget: PstackBudget): string {
  switch (budget) {
    case "large":
      return "xhigh";
    case "medium":
      return "high";
    case "small":
      return "medium";
  }
}
