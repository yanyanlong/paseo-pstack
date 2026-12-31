import { type PluginSurfaceProps, useRpc, useSettings, useTranslation } from "@getpaseo/plugin/client";
import {
  Icon,
  Loading,
  SettingsAction,
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { providersRpc, syncGlobalSkillsRpc } from "../shared/rpc";
import {
  PANEL_ROLE_META,
  type PanelRoleKey,
  type PstackBudget,
  type PstackPermissionMode,
  pstackSettings,
  type PstackSettingsValues,
  SINGLE_ROLE_META,
  type SingleRoleKey,
} from "../shared/settings";
import { assignmentOverview } from "./assignment-overview";
import { ProfileSettings } from "./profile-settings";
import { messages } from "./i18n";
import { ModePickerModal, ModePickerTrigger } from "./mode-picker-modal";
import { ModelPickerModal, ModelPickerTrigger, pickCuratedPrimaryModel } from "./model-picker-modal";

type Section = "roles" | "profiles" | "advanced" | PanelRoleKey;
type PickerTarget =
  | { kind: "single"; roleKey: SingleRoleKey; title: string; value: string }
  | { kind: "panel"; panelKey: PanelRoleKey; seatIndex: number; title: string; value: string };

export function PstackSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const settings = useSettings(pstackSettings);
  const fetchProviders = useRpc(providersRpc);
  const syncSkills = useRpc(syncGlobalSkillsRpc);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { t } = useTranslation(messages);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [modePickerOpen, setModePickerOpen] = useState(false);
  const [section, setSection] = useState<Section | null>(null);

  const providersQuery = useQuery({
    queryKey: ["pstack", "providers"],
    queryFn: () => fetchProviders({}),
    staleTime: 30_000,
  });

  const skillSyncQuery = useQuery({
    queryKey: ["pstack", "global-skills-status"],
    enabled: section === "advanced",
    queryFn: () => syncSkills({ action: "status" }),
    staleTime: 30_000,
  });

  const skillSyncMutation = useMutation({
    mutationFn: (action: "sync" | "remove") => syncSkills({ action }),
    onSuccess(result, action) {
      if (action === "remove") {
        toast.show(
          t("settings.skillsSync.removedToast", {
            removed: result.removedCount,
            dir: result.targetDir,
          }),
          { variant: "success" },
        );
      } else if (result.createdCount > 0) {
        toast.show(
          t("settings.skillsSync.syncedToast", {
            created: result.createdCount,
            dir: result.targetDir,
            installed: result.installedCount,
            total: result.totalCount,
          }),
          { variant: "success" },
        );
      } else {
        toast.show(
          t("settings.skillsSync.alreadySyncedToast", {
            installed: result.installedCount,
            total: result.totalCount,
            dir: result.targetDir,
          }),
          { variant: "success" },
        );
      }
      void queryClient.invalidateQueries({ queryKey: ["pstack", "global-skills-status"] });
    },
    onError(error) {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const providers = providersQuery.data?.providers ?? [];
  const profiles = providersQuery.data?.profiles ?? [];

  async function savePatch(updater: (prev: PstackSettingsValues) => PstackSettingsValues) {
    if (settings.status !== "ready") return false;
    const next = updater(settings.values);
    const ok = await settings.save(next, settings.revision);
    if (!ok) {
      toast.error(settings.saveError ?? t("settings.saveFailed"));
    }
    return ok;
  }

  async function autoFillMultiProviderPanels() {
    if (settings.status !== "ready") return;
    const available = providers.filter((p) => p.available);
    const picks: string[] = [];
    for (const p of available) {
      const curated = pickCuratedPrimaryModel(p);
      if (curated) {
        picks.push(curated.spec);
      } else {
        picks.push(p.id);
      }
      if (picks.length >= 3) break;
    }
    if (picks.length === 0) {
      toast.error(t("settings.noProvidersError"));
      return;
    }
    const runners = picks.length >= 2 ? picks : [picks[0], "inherit-parent"];
    const judgePool = picks.slice(0, 2);

    const saved = await savePatch((prev) => ({
      ...prev,
      roleModels: {
        ...prev.roleModels,
        arenaRunners: runners,
        arenaCrossJudgePool: judgePool,
        interrogateReviewers: runners,
      },
    }));
    if (saved)
      toast.show(t("settings.autoFilledToast", { runners: runners.join(", ") }), {
        variant: "success",
      });
  }

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status === "error" || settings.status === "invalid") {
    return (
      <SettingsSection title={t("settings.errorSection")}>
        <SettingsCard>
          <SettingsRow label={t("settings.statusLabel")} hint={settings.error} />
          <SettingsAction
            label={t("settings.resetDefaultsLabel")}
            hint={t("settings.resetDefaultsHint")}
            actionLabel={t("common.reset")}
            onPress={() => void settings.reset()}
          />
        </SettingsCard>
      </SettingsSection>
    );
  }

  const values = settings.values;

  const overview = assignmentOverview(values.roleModels, providersQuery.data);
  const selectedPanel = PANEL_ROLE_META.find((panel) => panel.key === section)?.key;
  const firstPanel =
    PANEL_ROLE_META.find((p) => overview.panelIssues.some((i) => i.key === p.key)) ?? PANEL_ROLE_META[0];

  function routingError(target: string) {
    const issue = overview.issues.find((slot) => slot.target === target);
    if (!issue) return;
    if (issue.detail === "Authentication required") return t("settings.agents.authRequired");
    return issue.detail || t(`settings.agents.${issue.reason}` as const);
  }

  function toggle(key: Section) {
    setSection((current) => (current === key ? null : key));
  }

  function updateSingleRole(key: SingleRoleKey, modelSpec: string) {
    void savePatch((prev) => ({
      ...prev,
      roleModels: {
        ...prev.roleModels,
        [key]: modelSpec,
      },
    }));
  }

  function updatePanelSeat(key: PanelRoleKey, index: number, modelSpec: string) {
    void savePatch((prev) => {
      const nextList = [...prev.roleModels[key]];
      nextList[index] = modelSpec;
      return {
        ...prev,
        roleModels: {
          ...prev.roleModels,
          [key]: nextList,
        },
      };
    });
  }

  function addPanelSeat(key: PanelRoleKey) {
    void savePatch((prev) => ({
      ...prev,
      roleModels: {
        ...prev.roleModels,
        [key]: [...prev.roleModels[key], "inherit-parent"],
      },
    }));
  }

  function removePanelSeat(key: PanelRoleKey, index: number) {
    void savePatch((prev) => {
      const current = prev.roleModels[key];
      if (current.length <= 1) return prev;
      return {
        ...prev,
        roleModels: {
          ...prev.roleModels,
          [key]: current.filter((_, i) => i !== index),
        },
      };
    });
  }

  const availableCount = providers.filter((p) => p.available).length;
  const syncStatusHint = skillSyncQuery.data
    ? skillSyncQuery.data.installedCount > 0
      ? t("settings.skillsSync.statusSynced", {
          installed: skillSyncQuery.data.installedCount,
          total: skillSyncQuery.data.totalCount,
          dir: skillSyncQuery.data.targetDir,
        })
      : t("settings.skillsSync.statusNotSynced", {
          dir: skillSyncQuery.data.targetDir,
        })
    : t("settings.skillsSync.checking");

  function modelButton(target: PickerTarget) {
    return (
      <ModelPickerTrigger
        value={target.value}
        providers={providers}
        profiles={profiles}
        theme={theme}
        disabled={settings.saving}
        onPress={() => setPickerTarget(target)}
      />
    );
  }

  const rowProps = { theme, compact: layout.compact };
  const refresh = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("settings.agents.refresh")}
      disabled={providersQuery.isFetching}
      onPress={() => void providersQuery.refetch()}
      hitSlop={8}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        opacity: providersQuery.isFetching ? 0.55 : 1,
      }}
    >
      <Icon name="RefreshCw" size={13} color={theme.colors.foregroundMuted} />
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 }}>
        {providersQuery.isFetching ? t("common.loading") : t("settings.agents.refresh")}
      </Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 12, paddingBottom: 24 }}>
      <SettingsSection title={t("settings.sections.general")}>
        <SettingsCard>
          <SettingsSwitch
            label={t("settings.toggles.defaultPotetoModeLabel")}
            value={values.defaultPotetoMode}
            disabled={settings.saving}
            onValueChange={(defaultPotetoMode) => void savePatch((p) => ({ ...p, defaultPotetoMode }))}
          />
          <SettingsSelect<PstackBudget>
            label={t("settings.budget.label")}
            value={values.budget}
            disabled={settings.saving}
            options={[
              { label: t("settings.budget.large"), value: "large" },
              { label: t("settings.budget.medium"), value: "medium" },
              { label: t("settings.budget.small"), value: "small" },
            ]}
            onValueChange={(budget) => void savePatch((p) => ({ ...p, budget }))}
          />
          <SettingsRow label={t("settings.permission.modeLabel")}>
            <ModePickerTrigger
              value={values.defaultPermissionMode}
              theme={theme}
              disabled={settings.saving}
              onPress={() => setModePickerOpen(true)}
            />
          </SettingsRow>
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("settings.sections.workers")} trailing={refresh}>
        <SettingsCard>
          {providersQuery.error && (
            <SettingsRow label={t("settings.statusLabel")} error={providersQuery.error.message} />
          )}
          <GroupButton
            {...rowProps}
            icon="Users"
            label={t("settings.sections.roles")}
            summary={t("settings.sections.roleCount", { count: overview.roles })}
            issues={overview.roleIssues}
            expanded={section === "roles"}
            onPress={() => toggle("roles")}
          />
          {section === "roles" &&
            SINGLE_ROLE_META.map(({ key }) => {
              const title = t(`settings.roles.${key}.label` as const);
              return (
                <SettingsRow key={key} label={title} error={routingError(key)}>
                  {modelButton({ kind: "single", roleKey: key, title, value: values.roleModels[key] })}
                </SettingsRow>
              );
            })}

          <GroupButton
            {...rowProps}
            icon="Layers"
            label={t("settings.sections.panels")}
            summary={t("settings.sections.seatCount", {
              groups: PANEL_ROLE_META.length,
              count: overview.seats,
            })}
            issues={overview.panelIssues.length}
            expanded={!!selectedPanel}
            onPress={() => toggle(selectedPanel ?? firstPanel.key)}
          />
          {selectedPanel && (
            <>
              <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 10 }}>
                <View
                  accessibilityRole="tablist"
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}
                >
                  {PANEL_ROLE_META.map(({ key }) => {
                    const active = key === selectedPanel;
                    const title = t(`settings.roles.${key}.label` as const);
                    const issues = overview.panelIssues.filter((issue) => issue.key === key).length;
                    return (
                      <Pressable
                        key={key}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={
                          issues
                            ? title + " · " + t("settings.sections.issues", { count: issues })
                            : title
                        }
                        onPress={() => setSection(key)}
                        style={({ pressed }) => ({
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 6,
                          backgroundColor: active || pressed ? theme.colors.surface2 : "transparent",
                          borderRadius: 7,
                        })}
                      >
                        <Text
                          style={{
                            fontSize: theme.fontSize?.sm ?? 12,
                            fontWeight: active ? "600" : "400",
                            color: active ? theme.colors.foreground : theme.colors.foregroundMuted,
                          }}
                        >
                          {title}
                        </Text>
                        {issues > 0 && (
                          <Icon name="TriangleAlert" size={13} color={theme.colors.statusWarning} />
                        )}
                      </Pressable>
                    );
                  })}
                </View>
                <Text
                  style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 }}
                >
                  {t(`settings.roles.${selectedPanel}.hint` as const)}
                </Text>
              </View>
              {values.roleModels[selectedPanel].map((value, index, seats) => {
                const label = t("settings.panel.seatLabel", { index: index + 1 });
                const target = selectedPanel + "." + index;
                return (
                  <SettingsRow key={target} label={label} error={routingError(target)}>
                    <View
                      style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}
                    >
                      <View style={{ flexShrink: 1 }}>
                        {modelButton({
                          kind: "panel",
                          panelKey: selectedPanel,
                          seatIndex: index,
                          value,
                          title: t(`settings.roles.${selectedPanel}.label` as const) + " · " + label,
                        })}
                      </View>
                      {seats.length > 1 && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t("settings.panel.removeSeat", { index: index + 1 })}
                          onPress={() => removePanelSeat(selectedPanel, index)}
                          disabled={settings.saving}
                          style={{ padding: 8 }}
                        >
                          <Icon name="Trash2" size={15} color={theme.colors.foregroundMuted} />
                        </Pressable>
                      )}
                    </View>
                  </SettingsRow>
                );
              })}
              <SettingsAction
                label={t("settings.panel.addSeatLabel", {
                  count: values.roleModels[selectedPanel].length,
                })}
                actionLabel={t("settings.panel.addSeatAction")}
                disabled={settings.saving || values.roleModels[selectedPanel].length >= 6}
                onPress={() => addPanelSeat(selectedPanel)}
              />
              <SettingsAction
                label={t("settings.autoFill.label")}
                hint={t("settings.autoFill.hint", { count: availableCount })}
                actionLabel={t("settings.autoFill.action")}
                disabled={settings.saving || providersQuery.isLoading || !availableCount}
                onPress={() => void autoFillMultiProviderPanels()}
              />
            </>
          )}

          <GroupButton
            {...rowProps}
            icon="Contact"
            label={t("settings.agents.title")}
            summary={
              providersQuery.isLoading
                ? t("common.loading")
                : profiles.length || overview.linked
                  ? t("settings.agents.status", { count: profiles.length, bound: overview.linked })
                  : t("settings.sections.noProfiles")
            }
            expanded={section === "profiles"}
            onPress={() => toggle("profiles")}
          />
          {section === "profiles" && (
            <ProfileSettings
              settings={settings}
              providers={providers}
              profiles={profiles}
              refresh={providersQuery.refetch}
              theme={theme}
            />
          )}
        </SettingsCard>
      </SettingsSection>

      <SettingsCard>
        <GroupButton
          {...rowProps}
          icon="SlidersHorizontal"
          label={t("settings.sections.advanced")}
          summary={t("settings.sections.advancedHint")}
          expanded={section === "advanced"}
          onPress={() => toggle("advanced")}
        />
        {section === "advanced" && (
          <>
            <SettingsSwitch
              label={t("settings.toggles.injectToolsLabel")}
              hint={t("settings.toggles.injectToolsHint")}
              value={values.injectTools}
              disabled={settings.saving}
              onValueChange={(injectTools) => void savePatch((p) => ({ ...p, injectTools }))}
            />
            <SettingsSwitch
              label={t("settings.toggles.injectAwarenessLabel")}
              hint={t("settings.toggles.injectAwarenessHint")}
              value={values.injectAwareness}
              disabled={settings.saving}
              onValueChange={(injectAwareness) => void savePatch((p) => ({ ...p, injectAwareness }))}
            />
            <SettingsSwitch
              label={t("settings.permission.applyToNewAgentsLabel")}
              hint={t("settings.permission.applyToNewAgentsHint")}
              value={values.applyModeToNewAgents}
              disabled={settings.saving || values.defaultPermissionMode === "inherit"}
              onValueChange={(applyModeToNewAgents) =>
                void savePatch((p) => ({ ...p, applyModeToNewAgents }))
              }
            />
            <SettingsAction
              label={t("settings.skillsSync.syncLabel")}
              hint={syncStatusHint}
              error={skillSyncQuery.error?.message}
              actionLabel={
                skillSyncMutation.isPending ? t("common.working") : t("settings.skillsSync.syncAction")
              }
              disabled={skillSyncMutation.isPending}
              onPress={() => skillSyncMutation.mutate("sync")}
            />
            {(skillSyncQuery.data?.installedCount ?? 0) > 0 && (
              <SettingsAction
                label={t("settings.skillsSync.removeLabel")}
                hint={t("settings.skillsSync.removeHint")}
                actionLabel={t("settings.skillsSync.removeAction")}
                disabled={skillSyncMutation.isPending}
                onPress={() => skillSyncMutation.mutate("remove")}
              />
            )}
            <SettingsAction
              label={t("settings.resetAll.label")}
              hint={t("settings.resetAll.hint")}
              actionLabel={t("common.reset")}
              disabled={settings.saving}
              onPress={async () => {
                const ok = await settings.reset();
                if (ok) toast.show(t("settings.resetSuccessToast"), { variant: "success" });
              }}
            />
          </>
        )}
      </SettingsCard>

      <ModePickerModal
        open={modePickerOpen}
        onOpenChange={setModePickerOpen}
        value={values.defaultPermissionMode}
        theme={theme}
        onSelect={(defaultPermissionMode: PstackPermissionMode) =>
          void savePatch((p) => ({ ...p, defaultPermissionMode }))
        }
      />

      <ModelPickerModal
        open={Boolean(pickerTarget)}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
        title={pickerTarget?.title}
        value={pickerTarget?.value ?? "inherit-parent"}
        providers={providers}
        profiles={profiles}
        theme={theme}
        compact={layout.compact}
        onSelect={(spec) => {
          if (!pickerTarget) return;
          if (pickerTarget.kind === "single") {
            updateSingleRole(pickerTarget.roleKey, spec);
          } else {
            updatePanelSeat(pickerTarget.panelKey, pickerTarget.seatIndex, spec);
          }
        }}
      />
    </View>
  );
}

