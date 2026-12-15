import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type {
  PaseoProfileSummary,
  ProviderModeOption,
  ProviderModelOption,
  ProviderSummary,
} from "../shared/rpc";
import type {
  PstackBudget,
  PstackPermissionMode,
  PstackSettingsValues,
} from "../shared/settings";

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

function normalizeModeEntry(raw: unknown): ProviderModeOption | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (typeof m.id !== "string" || !m.id.trim()) return null;
  return {
    id: m.id,
    label: typeof m.label === "string" && m.label.trim() ? m.label : m.id,
    ...(typeof m.description === "string" && m.description.trim()
      ? { description: m.description }
      : {}),
    ...(typeof m.icon === "string" && m.icon.trim() ? { icon: m.icon } : {}),
    ...(typeof m.permissionTier === "string" && m.permissionTier.trim()
      ? { permissionTier: m.permissionTier }
      : {}),
    ...(typeof m.isUnattended === "boolean" ? { isUnattended: m.isUnattended } : {}),
  };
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

      const defaultModeId =
        typeof provider.defaultModeId === "string" && provider.defaultModeId.trim()
          ? provider.defaultModeId
          : undefined;

      const modes: ProviderModeOption[] = [];
      const snapModes = Array.isArray(provider.modes) ? provider.modes : [];
      for (const rawMode of snapModes) {
        const parsed = normalizeModeEntry(rawMode);
        if (parsed) modes.push(parsed);
      }

      if (available && modes.length === 0) {
        try {
          const listedModes = await paseo.providers.listModes(provider.provider);
          const arr = Array.isArray(listedModes.modes) ? listedModes.modes : [];
          for (const rawMode of arr) {
            const parsed = normalizeModeEntry(rawMode);
            if (parsed) modes.push(parsed);
          }
        } catch {
          // Some providers expose no modes
        }
      }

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
                  Boolean(
                    t && typeof t === "object" && typeof (t as { id?: unknown }).id === "string",
                  ),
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
        ...(defaultModeId ? { defaultModeId } : {}),
        ...(modes.length > 0 ? { modes } : {}),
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

/**
 * Maps a universal pstack permission mode (or raw provider modeId) to a modeId
 * actually supported by the target Paseo provider. Returns undefined when the
 * provider exposes no compatible mode so session creation never rejects.
 */
export function resolveProviderModeId(
  provider: ProviderSummary | undefined,
  desiredMode: string | undefined,
): string | undefined {
  if (!provider || !desiredMode) return undefined;
  const trimmed = desiredMode.trim();
  if (!trimmed || trimmed === "inherit") return undefined;

  const modes = provider.modes ?? [];
  if (modes.length === 0) return undefined;

  const lower = trimmed.toLowerCase();
  const findByIds = (ids: readonly string[]) => {
    for (const candidate of ids) {
      const hit = modes.find((m) => m.id.toLowerCase() === candidate);
      if (hit) return hit.id;
    }
    return undefined;
  };

  // 1. Exact ID match
  const exact = modes.find((m) => m.id.toLowerCase() === lower);
  if (exact) return exact.id;

  // 2. Semantic tier / alias mapping across providers (Antigravity, Codex, Claude, OMP, OpenCode, etc.)
  switch (lower) {
    case "full-access": {
      const unattended = modes.find((m) => m.isUnattended === true);
      if (unattended) return unattended.id;
      return findByIds([
        "full-access",
        "full",
        "bypasspermissions",
        "bypass",
        "yolo",
        "dontask",
      ]);
    }
    case "plan": {
      const planning = modes.find((m) => m.permissionTier === "planning");
      if (planning) return planning.id;
      return findByIds(["plan", "architect", "readonly"]);
    }
    case "accept-edits": {
      const hit = findByIds(["accept-edits", "acceptedits", "auto-review", "write"]);
      if (hit) return hit;
      const moderate = modes.find(
        (m) => m.permissionTier === "moderate" && m.id.toLowerCase() !== "plan",
      );
      return moderate?.id;
    }
    case "auto": {
      const hit = findByIds(["auto", "auto-review", "accept-edits", "acceptedits", "build"]);
      if (hit) return hit;
      const moderate = modes.find(
        (m) => m.permissionTier === "moderate" && m.id.toLowerCase() !== "plan",
      );
      return moderate?.id;
    }
    case "default": {
      const hit = findByIds(["default", "ask", "build"]);
      if (hit) return hit;
      if (provider.defaultModeId) return provider.defaultModeId;
      const safe = modes.find(
        (m) => m.permissionTier === "safe" && m.id.toLowerCase() !== "plan",
      );
      return safe?.id ?? modes[0]?.id;
    }
    default:
      return undefined;
  }
}

