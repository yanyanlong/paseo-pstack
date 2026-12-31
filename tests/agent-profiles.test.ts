import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyProfiles,
  buildProfilePlan,
  previewProfiles,
  resolveWorkerRoute,
} from "../server/agent-profiles.ts";
import { createPstackAgentTools } from "../server/tools.ts";
import type { PaseoApi, RawAgentProfile } from "../server/providers.ts";
import { PstackSettingsSchema } from "../shared/settings.ts";
import { applyProfilesRpc, previewProfilesRpc, type ProviderSummary } from "../shared/rpc.ts";
import { bindingIssue } from "../shared/profile-routing.ts";

const provider: ProviderSummary = {
  id: "open",
  label: "Open",
  available: true,
  status: "ready",
  models: [
    { id: "other", label: "Other", spec: "open/other" },
    {
      id: "team/code",
      label: "Code",
      spec: "open/team/code",
      isDefault: true,
      thinkingOptions: [{ id: "high", label: "High" }],
    },
  ],
  modes: [
    { id: "safe", label: "Safe" },
    { id: "plan", label: "Plan" },
    { id: "full", label: "Full", isUnattended: true },
  ],
};
const offline: ProviderSummary = {
  id: "offline",
  label: "Offline",
  status: "error",
  available: false,
  models: [],
};
const providers = [provider, offline];
const userProfile: RawAgentProfile = {
  id: "my-profile",
  name: "Review",
  provider: "open",
  model: "team/code",
  notes: "中文审查和评审",
  modeId: "plan",
  thinkingOptionId: "high",
  options: { fast_mode: false },
  featureValues: { fast_mode: true, other: 1 },
  systemPrompt: "private context",
  extra: { keep: true },
};
const parent = { id: "parent", provider: "open", cwd: "/project", workspaceId: "workspace" };
const worker = { role: "bugFix" as const, seatIndex: 0, task: "find the root cause" };
function state(roleModels: Record<string, unknown> = {}) {
  return {
    status: "ready" as const,
    revision: "r1",
    values: PstackSettingsSchema.parse({ roleModels }),
  };
}

function fixture(initial: RawAgentProfile[] = [], available = providers) {
  const config = { agentProfiles: structuredClone(initial) };
  const writes: unknown[] = [];
  const created: any[] = [];
  const create = async (request: any) => {
    created.push(request);
    return { id: "child", workspaceId: "workspace", cwd: "/project" };
  };
  const api = {
    config: {
      get: async () => ({ config: structuredClone(config) }),
      patch: async (patch: { agentProfiles: RawAgentProfile[] }) => {
        writes.push(patch);
        Object.assign(config, patch);
        return { config };
      },
    },
    providers: {
      snapshot: async () => ({
        entries: available.map((p) => ({ ...p, enabled: true, provider: p.id })),
      }),
    },
    agents: {
      create,
      ref: () => ({
        refresh: async () => ({
          agent: {
            runtimeInfo: {
              provider: "open",
              model: "other",
              modeId: "safe",
            },
          },
        }),
      }),
    },
    workspaces: { ref: () => ({ agents: { create } }) },
  };
  return { api: api as unknown as PaseoApi, config, writes, created };
}

test("old settings stay opt-in, explicit bindings and overrides win over automatic routing", async () => {
  const { api, writes } = fixture([userProfile]);
  const { values } = state({ bugFix: "open/other" });
  assert.equal(values.smartProfiles, false);
  assert.equal(values.autoCreateProfiles, false);
  assert.equal((await resolveWorkerRoute(api, parent, values, worker)).providerSpec, "open/other");
  values.roleModels.bugFix = "profile:my-profile";
  values.smartProfiles = values.autoCreateProfiles = true;
  const bound = await resolveWorkerRoute(api, parent, values, worker);
  assert.equal(bound.profileId, userProfile.id);
  assert.equal(bound.modeId, "plan");
  const manual = await resolveWorkerRoute(api, parent, values, {
    ...worker,
    providerModel: "open/other",
  });
  assert.equal(manual.profileId, undefined);
  assert.equal(manual.providerSpec, "open/other");
  assert.equal(writes.length, 0);
});

