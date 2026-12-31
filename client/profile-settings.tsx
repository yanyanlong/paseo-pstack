import {
  type PluginSurfaceProps,
  useRpc,
  useTranslation,
  type SettingsState,
} from "@getpaseo/plugin/client";
import {
  Icon,
  Modal,
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsInput,
  SettingsSelect,
  SettingsSwitch,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  applyProfilesRpc,
  previewProfilesRpc,
  type PaseoProfileSummary,
  type ProfilePlan,
  type ProviderSummary,
} from "../shared/rpc";
import { profileSpec, roleSlots } from "../shared/profile-routing";
import type { PstackSettingsSchema } from "../shared/settings";
import { messages } from "./i18n";

type ReadySettings = Extract<SettingsState<typeof PstackSettingsSchema>, { status: "ready" }>;

function EditProfile({
  profile,
  providers,
  change,
}: {
  profile: PaseoProfileSummary;
  providers: ProviderSummary[];
  change: (patch: Partial<PaseoProfileSummary>) => void;
}) {
  const { t } = useTranslation(messages);
  const selected = providers.find((p) => p.id === profile.provider);
  const models = selected?.models ?? [];
  const thinking = models.find((m) => m.id === profile.model)?.thinkingOptions ?? [];
  const modes = selected?.modes ?? [];
  const unset = { value: "", label: t("settings.agents.unset") };
  return (
    <>
      <SettingsInput
        label={t("settings.agents.name")}
        initialValue={profile.name}
        error={
          !profile.name.trim() || profile.name.length > 100 ? t("settings.agents.nameError") : undefined
        }
        onChangeText={(name) => change({ name })}
      />
      <SettingsSelect
        label={t("settings.agents.provider")}
        value={profile.provider}
        options={providers
          .filter((p) => p.status === "ready")
          .map((p) => ({ value: p.id, label: p.label }))}
        onValueChange={(provider) =>
          change({ provider, model: undefined, modeId: undefined, thinkingOptionId: undefined })
        }
      />
      {models.length > 0 && (
        <SettingsSelect
          label={t("settings.agents.model")}
          value={profile.model ?? ""}
          options={[unset, ...models.map((m) => ({ value: m.id, label: m.label }))]}
          onValueChange={(model) => change({ model: model || undefined, thinkingOptionId: undefined })}
        />
      )}
      {modes.length > 0 && (
        <SettingsSelect
          label={t("settings.agents.permission")}
          value={profile.modeId ?? ""}
          options={[unset, ...modes.map((m) => ({ value: m.id, label: m.label }))]}
          onValueChange={(modeId) => change({ modeId: modeId || undefined })}
        />
      )}
      {thinking.length > 0 && (
        <SettingsSelect
          label={t("settings.agents.thinking")}
          value={profile.thinkingOptionId ?? ""}
          options={[unset, ...thinking.map((o) => ({ value: o.id, label: o.label }))]}
          onValueChange={(thinkingOptionId) =>
            change({ thinkingOptionId: thinkingOptionId || undefined })
          }
        />
      )}
    </>
  );
}

