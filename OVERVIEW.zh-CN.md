# Pstack 工程工作流

Pstack 将 Cursor 的 `pstack` 工程工作流体系（`poteto-mode`、22 套剧本 Playbooks、36 项工作流技能、24 条工程原则以及 `poteto-agent` / `comment-sicko` 子智能体角色）转化为 Paseo 的全局多 Provider 能力。

## 工作方式

插件内置完整 pstack 语料以及 Paseo 运行适配文档（`docs/harness/paseo.md`），在 Daemon 与客户端两层协同生效：

- **全局智能体钩子（`agent.open.before`）**：向交互式智能体挂载 5 个 `pstack_*` 原生工具（`pstack_catalog`、`pstack_read`、`pstack_config`、`pstack_spawn_worker`、`pstack_check_workers`），并按开关注入轻量能力提示或完整的持续性 Poteto 模式规范，同时写入环境变量 `PSTACK_ROOT`。
- **多 Provider Worker 编排**：`pstack_spawn_worker` 可依据角色模型配置创建真实的 Paseo 子智能体（支持复用当前工作区或自动创建独立 Git worktree），并自动前置 `worker.md` 契约与目标角色规范。
- **输入框控件与全局斜杠命令**：为所有输入框添加持久化的 **Poteto 模式** 开关，开启后在新建工作区与草稿输入框提供可搜索的 **提示词** 选择器（插入剧本、技能或工程原则提示词），并提供激活状态胶囊（内置常用剧本快捷插入）以及 `/poteto-mode`、`/pstack`、`/poteto-help`、`/arena`、`/interrogate`、`/swarm`、`/architect`、`/how`、`/why`、`/sharpen`、`/reframe`、`/blast-radius`、`/no-comments`、`/unslop`、`/tdd`、`/ketchup`、`/teach`、`/setup-pstack` 等斜杠命令。
- **技能库与多语言配置界面**：侧边栏提供可搜索的 Pstack 技能库页面，设置页提供推理预算与角色模型路由配置。界面、设置项、斜杠命令说明与命令面板均接入 Paseo 运行时多语言（`en` / `zh-CN`），主程序为中文时自动切换为中文。

## 使用配置

需要 Paseo 0.21.1 及以上版本，并在目标 Daemon 启用插件。打开 **设置 → 插件 → Pstack**（或输入 `/setup-pstack`），可设置新会话是否默认开启 Poteto 模式、推理预算和子代理权限。CLI 技能同步和重置位于 **高级设置**。

在 **子代理** 下展开 **角色分配** 或 **多模型协作**，可选择模型或已有的主机配置，并查看异常原因。多模型协作每次展示一组席位，优先打开有异常的组。

展开 **主机智能体配置**，选择 **从角色生成配置**。主机已有配置时，也可选择 **匹配已有配置**。在预览中勾选要绑定的项目，核对新增数量和跳过原因，按需编辑新配置，再点击 **应用**。之后在 **主机 → 智能体配置文件** 中修改配置，下次启动对应子代理时生效。

生成时优先推荐同一提供商、同系列的新版模型，并避免同组席位选到重复模型。如果提供商已将原模型标为旧版，且没有合适的同系列新版，预览会尝试推荐该提供商的默认或精选模型。预览会标出原模型。已有绑定和启动时自动补充的配置仍沿用指定模型。

启动时智能匹配和自动补充配置默认关闭。智能匹配按角色和任务中的中英文关键词匹配名称与用途说明，显式绑定优先。恢复原有模型分配会还原首次批量绑定前的角色与席位，并关闭这两个开关，保留 Host 配置。

## 能力范围与限制

- 通过 Paseo SDK 查询提供商、智能体及 Host 配置。仅在应用生成预览或开启自动补充后，才会新增 Host 智能体配置文件。
- 设置页中的 `~/.agents/skills/` 软链同步功能仅在用户主动点击时执行。
- Paseo 会将子代理提示词、绑定配置中的系统提示词和工具结果发送给选定的模型提供商。智能体可通过 `pstack_config` 查看配置名称和用途说明。
- Cursor 专属自动化功能（Cursor Automations 与 Bugbot 配置）按 Paseo 适配文档以单行提示跳过。
