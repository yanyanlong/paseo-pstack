import {
  type PluginClientContext,
  type PluginScreenProps,
  type PluginSidebarItemProps,
  useComposers,
  useRpc,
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

type FilterTab = "playbook" | "skill" | "principle" | "persona" | "guide" | "adapter";

const TABS: readonly { key: FilterTab; label: string }[] = [
  { key: "playbook", label: "Playbooks" },
  { key: "skill", label: "Skills" },
  { key: "principle", label: "Principles" },
  { key: "persona", label: "Personas" },
  { key: "guide", label: "Guides" },
  { key: "adapter", label: "Paseo Adapter" },
];

export function createLibraryComponents(client: PluginClientContext) {
  function PstackSidebarItem({ currentScreen, openScreen }: PluginSidebarItemProps) {
    return (
      <SidebarRow
        icon="Crown"
        label="Pstack"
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

    const [activeTab, setActiveTab] = useState<FilterTab>("playbook");
    const [searchQuery, setSearchQuery] = useState("");
    const [selectedItem, setSelectedItem] = useState<PstackCatalogItem | null>(null);

    const catalogQuery = useQuery({
      queryKey: ["pstack", "catalog"],
      queryFn: () => fetchCatalog({}),
      staleTime: 60_000,
    });

    const filteredItems = useMemo(() => {
      const all = catalogQuery.data?.items ?? [];
      const q = searchQuery.trim().toLowerCase();
      return all.filter((item) => {
        if (activeTab === "adapter") {
          return item.kind === "adapter" || item.kind === "worker";
        }
        if (item.kind !== activeTab) return false;
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      });
    }, [catalogQuery.data, activeTab, searchQuery]);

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
          toast.show(`Inserted ${item.title} into composer`, { variant: "success" });
        } else {
          await copyText(built.prompt);
          toast.show("No active agent composer — copied prompt to clipboard", {
            variant: "info",
          });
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
        toast.show(`Copied ${item.title} prompt`, { variant: "success" });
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
      return (
        <View style={styles.root}>
          <Text style={styles.emptyText}>
            Failed to load pstack catalog:{" "}
            {catalogQuery.error instanceof Error
              ? catalogQuery.error.message
              : String(catalogQuery.error)}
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
              <Icon name="Crown" size={20} color={theme.colors.accent} />
              <Text style={styles.title}>Pstack Library</Text>
              {catalogQuery.data?.version ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>v{catalogQuery.data.version}</Text>
                </View>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Configure Pstack settings"
              onPress={() => client.openSettings(SETTINGS_SCREEN_ID)}
              style={styles.settingsBtn}
            >
              <Icon name="SlidersHorizontal" size={14} color={theme.colors.foreground} />
              <Text style={styles.settingsBtnText}>Models & Budget</Text>
            </Pressable>
          </View>

          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search playbooks, skills, principles..."
            placeholderTextColor={theme.colors.foregroundMuted}
            style={styles.searchInput}
          />

          <View style={styles.tabsRow}>
            {TABS.map((tab) => {
              const active = activeTab === tab.key;
              const count =
                tab.key === "adapter"
                  ? 2
                  : counts
                    ? counts[tab.key as keyof typeof counts]
                    : undefined;
              return (
                <Pressable
                  key={tab.key}
                  accessibilityRole="button"
                  onPress={() => {
                    setActiveTab(tab.key);
                    setSelectedItem(null);
                  }}
                  style={[styles.tab, active && styles.tabActive]}
                >
                  <Text style={[styles.tabText, active && styles.tabTextActive]}>
                    {tab.label}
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
                <Text style={styles.emptyText}>No matching items.</Text>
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
                        <Text style={styles.cardCat}>{item.category}</Text>
                      </View>
                      <Text style={styles.cardDesc} numberOfLines={2}>
                        {item.description}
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
                          <Text style={{ color: theme.colors.accent, fontSize: 13 }}>
                            ← Back to list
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
                        <Text style={styles.primaryBtnText}>
                          {focusedComposer ? "Insert in Composer" : "Copy Invocation"}
                        </Text>
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => void handleCopyPrompt(effectiveSelected)}
                        style={styles.secondaryBtn}
                      >
                        <Icon name="Copy" size={13} color={theme.colors.foreground} />
                        <Text style={styles.secondaryBtnText}>Copy</Text>
                      </Pressable>
                    </View>
                  </View>

                  <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.markdownContainer}>
                    {detailQuery.isLoading ? (
                      <Loading />
                    ) : detailQuery.data?.content ? (
                      <Markdown>{detailQuery.data.content}</Markdown>
                    ) : (
                      <Text style={styles.emptyText}>Select an item to preview its content.</Text>
                    )}
                  </ScrollView>
                </>
              ) : (
                <Text style={styles.emptyText}>Select an item from the list to inspect it.</Text>
              )}
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  return { PstackSidebarItem, PstackLibraryScreen };
}
