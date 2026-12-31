import { createHash } from "node:crypto";
import type { PluginSettingsState } from "@getpaseo/plugin/server";
import type { z } from "zod";
import {
  PaseoProfileSummarySchema,
  type applyProfilesRpc,
  type PaseoProfileSummary,
  type ProfilePlan,
  type ProviderSummary,
} from "../shared/rpc";
import {
  bindingIssue,
  isInherited,
  parseModelSpec,
  profileIssue,
  profileSpec,
  roleSlots,
  type RoleSlot,
} from "../shared/profile-routing";
import {
  PANEL_ROLE_META,
  SINGLE_ROLE_META,
  type PstackRoleModels,
  type PstackSettingsSchema,
  type PstackSettingsValues,
  type SingleRoleKey,
} from "../shared/settings";
import {
  discoverProviders,
  discoverRawProfiles,
  pickPrimaryModel,
  resolveEffectiveWorkerConfig,
  resolveRoleSpec,
  type PaseoApi,
  type RawAgentProfile,
} from "./providers";
import { recommendProfileModel } from "./profile-model";

type Role = keyof PstackRoleModels;
type Settings = PluginSettingsState<typeof PstackSettingsSchema>;
type Catalog = { profiles: RawAgentProfile[]; providers: ProviderSummary[] };
type ApplyInput = z.infer<typeof applyProfilesRpc.input>;

const names: Record<Role, string> = {
  featureRefactoring: "Developer",
  bugFix: "Debugger",
  perfIssue: "Performance",
  hillclimb: "Optimizer",
  judgmentProse: "Reviewer",
  swarmWorkers: "Worker",
  arenaRunners: "Arena Runner",
  arenaCrossJudgePool: "Arena Judge",
  interrogateReviewers: "Interrogate Reviewer",
};

const review = /review|judg|critique|audit|writing|prose|审查|评审|审阅|写作|审计/i;
const build = /feature|develop|refactor|implement|coding|功能|开发|重构|实现/i;
const specialties: Record<Role, RegExp> = {
  featureRefactoring: build,
  bugFix: /bug|debug|defect|root cause|troubleshoot|修复|排查|调试|缺陷|根因/i,
  perfIssue: /performance|profiling|latency|benchmark|性能|延迟|耗时/i,
  hillclimb: /hillclimb|optimi[sz]|metric|优化|指标/i,
  judgmentProse: review,
  swarmWorkers: /swarm|worker|parallel|verif|批量|并行|验证/i,
  arenaRunners: build,
  arenaCrossJudgePool: review,
  interrogateReviewers: review,
};

const topics = [
  /\bui\b|front.?end|css|layout|前端|界面|布局/i,
  /backend|\bapi\b|server|后端|接口|服务端/i,
  /database|\bsql\b|数据库/i,
  /test|测试/i,
  /documentation|文档/i,
  /security|安全/i,
];

function unattended(profile: RawAgentProfile, providers: ProviderSummary[]) {
  const provider = providers.find((p) => p.id === profile.provider);
  return (
    provider?.modes?.some((m) => m.id === profile.modeId && m.isUnattended) ||
    (profile.options?.auto_accept ?? profile.featureValues?.auto_accept) === true
  );
}

