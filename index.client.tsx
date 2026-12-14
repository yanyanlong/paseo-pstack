import type { PluginClientContext } from "@getpaseo/plugin/client";
import {
  LIBRARY_SCREEN_ID,
  registerPstackCommands,
  SETTINGS_SCREEN_ID,
} from "./client/commands";
import { registerPstackComposerControls } from "./client/composer";
import { createLibraryComponents } from "./client/library-screen";
import { PstackSettingsScreen } from "./client/settings-screen";

export default function contribute(client: PluginClientContext) {
  const { PstackSidebarItem, PstackLibraryScreen } = createLibraryComponents(client);

  const removeScreen = client.addScreen({
    id: LIBRARY_SCREEN_ID,
    title: "Pstack",
    Component: PstackLibraryScreen,
  });

  const removeSidebar = client.addSidebarHeaderItem({
    id: "pstack-library",
    title: "Pstack",
    Component: PstackSidebarItem,
  });

  const removeSettings = client.addSettingsScreen({
    id: SETTINGS_SCREEN_ID,
    title: "Pstack",
    icon: "Crown",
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