test("preview groups panel seats, separates roles and skips unavailable, inherited or missing assignments", async () => {
  const { api, writes } = fixture();
  const current = state({
    featureRefactoring: "open/team/code",
    bugFix: "open/team/code",
    perfIssue: "offline/bad",
    judgmentProse: "profile:missing",
    arenaRunners: ["open/team/code", "open/other"],
    arenaCrossJudgePool: ["open/other"],
  });
  const plan = previewProfilesRpc.output.parse(await previewProfiles(api, current, "generate"));
  assert.equal(plan.choices.length, 3);
  assert.equal(plan.choices[0].profile.model, "team/code");
  assert.deepEqual(plan.choices[0].targets, ["featureRefactoring", "arenaRunners.0"]);
  assert.deepEqual(plan.choices[2].targets, ["arenaRunners.1", "arenaCrossJudgePool.0"]);
  assert.ok(plan.skipped.some((s) => s.reason === "missing" && s.target === "judgmentProse"));
  assert.ok(plan.skipped.some((s) => s.reason === "unavailable" && s.target === "perfIssue"));
  assert.ok(plan.skipped.some((s) => s.reason === "inherit"));
  assert.equal(writes.length, 0);
});

function catalogProvider(ids: string[], legacy: string[] = []): ProviderSummary {
  return {
    ...provider,
    models: ids.map((id, index) => ({
      id, label: id, spec: "open/" + id, isDefault: index === 0, legacy: legacy.includes(id),
    })),
  };
}

test("generation recommends the latest version in the same series and keeps other roles editable separately", async () => {
  const models = catalogProvider(["gpt-6.3-astra", "gpt-6-astra", "gpt-6.2-sol", "gpt-6.2-astra"]);
  const current = state({
    bugFix: "open/gpt-6.2-sol",
    hillclimb: "open/gpt-6.3-astra",
    arenaRunners: ["open/gpt-6.3-astra"],
    arenaCrossJudgePool: ["open/gpt-6-astra"],
  });
  const { api, writes, config } = fixture([], [models]);
  const plan = previewProfilesRpc.output.parse(await previewProfiles(api, current, "generate"));
  const judge = plan.choices.find((c) => c.targets.includes("arenaCrossJudgePool.0"))!;
  assert.equal(judge.profile.model, "gpt-6.3-astra");
  assert.deepEqual(judge.targets, ["arenaCrossJudgePool.0"]);
  assert.equal(plan.choices[0].profile.model, "gpt-6.2-sol");
  assert.equal(writes.length, 0);
  assert.equal(current.values.roleModels.arenaCrossJudgePool[0], "open/gpt-6-astra");
  const result = await applyProfiles(api, async () => current, { ...plan, selected: [judge.profile] });
  assert.equal(config.agentProfiles[0].model, "gpt-6.3-astra");
  assert.equal(result.bound, 1);
  assert.equal(result.roleModels.hillclimb, "open/gpt-6.3-astra");
  assert.equal(result.roleModels.arenaCrossJudgePool[0], "profile:" + judge.profile.id);
});

test("generation compares numeric versions and keeps the path, variants and non-versioned names", () => {
  const models = catalogProvider([
    "team/gpt-6.9-astra", "team/gpt-6.10-astra", "other/gpt-7-astra", "team/gpt-7-sol",
    "team/gpt-7-astra-fast", "claude-opus-5-5", "claude-opus-5-6", "claude-opus-5-7",
    "team/deepseek-v4.1-flash", "team/deepseek-v4.2-flash", "team/deepseek-v5-pro",
    "gemini-4-neon", "gemini-4-carbon", "alias", "unrelated",
  ], ["claude-opus-5-5", "claude-opus-5-7"]);
  const current = state({
    featureRefactoring: "open/team/gpt-6.9-astra", bugFix: "open/claude-opus-5-5",
    perfIssue: "open/team/deepseek-v4.1-flash", hillclimb: "open/gemini-4-neon", swarmWorkers: "open/alias",
  });
  const plan = buildProfilePlan(current, { profiles: [], providers: [models] }, "generate");
  assert.deepEqual(plan.choices.map((c) => c.profile.model), [
    "team/gpt-6.10-astra", "claude-opus-5-6", "team/deepseek-v4.2-flash", "gemini-4-neon", "alias",
  ]);
});

test("generation keeps distinct seats including bound profiles and leaves missing models unresolved", () => {
  const models = catalogProvider(["gpt-6.3-astra", "gpt-6-astra", "gpt-6.2-astra", "gpt-6.1-astra"]);
  const bound = { id: "pinned", name: "Judge", provider: "open", model: "gpt-6.3-astra" };
  const current = state({
    bugFix: "open/gpt-5-astra",
    arenaRunners: ["open/gpt-6-astra", "profile:pinned", "open/gpt-6.1-astra"],
  });
  const plan = buildProfilePlan(current, { profiles: [bound], providers: [models] }, "generate");
  assert.deepEqual(plan.choices.map((c) => [c.targets, c.profile.model]), [
    [["arenaRunners.0"], "gpt-6.2-astra"], [["arenaRunners.2"], "gpt-6.1-astra"],
  ]);
  assert.ok(plan.skipped.some((s) => s.target === "bugFix" && s.reason === "invalid"));
});

