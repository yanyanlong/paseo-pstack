# Changelog

## 0.2.0 · 2026-12-31

### 中文

Poteto 子代理现在可以复用 Paseo 主机上的智能体配置。打开 **设置 → 插件 → Pstack → 子代理 → 主机智能体配置**，选择 **匹配已有配置** 或 **从角色生成配置**。

- **批量配置**。预览会列出新增、复用和跳过的项目。可以逐项勾选，修改新配置的模型、权限和思考等级，再点击 **应用**。修改已绑定的主机配置后，下次启动子代理时生效。
- **模型推荐**。生成预览优先选择同一提供商、同系列的新版模型，并标出原模型。推荐时会避开同组其他席位使用的模型。
- **设置页**。常用设置集中在首屏。角色分配、多模型协作和主机配置按需展开，分组会显示异常数量。
- **启动选项**。智能匹配和自动补充配置可分别开启，默认关闭。显式绑定优先。绑定失效时会提示重新选择。

升级会保留现有分配。生成预览不会写入主机。恢复原有模型分配会保留已创建的主机配置。

需要 Paseo 0.21.1 或更新版本。内置 pstack 仍为 0.15.51。

### English

Poteto workers can now use Paseo Host Agent Profiles. Open **Settings → Plugins → Pstack → Subagents → Host Agent Profiles** and choose **Link existing profiles** or **Generate profiles from roles**.

- **Batch setup**. Review new, reused, and skipped items. Select assignments and edit the model, mode, and thinking level of new profiles before applying. Changes to linked Host profiles take effect on the next worker launch.
- **Model suggestions**. Generation prefers newer versions in the same series from the same provider. The preview shows the original model and avoids suggestions that duplicate another seat in the same panel.
- **Settings**. Common defaults appear first. Expand role assignments, multi-model panels, or Host profiles as needed. Group summaries show how many assignments need attention.
- **Launch options**. Smart matching and automatic profile creation are separate and off by default. Explicit links take priority. If a link breaks, Pstack asks you to select another profile.

Upgrading preserves current assignments. Previewing changes leaves the Host untouched. Restoring the original assignments keeps any profiles you created.

Requires Paseo 0.21.1 or later. The bundled pstack version remains 0.15.51.
