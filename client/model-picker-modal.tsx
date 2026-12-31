import { type PluginSurfaceProps, useTranslation } from "@getpaseo/plugin/client";

type SurfaceTheme = PluginSurfaceProps["theme"];
import { Icon, Modal, ProviderIcon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  PaseoProfileSummary,
  ProviderModelOption,
  ProviderSummary,
} from "../shared/rpc";
import { profileIssue } from "../shared/profile-routing";
import { messages } from "./i18n";

const RAIL_INHERIT = "__inherit__";
const RAIL_PROFILES = "__profiles__";

type ModelFoldKind = "all" | "older" | null;

interface PartitionedModels {
  primary: ProviderModelOption[];
  folded: ProviderModelOption[];
  foldKind: ModelFoldKind;
  defaultExpanded: boolean;
}

/**
 * Mirrors Paseo's `partitionProviderModels` in `packages/app/src/provider-selection/model-curation.ts`.
 * Respects `shownModels` configured in Paseo Settings first; otherwise folds `legacy` models.
 */
export function partitionProviderModels(
  models: readonly ProviderModelOption[],
  shownModels: readonly string[] | undefined,
  selectedModelId: string,
): PartitionedModels {
  if (shownModels && shownModels.length > 0) {
    const byId = new Map(models.map((m) => [m.id, m]));
    const picked = shownModels
      .map((id) => byId.get(id))
      .filter((m): m is ProviderModelOption => Boolean(m));
    if (picked.length > 0) {
      const pickedIds = new Set(picked.map((m) => m.id));
      const folded = models.filter((m) => !pickedIds.has(m.id));
      if (folded.length === 0) {
        return { primary: picked, folded: [], foldKind: null, defaultExpanded: false };
      }
      return {
        primary: picked,
        folded,
        foldKind: "all",
        defaultExpanded: folded.some((m) => m.id === selectedModelId),
      };
    }
  }

  const current = models.filter((m) => m.legacy !== true);
  if (current.length > 0 && current.length < models.length) {
    const folded = models.filter((m) => m.legacy === true);
    return {
      primary: current,
      folded,
      foldKind: "older",
      defaultExpanded: folded.some((m) => m.id === selectedModelId),
    };
  }

  return { primary: [...models], folded: [], foldKind: null, defaultExpanded: false };
}

export function pickCuratedPrimaryModel(provider: ProviderSummary): ProviderModelOption | null {
  const part = partitionProviderModels(provider.models, provider.shownModels, "");
  if (part.primary.length > 0) {
    return part.primary.find((m) => m.isDefault) ?? part.primary[0];
  }
  return provider.models[0] ?? null;
}

export function describeSelection(
  value: string,
  providers: readonly ProviderSummary[],
  profiles: readonly PaseoProfileSummary[],
  inheritLabel: string,
): {
  kind: "inherit" | "profile" | "model" | "unknown";
  title: string;
  subtitle?: string;
  providerId?: string;
} {
  if (!value || value === "inherit-parent" || value === "auto") {
    return { kind: "inherit", title: inheritLabel };
  }

  if (value.startsWith("profile:")) {
    const profileId = value.slice("profile:".length);
    const prof = profiles.find((p) => p.id === profileId);
    if (prof) {
      const providerObj = providers.find((p) => p.id === prof.provider);
      const modelObj = providerObj?.models.find((m) => m.id === prof.model);
      const subParts = [
        modelObj?.label ?? prof.model ?? providerObj?.label ?? prof.provider,
        prof.thinkingOptionId,
      ].filter(Boolean);
      return {
        kind: "profile",
        title: prof.name,
        subtitle: subParts.join(" · "),
        providerId: prof.provider,
      };
    }
    return { kind: "unknown", title: value };
  }

  const slashIdx = value.indexOf("/");
  if (slashIdx > 0) {
    const providerId = value.slice(0, slashIdx);
    const modelId = value.slice(slashIdx + 1);
    const prov = providers.find((p) => p.id === providerId);
    const mod = prov?.models.find((m) => m.id === modelId);
    if (prov && mod) {
      return {
        kind: "model",
        title: mod.label,
        subtitle: prov.label,
        providerId: prov.id,
      };
    }
    return {
      kind: "model",
      title: modelId,
      subtitle: prov?.label ?? providerId,
      providerId,
    };
  }

  const prov = providers.find((p) => p.id === value);
  if (prov) {
    return {
      kind: "model",
      title: prov.label,
      subtitle: "default",
      providerId: prov.id,
    };
  }

  return { kind: "unknown", title: value };
}