test("generation leaves date stamps, context lengths and model sizes alone", () => {
  const models = catalogProvider([
    "code-2025-01-12", "code-2025-02-13", "coder-8b", "coder-32b",
    "model-128k", "model-256k", "claude-opus-5-5[1m]", "claude-opus-5-6",
  ]);
  const current = state({
    featureRefactoring: "open/code-2025-01-12", bugFix: "open/coder-8b",
    perfIssue: "open/model-128k", hillclimb: "open/claude-opus-5-5[1m]",
  });
  const plan = buildProfilePlan(current, { profiles: [], providers: [models] }, "generate");
  assert.deepEqual(plan.choices.map((c) => c.profile.model), [
    "code-2025-01-12", "coder-8b", "model-128k", "claude-opus-5-5[1m]",
  ]);
});

test("applying an outdated recommendation fails without writing to Host", async () => {
  const models = catalogProvider(["gpt-6.2-astra", "gpt-6-astra"]);
  const current = state({ bugFix: "open/gpt-6-astra" });
  const { api, writes } = fixture([], [models]);
  const plan = await previewProfiles(api, current, "generate");
  models.models.push(...catalogProvider(["gpt-6.3-astra"]).models);
  await assert.rejects(
    applyProfiles(api, async () => current, { ...plan, selected: [plan.choices[0].profile] }),
    /changed/,
  );
  assert.equal(writes.length, 0);
});

test("generation avoids legacy defaults and reuses compatible new profiles, with a last-resort fallback", () => {
  const models = catalogProvider(["old", "current", "old-only/a"], ["old", "old-only/a"]);
  models.shownModels = ["old", "current"];
  const existing = { id: "dev", name: "Developer", provider: "open", model: "current" };
  const current = state({ featureRefactoring: "open/old", bugFix: "open/old-only/a" });
  const plan = buildProfilePlan(current, { profiles: [existing], providers: [models] }, "generate");
  assert.equal(plan.choices[0].profile.id, "dev");
  assert.equal(plan.choices[0].create, false);
  assert.equal(plan.choices[1].profile.model, "old-only/a");
});

test("generation can be edited back and never upgrades the configured model on unattended launch", async () => {
  const models = catalogProvider(["gpt-6.3-astra", "gpt-6-astra"]);
  const current = state({ bugFix: "open/gpt-6-astra" });
  const { api, config } = fixture([], [models]);
  const plan = await previewProfiles(api, current, "generate");
  assert.equal(plan.choices[0].profile.model, "gpt-6.3-astra");
  const edited = { ...plan.choices[0].profile, model: "gpt-6-astra" };
  await applyProfiles(api, async () => current, { ...plan, selected: [edited] });
  assert.equal(config.agentProfiles[0].model, "gpt-6-astra");
  const other = fixture([], [models]);
  current.values.autoCreateProfiles = true;
  const route = await resolveWorkerRoute(other.api, parent, current.values, worker);
  assert.equal(route.providerSpec, "open/gpt-6-astra");
  assert.equal(other.config.agentProfiles[0].model, "gpt-6-astra");
});

test("selective apply preserves raw Host fields, validates edits, and is idempotent after partial save", async () => {
  const { api, config, writes } = fixture([userProfile]);
  const current = state({ bugFix: "open/team/code", perfIssue: "open/other" });
  const plan = await previewProfiles(api, current, "generate");
  const draft = plan.choices[0].profile;
  const apply = (changes = {}) =>
    applyProfiles(
      api,
      async () => current,
      applyProfilesRpc.input.parse({
        ...plan,
        selected: [
          { ...draft, name: "Debugger edited", modeId: "plan", thinkingOptionId: "high", ...changes },
        ],
      }),
    );
  await assert.rejects(apply({ modeId: "bad" }), /Invalid/);
  await assert.rejects(apply({ name: "  " }), /Invalid/);
  await assert.rejects(apply({ id: userProfile.id }), /changed/);
  const saved = await apply();
  assert.equal(saved.created, 1);
  assert.equal(saved.bound, 1);
  assert.equal(saved.roleModels.bugFix, "profile:" + draft.id);
  assert.equal(saved.roleModels.perfIssue, "open/other");
  assert.equal(config.agentProfiles[1].name, "Debugger edited");
  assert.equal(config.agentProfiles[1].modeId, "plan");
  assert.deepEqual(config.agentProfiles[0], userProfile);
  assert.deepEqual(Object.keys(writes[0] as object), ["agentProfiles"]);
  await assert.rejects(apply(), /changed/);
  config.agentProfiles[1].name = "Customized by operator";
  const retry = await previewProfiles(api, current, "generate");
  assert.equal(retry.choices[0].create, false);
  assert.equal(retry.choices[0].profile.name, "Customized by operator");
  await applyProfiles(api, async () => current, { ...retry, selected: [retry.choices[0].profile] });
  assert.equal(writes.length, 1);
});

