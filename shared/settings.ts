import { defineSettings } from "@getpaseo/plugin";
import { z } from "zod";

export const POTETO_MODE_METADATA_KEY = "pstack.potetoMode";
export const POTETO_PROMPT_METADATA_KEY = "pstack.selectedPrompt";
export const PSTACK_WORKER_LABEL = "pstack/worker";
export const PSTACK_ROLE_LABEL = "pstack/role";
export const PSTACK_PERSONA_LABEL = "pstack/persona";

export const PstackBudgetSchema = z.enum(["large", "medium", "small"]);
export type PstackBudget = z.infer<typeof PstackBudgetSchema>;

export const PstackPermissionModeSchema = z.enum([
  "inherit",
  "default",
  "accept-edits",
  "auto",
  "plan",
  "full-access",
]);
export type PstackPermissionMode = z.infer<typeof PstackPermissionModeSchema>;

export const PERMISSION_MODE_META: readonly {
  id: PstackPermissionMode;
  label: string;
  icon: string;
}[] = [
  { id: "inherit", label: "Inherit", icon: "Sparkles" },
  { id: "default", label: "Default", icon: "Shield" },
  { id: "accept-edits", label: "Accept edits", icon: "ShieldPlus" },
  { id: "auto", label: "Auto", icon: "ShieldAlert" },
  { id: "plan", label: "Plan", icon: "ShieldEllipsis" },
  { id: "full-access", label: "Full access", icon: "ShieldOff" },
];

export const PstackRoleModelsSchema = z.object({
  featureRefactoring: z.string().default("inherit-parent"),
  bugFix: z.string().default("inherit-parent"),
  perfIssue: z.string().default("inherit-parent"),
  hillclimb: z.string().default("inherit-parent"),
  judgmentProse: z.string().default("inherit-parent"),
  swarmWorkers: z.string().default("inherit-parent"),
  arenaRunners: z.array(z.string()).default(["inherit-parent", "inherit-parent"]),
  arenaCrossJudgePool: z.array(z.string()).default(["inherit-parent"]),
  interrogateReviewers: z.array(z.string()).default(["inherit-parent", "inherit-parent"]),
});

export type PstackRoleModels = z.infer<typeof PstackRoleModelsSchema>;

const DEFAULT_ROLE_MODELS: PstackRoleModels = {
  featureRefactoring: "inherit-parent",
  bugFix: "inherit-parent",
  perfIssue: "inherit-parent",
  hillclimb: "inherit-parent",
  judgmentProse: "inherit-parent",
  swarmWorkers: "inherit-parent",
  arenaRunners: ["inherit-parent", "inherit-parent"],
  arenaCrossJudgePool: ["inherit-parent"],
  interrogateReviewers: ["inherit-parent", "inherit-parent"],
};

export const PstackSettingsSchema = z.object({
  injectTools: z.boolean().default(true),
  injectAwareness: z.boolean().default(true),
  defaultPotetoMode: z.boolean().default(false),
  defaultPermissionMode: PstackPermissionModeSchema.default("inherit"),
  applyModeToNewAgents: z.boolean().default(false),
  budget: PstackBudgetSchema.default("large"),
  roleModels: PstackRoleModelsSchema.default(DEFAULT_ROLE_MODELS),
  smartProfiles: z.boolean().default(false),
  autoCreateProfiles: z.boolean().default(false),
  profileBackup: PstackRoleModelsSchema.optional(),
});

export type PstackSettingsValues = z.infer<typeof PstackSettingsSchema>;

export const pstackSettings = defineSettings({
  id: "config",
  scope: "host",
  version: 1,
  schema: PstackSettingsSchema,
});

export const DEFAULT_PSTACK_SETTINGS: PstackSettingsValues = PstackSettingsSchema.parse({});

export type SingleRoleKey =
  | "featureRefactoring"
  | "bugFix"
  | "perfIssue"
  | "hillclimb"
  | "judgmentProse"
  | "swarmWorkers";

export type PanelRoleKey = "arenaRunners" | "arenaCrossJudgePool" | "interrogateReviewers";

export const SINGLE_ROLE_META: readonly {
  key: SingleRoleKey;
  label: string;
  pstackName: string;
  hint: string;
}[] = [
  {
    key: "featureRefactoring",
    label: "Feature & refactoring",
    pstackName: "feature, refactoring",
    hint: "Primary code delegates for feature and refactoring playbooks",
  },
  {
    key: "bugFix",
    label: "Bug fix",
    pstackName: "bug-fix",
    hint: "Root-cause debugging and defect fix delegates",
  },
  {
    key: "perfIssue",
    label: "Perf issue",
    pstackName: "perf-issue",
    hint: "Profiling and measured performance optimization delegates",
  },
  {
    key: "hillclimb",
    label: "Hillclimb",
    pstackName: "hillclimb",
    hint: "Sustained metric-optimization loop delegates",
  },
  {
    key: "judgmentProse",
    label: "Judgment & prose",
    pstackName: "judgment and prose",
    hint: "Review judgment, Comment Sicko, technical writing, and unslop",
  },
  {
    key: "swarmWorkers",
    label: "Swarm workers",
    pstackName: "swarm workers",
    hint: "Default worker model for parallel swarm slices and verification",
  },
];

export const PANEL_ROLE_META: readonly {
  key: PanelRoleKey;
  label: string;
  pstackName: string;
  hint: string;
}[] = [
  {
    key: "arenaRunners",
    label: "Arena runners",
    pstackName: "arena runners",
    hint: "Parallel candidate models spawned by /arena (1 worker per seat)",
  },
  {
    key: "arenaCrossJudgePool",
    label: "Arena cross-judge pool",
    pstackName: "arena cross-judge pool",
    hint: "Ordered candidate models for cross-vendor judging in /arena",
  },
  {
    key: "interrogateReviewers",
    label: "Interrogate reviewers",
    pstackName: "interrogate reviewers",
    hint: "Adversarial reviewers spawned by /interrogate (1 worker per seat)",
  },
];

export const BUDGET_LABELS: Record<PstackBudget, string> = {
  large: "large — xhigh reasoning",
  medium: "medium — high reasoning",
  small: "small — medium reasoning",
};