export interface ModelPickerTriggerProps {
  value: string;
  providers: readonly ProviderSummary[];
  profiles: readonly PaseoProfileSummary[];
  theme: SurfaceTheme;
  disabled?: boolean;
  onPress: () => void;
}

export function ModelPickerTrigger({
  value,
  providers,
  profiles,
  theme,
  disabled,
  onPress,
}: ModelPickerTriggerProps) {
  const { t, locale } = useTranslation(messages);
  const desc = useMemo(
    () => describeSelection(value, providers, profiles, t("settings.inheritParent")),
    [value, providers, profiles, t],
  );

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: 8,
        backgroundColor: theme.colors.surface2,
        borderWidth: 1,
        borderColor: theme.colors.border,
        opacity: disabled ? 0.55 : 1,
        maxWidth: 280,
      }}
    >
      {desc.kind === "inherit" ? (
        <Icon name="Sparkles" size={14} color={theme.colors.foregroundMuted} />
      ) : desc.kind === "profile" ? (
        <Icon name="Layers" size={14} color={theme.colors.accent} />
      ) : desc.providerId ? (
        <ProviderIcon provider={desc.providerId} size={14} />
      ) : (
        <Icon name="Cpu" size={14} color={theme.colors.foregroundMuted} />
      )}
      <View style={{ flexShrink: 1, gap: 1 }}>
        <Text
          accessibilityLanguage={locale}
          numberOfLines={1}
          style={{
            color: theme.colors.foreground,
            fontSize: theme.fontSize?.sm ?? 13,
            fontWeight: "500",
          }}
        >
          {desc.title}
        </Text>
        {desc.subtitle ? (
          <Text
            numberOfLines={1}
            style={{
              color: theme.colors.foregroundMuted,
              fontSize: (theme.fontSize?.sm ?? 12) - 1,
            }}
          >
            {desc.kind === "profile"
              ? `${t("settings.picker.profileBadge")} · ${desc.subtitle}`
              : desc.subtitle}
          </Text>
        ) : null}
      </View>
      <Icon name="ChevronDown" size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export interface ModelPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  value: string;
  providers: readonly ProviderSummary[];
  profiles: readonly PaseoProfileSummary[];
  theme: SurfaceTheme;
  compact: boolean;
  onSelect: (spec: string) => void;
}

