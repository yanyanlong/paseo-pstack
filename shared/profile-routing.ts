import type { PaseoProfileSummary, ProviderSummary } from "./rpc";
import { PANEL_ROLE_META, SINGLE_ROLE_META, type PstackRoleModels } from "./settings";

export interface RoleSlot {
  key: keyof PstackRoleModels;
  index?: number;
  target: string;
  spec: string;
}

export function roleSlots(models: PstackRoleModels): RoleSlot[] {
  return [
    ...SINGLE_ROLE_META.map(({ key }) => ({ key, target: key, spec: models[key] })),
    ...PANEL_ROLE_META.flatMap(({ key }) =>
      models[key].map((spec, index) => ({ key, index, target: key + "." + index, spec })),
    ),
  ];
}

export function profileSpec(profile: Pick<PaseoProfileSummary, "provider" | "model">) {
  return profile.model ? profile.provider + "/" + profile.model : profile.provider;
}

export function parseModelSpec(spec: string) {
  const slash = spec.indexOf("/");
  return slash < 0
    ? { provider: spec }
    : { provider: spec.slice(0, slash), model: spec.slice(slash + 1) };
}

export function isInherited(spec: string) {
  return !spec || spec === "inherit-parent" || spec === "auto";
}

export function profileIssue(
  profile: Pick<PaseoProfileSummary, "provider" | "model" | "modeId" | "thinkingOptionId">,
  providers: readonly ProviderSummary[],
): "unavailable" | "invalid" | undefined {
  const provider = providers.find((p) => p.id === profile.provider);
  if (provider?.status !== "ready") return "unavailable";
  if (!profile.model && !provider.models.length) return "invalid";
  const model = profile.model
    ? provider.models.find((m) => m.id === profile.model)
    : provider.models.find((m) => m.isDefault);
  if (profile.model && provider.models.length && !model) return "invalid";
  if (profile.modeId && provider.modes?.length && !provider.modes.some((m) => m.id === profile.modeId)) {
    return "invalid";
  }
  if (
    profile.thinkingOptionId &&
    model?.thinkingOptions?.length &&
    !model.thinkingOptions.some((t) => t.id === profile.thinkingOptionId)
  )
    return "invalid";
}

export function bindingIssue(
  spec: string,
  providers: readonly ProviderSummary[],
  profiles: readonly PaseoProfileSummary[],
): "missing" | ReturnType<typeof profileIssue> {
  if (isInherited(spec)) return;
  const profile = spec.startsWith("profile:")
    ? profiles.find((p) => p.id === spec.slice(8))
    : parseModelSpec(spec);
  return profile ? profileIssue(profile, providers) : "missing";
}
