import {
  type PluginClientContext,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useComposers,
  useRpc,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
  copyText,
  Icon,
  Loading,
  Markdown,
  ScrollView,
  SidebarRow,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  buildPromptRpc,
  catalogRpc,
  type PstackCatalogItem,
  type PstackItemKind,
  readItemRpc,
} from "../shared/rpc";
import { LIBRARY_SCREEN_ID, SETTINGS_SCREEN_ID } from "./commands";
import { isChineseLocale, messages } from "./i18n";
import { POTATO_ICON } from "../shared/icons";

type FilterTab = "playbook" | "skill" | "principle" | "persona" | "guide" | "adapter";

const TAB_KEYS: readonly FilterTab[] = [
  "playbook",
  "skill",
  "principle",
  "persona",
  "guide",
  "adapter",
];

const KNOWN_CATEGORIES = new Set([
  "Playbook",
  "Core & Routing",
  "Clarify & Frame",
  "Understand & Catch Up",
  "Design & Multi-Agent",
  "Build & Clean",
  "Verify & Audit",
  "Improve & Meta",
  "Workflow",
  "Core",
  "Architecture",
  "Verification",
  "Delegation",
  "Meta",
  "Principle",
  "Subagent Persona",
  "Guide",
  "Harness Adapter",
  "Core Contract",
]);