export function ModelPickerModal({
  open,
  onOpenChange,
  title,
  value,
  providers,
  profiles,
  theme,
  compact,
  onSelect,
}: ModelPickerModalProps) {
  const { t, locale } = useTranslation(messages);
  const [query, setQuery] = useState("");
  const [foldOverrides, setFoldOverrides] = useState<Record<string, boolean>>({});

  // Order ready/loading providers first, then errored/unavailable providers (matches Paseo's rail)
  const orderedProviders = useMemo(() => {
    const ready = providers.filter((p) => p.available);
    const errored = providers.filter((p) => !p.available);
    return { ready, errored, all: [...ready, ...errored] };
  }, [providers]);

  const initialRailKey = useMemo(() => {
    if (!value || value === "inherit-parent" || value === "auto") {
      return orderedProviders.ready[0]?.id ?? RAIL_PROFILES;
    }
    if (value.startsWith("profile:")) {
      return RAIL_PROFILES;
    }
    const slashIdx = value.indexOf("/");
    const provId = slashIdx > 0 ? value.slice(0, slashIdx) : value;
    if (orderedProviders.all.some((p) => p.id === provId)) {
      return provId;
    }
    return orderedProviders.ready[0]?.id ?? RAIL_PROFILES;
  }, [value, orderedProviders]);

  const [railKey, setRailKey] = useState(initialRailKey);

  useEffect(() => {
    if (open) {
      setQuery("");
      setFoldOverrides({});
      setRailKey(initialRailKey);
    }
  }, [open, initialRailKey]);

  const selectedProviderId = useMemo(() => {
    if (!value || value === "inherit-parent" || value === "auto" || value.startsWith("profile:")) {
      return "";
    }
    const idx = value.indexOf("/");
    return idx > 0 ? value.slice(0, idx) : value;
  }, [value]);

  const selectedModelId = useMemo(() => {
    if (!selectedProviderId) return "";
    const idx = value.indexOf("/");
    return idx > 0 ? value.slice(idx + 1) : "";
  }, [value, selectedProviderId]);

  const normalizedQuery = query.trim().toLowerCase();

  // Cross-provider + profile search results (mirrors Paseo's buildSearchPane)
  const searchResults = useMemo(() => {
    if (!normalizedQuery) return null;

    const matchedProfiles = profiles.filter((prof) => {
      const hay = `${prof.name} ${prof.provider} ${prof.model ?? ""} ${prof.notes ?? ""}`.toLowerCase();
      return hay.includes(normalizedQuery);
    });

    const matchedModels: {
      provider: ProviderSummary;
      model: ProviderModelOption;
      tag: ModelFoldKind;
    }[] = [];

    for (const provider of orderedProviders.all) {
      const part = partitionProviderModels(
        provider.models,
        provider.shownModels,
        provider.id === selectedProviderId ? selectedModelId : "",
      );
      const checkRow = (model: ProviderModelOption, tag: ModelFoldKind) => {
        const hay = `${model.label} ${model.id} ${provider.label} ${provider.id}`.toLowerCase();
        if (hay.includes(normalizedQuery)) {
          matchedModels.push({ provider, model, tag });
        }
      };
      for (const m of part.primary) checkRow(m, null);
      for (const m of part.folded) checkRow(m, part.foldKind);
    }

    // Put primary matches ahead of folded matches
    matchedModels.sort((a, b) => Number(a.tag !== null) - Number(b.tag !== null));

    return { profiles: matchedProfiles, models: matchedModels };
  }, [normalizedQuery, profiles, orderedProviders, selectedProviderId, selectedModelId]);

  const activeProvider = useMemo(
    () => orderedProviders.all.find((p) => p.id === railKey) ?? null,
    [orderedProviders, railKey],
  );

  const activePartition = useMemo(() => {
    if (!activeProvider) return null;
    return partitionProviderModels(
      activeProvider.models,
      activeProvider.shownModels,
      activeProvider.id === selectedProviderId ? selectedModelId : "",
    );
  }, [activeProvider, selectedProviderId, selectedModelId]);

  function handleChoose(spec: string) {
    onSelect(spec);
    onOpenChange(false);
  }

  const styles = useMemo(
    () => ({
      container: {
        flex: 1,
        minHeight: 0,
        backgroundColor: theme.colors.surface0,
      },
      searchBar: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
      },
      searchInput: {
        flex: 1,
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.base ?? 14,
        paddingVertical: 2,
      },
      panes: {
        flexDirection: "row" as const,
        height: 410,
        minHeight: 0,
      },
      rail: {
        width: 196,
        borderRightWidth: 1,
        borderRightColor: theme.colors.border,
        backgroundColor: theme.colors.surface0,
      },
      railContent: {
        padding: 6,
        gap: 2,
      },
      railDivider: {
        height: 1,
        backgroundColor: theme.colors.border,
        marginVertical: 6,
        marginHorizontal: 6,
      },
      railRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 7,
      },
      railRowActive: {
        backgroundColor: theme.colors.surface2,
      },
      railLabel: {
        flex: 1,
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.sm ?? 13,
        fontWeight: "500" as const,
      },
      railLabelMuted: {
        color: theme.colors.foregroundMuted,
      },
      compactRailBar: {
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
        paddingHorizontal: 10,
        paddingVertical: 8,
      },
      compactChip: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 8,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
        marginRight: 6,
      },
      compactChipActive: {
        backgroundColor: theme.colors.surface2,
        borderColor: theme.colors.accent,
      },
      listPane: {
        flex: 1,
        minHeight: 0,
      },
      listHeader: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        justifyContent: "space-between" as const,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.border,
      },
      listHeaderTitle: {
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.sm ?? 13,
        fontWeight: "600" as const,
      },
      listContent: {
        padding: 6,
        gap: 2,
      },
      row: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 10,
        paddingHorizontal: 10,
        paddingVertical: 9,
        borderRadius: 7,
      },
      rowSelected: {
        backgroundColor: theme.colors.surface2,
      },
      rowMain: {
        flex: 1,
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 8,
        minWidth: 0,
      },
      rowColumn: {
        flex: 1,
        gap: 2,
        minWidth: 0,
      },
      modelLabel: {
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.base ?? 14,
        fontWeight: "500" as const,
        flexShrink: 1,
      },
      modelId: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 12,
        flexShrink: 1,
      },
      tagBadge: {
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: 4,
        backgroundColor: theme.colors.surface1,
        borderWidth: 1,
        borderColor: theme.colors.border,
      },
      tagText: {
        color: theme.colors.foregroundMuted,
        fontSize: (theme.fontSize?.sm ?? 12) - 1,
      },
      foldRow: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 8,
        borderRadius: 7,
        marginTop: 4,
      },
      foldText: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 12,
        fontWeight: "500" as const,
      },
      sectionHeading: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 12,
        fontWeight: "600" as const,
        paddingHorizontal: 10,
        paddingTop: 8,
        paddingBottom: 4,
      },
      emptyBox: {
        padding: 20,
        gap: 6,
      },
      emptyTitle: {
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.base ?? 14,
        fontWeight: "500" as const,
      },
      emptyHint: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 12,
        lineHeight: 18,
      },
    }),
    [theme],
  );

  function renderProfileRow(prof: PaseoProfileSummary) {
    const spec = `profile:${prof.id}`;
    const isSelected = value === spec;
    const prov = providers.find((p) => p.id === prof.provider);
    const issue = profileIssue(prof, providers);
    const mod = prov?.models.find((m) => m.id === prof.model);
    const metaParts = [
      prov?.label ?? prof.provider,
      mod?.label ?? prof.model,
      prof.thinkingOptionId,
      prof.modeId,
    ].filter(Boolean);

    return (
      <Pressable
        key={spec}
        accessibilityRole="button"
        onPress={() => handleChoose(spec)}
        style={[styles.row, isSelected && styles.rowSelected]}
      >
        <ProviderIcon provider={prof.provider} size={15} />
        <View style={styles.rowColumn}>
          <Text numberOfLines={1} style={styles.modelLabel}>
            {prof.name}
          </Text>
          <Text numberOfLines={1} style={styles.modelId}>
            {metaParts.join(" · ")}
          </Text>
          {prof.notes && <Text numberOfLines={2} style={styles.modelId}>{prof.notes}</Text>}
          {issue && <Text style={[styles.modelId, { color: theme.colors.statusDanger }]}>
            {t(`settings.agents.${issue}` as const)}
          </Text>}
        </View>
        {isSelected ? <Icon name="Check" size={15} color={theme.colors.accent} /> : null}
      </Pressable>
    );
  }

  function renderModelRow(
    provider: ProviderSummary,
    model: ProviderModelOption,
    tag: ModelFoldKind = null,
    showProviderName = false,
  ) {
    const isSelected = value === model.spec;
    return (
      <Pressable
        key={model.spec}
        accessibilityRole="button"
        onPress={() => handleChoose(model.spec)}
        style={[styles.row, isSelected && styles.rowSelected]}
      >
        <ProviderIcon provider={provider.id} size={15} />
        <View style={styles.rowMain}>
          <Text numberOfLines={1} style={styles.modelLabel}>
            {model.label}
          </Text>
          {model.id !== model.label ? (
            <Text numberOfLines={1} style={styles.modelId}>
              {showProviderName ? `${provider.label} · ${model.id}` : model.id}
            </Text>
          ) : showProviderName ? (
            <Text numberOfLines={1} style={styles.modelId}>
              {provider.label}
            </Text>
          ) : null}
        </View>
        {tag ? (
          <View style={styles.tagBadge}>
            <Text accessibilityLanguage={locale} style={styles.tagText}>
              {tag === "older"
                ? t("settings.picker.foldedTagOlder")
                : t("settings.picker.foldedTagAll")}
            </Text>
          </View>
        ) : null}
        {isSelected ? <Icon name="Check" size={15} color={theme.colors.accent} /> : null}
      </Pressable>
    );
  }

  function renderRightPane() {
    if (railKey === RAIL_INHERIT) {
      const isSelected = !value || value === "inherit-parent" || value === "auto";
      return (
        <View style={styles.listPane}>
          <View style={styles.listHeader}>
            <Text accessibilityLanguage={locale} style={styles.listHeaderTitle}>
              {t("settings.picker.inheritRail")}
            </Text>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.listContent}>
            <Pressable
              accessibilityRole="button"
              onPress={() => handleChoose("inherit-parent")}
              style={[styles.row, isSelected && styles.rowSelected]}
            >
              <Icon name="Sparkles" size={15} color={theme.colors.accent} />
              <View style={styles.rowColumn}>
                <Text accessibilityLanguage={locale} style={styles.modelLabel}>
                  {t("settings.inheritParent")}
                </Text>
                <Text accessibilityLanguage={locale} style={styles.modelId}>
                  {t("settings.picker.inheritDesc")}
                </Text>
              </View>
              {isSelected ? <Icon name="Check" size={15} color={theme.colors.accent} /> : null}
            </Pressable>
          </ScrollView>
        </View>
      );
    }

    if (railKey === RAIL_PROFILES) {
      return (
        <View style={styles.listPane}>
          <View style={styles.listHeader}>
            <Text accessibilityLanguage={locale} style={styles.listHeaderTitle}>
              {t("settings.picker.profilesRail")}
            </Text>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.listContent}>
            {profiles.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text accessibilityLanguage={locale} style={styles.emptyTitle}>
                  {t("settings.picker.profilesEmpty")}
                </Text>
                <Text accessibilityLanguage={locale} style={styles.emptyHint}>
                  {t("settings.picker.profilesEmptyHint")}
                </Text>
              </View>
            ) : (
              profiles.map(renderProfileRow)
            )}
          </ScrollView>
        </View>
      );
    }

    if (!activeProvider || !activePartition) {
      return null;
    }

    const foldExpanded =
      foldOverrides[activeProvider.id] ?? activePartition.defaultExpanded;

    return (
      <View style={styles.listPane}>
        <View style={styles.listHeader}>
          <Text style={styles.listHeaderTitle}>{activeProvider.label}</Text>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.listContent}>
          {!activeProvider.available ? (
            <View style={styles.emptyBox}>
              <Text accessibilityLanguage={locale} style={styles.emptyTitle}>
                {t("settings.picker.providerUnavailable")}
              </Text>
              {activeProvider.error ? (
                <Text style={styles.emptyHint}>{activeProvider.error}</Text>
              ) : null}
            </View>
          ) : activeProvider.models.length === 0 ? (
            <View style={styles.emptyBox}>
              <Text accessibilityLanguage={locale} style={styles.emptyTitle}>
                {t("settings.picker.noModels")}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => handleChoose(activeProvider.id)}
                style={[styles.row, value === activeProvider.id && styles.rowSelected]}
              >
                <ProviderIcon provider={activeProvider.id} size={15} />
                <Text accessibilityLanguage={locale} style={styles.modelLabel}>
                  {t("settings.picker.useProviderDefault", { provider: activeProvider.label })}
                </Text>
                {value === activeProvider.id ? (
                  <Icon name="Check" size={15} color={theme.colors.accent} />
                ) : null}
              </Pressable>
            </View>
          ) : (
            <>
              {activePartition.primary.map((model) => renderModelRow(activeProvider, model))}
              {activePartition.foldKind && activePartition.folded.length > 0 ? (
                <>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() =>
                      setFoldOverrides((prev) => ({
                        ...prev,
                        [activeProvider.id]: !foldExpanded,
                      }))
                    }
                    style={styles.foldRow}
                  >
                    <Icon
                      name={foldExpanded ? "ChevronDown" : "ChevronRight"}
                      size={14}
                      color={theme.colors.foregroundMuted}
                    />
                    <Text accessibilityLanguage={locale} style={styles.foldText}>
                      {activePartition.foldKind === "older"
                        ? foldExpanded
                          ? t("settings.picker.hideOlderModels", {
                              count: activePartition.folded.length,
                            })
                          : t("settings.picker.showOlderModels", {
                              count: activePartition.folded.length,
                            })
                        : foldExpanded
                          ? t("settings.picker.hideAllModels", {
                              count: activePartition.folded.length,
                            })
                          : t("settings.picker.showAllModels", {
                              count: activePartition.folded.length,
                            })}
                    </Text>
                  </Pressable>
                  {foldExpanded
                    ? activePartition.folded.map((model) => renderModelRow(activeProvider, model))
                    : null}
                </>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
    );
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={title ?? t("settings.picker.modalTitle")}
    >
      <Modal.Content scrollable={false} style={{ padding: 0 }}>
        <View style={styles.container}>
          {/* Search bar */}
          <View style={styles.searchBar}>
            <Icon name="Search" size={15} color={theme.colors.foregroundMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("settings.picker.searchPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={styles.searchInput}
            />
            {query.length > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => setQuery("")}>
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          {searchResults ? (
            <ScrollView
              style={{ height: compact ? undefined : 410, flex: compact ? 1 : undefined }}
              contentContainerStyle={styles.listContent}
            >
              {searchResults.profiles.length === 0 && searchResults.models.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text accessibilityLanguage={locale} style={styles.emptyHint}>
                    {t("settings.picker.noMatches", { query: query.trim() })}
                  </Text>
                </View>
              ) : (
                <>
                  {searchResults.profiles.length > 0 ? (
                    <>
                      <Text accessibilityLanguage={locale} style={styles.sectionHeading}>
                        {t("settings.picker.searchProfilesHeading")}
                      </Text>
                      {searchResults.profiles.map(renderProfileRow)}
                    </>
                  ) : null}
                  {searchResults.models.length > 0 ? (
                    <>
                      <Text accessibilityLanguage={locale} style={styles.sectionHeading}>
                        {t("settings.picker.searchModelsHeading")}
                      </Text>
                      {searchResults.models.map(({ provider, model, tag }) =>
                        renderModelRow(provider, model, tag, true),
                      )}
                    </>
                  ) : null}
                </>
              )}
            </ScrollView>
          ) : compact ? (
            <View style={{ flex: 1, minHeight: 0 }}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.compactRailBar}
              >
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setRailKey(RAIL_INHERIT)}
                  style={[
                    styles.compactChip,
                    railKey === RAIL_INHERIT && styles.compactChipActive,
                  ]}
                >
                  <Icon name="Sparkles" size={13} color={theme.colors.foregroundMuted} />
                  <Text accessibilityLanguage={locale} style={styles.modelId}>
                    {t("settings.picker.inheritRail")}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setRailKey(RAIL_PROFILES)}
                  style={[
                    styles.compactChip,
                    railKey === RAIL_PROFILES && styles.compactChipActive,
                  ]}
                >
                  <Icon name="Layers" size={13} color={theme.colors.foregroundMuted} />
                  <Text accessibilityLanguage={locale} style={styles.modelId}>
                    {t("settings.picker.profilesRail")}
                    {profiles.length > 0 ? ` (${profiles.length})` : ""}
                  </Text>
                </Pressable>
                {orderedProviders.all.map((p) => (
                  <Pressable
                    key={p.id}
                    accessibilityRole="button"
                    onPress={() => setRailKey(p.id)}
                    style={[styles.compactChip, railKey === p.id && styles.compactChipActive]}
                  >
                    <ProviderIcon provider={p.id} size={13} />
                    <Text style={styles.modelId}>{p.label}</Text>
                    {!p.available ? (
                      <Icon name="TriangleAlert" size={12} color={theme.colors.statusWarning} />
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>
              {renderRightPane()}
            </View>
          ) : (
            <View style={styles.panes}>
              {/* Left Rail */}
              <View style={styles.rail}>
                <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.railContent}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setRailKey(RAIL_INHERIT)}
                    style={[
                      styles.railRow,
                      railKey === RAIL_INHERIT && styles.railRowActive,
                    ]}
                  >
                    <Icon name="Sparkles" size={15} color={theme.colors.foregroundMuted} />
                    <Text
                      accessibilityLanguage={locale}
                      numberOfLines={1}
                      style={styles.railLabel}
                    >
                      {t("settings.picker.inheritRail")}
                    </Text>
                  </Pressable>

                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setRailKey(RAIL_PROFILES)}
                    style={[
                      styles.railRow,
                      railKey === RAIL_PROFILES && styles.railRowActive,
                    ]}
                  >
                    <Icon name="Layers" size={15} color={theme.colors.foregroundMuted} />
                    <Text
                      accessibilityLanguage={locale}
                      numberOfLines={1}
                      style={styles.railLabel}
                    >
                      {t("settings.picker.profilesRail")}
                      {profiles.length > 0 ? ` (${profiles.length})` : ""}
                    </Text>
                  </Pressable>

                  {orderedProviders.ready.length > 0 ? <View style={styles.railDivider} /> : null}

                  {orderedProviders.ready.map((p) => (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      onPress={() => setRailKey(p.id)}
                      style={[styles.railRow, railKey === p.id && styles.railRowActive]}
                    >
                      <ProviderIcon provider={p.id} size={15} />
                      <Text numberOfLines={1} style={styles.railLabel}>
                        {p.label}
                      </Text>
                    </Pressable>
                  ))}

                  {orderedProviders.errored.length > 0 ? <View style={styles.railDivider} /> : null}

                  {orderedProviders.errored.map((p) => (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      onPress={() => setRailKey(p.id)}
                      style={[styles.railRow, railKey === p.id && styles.railRowActive]}
                    >
                      <ProviderIcon provider={p.id} size={15} />
                      <Text
                        numberOfLines={1}
                        style={[styles.railLabel, styles.railLabelMuted]}
                      >
                        {p.label}
                      </Text>
                      <Icon name="TriangleAlert" size={14} color={theme.colors.statusWarning} />
                    </Pressable>
                  ))}
                </ScrollView>
              </View>

              {/* Right List Pane */}
              {renderRightPane()}
            </View>
          )}
        </View>
      </Modal.Content>
    </Modal>
  );
}