function GroupButton({
  label,
  icon,
  summary,
  issues = 0,
  expanded,
  onPress,
  theme,
  compact,
}: {
  label: string;
  icon: string;
  summary: string;
  issues?: number;
  expanded: boolean;
  onPress: () => void;
  theme: PluginSurfaceProps["theme"];
  compact: boolean;
}) {
  const { t } = useTranslation(messages);
  const { colors, fontSize } = theme;
  const warning = issues ? t("settings.sections.issues", { count: issues }) : "";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={[label, summary, warning].filter(Boolean).join(" · ")}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
        minHeight: 54,
        backgroundColor: pressed || expanded ? colors.surface2 : "transparent",
      })}
    >
      <Icon name={icon} size={17} color={expanded ? colors.accent : colors.foregroundMuted} />
      <View
        style={{
          flex: 1,
          flexDirection: compact ? "column" : "row",
          gap: 5,
          justifyContent: "space-between",
        }}
      >
        <Text style={{ fontSize: fontSize?.base ?? 14, color: colors.foreground, fontWeight: "500" }}>
          {label}
        </Text>
        <Text
          style={{
            color: colors.foregroundMuted,
            fontSize: fontSize?.sm ?? 12,
            alignSelf: compact ? "flex-start" : "center",
          }}
        >
          {summary}
        </Text>
      </View>
      {!!warning && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Icon name="TriangleAlert" size={14} color={colors.statusWarning} />
          <Text style={{ color: colors.statusWarning, fontSize: fontSize?.sm ?? 12 }}>{warning}</Text>
        </View>
      )}
      <Icon name={expanded ? "ChevronDown" : "ChevronRight"} size={16} color={colors.foregroundMuted} />
    </Pressable>
  );
}
