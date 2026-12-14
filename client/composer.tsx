import {
  type PluginClientContext,
  type PluginComposerPillItemProps,
  type PluginComposerPillPopoverProps,
  useAgent,
  useComposer,
  useComposers,
  useRpc,
  useSettings,
} from "@getpaseo/plugin/client";
import { ComposerPill, ScrollView, Toggle, useToast } from "@getpaseo/plugin/client/ui";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { buildPromptRpc } from "../shared/rpc";
import { BUDGET_LABELS, POTETO_MODE_METADATA_KEY, pstackSettings } from "../shared/settings";
import { LIBRARY_SCREEN_ID, SETTINGS_SCREEN_ID } from "./commands";

const QUICK_PLAYBOOKS = [
  { slug: "bug-fix", label: "Bug fix" },
  { slug: "feature", label: "Feature" },
  { slug: "investigation", label: "Investigation" },
  { slug: "refactoring", label: "Refactoring" },
  { slug: "babysit", label: "Babysit PR" },
  { slug: "shipping", label: "Shipping" },
] as const;

function PotetoModeToggle() {
  const composer = useComposer();
  const settings = useSettings(pstackSettings);
  const explicitValue = composer.agent.metadata[POTETO_MODE_METADATA_KEY];
  const defaultOn = settings.status === "ready" ? settings.values.defaultPotetoMode : false;
  const isActive = explicitValue === true || (explicitValue === undefined && defaultOn);

  return (
    <Toggle
      title="Poteto Mode"
      icon="Crown"
      value={isActive}
      onValueChange={async ({ value }) => {
        await composer.setMetadata({
          [POTETO_MODE_METADATA_KEY]: value ? true : defaultOn ? false : null,
        });
      }}
    />
  );
}

export function registerPstackComposerControls(client: PluginClientContext): () => void {
  function PotetoModePopover({ theme, agentId, close }: PluginComposerPillPopoverProps) {
    const settings = useSettings(pstackSettings);
    const buildPrompt = useRpc(buildPromptRpc);
    const toast = useToast();
    const [agentComposer] = useComposers(agentId ? { agentId } : { focused: true });

    const budgetLabel =
      settings.status === "ready" ? BUDGET_LABELS[settings.values.budget] : "large — xhigh reasoning";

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

    async function insertPlaybook(slug: string, label: string) {
      try {
        const built = await buildPrompt({ kind: "playbook", name: slug, userArgs: "" });
        if (agentComposer) {
          agentComposer.insertText(`${built.prompt}\n\nTask:\n`);
          close();
          await agentComposer.focus();
        } else {
          toast.show(`Loaded ${label} playbook`);
          close();
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      }
    }

    return (
      <View style={styles.root}>
        <View>
          <Text style={styles.title}>Poteto Mode Active</Text>
          <Text style={styles.subtitle}>Budget: {budgetLabel}</Text>
        </View>
        <Text style={styles.sectionLabel}>Quick-insert Playbook</Text>
        <ScrollView style={{ flex: 1 }}>
          <View style={styles.grid}>
            {QUICK_PLAYBOOKS.map((pb) => (
              <Pressable
                key={pb.slug}
                accessibilityRole="button"
                accessibilityLabel={`Insert ${pb.label} playbook`}
                onPress={() => void insertPlaybook(pb.slug, pb.label)}
                style={styles.chip}
              >
                <Text style={styles.chipText}>{pb.label}</Text>
              </Pressable>
            ))}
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
            <Text style={styles.actionText}>Library</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              close();
              client.openSettings(SETTINGS_SCREEN_ID);
            }}
            style={styles.actionBtn}
          >
            <Text style={styles.actionText}>Settings</Text>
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
              <Text style={styles.actionText}>Turn Off</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  function PotetoModePill({ agentId, openPopover }: PluginComposerPillItemProps) {
    const metadata = useAgent(agentId, (agent) => agent.metadata);
    const settings = useSettings(pstackSettings);
    const explicit = metadata?.[POTETO_MODE_METADATA_KEY];
    const defaultOn = settings.status === "ready" ? settings.values.defaultPotetoMode : false;
    const isActive = explicit === true || (explicit === undefined && defaultOn);

    if (!isActive) return null;

    return (
      <ComposerPill
        icon="Crown"
        label="Poteto Mode"
        title="Poteto Mode is active on this agent"
        onPress={() => openPopover(PotetoModePopover)}
      />
    );
  }

  const removeToggle = client.addComposerItem({
    id: "poteto-mode-toggle",
    Component: PotetoModeToggle,
  });

  const removePill = client.addComposerPillItem({
    id: "poteto-mode-pill",
    title: "Poteto Mode",
    Component: PotetoModePill,
  });

  return () => {
    removePill();
    removeToggle();
  };
}
