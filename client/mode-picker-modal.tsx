import { type PluginSurfaceProps, useTranslation } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  PERMISSION_MODE_META,
  type PstackPermissionMode,
} from "../shared/settings";
import { messages } from "./i18n";

type SurfaceTheme = PluginSurfaceProps["theme"];

function modeMeta(mode: PstackPermissionMode) {
  return (
    PERMISSION_MODE_META.find((item) => item.id === mode) ?? PERMISSION_MODE_META[0]
  );
}

export interface ModePickerTriggerProps {
  value: PstackPermissionMode;
  theme: SurfaceTheme;
  disabled?: boolean;
  onPress: () => void;
}

export function ModePickerTrigger({
  value,
  theme,
  disabled,
  onPress,
}: ModePickerTriggerProps) {
  const { t, locale } = useTranslation(messages);
  const meta = modeMeta(value);
  const iconColor =
    value === "full-access"
      ? theme.colors.statusWarning
      : value === "inherit"
        ? theme.colors.foregroundMuted
        : theme.colors.foreground;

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
      <Icon name={meta.icon} size={15} color={iconColor} />
      <Text
        accessibilityLanguage={locale}
        numberOfLines={1}
        style={{
          color: theme.colors.foreground,
          fontSize: theme.fontSize?.sm ?? 13,
          fontWeight: "500",
          flexShrink: 1,
        }}
      >
        {t(`settings.permission.modes.${value}.label` as const)}
      </Text>
      <Icon name="ChevronDown" size={14} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export interface ModePickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: PstackPermissionMode;
  theme: SurfaceTheme;
  onSelect: (mode: PstackPermissionMode) => void;
}

export function ModePickerModal({
  open,
  onOpenChange,
  value,
  theme,
  onSelect,
}: ModePickerModalProps) {
  const { t, locale } = useTranslation(messages);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (open) {
      setQuery("");
    }
  }, [open]);

  const filteredModes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PERMISSION_MODE_META;
    return PERMISSION_MODE_META.filter((item) => {
      const label = t(`settings.permission.modes.${item.id}.label` as const).toLowerCase();
      const desc = t(`settings.permission.modes.${item.id}.desc` as const).toLowerCase();
      return (
        item.id.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        label.includes(q) ||
        desc.includes(q)
      );
    });
  }, [query, t]);

  const styles = useMemo(
    () => ({
      container: {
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
      },
      searchInput: {
        flex: 1,
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.base ?? 14,
        paddingVertical: 2,
      },
      listContent: {
        padding: 6,
        gap: 2,
      },
      divider: {
        height: 1,
        backgroundColor: theme.colors.border,
        marginVertical: 4,
        marginHorizontal: 8,
      },
      row: {
        flexDirection: "row" as const,
        alignItems: "center" as const,
        gap: 10,
        paddingHorizontal: 12,
        paddingVertical: 10,
        borderRadius: 8,
      },
      rowSelected: {
        backgroundColor: theme.colors.surface2,
      },
      rowBody: {
        flex: 1,
        gap: 2,
        minWidth: 0,
      },
      rowTitle: {
        color: theme.colors.foreground,
        fontSize: theme.fontSize?.base ?? 14,
        fontWeight: "500" as const,
      },
      rowDesc: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 12,
        lineHeight: 17,
      },
      emptyText: {
        color: theme.colors.foregroundMuted,
        fontSize: theme.fontSize?.sm ?? 13,
        padding: 18,
      },
    }),
    [theme],
  );

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={t("settings.permission.modalTitle")}
    >
      <Modal.Content scrollable={false} style={{ padding: 0 }}>
        <View style={styles.container}>
          <View style={styles.searchBar}>
            <Icon name="Search" size={15} color={theme.colors.foregroundMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t("settings.permission.searchPlaceholder")}
              placeholderTextColor={theme.colors.foregroundMuted}
              style={styles.searchInput}
            />
            {query.length > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => setQuery("")}>
                <Icon name="X" size={14} color={theme.colors.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={styles.listContent}>
            {filteredModes.length === 0 ? (
              <Text accessibilityLanguage={locale} style={styles.emptyText}>
                {t("settings.permission.noMatches", { query: query.trim() })}
              </Text>
            ) : (
              filteredModes.map((item) => {
                const isSelected = value === item.id;
                const iconColor =
                  item.id === "full-access"
                    ? theme.colors.statusWarning
                    : item.id === "inherit"
                      ? theme.colors.foregroundMuted
                      : theme.colors.foreground;
                return (
                  <View key={item.id}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => {
                        onSelect(item.id);
                        onOpenChange(false);
                      }}
                      style={[styles.row, isSelected && styles.rowSelected]}
                    >
                      <Icon name={item.icon} size={17} color={iconColor} />
                      <View style={styles.rowBody}>
                        <Text accessibilityLanguage={locale} style={styles.rowTitle}>
                          {t(`settings.permission.modes.${item.id}.label` as const)}
                        </Text>
                        <Text accessibilityLanguage={locale} style={styles.rowDesc}>
                          {t(`settings.permission.modes.${item.id}.desc` as const)}
                        </Text>
                      </View>
                      {isSelected ? (
                        <Icon name="Check" size={16} color={theme.colors.accent} />
                      ) : null}
                    </Pressable>
                    {item.id === "inherit" && !query.trim() ? (
                      <View style={styles.divider} />
                    ) : null}
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </Modal.Content>
    </Modal>
  );
}
