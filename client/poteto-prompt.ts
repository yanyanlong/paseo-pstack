import type { PstackCatalogItem } from "../shared/rpc";

const POTETO_MODE_METADATA_KEY = "pstack.potetoMode";
const TASK_SEPARATOR = "\n\nTask:\n";
const CLEAR_OPTION_ID = "__clear__";

const CURATED_PLAYBOOKS = [
  "feature",
  "bug-fix",
  "investigation",
  "refactoring",
  "perf-issue",
  "prototype",
  "multi-phase-plan",
  "autonomous-run",
  "babysit",
  "shipping",
] as const;

const CURATED_SKILLS = [
  "architect",
  "arena",
  "interrogate",
  "swarm",
  "tdd",
  "figure-it-out",
  "how",
  "why",
  "blast-radius",
  "sharpen",
  "teach",
  "ketchup",
] as const;

const CURATED_PLAYBOOK_SET = new Set<string>(CURATED_PLAYBOOKS);
const CURATED_SKILL_SET = new Set<string>(CURATED_SKILLS);
const SKIPPED_SKILLS = new Set(["poteto-mode", "setup-pstack"]);
const CLEAR_LATIN_TERMS = ["clear", "reset"] as const;
const CLEAR_CJK_TERMS = ["清除", "取消"] as const;

export type PromptPickerContext = "new-workspace" | "draft" | "agent";
export type SelectablePromptKind = "playbook" | "skill" | "principle";

export interface SelectedPotetoPrompt {
  readonly kind: SelectablePromptKind;
  readonly name: string;
  readonly title: string;
}

export type PromptPickerAction =
  | { readonly type: "clear" }
  | {
      readonly type: "select";
      readonly kind: SelectablePromptKind;
      readonly name: string;
      readonly title: string;
    };

export interface PromptComboboxOption {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly action: PromptPickerAction;
}

export interface PromptLocalizer {
  readonly clearLabel: string;
  readonly clearDescription: string;
  kindLabel(kind: SelectablePromptKind): string;
  title(item: PstackCatalogItem): string;
  description(item: PstackCatalogItem): string;
}

type PromptCatalogItem = PstackCatalogItem & { kind: SelectablePromptKind };

function isSelectablePromptKind(value: unknown): value is SelectablePromptKind {
  return value === "playbook" || value === "skill" || value === "principle";
}

export function isPotetoModeActive(
  metadata: Readonly<Record<string, unknown>> | undefined,
  defaultPotetoMode: boolean,
): boolean {
  const explicit = metadata?.[POTETO_MODE_METADATA_KEY];
  return explicit === true || (explicit === undefined && defaultPotetoMode);
}

export function shouldShowComposerPromptPicker(
  context: PromptPickerContext,
  potetoModeActive: boolean,
): boolean {
  return potetoModeActive && (context === "new-workspace" || context === "draft");
}

export function parseSelectedPotetoPrompt(raw: unknown): SelectedPotetoPrompt | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!isSelectablePromptKind(record.kind)) return null;
  const name = typeof record.name === "string" ? record.name.trim() : "";
  const title = typeof record.title === "string" ? record.title.trim() : "";
  if (!name || !title) return null;
  return { kind: record.kind, name, title };
}

export function serializeSelectedPotetoPrompt(
  prompt: SelectedPotetoPrompt,
): Record<string, string> {
  return { kind: prompt.kind, name: prompt.name, title: prompt.title };
}

function managedPrefix(previousTemplate: string | null): string | null {
  return previousTemplate ? `${previousTemplate}${TASK_SEPARATOR}` : null;
}

export function applyPromptTemplate(
  currentPrompt: string,
  previousTemplate: string | null,
  nextTemplate: string,
): string {
  const prefix = managedPrefix(previousTemplate);
  const userTask =
    prefix && currentPrompt.startsWith(prefix)
      ? currentPrompt.slice(prefix.length)
      : currentPrompt;
  return `${nextTemplate}${TASK_SEPARATOR}${userTask}`;
}

export function removePromptTemplate(
  currentPrompt: string,
  previousTemplate: string | null,
): string {
  const prefix = managedPrefix(previousTemplate);
  if (!prefix || !currentPrompt.startsWith(prefix)) return currentPrompt;
  return currentPrompt.slice(prefix.length);
}

function isPromptCatalogItem(item: PstackCatalogItem): item is PromptCatalogItem {
  if (!isSelectablePromptKind(item.kind)) return false;
  if (item.kind === "skill" && SKIPPED_SKILLS.has(item.name)) return false;
  return true;
}

function makeClearOption(localizer: PromptLocalizer): PromptComboboxOption {
  return {
    id: CLEAR_OPTION_ID,
    label: localizer.clearLabel,
    description: localizer.clearDescription,
    action: { type: "clear" },
  };
}

function makePromptOption(
  item: PromptCatalogItem,
  localizer: PromptLocalizer,
): PromptComboboxOption {
  const label = localizer.title(item) || item.title;
  const description = localizer.description(item) || item.description;
  return {
    id: `${item.kind}:${item.name}`,
    label,
    description: `${localizer.kindLabel(item.kind)} · ${item.name} — ${description}`,
    action: { type: "select", kind: item.kind, name: item.name, title: item.title },
  };
}

function matchesClearQuery(query: string): boolean {
  return (
    CLEAR_LATIN_TERMS.some(
      (term) => query.includes(term) || (query.length >= 3 && term.startsWith(query)),
    ) || CLEAR_CJK_TERMS.some((term) => query.includes(term) || term.startsWith(query))
  );
}

function matchesPromptQuery(
  item: PromptCatalogItem,
  query: string,
  localizer: PromptLocalizer,
): boolean {
  const fields = [
    item.name,
    item.title,
    item.category,
    item.description,
    item.kind,
    localizer.title(item),
    localizer.kindLabel(item.kind),
    localizer.description(item),
  ];
  return fields.some((field) => field.toLowerCase().includes(query));
}

function orderedItemsForEmptyQuery(items: readonly PromptCatalogItem[]): PromptCatalogItem[] {
  const playbooks = items.filter((item) => item.kind === "playbook");
  const skills = items.filter((item) => item.kind === "skill");

  return [
    ...CURATED_PLAYBOOKS.flatMap((name) => {
      const item = playbooks.find((candidate) => candidate.name === name);
      return item ? [item] : [];
    }),
    ...CURATED_SKILLS.flatMap((name) => {
      const item = skills.find((candidate) => candidate.name === name);
      return item ? [item] : [];
    }),
    ...playbooks.filter((item) => !CURATED_PLAYBOOK_SET.has(item.name)),
    ...skills.filter((item) => !CURATED_SKILL_SET.has(item.name)),
  ];
}

export function buildPromptComboboxOptions(
  items: readonly PstackCatalogItem[],
  query: string,
  selected: SelectedPotetoPrompt | null,
  localizer: PromptLocalizer,
): PromptComboboxOption[] {
  const promptItems = items.filter(isPromptCatalogItem);
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    const options = orderedItemsForEmptyQuery(promptItems).map((item) =>
      makePromptOption(item, localizer),
    );
    if (selected) options.unshift(makeClearOption(localizer));
    return options;
  }

  const options: PromptComboboxOption[] = [];
  if (selected && matchesClearQuery(normalizedQuery)) {
    options.push(makeClearOption(localizer));
  }
  for (const item of promptItems) {
    if (matchesPromptQuery(item, normalizedQuery, localizer)) {
      options.push(makePromptOption(item, localizer));
    }
  }
  return options;
}