export function ProfileSettings({
  settings,
  providers,
  profiles,
  refresh,
  theme,
}: {
  settings: ReadySettings;
  providers: ProviderSummary[];
  profiles: PaseoProfileSummary[];
  refresh: () => Promise<unknown>;
  theme: PluginSurfaceProps["theme"];
}) {
  const { t, locale } = useTranslation(messages);
  const separator = locale.startsWith("zh") ? "、" : ", ";
  const { colors, fontSize } = theme;
  const text = { color: colors.foreground, fontSize: fontSize?.base ?? 14 };
  const secondary = { color: colors.foregroundMuted, fontSize: fontSize?.sm ?? 12 };
  const toast = useToast();
  const preview = useRpc(previewProfilesRpc);
  const apply = useRpc(applyProfilesRpc);
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<ProfilePlan>();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [editing, setEditing] = useState<string>();
  const { values, revision } = settings;
  const disabled = busy || settings.saving;
  const slots = roleSlots(values.roleModels);
  const selected = plan?.choices.filter((c) => !excluded.includes(c.profile.id)) ?? [];
  const bound = selected.reduce((sum, c) => sum + c.targets.length, 0);
  const created = selected.filter((c) => c.create).length;

  function label(target: string) {
    const slot = slots.find((s) => s.target === target);
    if (!slot) return target;
    const role = t(`settings.roles.${slot.key}.label` as const);
    return slot.index === undefined ? role : role + " · " + (slot.index + 1);
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function open(action: ProfilePlan["action"]) {
    void run(async () => {
      const [next] = await Promise.all([preview({ action }), refresh()]);
      setEditing(undefined);
      setExcluded([]);
      setPlan(next);
    });
  }

  function closePlan() {
    setPlan(undefined);
    setEditing(undefined);
  }

  function save(patch: Partial<typeof values>) {
    void run(async () => {
      if (!(await settings.save({ ...values, ...patch }, revision))) {
        toast.error(settings.saveError ?? t("settings.saveFailed"));
      }
    });
  }

  async function commit() {
    if (!plan || plan.revision !== revision) throw new Error(t("settings.agents.stale"));
    const result = await apply({
      action: plan.action,
      token: plan.token,
      selected: selected.map((c) => c.profile),
    });
    const saved = await settings.save(
      {
        ...values,
        profileBackup: values.profileBackup ?? values.roleModels,
        roleModels: result.roleModels,
      },
      plan.revision,
    );
    closePlan();
    await refresh();
    if (!saved) {
      await settings.reload();
      throw new Error(t(result.created ? "settings.agents.partial" : "settings.agents.stale"));
    }
    toast.show(t("settings.agents.success", { created: result.created, bound: result.bound }), {
      variant: "success",
    });
  }

  const skippedGroups = new Map<
    string,
    {
      reason: ProfilePlan["skipped"][number]["reason"];
      error?: string;
      targets: string[];
    }
  >();
  for (const { target, reason } of plan?.skipped ?? []) {
    const spec = slots.find((s) => s.target === target)?.spec;
    const provider = providers.find((p) => p.id === spec?.split("/")[0]);
    const key = reason + "\u0000" + (provider?.error ?? "");
    const group = skippedGroups.get(key);
    if (group) group.targets.push(target);
    else skippedGroups.set(key, { reason, error: provider?.error, targets: [target] });
  }

  function updateProfile(id: string, patch: Partial<PaseoProfileSummary>) {
    setPlan(
      (prev) =>
        prev && {
          ...prev,
          choices: prev.choices.map((choice) =>
            choice.profile.id === id ? { ...choice, profile: { ...choice.profile, ...patch } } : choice,
          ),
        },
    );
  }

  function toggleProfile(id: string) {
    if (editing === id) setEditing(undefined);
    setExcluded((prev) => (prev.includes(id) ? prev.filter((v) => v !== id) : [...prev, id]));
  }

  const applyDisabled =
    disabled ||
    !bound ||
    !plan ||
    revision !== plan.revision ||
    selected.some((c) => c.create && (!c.profile.name.trim() || c.profile.name.length > 100));

  return (
    <>
      <SettingsAction
        label={t("settings.agents.generate")}
        hint={t("settings.agents.generateHint")}
        actionLabel={t("settings.agents.preview")}
        disabled={disabled || !!plan}
        onPress={() => open("generate")}
      />
      {profiles.length > 0 && (
        <SettingsAction
          label={t("settings.agents.match")}
          hint={t("settings.agents.matchHint")}
          actionLabel={t("settings.agents.preview")}
          disabled={disabled || !!plan}
          onPress={() => open("match")}
        />
      )}
      <SettingsSwitch
        label={t("settings.agents.smart")}
        hint={t("settings.agents.smartHint")}
        value={values.smartProfiles}
        disabled={disabled || !!plan}
        onValueChange={(smartProfiles) => save({ smartProfiles })}
      />
      <SettingsSwitch
        label={t("settings.agents.auto")}
        hint={t("settings.agents.autoHint")}
        value={values.autoCreateProfiles}
        disabled={disabled || !!plan}
        onValueChange={(autoCreateProfiles) => save({ autoCreateProfiles })}
      />
      {values.profileBackup && (
        <SettingsAction
          label={t("settings.agents.restore")}
          hint={t("settings.agents.restoreHint")}
          actionLabel={t("settings.agents.restoreAction")}
          disabled={disabled || !!plan}
          onPress={() =>
            save({
              roleModels: values.profileBackup,
              profileBackup: undefined,
              smartProfiles: false,
              autoCreateProfiles: false,
            })
          }
        />
      )}
      <Modal
        open={Boolean(plan)}
        onOpenChange={(next) => {
          if (!next && !busy) closePlan();
        }}
        title={t("settings.agents.review")}
      >
        {plan ? (
          <Modal.Content scrollable={false} contentContainerStyle={{ flex: 1, padding: 0, gap: 0 }}>
            <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 4 }}>
              <Text style={[text, { fontWeight: "600" }]}>
                {plan.choices.length
                  ? t("settings.agents.confirm", { created, bound })
                  : t("settings.agents.empty")}
              </Text>
              {plan.choices.length > 0 && (
                <Text style={secondary}>{t("settings.agents.confirmHint")}</Text>
              )}
              {revision !== plan.revision && (
                <Text style={[secondary, { color: colors.statusDanger }]}>
                  {t("settings.agents.stale")}
                </Text>
              )}
            </View>
            <ScrollView
              style={{ flex: 1, minHeight: 0 }}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16 }}
            >
              {[...skippedGroups.values()].map((group, index) => (
                <View key={index} style={{ flexDirection: "row", gap: 8, paddingBottom: 12 }}>
                  <Icon name="Info" size={15} color={colors.foregroundMuted} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={secondary}>
                      {t("settings.agents.skip", { target: group.targets.map(label).join(separator) })}
                    </Text>
                    <Text style={secondary}>
                      {group.error === "Authentication required"
                        ? t("settings.agents.authRequired")
                        : group.error || t(`settings.agents.${group.reason}` as const)}
                    </Text>
                  </View>
                </View>
              ))}
              {plan.choices.map(({ targets, create, profile }) => {
                const { id, name } = profile;
                const active = !excluded.includes(id);
                const isEditing = editing === id;
                const title = t(create ? "settings.agents.add" : "settings.agents.link", { name });
                const targetLabels = targets.map((target) => {
                  const old = slots.find((s) => s.target === target)?.spec;
                  return plan.action === "generate" && old && old !== profileSpec(profile)
                    ? t("settings.agents.previousModel", { target: label(target), model: old })
                    : label(target);
                }).join(separator);
                return (
                  <View
                    key={id}
                    style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingVertical: 8 }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityLabel={title + " · " + targetLabels}
                        accessibilityState={{ checked: active, disabled }}
                        aria-checked={active}
                        disabled={disabled}
                        onPress={() => toggleProfile(id)}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 12,
                          paddingVertical: 5,
                        }}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            borderRadius: 5,
                            borderWidth: 1,
                            borderColor: active ? colors.accent : colors.foregroundMuted,
                            backgroundColor: active ? colors.accent : "transparent",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          {active && <Icon name="Check" size={14} color={colors.accentForeground} />}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 3, opacity: active ? 1 : 0.6 }}>
                          <Text style={[text, { fontWeight: "500" }]}>{title}</Text>
                          <Text style={secondary}>{targetLabels}</Text>
                          <Text style={secondary}>
                            {[profileSpec(profile), profile.modeId, profile.thinkingOptionId]
                              .filter(Boolean)
                              .join(" · ")}
                          </Text>
                        </View>
                      </Pressable>
                      {create && active && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            t(isEditing ? "settings.agents.close" : "settings.agents.edit") + " " + name
                          }
                          accessibilityState={{ expanded: isEditing }}
                          disabled={disabled}
                          onPress={() => setEditing(isEditing ? undefined : id)}
                          style={{
                            padding: 10,
                            borderRadius: 8,
                            backgroundColor: isEditing ? colors.surface2 : "transparent",
                          }}
                        >
                          <Icon
                            name={isEditing ? "ChevronUp" : "Pencil"}
                            size={16}
                            color={colors.foregroundMuted}
                          />
                        </Pressable>
                      )}
                    </View>
                    {isEditing && create && active && !disabled && (
                      <SettingsCard>
                        <EditProfile
                          profile={profile}
                          providers={providers}
                          change={(patch) => updateProfile(id, patch)}
                        />
                      </SettingsCard>
                    )}
                  </View>
                );
              })}
            </ScrollView>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "flex-end",
                gap: 8,
                paddingHorizontal: 20,
                paddingVertical: 14,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}
            >
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={closePlan}
                style={{
                  paddingHorizontal: 16,
                  paddingVertical: 9,
                  borderRadius: 8,
                  backgroundColor: colors.surface2,
                }}
              >
                <Text style={text}>
                  {t(plan.choices.length ? "settings.agents.cancel" : "settings.agents.close")}
                </Text>
              </Pressable>
              {plan.choices.length > 0 && (
                <Pressable
                  accessibilityRole="button"
                  disabled={applyDisabled}
                  onPress={() => void run(commit)}
                  style={{
                    paddingHorizontal: 16,
                    paddingVertical: 9,
                    borderRadius: 8,
                    backgroundColor: colors.accent,
                    opacity: applyDisabled ? 0.5 : 1,
                  }}
                >
                  <Text style={[text, { color: colors.accentForeground, fontWeight: "500" }]}>
                    {busy ? t("common.working") : t("settings.agents.apply")}
                  </Text>
                </Pressable>
              )}
            </View>
          </Modal.Content>
        ) : null}
      </Modal>
    </>
  );
}