function matchProfile(slot: RoleSlot, catalog: Catalog, task = "") {
  const ranked = catalog.profiles
    .flatMap((profile) => {
      if (profileIssue(profile, catalog.providers)) return [];
      const sameModel = profileSpec(profile) === slot.spec;
      if (slot.index !== undefined && !isInherited(slot.spec) && !sameModel) return [];
      if (unattended(profile, catalog.providers)) return [];
      const notes = profile.name + " " + (profile.notes ?? "");
      const specialty = specialties[slot.key].test(notes);
      const overlap = topics.filter((pattern) => pattern.test(task) && pattern.test(notes)).length;
      if (!specialty && (!overlap || Object.values(specialties).some((pattern) => pattern.test(notes))))
        return [];
      return [{ profile, score: (specialty ? 4 : 0) + overlap * 3 + Number(sameModel) }];
    })
    .sort((a, b) => b.score - a.score || a.profile.id.localeCompare(b.profile.id));

  if (slot.index !== undefined && isInherited(slot.spec)) {
    const distinct = ranked.filter(
      (item, i) => ranked.findIndex((r) => profileSpec(r.profile) === profileSpec(item.profile)) === i,
    );
    return distinct[slot.index]?.profile;
  }
  return ranked[0]?.profile;
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function draftFor(slot: RoleSlot): PaseoProfileSummary {
  const { provider, model } = parseModelSpec(slot.spec);
  const role = [...SINGLE_ROLE_META, ...PANEL_ROLE_META].find((r) => r.key === slot.key)!;
  return {
    id: "pstack-" + slot.key + "-" + digest(slot.spec).slice(0, 16),
    name: "Poteto " + names[slot.key] + (slot.index === undefined ? "" : " · " + (model ?? provider)),
    provider,
    model,
    notes: role.hint,
  };
}

function configuredModel(spec: string, catalog: Catalog) {
  const binding = spec.startsWith("profile:")
    ? catalog.profiles.find((p) => p.id === spec.slice(8))
    : parseModelSpec(spec);
  if (!binding) return;
  const provider = catalog.providers.find((p) => p.id === binding.provider);
  if (provider?.status !== "ready") return;
  const model = binding.model
    ? provider.models.find((m) => m.id === binding.model)
    : provider.models.find((m) => m.isDefault) ?? pickPrimaryModel(provider);
  if (model) return { provider, model };
}

function recommendedModels(slots: RoleSlot[], catalog: Catalog) {
  const panels = new Map<Role, Set<string>>();
  const resolved = slots.map((slot) => {
    const current = configuredModel(slot.spec, catalog);
    if (current && slot.index !== undefined) {
      const reserved = panels.get(slot.key) ?? new Set<string>();
      reserved.add(current.model.spec);
      panels.set(slot.key, reserved);
    }
    return { slot, current };
  });
  const suggestions = new Map<string, string>();
  for (const { slot, current } of resolved) {
    if (!current || slot.spec.startsWith("profile:") || isInherited(slot.spec)) continue;
    const reserved = panels.get(slot.key) ?? new Set<string>();
    const next = recommendProfileModel(current.provider, current.model, reserved);
    if (next.id !== current.model.id) {
      suggestions.set(slot.target, next.spec);
      reserved.add(next.spec);
    }
  }
  return suggestions;
}

export function buildProfilePlan(
  state: Settings,
  catalog: Catalog,
  intent: ProfilePlan["action"] | "auto-create",
): ProfilePlan {
  if (state.status !== "ready") throw new Error(state.error);
  const action = intent === "auto-create" ? "generate" : intent;
  const { profiles, providers } = catalog;
  const choices: ProfilePlan["choices"] = [];
  const skipped: ProfilePlan["skipped"] = [];
  const slots = roleSlots(state.values.roleModels);
  const suggestions = intent === "generate" ? recommendedModels(slots, catalog) : undefined;
  const drafts = new Map<string, PaseoProfileSummary>();
  for (const original of slots) {
    const { target } = original;
    const issue = bindingIssue(original.spec, providers, profiles);
    if (original.spec.startsWith("profile:")) {
      if (issue) skipped.push({ target, reason: issue });
      continue;
    }
    let profile: PaseoProfileSummary | undefined;
    let create = false;
    if (action === "match") {
      profile = matchProfile(original, catalog);
      if (!profile) {
        skipped.push({ target, reason: issue ?? "unmatched" });
        continue;
      }
    } else {
      if (issue || isInherited(original.spec)) {
        skipped.push({ target, reason: issue ?? "inherit" });
        continue;
      }
      const spec = suggestions?.get(target) ?? original.spec;
      const slot = { ...original, spec };
      const draft = draftFor(slot);
      profile = profiles.find((p) => p.id === draft.id);
      if (!profile) {
        const exact = profiles.filter(
          (p) => profileSpec(p) === spec && !profileIssue(p, providers) && !unattended(p, providers),
        );
        profile = matchProfile(slot, { profiles: exact, providers });
        if (slot.index !== undefined) {
          const previous = drafts.get(original.spec);
          if (previous && profileSpec(previous) === spec) profile ??= previous;
          profile ??= exact.find((p) => p.id.startsWith("pstack-"));
        }
      }
      if (!profile) {
        profile = draft;
        create = true;
        if (!drafts.has(original.spec)) drafts.set(original.spec, draft);
      }
      const invalid = profileIssue(profile, providers);
      if (invalid) {
        skipped.push({ target, reason: invalid });
        continue;
      }
    }
    const group = choices.find((c) => c.profile.id === profile.id);
    if (group) group.targets.push(target);
    else choices.push({ profile: PaseoProfileSummarySchema.parse(profile), create, targets: [target] });
  }
  const token = digest([state.revision, profiles, action, choices, skipped]);
  return { action, token, revision: state.revision, choices, skipped };
}

async function readCatalog(paseo: PaseoApi): Promise<Catalog> {
  const [profiles, providers] = await Promise.all([
    discoverRawProfiles(paseo),
    discoverProviders(paseo),
  ]);
  return { profiles, providers };
}

export async function previewProfiles(paseo: PaseoApi, state: Settings, action: ProfilePlan["action"]) {
  return buildProfilePlan(state, await readCatalog(paseo), action);
}

// The Host patch replaces the whole array. Serialize this plugin's writers and
// compare the original, unabridged records again just before the patch.
let pending = Promise.resolve();
function serialize<T>(run: () => Promise<T>): Promise<T> {
  const result = pending.then(run);
  pending = result.then(
    () => {},
    () => {},
  );
  return result;
}

const changed = "Host profiles or Pstack settings changed. Refresh the preview and try again.";

async function appendProfiles(
  paseo: PaseoApi,
  original: RawAgentProfile[],
  additions: RawAgentProfile[],
) {
  const current = await discoverRawProfiles(paseo);
  if (digest(current) !== digest(original)) throw new Error(changed);
  if (!additions.length) return current;
  const { config } = await paseo.config.patch({ agentProfiles: [...current, ...additions] });
  const saved = config.agentProfiles ?? [];
  if (![...current, ...additions].every((p) => saved.some((s) => s.id === p.id))) {
    throw new Error("Host did not save all profiles. Refresh before binding.");
  }
  return saved;
}

function validateDraft(input: PaseoProfileSummary, draft: PaseoProfileSummary, catalog: Catalog) {
  const provider = catalog.providers.find((p) => p.id === input.provider);
  const model = provider?.models.find((m) => m.id === input.model);
  if (
    !input.name.trim() ||
    input.name.length > 100 ||
    profileIssue(input, catalog.providers) ||
    (input.modeId && !provider?.modes?.some((m) => m.id === input.modeId)) ||
    (input.thinkingOptionId && !model?.thinkingOptions?.some((o) => o.id === input.thinkingOptionId)) ||
    (input.model && !model && profileSpec(input) !== profileSpec(draft))
  ) {
    throw new Error("Invalid profile settings for " + draft.name);
  }
  return {
    id: draft.id,
    name: input.name.trim(),
    provider: input.provider,
    model: input.model,
    modeId: input.modeId,
    thinkingOptionId: input.thinkingOptionId,
    notes: draft.notes,
  };
}

export function applyProfiles(paseo: PaseoApi, read: () => Promise<Settings>, input: ApplyInput) {
  return serialize(async () => {
    const catalog = await readCatalog(paseo);
    const state = await read();
    if (state.status !== "ready") throw new Error(state.error);
    const plan = buildProfilePlan(state, catalog, input.action);
    if (plan.token !== input.token) throw new Error(changed);
    const additions: RawAgentProfile[] = [];
    const bindings = new Map<string, string>();
    const seen = new Set<string>();
    for (const selected of input.selected) {
      const choice = plan.choices.find((c) => c.profile.id === selected.id);
      if (!choice || seen.has(selected.id)) throw new Error(changed);
      seen.add(selected.id);
      if (choice.create) additions.push(validateDraft(selected, choice.profile, catalog));
      for (const target of choice.targets) bindings.set(target, "profile:" + choice.profile.id);
    }
    const roleModels = structuredClone(state.values.roleModels);
    for (const slot of roleSlots(roleModels)) {
      const spec = bindings.get(slot.target);
      if (!spec) continue;
      const value = roleModels[slot.key];
      if (typeof value === "string") roleModels[slot.key as SingleRoleKey] = spec;
      else value[slot.index!] = spec;
    }
    await appendProfiles(paseo, catalog.profiles, additions);
    return { roleModels, created: additions.length, bound: bindings.size };
  });
}

interface WorkerRequest {
  role: Role;
  seatIndex: number;
  providerModel?: string;
  mode?: string;
  task: string;
}

export async function resolveWorkerRoute(
  paseo: PaseoApi,
  agent: { id: string; provider: string },
  settings: PstackSettingsValues,
  input: WorkerRequest,
) {
  const override = input.providerModel?.trim();
  const assigned = settings.roleModels[input.role];
  if (!override && Array.isArray(assigned) && input.seatIndex >= assigned.length) {
    throw new Error("No configured " + input.role + " seat at index " + input.seatIndex);
  }
  const spec = override || resolveRoleSpec(settings, input.role, input.seatIndex);
  const resolve = (target: string, catalog?: Catalog) =>
    resolveEffectiveWorkerConfig(
      paseo,
      agent.id,
      agent.provider,
      target,
      settings.defaultPermissionMode,
      input.mode,
      catalog,
    );
  if (
    override ||
    spec.startsWith("profile:") ||
    (!settings.smartProfiles && !settings.autoCreateProfiles)
  ) {
    return resolve(spec);
  }
  const slot = roleSlots(settings.roleModels).find(
    (s) => s.key === input.role && (s.index === undefined || s.index === input.seatIndex),
  );
  if (!slot) return resolve(spec);

  const route = async () => {
    const catalog = await readCatalog(paseo);
    const use = async (id: string, source: string) => {
      const result = await resolve("profile:" + id, catalog);
      return { ...result, source: source + "/" + result.source };
    };
    if (settings.smartProfiles) {
      const match = matchProfile(slot, catalog, input.task);
      if (match) return use(match.id, "matched");
    }
    if (settings.autoCreateProfiles && !isInherited(spec)) {
      const plan = buildProfilePlan(
        { status: "ready", values: settings, revision: "" },
        catalog,
        "auto-create",
      );
      const choice = plan.choices.find((c) => c.targets.includes(slot.target));
      if (choice) {
        const profile = choice.profile;
        if (choice.create) {
          catalog.profiles = await appendProfiles(paseo, catalog.profiles, [profile]);
          return use(profile.id, "created");
        }
        const existing = catalog.profiles.find((p) => p.id === profile.id);
        if (existing && !unattended(existing, catalog.providers) && profileSpec(existing) === spec) {
          return use(profile.id, "reused");
        }
      }
    }
    const result = await resolve(spec, catalog);
    return { ...result, source: "fallback/" + result.source };
  };
  return settings.autoCreateProfiles ? serialize(route) : route();
}
