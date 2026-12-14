import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  LIBRARY_SCREEN_ID,
  registerPstackCommands,
  SETTINGS_SCREEN_ID,
} from "./client/commands";
import { registerPstackComposerControls } from "./client/composer";
import { messages } from "./client/i18n";
import { POTATO_ICON } from "./shared/icons";
import { createLibraryComponents } from "./client/library-screen";
import { PstackSettingsScreen } from "./client/settings-screen";

export default function contribute(client: PluginClientContext) {
  const { PstackSidebarItem, PstackLibraryScreen } = createLibraryComponents(client);

  const removeScreen = client.addScreen({
    id: LIBRARY_SCREEN_ID,
    title: messages.message("common.pluginTitle"),
    Component: PstackLibraryScreen,
  });

  const removeSidebar = client.addSidebarHeaderItem({
    id: "pstack-library",
    title: messages.message("common.pluginTitle"),
    Component: PstackSidebarItem,
  });

  const removeSettings = client.addSettingsScreen({
    id: SETTINGS_SCREEN_ID,
    title: messages.message("common.settingsTitle"),
    icon: POTATO_ICON,
    Component: PstackSettingsScreen,
  });

  const removeComposer = registerPstackComposerControls(client);
  const removeCommands = registerPstackCommands(client);

  return () => {
    removeCommands();
    removeComposer();
    removeSettings();
    removeSidebar();
    removeScreen();
  };
}