test("concurrent changes invalidate preview even for unexposed profile fields and a late Host edit", async () => {
  const { api, config, writes } = fixture([userProfile]);
  const current = state({ bugFix: "open/other" });
  const plan = await previewProfiles(api, current, "generate");
  assert.ok(!JSON.stringify(plan).includes(userProfile.systemPrompt!));
  const input = { ...plan, selected: [plan.choices[0].profile] };
  await assert.rejects(
    applyProfiles(api, async () => ({ ...current, revision: "r2" }), input),
    /changed/,
  );
  await assert.rejects(
    applyProfiles(
      api,
      async () => {
        config.agentProfiles[0].systemPrompt = "changed during apply";
        return current;
      },
      input,
    ),
    /changed/,
  );
  await assert.rejects(
    applyProfiles(api, async () => current, input),
    /changed/,
  );
  assert.equal(writes.length, 0);
});

test("smart matching reads routing notes, task and panel models and does not silently choose unattended mode", async () => {
  const profiles = [
    { id: "ui", name: "A", provider: "open", model: "team/code", notes: "功能开发，前端布局" },
    { id: "service", name: "B", provider: "open", model: "other", notes: "功能开发，后端接口" },
    { ...userProfile, id: "admin", name: "Debugger", modeId: "full" },
    userProfile,
  ];
  const { api, writes } = fixture(profiles);
  const current = state({ bugFix: "open/other", arenaRunners: ["open/team/code", "open/other"] });
  const plan = buildProfilePlan(current, { profiles, providers }, "match");
  assert.ok(plan.choices.every((c) => !c.create));
  assert.ok(plan.choices.find((c) => c.profile.id === "my-profile")?.targets.includes("judgmentProse"));
  assert.ok(!JSON.stringify(plan).includes("private context"));
  const values = { ...current.values, smartProfiles: true };
  const route = (role: keyof typeof values.roleModels, seatIndex = 0) =>
    resolveWorkerRoute(api, parent, values, { role, seatIndex, task: "实现后端接口" });
  assert.equal((await route("featureRefactoring")).profileId, "service");
  assert.equal((await route("arenaRunners")).profileId, "ui");
  assert.equal((await route("arenaRunners", 1)).profileId, "service");
  assert.equal((await resolveWorkerRoute(api, parent, values, worker)).source, "fallback/configured");
  assert.equal(writes.length, 0);
});

test("missing and unavailable explicit profiles stop, and changed profiles apply on the next launch", async () => {
  const { api, config, writes } = fixture([userProfile]);
  const values = { ...state({ bugFix: "profile:my-profile" }).values, autoCreateProfiles: true };
  const route = () => resolveWorkerRoute(api, parent, values, worker);
  assert.equal((await route()).providerSpec, "open/team/code");
  config.agentProfiles[0].name = "Updated";
  config.agentProfiles[0].model = undefined;
  assert.equal((await route()).profileName, "Updated");
  assert.equal((await route()).providerSpec, "open/team/code");
  config.agentProfiles[0].provider = "offline";
  await assert.rejects(route(), /unavailable/);
  config.agentProfiles.length = 0;
  await assert.rejects(route(), /missing/);
  assert.equal(writes.length, 0);
  assert.equal(bindingIssue("profile:my-profile", providers, []), "missing");
  assert.equal(bindingIssue("open/gone", providers, []), "invalid");
});

test("parallel first launches opt in to one write, while inheritance and explicit overrides never create", async () => {
  const { api, writes } = fixture();
  const values = { ...state({ bugFix: "open/team/code" }).values, autoCreateProfiles: true };
  const routes = await Promise.all(
    Array.from({ length: 4 }, () => resolveWorkerRoute(api, parent, values, worker)),
  );
  assert.equal(new Set(routes.map((r) => r.profileId)).size, 1);
  assert.ok(routes[0].profileId);
  assert.equal(
    (await resolveWorkerRoute(api, parent, values, { ...worker, role: "hillclimb" })).source,
    "fallback/parent-runtime",
  );
  await resolveWorkerRoute(api, parent, values, { ...worker, providerModel: "open/other" });
  assert.equal(writes.length, 1);
});

