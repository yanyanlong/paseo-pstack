import {
  type PluginClientContext,
  type PluginComposerItemProps,
  type PluginComposerPillItemProps,
  type PluginComposerPillPopoverProps,
  useAgent,
  useComposer,
  useComposers,
  useRpc,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import { Combobox, ComposerPill, ScrollView, Toggle, useToast } from "@getpaseo/plugin/client/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { buildPromptRpc, catalogRpc } from "../shared/rpc";
import {
  POTETO_MODE_METADATA_KEY,
  POTETO_PROMPT_METADATA_KEY,
  type PstackBudget,
  pstackSettings,
} from "../shared/settings";
import { LIBRARY_SCREEN_ID, SETTINGS_SCREEN_ID } from "./commands";
import { messages } from "./i18n";
import {
  applyPromptTemplate,
  buildPromptComboboxOptions,
  isPotetoModeActive,
  parseSelectedPotetoPrompt,
  type PromptComboboxOption,
  type PromptLocalizer,
  removePromptTemplate,
  type SelectedPotetoPrompt,
  type SelectablePromptKind,
  serializeSelectedPotetoPrompt,
  shouldShowComposerPromptPicker,
} from "./poteto-prompt";
import { POTATO_ICON } from "../shared/icons";

const QUICK_PLAYBOOK_SLUGS = [
  "bug-fix",
  "feature",
  "investigation",
  "refactoring",
  "babysit",
  "shipping",
] as const;

type QuickPlaybookSlug = (typeof QUICK_PLAYBOOK_SLUGS)[number];

const templateCache = new Map<string, string>();

const KNOWN_PLAYBOOK_NAMES = new Set([
  "investigation",
  "bug-fix",
  "perf-issue",
  "hillclimb",
  "runtime-forensics",
  "trace-forensics",
  "feature",
  "refactoring",
  "prototype",
  "visual-parity",
  "authoring-a-skill",
  "eval",
  "babysit",
  "shipping",
  "autonomous-run",
  "autopilot-full",
  "autopilot-stack",
  "session-pickup",
  "pause-safely",
  "multi-phase-plan",
  "worktree-cleanup",
  "opening-a-pr",
]);

const SKILL_DESCRIPTION_KEYS: Readonly<Record<string, string>> = {
  "poteto-help": "commands.slash.potetoHelpDesc",
  arena: "commands.slash.arenaDesc",
  interrogate: "commands.slash.interrogateDesc",
  swarm: "commands.slash.swarmDesc",
  architect: "commands.slash.architectDesc",
  how: "commands.slash.howDesc",
  why: "commands.slash.whyDesc",
  sharpen: "commands.slash.sharpenDesc",
  reframe: "commands.slash.reframeDesc",
  "in-your-own-words": "commands.slash.inYourOwnWordsDesc",
  "blast-radius": "commands.slash.blastRadiusDesc",
  "no-comments": "commands.slash.noCommentsDesc",
  unslop: "commands.slash.unslopDesc",
  bro: "commands.slash.broDesc",
  tdd: "commands.slash.tddDesc",
  ketchup: "commands.slash.ketchupDesc",
  teach: "commands.slash.teachDesc",
  "figure-it-out": "commands.slash.figureItOutDesc",
};

type BuildPromptFn = (input: {
  kind: SelectablePromptKind;
  name: string;
  userArgs?: string;
}) => Promise<{ prompt: string; title: string }>;

function templateCacheKey(hostId: string, kind: SelectablePromptKind, name: string): string {
  return `${hostId}:${kind}:${name}`;
}

async function resolvePromptTemplate(
  hostId: string,
  kind: SelectablePromptKind,
  name: string,
  buildPrompt: BuildPromptFn,
): Promise<string | null> {
  const key = templateCacheKey(hostId, kind, name);
  const cached = templateCache.get(key);
  if (cached !== undefined) return cached;
  try {
    const built = await buildPrompt({ kind, name, userArgs: "" });
    templateCache.set(key, built.prompt);
    return built.prompt;
  } catch {
    return null;
  }
}

function localizePromptTitle(
  prompt: Pick<SelectedPotetoPrompt, "kind" | "name" | "title">,
  translate: (key: string) => string,
): string {
  if (prompt.kind === "playbook" && KNOWN_PLAYBOOK_NAMES.has(prompt.name)) {
    return translate(`composer.promptPicker.playbookTitles.pb_${prompt.name}`);
  }
  return prompt.title;
}

function createPromptLocalizer(translate: (key: string) => string): PromptLocalizer {
  return {
    clearLabel: translate("composer.promptPicker.clearLabel"),
    clearDescription: translate("composer.promptPicker.clearDescription"),
    kindLabel: (kind) => translate(`composer.promptPicker.kinds.${kind}`),
    title: (item) => {
      if (item.kind === "playbook") {
        return localizePromptTitle(
          { kind: "playbook", name: item.name, title: item.title },
          translate,
        );
      }
      return item.title;
    },
    description: (item) => {
      if (item.kind === "playbook" && KNOWN_PLAYBOOK_NAMES.has(item.name)) {
        return translate(`library.playbookDescriptions.pb_${item.name}`);
      }
      if (item.kind === "skill") {
        const key = SKILL_DESCRIPTION_KEYS[item.name];
        if (key) return translate(key);
      }
      return item.description;
    },
  };
}

function PotetoModeToggle({ host }: PluginComposerItemProps) {
  const composer = useComposer();
  const settings = useSettings(pstackSettings);
  const buildPrompt = useRpc(buildPromptRpc);
  const { t } = useTranslation(messages);
  const defaultOn = settings.status === "ready" ? settings.values.defaultPotetoMode : false;
  const isActive = isPotetoModeActive(composer.agent.metadata, defaultOn);

  return (
    <Toggle
      title={t("common.potetoMode")}
      icon={POTATO_ICON}
      value={isActive}
      onValueChange={async ({ value }) => {
        const metadataPatch: Record<string, boolean | null> = {
          [POTETO_MODE_METADATA_KEY]: value ? true : defaultOn ? false : null,
        };
        if (!value) {
          const selected = parseSelectedPotetoPrompt(
            composer.agent.metadata[POTETO_PROMPT_METADATA_KEY],
          );
          if (selected) {
            if (shouldShowComposerPromptPicker(composer.context, true)) {
              const prevTemplate = await resolvePromptTemplate(
                host.id,
                selected.kind,
                selected.name,
                buildPrompt,
              );
              composer.setPrompt(removePromptTemplate(composer.prompt, prevTemplate));
            }
            metadataPatch[POTETO_PROMPT_METADATA_KEY] = null;
          }
        }
        await composer.setMetadata(metadataPatch);
      }}
    />
  );
}

function PotetoPromptPicker({ host }: PluginComposerItemProps) {
  const composer = useComposer();
  const settings = useSettings(pstackSettings);
  const fetchCatalog = useRpc(catalogRpc);
  const buildPrompt = useRpc(buildPromptRpc);
  const queryClient = useQueryClient();
  const { t } = useTranslation(messages);

  const defaultOn = settings.status === "ready" ? settings.values.defaultPotetoMode : false;
  const isActive = isPotetoModeActive(composer.agent.metadata, defaultOn);
  if (!shouldShowComposerPromptPicker(composer.context, isActive)) return null;

  const selected = parseSelectedPotetoPrompt(
    composer.agent.metadata[POTETO_PROMPT_METADATA_KEY],
  );
  const translate = (key: string) => t(key as "composer.promptPicker.title");
  const localizer = createPromptLocalizer(translate);

  return (
    <Combobox<PromptComboboxOption>
      title={t("composer.promptPicker.title")}
      icon="Sparkles"
      value={
        selected
          ? {
              id: `${selected.kind}:${selected.name}`,
              label: localizePromptTitle(selected, translate),
            }
          : null
      }
      search={async ({ query }) => {
        const catalog = await queryClient.fetchQuery({
          queryKey: ["pstack", "catalog", host.id],
          queryFn: () => fetchCatalog({}),
          staleTime: 60_000,
        });
        return buildPromptComboboxOptions(catalog.items, query, selected, localizer);
      }}
      onSelect={async ({ item }) => {
        const prevTemplate = selected
          ? await resolvePromptTemplate(host.id, selected.kind, selected.name, buildPrompt)
          : null;
        if (item.action.type === "clear") {
          composer.setPrompt(removePromptTemplate(composer.prompt, prevTemplate));
          await composer.setMetadata({ [POTETO_PROMPT_METADATA_KEY]: null });
          return;
        }
        const { kind, name } = item.action;
        const built = await buildPrompt({ kind, name, userArgs: "" });
        templateCache.set(templateCacheKey(host.id, kind, name), built.prompt);
        const nextPrompt = applyPromptTemplate(composer.prompt, prevTemplate, built.prompt);
        composer.setPrompt(nextPrompt);
        await composer.setMetadata({
          [POTETO_PROMPT_METADATA_KEY]: serializeSelectedPotetoPrompt({
            kind,
            name,
            title: built.title,
          }),
        });
        await composer
          .focus({ selection: { start: nextPrompt.length, end: nextPrompt.length } })
          .catch(() => {});
      }}
    />
  );
}

export function registerPstackComposerControls(client: PluginClientContext): () => void {
  function PotetoModePopover({ theme, agentId, close }: PluginComposerPillPopoverProps) {
    const settings = useSettings(pstackSettings);
    const buildPrompt = useRpc(buildPromptRpc);
    const toast = useToast();
    const { t, locale } = useTranslation(messages);
    const [agentComposer] = useComposers(agentId ? { agentId } : { focused: true });

    const budgetKey: PstackBudget = settings.status === "ready" ? settings.values.budget : "large";
    const budgetLabel = t(`settings.budget.${budgetKey}` as const);

    const styles = useMemo(
      () => ({
        root: {
          flex: 1,
          minHeight: 0,
          padding: 14,
          backgroundColor: theme.colors.surface0,
          gap: 10,
        },
        title: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.lg ?? 16,
          fontWeight: "600" as const,
        },
        subtitle: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
        },
        sectionLabel: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
          fontWeight: "600" as const,
          marginTop: 4,
        },
        grid: {
          flexDirection: "row" as const,
          flexWrap: "wrap" as const,
          gap: 8,
        },
        chip: {
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        chipText: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "500" as const,
        },
        footerRow: {
          flexDirection: "row" as const,
          gap: 8,
          paddingTop: 6,
          borderTopWidth: 1,
          borderTopColor: theme.colors.border,
        },
        actionBtn: {
          flex: 1,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 8,
          backgroundColor: theme.colors.surface2,
          alignItems: "center" as const,
        },
        actionText: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "500" as const,
        },
      }),
      [theme],
    );

    async function insertPlaybook(slug: QuickPlaybookSlug, label: string) {
      try {
        const built = await buildPrompt({ kind: "playbook", name: slug, userArgs: "" });
        if (agentComposer) {
          agentComposer.insertText(`${built.prompt}\n\nTask:\n`);
          close();
          await agentComposer.focus();
        } else {
          toast.show(t("composer.loadedPlaybookToast", { label }));
          close();
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    }

    return (
      <View style={styles.root}>
        <View>
          <Text accessibilityLanguage={locale} style={styles.title}>
            {t("composer.popoverTitle")}
          </Text>
          <Text accessibilityLanguage={locale} style={styles.subtitle}>
            {t("composer.popoverBudget", { budget: budgetLabel })}
          </Text>
        </View>
        <Text accessibilityLanguage={locale} style={styles.sectionLabel}>
          {t("composer.quickInsertLabel")}
        </Text>
        <ScrollView style={{ flex: 1 }}>
          <View style={styles.grid}>
            {QUICK_PLAYBOOK_SLUGS.map((slug) => {
              const label = t(`composer.quickPlaybooks.${slug}` as const);
              return (
                <Pressable
                  key={slug}
                  accessibilityRole="button"
                  accessibilityLabel={t("composer.insertPlaybookA11y", { label })}
                  onPress={() => void insertPlaybook(slug, label)}
                  style={styles.chip}
                >
                  <Text accessibilityLanguage={locale} style={styles.chipText}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
        <View style={styles.footerRow}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              close();
              client.openScreen({ screenId: LIBRARY_SCREEN_ID });
            }}
            style={styles.actionBtn}
          >
            <Text accessibilityLanguage={locale} style={styles.actionText}>
              {t("common.library")}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              close();
              client.openSettings(SETTINGS_SCREEN_ID);
            }}
            style={styles.actionBtn}
          >
            <Text accessibilityLanguage={locale} style={styles.actionText}>
              {t("common.settings")}
            </Text>
          </Pressable>
          {agentComposer ? (
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                await agentComposer.setMetadata({ [POTETO_MODE_METADATA_KEY]: false });
                close();
              }}
              style={styles.actionBtn}
            >
              <Text accessibilityLanguage={locale} style={styles.actionText}>
                {t("common.turnOff")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  function PotetoModePill({ agentId, openPopover }: PluginComposerPillItemProps) {
    const metadata = useAgent(agentId, (agent) => agent.metadata);
    const settings = useSettings(pstackSettings);
    const { t } = useTranslation(messages);
    const defaultOn = settings.status === "ready" ? settings.values.defaultPotetoMode : false;
    const isActive = isPotetoModeActive(metadata ?? undefined, defaultOn);

    if (!isActive) return null;

    return (
      <ComposerPill
        icon={POTATO_ICON}
        label={t("common.potetoMode")}
        title={t("composer.pillTooltip")}
        onPress={() => openPopover(PotetoModePopover)}
      />
    );
  }

  const removeToggle = client.addComposerItem({
    id: "poteto-mode-toggle",
    Component: PotetoModeToggle,
  });

  const removePromptPicker = client.addComposerItem({
    id: "poteto-prompt-picker",
    Component: PotetoPromptPicker,
  });

  const removePill = client.addComposerPillItem({
    id: "poteto-mode-pill",
    title: messages.message("common.potetoMode"),
    Component: PotetoModePill,
  });

  return () => {
    removePill();
    removePromptPicker();
    removeToggle();
  };
}
