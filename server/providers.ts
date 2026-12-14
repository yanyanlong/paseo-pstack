import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { PstackBudget, PstackSettingsValues } from "../shared/settings";

type PaseoApi = PluginHandlerContext["paseo"];

export interface DiscoveredProviderModel {
  id: string;
  label: string;
  spec: string;
}

export interface DiscoveredProvider {
  id: string;
  label: string;
  available: boolean;
  models: DiscoveredProviderModel[];
}

export async function discoverProviders(paseo: PaseoApi): Promise<DiscoveredProvider[]> {
  const results: DiscoveredProvider[] = [];
  try {
    const snap = await paseo.providers.snapshot();
    const providers = Array.isArray(snap.entries) ? snap.entries : [];

    for (const provider of providers) {
      const id = String(provider.provider);
      const label =
        typeof provider.label === "string" && provider.label.trim().length > 0
          ? provider.label
          : id;
      const available =
        Boolean(provider.enabled) &&
        provider.status !== "unavailable" &&
        provider.status !== "error";

      const models: DiscoveredProviderModel[] = [];
      const seen = new Set<string>();

      // Use snapshot models if already populated
      const snapModels = Array.isArray(provider.models) ? provider.models : [];
      for (const m of snapModels) {
        const modelId = typeof m?.id === "string" ? m.id : "";
        if (!modelId || seen.has(modelId)) continue;
        seen.add(modelId);
        const modelLabel = typeof m.label === "string" && m.label.trim() ? m.label : modelId;
        models.push({
          id: modelId,
          label: modelLabel,
          spec: `${id}/${modelId}`,
        });
      }

      // If snapshot has no models yet and provider is available, try listModels
      if (available && models.length === 0) {
        try {
          const listed = await paseo.providers.listModels(provider.provider);
          const listedModels = Array.isArray(listed.models) ? listed.models : [];
          for (const m of listedModels) {
            const modelId = typeof m?.id === "string" ? m.id : "";
            if (!modelId || seen.has(modelId)) continue;
            seen.add(modelId);
            const modelLabel = typeof m.label === "string" && m.label.trim() ? m.label : modelId;
            models.push({
              id: modelId,
              label: modelLabel,
              spec: `${id}/${modelId}`,
            });
          }
        } catch {
          // Non-fatal: some providers may not enumerate models cleanly
        }
      }

      results.push({ id, label, available, models });
    }
  } catch (error) {
    console.error("[paseo-pstack] Failed to discover providers:", error);
  }

  return results;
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

export async function resolveEffectiveProviderSpec(
  paseo: PaseoApi,
  callingAgentId: string,
  callingProvider: string,
  requestedSpec: string,
): Promise<{ providerSpec: string; source: string }> {
  const trimmed = requestedSpec.trim();
  if (trimmed && trimmed !== "inherit-parent" && trimmed !== "auto") {
    return { providerSpec: trimmed, source: "configured" };
  }

  // Try to read exact parent provider/model from runtimeInfo
  try {
    const refreshed = await paseo.agents.ref(callingAgentId).refresh();
    const runtime = refreshed?.agent?.runtimeInfo;
    const provider = runtime?.provider || callingProvider;
    const model = runtime?.model;
    if (provider && model) {
      return { providerSpec: `${provider}/${model}`, source: "parent-runtime" };
    }
    if (provider) {
      const providers = await discoverProviders(paseo);
      const match = providers.find((p) => p.id === provider);
      if (match && match.models.length > 0) {
        return { providerSpec: match.models[0].spec, source: "parent-provider-default" };
      }
      return { providerSpec: provider, source: "parent-provider" };
    }
  } catch {
    // Fallback below
  }

  return { providerSpec: callingProvider, source: "parent-fallback" };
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
