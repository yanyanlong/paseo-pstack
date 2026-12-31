import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";
import { PstackRoleModelsSchema } from "./settings";

export const PstackItemKindSchema = z.enum([
  "playbook",
  "skill",
  "principle",
  "persona",
  "guide",
  "adapter",
  "worker",
]);

export type PstackItemKind = z.infer<typeof PstackItemKindSchema>;

export const PstackCatalogItemSchema = z.object({
  kind: PstackItemKindSchema,
  id: z.string(),
  name: z.string(),
  title: z.string(),
  category: z.string(),
  description: z.string(),
  relativePath: z.string(),
  absolutePath: z.string(),
});

export type PstackCatalogItem = z.infer<typeof PstackCatalogItemSchema>;

export const catalogRpc = defineRpc({
  name: "pstack.catalog",
  input: z.object({
    kind: PstackItemKindSchema.optional(),
    query: z.string().optional(),
  }),
  output: z.object({
    rootPath: z.string(),
    version: z.string(),
    counts: z.object({
      playbook: z.number(),
      skill: z.number(),
      principle: z.number(),
      persona: z.number(),
      guide: z.number(),
    }),
    items: z.array(PstackCatalogItemSchema),
  }),
});

export const readItemRpc = defineRpc({
  name: "pstack.read",
  input: z.object({
    kind: PstackItemKindSchema,
    name: z.string().min(1),
  }),
  output: z.object({
    item: PstackCatalogItemSchema,
    content: z.string(),
  }),
});

export const ThinkingOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  isDefault: z.boolean().optional(),
});

export const ProviderModelOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  spec: z.string(),
  legacy: z.boolean().optional(),
  isDefault: z.boolean().optional(),
  thinkingOptions: z.array(ThinkingOptionSchema).optional(),
});

export const ProviderModeOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().optional(),
  icon: z.string().optional(),
  permissionTier: z.string().optional(),
  isUnattended: z.boolean().optional(),
});

export const ProviderSummarySchema = z.object({
  id: z.string(),
  label: z.string(),
  available: z.boolean(),
  status: z.enum(["ready", "loading", "error", "unavailable"]),
  error: z.string().optional(),
  defaultModeId: z.string().optional(),
  modes: z.array(ProviderModeOptionSchema).optional(),
  shownModels: z.array(z.string()).optional(),
  models: z.array(ProviderModelOptionSchema),
});

export type ProviderModeOption = z.infer<typeof ProviderModeOptionSchema>;

export const PaseoProfileSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  icon: z.string().optional(),
  color: z.string().optional(),
  provider: z.string(),
  model: z.string().optional(),
  modeId: z.string().optional(),
  thinkingOptionId: z.string().optional(),
  notes: z.string().optional(),
});

export type ProviderSummary = z.infer<typeof ProviderSummarySchema>;
export type ProviderModelOption = z.infer<typeof ProviderModelOptionSchema>;
export type PaseoProfileSummary = z.infer<typeof PaseoProfileSummarySchema>;

export const providersRpc = defineRpc({
  name: "pstack.providers",
  input: z.object({}),
  output: z.object({
    providers: z.array(ProviderSummarySchema),
    profiles: z.array(PaseoProfileSummarySchema),
  }),
});

const ProfileAction = z.enum(["match", "generate"]);
const ProfileChoice = z.object({
  profile: PaseoProfileSummarySchema,
  targets: z.array(z.string()),
  create: z.boolean(),
});
export type ProfileChoice = z.infer<typeof ProfileChoice>;

const ProfilePlanSchema = z.object({
  token: z.string(),
  action: ProfileAction,
  revision: z.string(),
  choices: z.array(ProfileChoice),
  skipped: z.array(z.object({
    target: z.string(),
    reason: z.enum(["inherit", "unmatched", "unavailable", "missing", "invalid"]),
  })),
});
export type ProfilePlan = z.infer<typeof ProfilePlanSchema>;

export const previewProfilesRpc = defineRpc({
  name: "pstack.profiles.preview",
  input: z.object({ action: ProfileAction }),
  output: ProfilePlanSchema,
});

export const applyProfilesRpc = defineRpc({
  name: "pstack.profiles.apply",
  input: z.object({
    action: ProfileAction,
    token: z.string(),
    selected: z.array(PaseoProfileSummarySchema).min(1),
  }),
  output: z.object({ roleModels: PstackRoleModelsSchema, created: z.number(), bound: z.number() }),
});

export const buildPromptRpc = defineRpc({
  name: "pstack.build_prompt",
  input: z.object({
    kind: PstackItemKindSchema,
    name: z.string().min(1),
    userArgs: z.string().optional(),
  }),
  output: z.object({
    prompt: z.string(),
    title: z.string(),
    absolutePath: z.string(),
    adapterPath: z.string(),
  }),
});

export const syncGlobalSkillsRpc = defineRpc({
  name: "pstack.sync_global_skills",
  input: z.object({
    action: z.enum(["status", "sync", "remove"]),
  }),
  output: z.object({
    targetDir: z.string(),
    installedCount: z.number(),
    totalCount: z.number(),
    createdCount: z.number(),
    skippedCount: z.number(),
    removedCount: z.number(),
    syncedNames: z.array(z.string()),
    message: z.string(),
  }),
});