const KNOWN_PLAYBOOK_DESC_KEYS = new Set([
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

export function createLibraryComponents(client: PluginClientContext) {
  function PstackSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
    const { t } = useTranslation(messages);
    return (
      <SidebarRow
        icon={POTATO_ICON}
        label={t("common.pluginTitle")}
        active={currentScreen?.screenId === LIBRARY_SCREEN_ID}
        onPress={() => openScreen({ screenId: LIBRARY_SCREEN_ID })}
      />
    );
  }

  function PstackLibraryScreen({ theme, layout }: PluginScreenProps) {
    const fetchCatalog = useRpc(catalogRpc);
    const fetchItem = useRpc(readItemRpc);
    const buildPrompt = useRpc(buildPromptRpc);
    const [focusedComposer] = useComposers({ focused: true });
    const toast = useToast();
    const { t, locale } = useTranslation(messages);

    const [activeTab, setActiveTab] = useState<FilterTab>("playbook");
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedItem, setSelectedItem] = useState<PstackCatalogItem | null>(null);

    const catalogQuery = useQuery({
      queryKey: ["pstack", "catalog"],
      queryFn: () => fetchCatalog({}),
      staleTime: 60_000,
    });

    function localizedCategory(category: string): string {
      if (KNOWN_CATEGORIES.has(category)) {
        return t(`library.categories.${category}` as "library.categories.Playbook");
      }
      return category;
    }

    function localizedDescription(item: PstackCatalogItem): string {
      if (item.kind === "playbook" && isChineseLocale(locale) && KNOWN_PLAYBOOK_DESC_KEYS.has(item.name)) {
        return t(
          `library.playbookDescriptions.pb_${item.name}` as "library.playbookDescriptions.pb_bug-fix",
        );
      }
      return item.description;
    }

    const filteredItems = useMemo(() => {
      const all = catalogQuery.data?.items ?? [];
      const q = searchQuery.trim().toLowerCase();
      return all.filter((item) => {
        if (activeTab === "adapter") {
          return item.kind === "adapter" || item.kind === "worker";
        }
        if (item.kind !== activeTab) return false;
        if (!q) return true;
        const catLabel = localizedCategory(item.category).toLowerCase();
        const descLabel = localizedDescription(item).toLowerCase();
        return (
          item.name.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          catLabel.includes(q) ||
          item.description.toLowerCase().includes(q) ||
          descLabel.includes(q)
        );
      });
    }, [catalogQuery.data, activeTab, searchQuery, locale]);

    const effectiveSelected = useMemo(() => {
      if (selectedItem) return selectedItem;
      if (!layout.compact && filteredItems.length > 0) {
        return filteredItems[0];
      }
      return null;
    }, [selectedItem, layout.compact, filteredItems]);

    const detailQuery = useQuery({
      queryKey: ["pstack", "item", effectiveSelected?.kind, effectiveSelected?.name],
      queryFn: () =>
        effectiveSelected
          ? fetchItem({ kind: effectiveSelected.kind, name: effectiveSelected.name })
          : Promise.resolve(null),
      enabled: Boolean(effectiveSelected),
      staleTime: 60_000,
    });

    const styles = useMemo(
      () => ({
        root: {
          flex: 1,
          backgroundColor: theme.colors.surface0,
        },
        header: {
          paddingHorizontal: layout.compact ? 14 : 20,
          paddingTop: layout.compact ? 12 : 16,
          paddingBottom: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          gap: 10,
        },
        headerTop: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          justifyContent: "space-between" as const,
          gap: 10,
        },
        titleRow: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 8,
          flexShrink: 1,
        },
        title: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.xl ?? 20,
          fontWeight: "700" as const,
        },
        badge: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: theme.colors.surface2,
        },
        badgeText: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
        },
        settingsBtn: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        settingsBtnText: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "500" as const,
        },
        searchInput: {
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          borderRadius: 8,
          paddingHorizontal: 12,
          paddingVertical: 8,
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.base ?? 14,
        },
        tabsRow: {
          flexDirection: "row" as const,
          flexWrap: "wrap" as const,
          gap: 6,
        },
        tab: {
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 8,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        tabActive: {
          backgroundColor: theme.colors.accent,
          borderColor: theme.colors.accent,
        },
        tabText: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
          fontWeight: "500" as const,
        },
        tabTextActive: {
          color: theme.colors.accentForeground,
        },
        body: {
          flex: 1,
          flexDirection: layout.compact ? ("column" as const) : ("row" as const),
          minHeight: 0,
        },
        listPane: {
          width: layout.compact ? ("100%" as const) : 340,
          flex: layout.compact ? 1 : undefined,
          borderRightWidth: layout.compact ? 0 : 1,
          borderRightColor: theme.colors.border,
        },
        listContent: {
          padding: 12,
          gap: 8,
        },
        card: {
          padding: 12,
          borderRadius: 10,
          backgroundColor: theme.colors.surface1,
          borderWidth: 1,
          borderColor: theme.colors.border,
          gap: 4,
        },
        cardActive: {
          borderColor: theme.colors.accent,
          backgroundColor: theme.colors.surface2,
        },
        cardHeader: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          justifyContent: "space-between" as const,
          gap: 8,
        },
        cardTitle: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.base ?? 14,
          fontWeight: "600" as const,
          flexShrink: 1,
        },
        cardCat: {
          color: theme.colors.foregroundMuted,
          fontSize: (theme.fontSize?.sm ?? 12) - 1,
        },
        cardDesc: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
          lineHeight: 17,
        },
        detailPane: {
          flex: 1,
          minHeight: 0,
          backgroundColor: theme.colors.surface0,
        },
        detailToolbar: {
          flexDirection: "row" as const,
          flexWrap: "wrap" as const,
          alignItems: "center" as const,
          justifyContent: "space-between" as const,
          gap: 8,
          paddingHorizontal: layout.compact ? 14 : 20,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
        },
        detailTitleBlock: {
          flexShrink: 1,
          gap: 2,
        },
        detailTitle: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.lg ?? 16,
          fontWeight: "700" as const,
        },
        detailMeta: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
        },
        detailActions: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 8,
        },
        primaryBtn: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 8,
          backgroundColor: theme.colors.accent,
        },
        primaryBtnText: {
          color: theme.colors.accentForeground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "600" as const,
        },
        secondaryBtn: {
          flexDirection: "row" as const,
          alignItems: "center" as const,
          gap: 6,
          paddingHorizontal: 10,
          paddingVertical: 7,
          borderRadius: 8,
          backgroundColor: theme.colors.surface2,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        secondaryBtnText: {
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "500" as const,
        },
        markdownContainer: {
          padding: layout.compact ? 14 : 20,
        },
        emptyText: {
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.base ?? 14,
          padding: 20,
        },
      }),
      [theme, layout.compact],
    );

    async function handleInsertPrompt(item: PstackCatalogItem) {
      try {
        const built = await buildPrompt({
          kind: item.kind as PstackItemKind,
          name: item.name,
          userArgs: "",
        });
        if (focusedComposer) {
          focusedComposer.insertText(`${built.prompt}\n\nTask:\n`);
          await focusedComposer.focus();
          toast.show(t("library.insertedToast", { title: item.title }), { variant: "success" });
        } else {
          await copyText(built.prompt);
          toast.show(t("library.copiedNoComposerToast"), { variant: "info" });
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    }

    async function handleCopyPrompt(item: PstackCatalogItem) {
      try {
        const built = await buildPrompt({
          kind: item.kind as PstackItemKind,
          name: item.name,
          userArgs: "",
        });
        await copyText(built.prompt);
        toast.show(t("library.copiedPromptToast", { title: item.title }), { variant: "success" });
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    }

    if (catalogQuery.isLoading) {
      return (
        <View style={styles.root}>
          <Loading />
        </View>
      );
    }

    if (catalogQuery.error) {
      const errorText =
        catalogQuery.error instanceof Error
          ? catalogQuery.error.message
          : String(catalogQuery.error);
      return (
        <View style={styles.root}>
          <Text accessibilityLanguage={locale} style={styles.emptyText}>
            {t("library.loadFailed", { error: errorText })}
          </Text>
        </View>
      );
    }

    const counts = catalogQuery.data?.counts;
    const showList = !layout.compact || !selectedItem;
    const showDetail = !layout.compact || Boolean(selectedItem);

    return (
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.titleRow}>
              <Icon icon={POTATO_ICON} size={20} color={theme.colors.accent} />
              <Text accessibilityLanguage={locale} style={styles.title}>
                {t("library.title")}
              </Text>
              {catalogQuery.data?.version ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>v{catalogQuery.data.version}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("library.configureSettingsA11y")}
              onPress={() => client.openSettings(SETTINGS_SCREEN_ID)}
              style={styles.settingsBtn}
            >
              <Icon name="SlidersHorizontal" size={14} color={theme.colors.foreground} />
              <Text accessibilityLanguage={locale} style={styles.settingsBtnText}>
                {t("library.modelsAndBudget")}
              </Text>
            </Pressable>
          </View>

          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={t("library.searchPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.searchInput}
          />

          <View style={styles.tabsRow}>
            {TAB_KEYS.map((tabKey) => {
              const active = activeTab === tabKey;
              const count =
                tabKey === "adapter"
                  ? 2
                  : counts
                    ? counts[tabKey as keyof typeof counts]
                    : undefined;
              return (
                <Pressable
                  key={tabKey}
                  accessibilityRole="button"
                  onPress={() => {
                    setActiveTab(tabKey);
                    setSelectedItem(null);
                  }}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Text
                    accessibilityLanguage={locale}
                    style={[styles.tabText, active && styles.tabTextActive]}
                  >
                    {t(`library.tabs.${tabKey}` as const)}
                    {typeof count === "number" ? ` (${count})` : ""}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.body}>
          {showList ? (
            <ScrollView style={styles.listPane} contentContainerStyle={styles.listContent}>
              {filteredItems.length === 0 ? (
                <Text accessibilityLanguage={locale} style={styles.emptyText}>
                  {t("library.noMatchingItems")}
                </Text>
              ) : (
                filteredItems.map((item) => {
                  const isSelected = effectiveSelected?.id === item.id;
                  return (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      onPress={() => setSelectedItem(item)}
                      style={[styles.card, isSelected && styles.cardActive]}
                    >
                      <View style={styles.cardHeader}>
                        <Text style={styles.cardTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text accessibilityLanguage={locale} style={styles.cardCat}>
                          {localizedCategory(item.category)}
                        </Text>
                      </View>
                      <Text accessibilityLanguage={locale} style={styles.cardDesc} numberOfLines={2}>
                        {localizedDescription(item)}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
          ) : null}

          {showDetail ? (
            <View style={styles.detailPane}>
              {effectiveSelected ? (
                <>
                  <View style={styles.detailToolbar}>
                    <View style={styles.detailTitleBlock}>
                      {layout.compact ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setSelectedItem(null)}
                          style={{ marginBottom: 4 }}
                        >
                          <Text
                            accessibilityLanguage={locale}
                            style={{ color: theme.colors.accent, fontSize: 13 }}
                          >
                            {t("common.backToList")}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Text style={styles.detailTitle}>{effectiveSelected.title}</Text>
                      <Text style={styles.detailMeta}>
                        {effectiveSelected.kind}:{effectiveSelected.name} ·{" "}
                        {effectiveSelected.relativePath}
                      </Text>
                    </View>
                    <View style={styles.detailActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleInsertPrompt(effectiveSelected)}
                        style={styles.primaryBtn}
                      >
                        <Icon name="Send" size={13} color={theme.colors.accentForeground} />
                        <Text accessibilityLanguage={locale} style={styles.primaryBtnText}>
                          {focusedComposer
                            ? t("library.insertInComposer")
                            : t("library.copyInvocation")}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleCopyPrompt(effectiveSelected)}
                        style={styles.secondaryBtn}
                      >
                        <Icon name="Copy" size={13} color={theme.colors.foreground} />
                        <Text accessibilityLanguage={locale} style={styles.secondaryBtnText}>
                          {t("common.copy")}
                        </Text>
                      </Pressable>
                    </View>
                  </View>

                  <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.markdownContainer}>
                    {detailQuery.isLoading ? (
                      <Loading />
                    ) : detailQuery.data?.content ? (
                      <Markdown>{detailQuery.data.content}</Markdown>
                    ) : (
                      <Text accessibilityLanguage={locale} style={styles.emptyText}>
                        {t("library.selectToPreview")}
                      </Text>
                    )}
                  </ScrollView>
                </>
              ) : (
                <Text accessibilityLanguage={locale} style={styles.emptyText}>
                  {t("library.selectFromList")}
                </Text>
              )}
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  return { PstackSidebarItem, PstackLibraryScreen };
}
