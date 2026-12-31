# Pstack

Pstack brings Cursor's `pstack` engineering workflow system (`poteto-mode`, 22 playbooks, 36 craft skills, 24 engineering principles, and `poteto-agent` / `comment-sicko` personas) to Paseo as a global, multi-provider capability.

## How it works

The plugin bundles the pstack corpus alongside a Paseo harness adapter (`docs/harness/paseo.md`) and integrates it at both the daemon and client layers:

- **Global agent hook (`agent.open.before`)**: Attaches five `pstack_*` agent tools (`pstack_catalog`, `pstack_read`, `pstack_config`, `pstack_spawn_worker`, `pstack_check_workers`) and injects either lightweight pstack awareness or full persistent Poteto Mode instructions into interactive agents. Also sets `PSTACK_ROOT` in the session environment.
- **Multi-provider worker orchestration**: `pstack_spawn_worker` creates real Paseo child agents (in the current workspace or in an isolated Git worktree workspace) using the Paseo provider and model configured for each pstack role, automatically prepending `worker.md` and the chosen persona.
- **Composer and slash commands**: Adds a persistent **Poteto Mode** toggle in every composer, a searchable **Prompt** picker in new-workspace and draft composers that inserts a playbook, skill, or principle prompt while Poteto Mode is on, an active status pill with quick playbook launchers, and global slash commands (`/poteto-mode`, `/pstack`, `/poteto-help`, `/arena`, `/interrogate`, `/swarm`, `/architect`, `/how`, `/why`, `/sharpen`, `/reframe`, `/blast-radius`, `/no-comments`, `/unslop`, `/tdd`, `/ketchup`, `/teach`, `/setup-pstack`).
- **Library and settings**: Adds a searchable Pstack Library screen to browse and insert any skill, playbook, principle, persona, or guide, plus a Settings screen to pick the reasoning budget and per-role Paseo provider/model mappings.

## Setup

Requires Paseo 0.21.1 or newer with plugins enabled on the target daemon. Open **Settings → Plugins → Pstack** (or run `/setup-pstack`) to set the default Poteto Mode, reasoning budget and subagent permissions. Expand **Advanced** for CLI skill sync and reset.

Under **Subagents**, expand **Role assignments** or **Multi-model panels** to choose models and check any warnings. Open **Host Agent Profiles** to link existing profiles or generate them from role models. Review the proposed links and edit new profiles before applying. Each linked worker uses the latest Host settings on its next launch. Smart matching and creating missing profiles at launch are separate opt-in features.

Generation recommends newer versions in the same series and shows the original model for each change. If the provider marks a model as legacy and no newer version fits, the preview can suggest a default or curated model from that provider. Existing bindings and automatic creation at launch keep their configured models.

## Capabilities and limits

- Reads the bundled pstack files from the plugin's `assets/pstack` directory and queries live Paseo providers and agents through the Paseo SDK.
- Adds Host Agent Profiles when you apply a generation preview or enable automatic creation at launch. Restoring Pstack assignments leaves Host profiles intact.
- Optional global skill sync in Settings writes symlinks under `~/.agents/skills/` only when triggered by the user.
- Paseo sends worker prompts, including any linked profile's system prompt, and tool results to the configured model provider. Agents can read profile names and usage notes through `pstack_config`.
- Cursor-only automation hooks (Cursor Automations and Bugbot configuration) are skipped with a one-line note per the Paseo harness adapter.
