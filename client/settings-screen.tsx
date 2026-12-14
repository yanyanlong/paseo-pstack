import {
  type PluginSurfaceProps,
  useRpc,
  useSettings,
  useTranslation,
} from "@getpaseo/plugin/client";
import {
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
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { providersRpc, syncGlobalSkillsRpc } from "../shared/rpc";
import {
  PANEL_ROLE_META,
  type PanelRoleKey,
  type PstackBudget,
  pstackSettings,
  type PstackSettingsValues,
  SINGLE_ROLE_META,
  type SingleRoleKey,
} from "../shared/settings";
import { messages } from "./i18n";

export function PstackSettingsScreen({ theme }: PluginSurfaceProps) {
  const settings = useSettings(pstackSettings);
  const fetchProviders = useRpc(providersRpc);
  const syncSkills = useRpc(syncGlobalSkillsRpc);
  const toast = useToast();
  const queryClient = useQueryClient();
  const { t, locale } = useTranslation(messages);

  const providersQuery = useQuery({
    queryKey: ["pstack", "providers"],
    queryFn: () => fetchProviders({}),
    staleTime: 30_000,
  });

  const skillSyncQuery = useQuery({
    queryKey: ["pstack", "global-skills-status"],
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

  const modelOptions = useMemo(() => {
    const base: { label: string; value: string }[] = [
      { label: t("settings.inheritParent"), value: "inherit-parent" },
    ];
    const seen = new Set<string>(["inherit-parent"]);
    const providers = providersQuery.data?.providers ?? [];

    for (const provider of providers) {
      if (!provider.available) continue;
      if (provider.models.length === 0) {
        if (!seen.has(provider.id)) {
          seen.add(provider.id);
          base.push({
            label: t("settings.providerDefault", { provider: provider.label }),
            value: provider.id,
          });
        }
        continue;
      }
      for (const model of provider.models) {
        if (seen.has(model.spec)) continue;
        seen.add(model.spec);
        base.push({
          label: `${provider.label} / ${model.label}`,
          value: model.spec,
        });
      }
    }

    return base;
  }, [providersQuery.data, t]);

  function optionsWithCurrent(currentValue: string) {
    if (modelOptions.some((o) => o.value === currentValue)) {
      return modelOptions;
    }
    return [
      ...modelOptions,
      { label: t("settings.savedOption", { value: currentValue }), value: currentValue },
    ];
  }

  async function savePatch(updater: (prev: PstackSettingsValues) => PstackSettingsValues) {
    if (settings.status !== "ready") return;
    const next = updater(settings.values);
    const ok = await settings.save(next, settings.revision);
    if (!ok) {
      toast.error(settings.saveError ?? t("settings.saveFailed"));
    }
  }

  async function autoFillMultiProviderPanels() {
    if (settings.status !== "ready") return;
    const available = (providersQuery.data?.providers ?? []).filter((p) => p.available);
    const picks: string[] = [];
    for (const p of available) {
      if (p.models.length > 0) {
        picks.push(p.models[0].spec);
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

    await savePatch((prev) => ({
      ...prev,
      roleModels: {
        ...prev.roleModels,
        arenaRunners: runners,
        arenaCrossJudgePool: judgePool,
        interrogateReviewers: runners,
      },
    }));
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

  const availableCount = (providersQuery.data?.providers ?? []).filter((p) => p.available).length;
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

  return (
    <View style={{ gap: 20 }}>
      <SettingsSection title={t("settings.sections.globalCapabilities")}>
        <SettingsCard>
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
            onValueChange={(injectAwareness) =>
              void savePatch((p) => ({ ...p, injectAwareness }))
            }
          />
          <SettingsSwitch
            label={t("settings.toggles.defaultPotetoModeLabel")}
            hint={t("settings.toggles.defaultPotetoModeHint")}
            value={values.defaultPotetoMode}
            disabled={settings.saving}
            onValueChange={(defaultPotetoMode) =>
              void savePatch((p) => ({ ...p, defaultPotetoMode }))
            }
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("settings.sections.reasoningBudget")}>
        <SettingsCard>
          <SettingsSelect<PstackBudget>
            label={t("settings.budget.label")}
            hint={t("settings.budget.hint")}
            value={values.budget}
            disabled={settings.saving}
            options={[
              { label: t("settings.budget.large"), value: "large" },
              { label: t("settings.budget.medium"), value: "medium" },
              { label: t("settings.budget.small"), value: "small" },
            ]}
            onValueChange={(budget) => void savePatch((p) => ({ ...p, budget }))}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("settings.sections.roleRouting")}>
        <SettingsCard>
          <SettingsAction
            label={t("settings.autoFill.label")}
            hint={t("settings.autoFill.hint", { count: availableCount })}
            actionLabel={t("settings.autoFill.action")}
            disabled={settings.saving || providersQuery.isLoading}
            onPress={() => void autoFillMultiProviderPanels()}
          />
          {SINGLE_ROLE_META.map((role) => (
            <SettingsSelect
              key={role.key}
              label={t(`settings.roles.${role.key}.label` as const)}
              hint={t(`settings.roles.${role.key}.hint` as const)}
              value={values.roleModels[role.key]}
              disabled={settings.saving}
              options={optionsWithCurrent(values.roleModels[role.key])}
              onValueChange={(val) => updateSingleRole(role.key, val)}
            />
          ))}
        </SettingsCard>
      </SettingsSection>

      {PANEL_ROLE_META.map((panel) => {
        const seats = values.roleModels[panel.key];
        return (
          <SettingsSection
            key={panel.key}
            title={t(`settings.roles.${panel.key}.label` as const)}
          >
            <SettingsCard>
              <SettingsRow
                label={panel.pstackName}
                hint={t(`settings.roles.${panel.key}.hint` as const)}
              />
              {seats.map((seatValue, idx) => (
                <View key={`${panel.key}-${idx}`} style={{ gap: 4 }}>
                  <SettingsSelect
                    label={t("settings.panel.seatLabel", { index: idx + 1 })}
                    value={seatValue}
                    disabled={settings.saving}
                    options={optionsWithCurrent(seatValue)}
                    onValueChange={(val) => updatePanelSeat(panel.key, idx, val)}
                  />
                  {seats.length > 1 ? (
                    <View
                      style={{
                        paddingHorizontal: 14,
                        paddingBottom: 8,
                        alignItems: "flex-end",
                      }}
                    >
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => removePanelSeat(panel.key, idx)}
                      >
                        <Text
                          accessibilityLanguage={locale}
                          style={{
                            color: theme.colors.statusDanger,
                            fontSize: theme.fontSize?.sm ?? 12,
                          }}
                        >
                          {t("settings.panel.removeSeat", { index: idx + 1 })}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
              <SettingsAction
                label={t("settings.panel.addSeatLabel")}
                hint={t("settings.panel.addSeatHint")}
                actionLabel={t("settings.panel.addSeatAction")}
                disabled={settings.saving || seats.length >= 6}
                onPress={() => addPanelSeat(panel.key)}
              />
            </SettingsCard>
          </SettingsSection>
        );
      })}

      <SettingsSection title={t("settings.sections.cliSkillsExport")}>
        <SettingsCard>
          <SettingsRow label={t("settings.skillsSync.statusLabel")} hint={syncStatusHint} />
          <SettingsAction
            label={t("settings.skillsSync.syncLabel")}
            hint={t("settings.skillsSync.syncHint")}
            actionLabel={
              skillSyncMutation.isPending ? t("common.working") : t("settings.skillsSync.syncAction")
            }
            disabled={skillSyncMutation.isPending}
            onPress={() => skillSyncMutation.mutate("sync")}
          />
          {(skillSyncQuery.data?.installedCount ?? 0) > 0 ? (
            <SettingsAction
              label={t("settings.skillsSync.removeLabel")}
              hint={t("settings.skillsSync.removeHint")}
              actionLabel={t("settings.skillsSync.removeAction")}
              disabled={skillSyncMutation.isPending}
              onPress={() => skillSyncMutation.mutate("remove")}
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title={t("settings.sections.reset")}>
        <SettingsCard>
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
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
