import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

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

export const ProviderModelOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  spec: z.string(),
});

export const ProviderSummarySchema = z.object({
  id: z.string(),
  label: z.string(),
  available: z.boolean(),
  models: z.array(ProviderModelOptionSchema),
});

export const providersRpc = defineRpc({
  name: "pstack.providers",
  input: z.object({}),
  output: z.object({
    providers: z.array(ProviderSummarySchema),
  }),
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
