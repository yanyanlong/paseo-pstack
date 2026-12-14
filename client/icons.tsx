import type { PluginIconProps } from "@getpaseo/plugin/client";
import { Text } from "react-native";

export function PotatoIcon({ size }: PluginIconProps) {
  return (
    <Text
      accessible={false}
      style={{
        fontSize: Math.max(12, Math.round(size * 0.95)),
        lineHeight: Math.max(14, Math.round(size * 1.1)),
        textAlign: "center",
      }}
    >
      🥔
    </Text>
  );
}
