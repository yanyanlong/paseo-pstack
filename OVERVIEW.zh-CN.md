# Pstack 工程工作流

Pstack 将 Cursor 的 `pstack` 工程工作流体系（`poteto-mode`、22 套剧本 Playbooks、36 项工作流技能、24 条工程原则以及 `poteto-agent` / `comment-sicko` 子智能体角色）转化为 Paseo 的全局多 Provider 能力。

## 工作方式

插件内置完整 pstack 语料以及 Paseo 运行适配文档（`docs/harness/paseo.md`），在 Daemon 与客户端两层协同生效：

- **全局智能体钩子（`agent.open.before`）**：向交互式智能体挂载 5 个 `pstack_*` 原生工具（`pstack_catalog`、`pstack_read`、`pstack_config`、`pstack_spawn_worker`、`pstack_check_workers`），并按开关注入轻量能力提示或完整的持续性 Poteto 模式规范，同时写入环境变量 `PSTACK_ROOT`。
- **多 Provider Worker 编排**：`pstack_spawn_worker` 可依据角色模型配置创建真实的 Paseo 子智能体（支持复用当前工作区或自动创建独立 Git worktree），并自动前置 `worker.md` 契约与目标角色规范。
- **输入框控件与全局斜杠命令**：为所有输入框添加持久化的 **Poteto 模式** 开关，开启后在新建工作区与草稿输入框提供可搜索的 **提示词** 选择器（插入剧本、技能或工程原则提示词），并提供激活状态胶囊（内置常用剧本快捷插入）以及 `/poteto-mode`、`/pstack`、`/poteto-help`、`/arena`、`/interrogate`、`/swarm`、`/architect`、`/how`、`/why`、`/sharpen`、`/reframe`、`/blast-radius`、`/no-comments`、`/unslop`、`/tdd`、`/ketchup`、`/teach`、`/setup-pstack` 等斜杠命令。
- **技能库与多语言配置界面**：侧边栏提供可搜索的 Pstack 技能库页面，设置页提供推理预算与角色模型路由配置。界面、设置项、斜杠命令说明与命令面板均接入 Paseo 运行时多语言（`en` / `zh-CN`），主程序为中文时自动切换为中文。

## 使用配置

要求 Paseo 0.21.1 及以上版本且目标 Daemon 已启用插件。在 **设置 → 插件 → Pstack**（或输入 `/setup-pstack`）中选择推理预算（`large`、`medium`、`small`），并将单角色与多模型评审面板映射到当前可用的 Paseo Provider 与模型。

## 能力范围与限制

- 仅读取本插件 `assets/pstack` 目录下内置的文件，并通过 Paseo SDK 查询本地 Provider 与智能体状态。
- 设置页中的 `~/.agents/skills/` 软链同步功能仅在用户主动点击时执行。
- 不会向任何第三方外部服务发送数据，所有模型调用均通过用户已配置的 Paseo Provider 完成。
- Cursor 专属自动化功能（Cursor Automations 与 Bugbot 配置）按 Paseo 适配文档以单行提示跳过。
