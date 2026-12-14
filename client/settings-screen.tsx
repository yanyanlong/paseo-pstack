import {
  type PluginSurfaceProps,
  useRpc,
  useSettings,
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
  BUDGET_LABELS,
  PANEL_ROLE_META,
  type PanelRoleKey,
  type PstackBudget,
  pstackSettings,
  type PstackSettingsValues,
  SINGLE_ROLE_META,
  type SingleRoleKey,
} from "../shared/settings";

export function PstackSettingsScreen({ theme }: PluginSurfaceProps) {
  const settings = useSettings(pstackSettings);
  const fetchProviders = useRpc(providersRpc);
  const syncSkills = useRpc(syncGlobalSkillsRpc);
  const toast = useToast();
  const queryClient = useQueryClient();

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
    onSuccess(result) {
      toast.show(result.message, { variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["pstack", "global-skills-status"] });
    },
    onError(error) {
      toast.error(error instanceof Error ? error.message : String(error));
    },
  });

  const modelOptions = useMemo(() => {
    const base: { label: string; value: string }[] = [
      { label: "Inherit parent agent model", value: "inherit-parent" },
    ];
    const seen = new Set<string>(["inherit-parent"]);
    const providers = providersQuery.data?.providers ?? [];

    for (const provider of providers) {
      if (!provider.available) continue;
      if (provider.models.length === 0) {
        if (!seen.has(provider.id)) {
          seen.add(provider.id);
          base.push({
            label: `${provider.label} (default)`,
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
  }, [providersQuery.data]);

  function optionsWithCurrent(currentValue: string) {
    if (modelOptions.some((o) => o.value === currentValue)) {
      return modelOptions;
    }
    return [...modelOptions, { label: `${currentValue} (saved)`, value: currentValue }];
  }

  async function savePatch(updater: (prev: PstackSettingsValues) => PstackSettingsValues) {
    if (settings.status !== "ready") return;
    const next = updater(settings.values);
    const ok = await settings.save(next, settings.revision);
    if (!ok) {
      toast.error(settings.saveError ?? "Failed to save pstack settings");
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
      toast.error("No available Paseo providers detected yet");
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
    toast.show(`Configured multi-provider panels with ${runners.join(", ")}`, {
      variant: "success",
    });
  }

  if (settings.status === "loading") {
    return <Loading />;
  }

  if (settings.status === "error" || settings.status === "invalid") {
    return (
      <SettingsSection title="Pstack Settings Error">
        <SettingsCard>
          <SettingsRow label="Status" hint={settings.error} />
          <SettingsAction
            label="Reset to defaults"
            hint="Restore default pstack configuration"
            actionLabel="Reset"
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

  return (
    <View style={{ gap: 20 }}>
      <SettingsSection title="Global Agent Capabilities">
        <SettingsCard>
          <SettingsSwitch
            label="Inject pstack agent tools"
            hint="Expose pstack_catalog, pstack_read, pstack_config, pstack_spawn_worker, and pstack_check_workers to every interactive agent."
            value={values.injectTools}
            disabled={settings.saving}
            onValueChange={(injectTools) => void savePatch((p) => ({ ...p, injectTools }))}
          />
          <SettingsSwitch
            label="Inject pstack system awareness"
            hint="Add a compact pstack capability hint to interactive agent sessions even when Poteto Mode is off."
            value={values.injectAwareness}
            disabled={settings.saving}
            onValueChange={(injectAwareness) =>
              void savePatch((p) => ({ ...p, injectAwareness }))
            }
          />
          <SettingsSwitch
            label="Default Poteto Mode for new agents"
            hint="Automatically enable full Poteto Mode on every newly created interactive agent (still toggleable per composer)."
            value={values.defaultPotetoMode}
            disabled={settings.saving}
            onValueChange={(defaultPotetoMode) =>
              void savePatch((p) => ({ ...p, defaultPotetoMode }))
            }
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Reasoning Budget">
        <SettingsCard>
          <SettingsSelect<PstackBudget>
            label="Default reasoning budget"
            hint="Controls pstack's reasoning tier target across roles."
            value={values.budget}
            disabled={settings.saving}
            options={[
              { label: BUDGET_LABELS.large, value: "large" },
              { label: BUDGET_LABELS.medium, value: "medium" },
              { label: BUDGET_LABELS.small, value: "small" },
            ]}
            onValueChange={(budget) => void savePatch((p) => ({ ...p, budget }))}
          />
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Role Model Routing (Paseo Providers)">
        <SettingsCard>
          <SettingsAction
            label="Auto-fill multi-provider panels"
            hint={`${availableCount} available Paseo provider(s) detected on this daemon.`}
            actionLabel="Auto-fill"
            disabled={settings.saving || providersQuery.isLoading}
            onPress={() => void autoFillMultiProviderPanels()}
          />
          {SINGLE_ROLE_META.map((role) => (
            <SettingsSelect
              key={role.key}
              label={role.label}
              hint={role.hint}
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
          <SettingsSection key={panel.key} title={panel.label}>
            <SettingsCard>
              <SettingsRow label={panel.pstackName} hint={panel.hint} />
              {seats.map((seatValue, idx) => (
                <View key={`${panel.key}-${idx}`} style={{ gap: 4 }}>
                  <SettingsSelect
                    label={`Seat ${idx + 1}`}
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
                          style={{
                            color: theme.colors.statusDanger,
                            fontSize: theme.fontSize?.sm ?? 12,
                          }}
                        >
                          Remove seat {idx + 1}
                        </Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              ))}
              <SettingsAction
                label="Add panel seat"
                hint="Each seat spawns one parallel worker in this panel."
                actionLabel="Add seat"
                disabled={settings.saving || seats.length >= 6}
                onPress={() => addPanelSeat(panel.key)}
              />
            </SettingsCard>
          </SettingsSection>
        );
      })}

      <SettingsSection title="Standalone CLI Skills Export (~/.agents/skills)">
        <SettingsCard>
          <SettingsRow
            label="Sync status"
            hint={skillSyncQuery.data?.message ?? "Checking ~/.agents/skills/..."}
          />
          <SettingsAction
            label="Sync core pstack skills to ~/.agents/skills/"
            hint="Optional: creates pstack-* symlinks so standalone CLI agents outside Paseo also discover core pstack skills."
            actionLabel={skillSyncMutation.isPending ? "Working..." : "Sync Skills"}
            disabled={skillSyncMutation.isPending}
            onPress={() => skillSyncMutation.mutate("sync")}
          />
          {(skillSyncQuery.data?.installedCount ?? 0) > 0 ? (
            <SettingsAction
              label="Remove synced pstack symlinks"
              hint="Deletes only symlinks pointing into this plugin's bundled pstack folder."
              actionLabel="Remove"
              disabled={skillSyncMutation.isPending}
              onPress={() => skillSyncMutation.mutate("remove")}
            />
          ) : null}
        </SettingsCard>
      </SettingsSection>

      <SettingsSection title="Reset">
        <SettingsCard>
          <SettingsAction
            label="Reset all pstack settings"
            hint="Restore default budget, toggles, and role model assignments."
            actionLabel="Reset"
            disabled={settings.saving}
            onPress={async () => {
              const ok = await settings.reset();
              if (ok) toast.show("Pstack settings reset to defaults", { variant: "success" });
            }}
          />
        </SettingsCard>
      </SettingsSection>
    </View>
  );
}