export function extractProviderId(providerSpec: string): string {
  const slash = providerSpec.indexOf("/");
  return slash > 0 ? providerSpec.slice(0, slash) : providerSpec;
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
  defaultPermissionMode: PstackPermissionMode,
  explicitMode?: string,
): Promise<ResolvedWorkerConfig> {
  const trimmed = requestedSpec.trim();
  const providers = await discoverProviders(paseo);

  const applyModeResolution = (
    base: ResolvedWorkerConfig,
    parentModeId?: string,
  ): ResolvedWorkerConfig => {
    const targetProviderId = extractProviderId(base.providerSpec);
    const targetProvider = providers.find((p) => p.id === targetProviderId);

    // Priority:
    // 1. Explicit `mode` argument on pstack_spawn_worker (when not "inherit")
    if (explicitMode && explicitMode.trim() && explicitMode.trim() !== "inherit") {
      const mapped = resolveProviderModeId(targetProvider, explicitMode);
      return { ...base, ...(mapped ? { modeId: mapped } : {}) };
    }

    // 2. Paseo Agent Profile's own modeId (when base came from a profile that specifies one)
    if (base.profileName && base.modeId) {
      const mapped = resolveProviderModeId(targetProvider, base.modeId) ?? base.modeId;
      return { ...base, modeId: mapped };
    }

    // 3. Plugin Settings `defaultPermissionMode` (when not "inherit")
    if (defaultPermissionMode !== "inherit") {
      const mapped = resolveProviderModeId(targetProvider, defaultPermissionMode);
      return { ...base, ...(mapped ? { modeId: mapped } : {}) };
    }

    // 4. Inherit parent agent's live modeId (verified/mapped onto target provider)
    const candidateParentMode = base.modeId ?? parentModeId;
    if (candidateParentMode) {
      const mapped = resolveProviderModeId(targetProvider, candidateParentMode);
      return { ...base, ...(mapped ? { modeId: mapped } : {}) };
    }

    return base;
  };

  // Fetch parent runtime info lazily when needed for inherit-parent or mode inheritance
  let parentRuntime:
    | { provider?: string | null; model?: string | null; thinkingOptionId?: string | null; modeId?: string | null }
    | undefined;
  const loadParentRuntime = async () => {
    if (parentRuntime !== undefined) return parentRuntime;
    try {
      const refreshed = await paseo.agents.ref(callingAgentId).refresh();
      parentRuntime = refreshed?.agent?.runtimeInfo ?? {};
    } catch {
      parentRuntime = {};
    }
    return parentRuntime;
  };

  // 1. Paseo Agent Profile ("profile:<id>")
  if (trimmed.startsWith("profile:")) {
    const profileId = trimmed.slice("profile:".length);
    const profiles = await discoverRawProfiles(paseo);
    const profile = profiles.find((p) => p.id === profileId);
    if (profile) {
      const providerSpec = profile.model
        ? `${profile.provider}/${profile.model}`
        : profile.provider;
      const parent =
        !profile.modeId && defaultPermissionMode === "inherit"
          ? await loadParentRuntime()
          : undefined;
      return applyModeResolution(
        {
          providerSpec,
          ...(profile.modeId ? { modeId: profile.modeId } : {}),
          ...(profile.thinkingOptionId ? { thinkingOptionId: profile.thinkingOptionId } : {}),
          ...(profile.options ? { options: profile.options } : {}),
          ...(profile.systemPrompt ? { systemPrompt: profile.systemPrompt } : {}),
          profileName: profile.name,
          source: `paseo-profile:${profile.name}`,
        },
        parent?.modeId ?? undefined,
      );
    }
  }

  // 2. Explicit provider/model spec
  if (trimmed && trimmed !== "inherit-parent" && trimmed !== "auto") {
    const parent =
      defaultPermissionMode === "inherit" && !explicitMode ? await loadParentRuntime() : undefined;
    return applyModeResolution(
      { providerSpec: trimmed, source: "configured" },
      parent?.modeId ?? undefined,
    );
  }

  // 3. Inherit parent agent's live runtime configuration
  const runtime = await loadParentRuntime();
  const provider = runtime?.provider || callingProvider;
  const model = runtime?.model;
  const thinkingOptionId = runtime?.thinkingOptionId ?? undefined;
  const modeId = runtime?.modeId ?? undefined;

  if (provider && model) {
    return applyModeResolution(
      {
        providerSpec: `${provider}/${model}`,
        ...(thinkingOptionId ? { thinkingOptionId } : {}),
        ...(modeId ? { modeId } : {}),
        source: "parent-runtime",
      },
      modeId,
    );
  }

  if (provider) {
    const match = providers.find((p) => p.id === provider);
    if (match && match.models.length > 0) {
      const preferred = pickPrimaryModel(match);
      return applyModeResolution(
        {
          providerSpec: preferred ? preferred.spec : match.models[0].spec,
          source: "parent-provider-default",
        },
        modeId,
      );
    }
    return applyModeResolution({ providerSpec: provider, source: "parent-provider" }, modeId);
  }

  return applyModeResolution({ providerSpec: callingProvider, source: "parent-fallback" }, modeId);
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
    `default permission mode: ${settings.defaultPermissionMode}`,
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