test("spawn sends the exact Host settings to the SDK without disclosing prompt or options in the report", async () => {
  const { api, created } = fixture([userProfile]);
  const current = state({ judgmentProse: "profile:my-profile" });
  current.values.defaultPermissionMode = "full-access";
  const tools = createPstackAgentTools({ read: async () => current, subscribe: () => () => {} });
  const invoke = async (name: string, input: object) => {
    const tool = tools.find((t) => t.name === name)!;
    return tool.execute(tool.input.parse(input), {
      agent: parent,
      paseo: api,
      signal: new AbortController().signal,
    } as any);
  };
  for (const isolation of ["workspace", "worktree"]) {
    const report = await invoke("pstack_spawn_worker", {
      goal: "review",
      task: "inspect diff",
      title: "Reviewer",
      persona: "comment-sicko",
      readonly: true,
      isolation,
    });
    const child = created.at(-1);
    assert.deepEqual(child.config, {
      provider: "open/team/code",
      modeId: "plan",
      thinkingOptionId: "high",
      options: { fast_mode: false, other: 1 },
      systemPrompt: "private context",
    });
    assert.equal(child.parent, "parent");
    assert.equal(child.metadata["pstack.workerRole"], "judgmentProse");
    assert.equal(child.metadata["pstack.workerProfileId"], "my-profile");
    assert.equal(child.metadata["pstack.notifyOnFinish"], true);
    assert.equal(Boolean(child.worktree), isolation === "worktree");
    assert.match(child.prompt, /READ-ONLY/);
    assert.match(child.prompt, /comment-sicko/);
    assert.ok(!child.prompt.includes("private context"));
    assert.match(report.text!, /my-profile/);
    assert.doesNotMatch(JSON.stringify(report), /private context|fast_mode/);
  }
  const report = await invoke("pstack_config", { includeProviders: true });
  assert.match(report.text!, /中文审查/);
  assert.doesNotMatch(JSON.stringify(report), /private context|fast_mode/);
});

test("auto-create avoids unattended and unrelated profiles even for exact panel model matches", async () => {
  const { api, writes } = fixture([
    { ...userProfile, id: "a", modeId: "full" },
    { ...userProfile, id: "b", options: { auto_accept: true } },
    { ...userProfile, id: "c", name: "Developer", notes: "Implement backend features" },
  ]);
  const values = {
    ...state({ interrogateReviewers: ["open/team/code"] }).values,
    smartProfiles: true,
    autoCreateProfiles: true,
  };
  const request = { ...worker, role: "interrogateReviewers" as const, task: "review backend" };
  const result = await resolveWorkerRoute(api, parent, values, request);
  assert.equal(writes.length, 1);
  assert.match(result.source, /^created/);
  assert.equal(result.modeId, "safe");
  await assert.rejects(
    resolveWorkerRoute(api, parent, values, { ...request, seatIndex: 1 }),
    /No configured/,
  );
});

test("a Host read failure never triggers a patch that would replace existing profiles", async () => {
  const { api, writes } = fixture([userProfile]);
  api.config.get = async () => {
    throw new Error("Host read unavailable");
  };
  const current = state({ bugFix: "open/team/code" });
  current.values.autoCreateProfiles = true;
  await assert.rejects(previewProfiles(api, current, "generate"), /Host read unavailable/);
  await assert.rejects(resolveWorkerRoute(api, parent, current.values, worker), /Host read unavailable/);
  assert.equal(writes.length, 0);
});

test("the global new-agent permission hook cannot replace a worker profile's provider-default mode", async () => {
  const { default: contribute } = await import("../index.server.ts");
  const { api } = fixture();
  const current = state();
  current.values.applyModeToNewAgents = true;
  current.values.defaultPermissionMode = "full-access";
  const hooks = new Map<string, Function>();
  const cleanup = contribute({
    registerSettings: () => ({ read: async () => current }),
    handle: () => {},
    addHook: (name: string, handler: Function) => {
      hooks.set(name, handler);
      return () => hooks.delete(name);
    },
  } as any);
  const before = hooks.get("agent.create.before")!;
  const config = { provider: "open/team/code", modeId: "safe" };
  const unchanged = await before(
    { request: { config, metadata: { "pstack.parentAgentId": parent.id } } },
    { paseo: api },
  );
  assert.equal(unchanged, undefined);
  const ordinary = await before({ request: { config, metadata: {} } }, { paseo: api });
  assert.equal(ordinary.config.modeId, "full");
  cleanup();
});
