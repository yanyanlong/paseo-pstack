# Pstack

Pstack brings Cursor's `pstack` engineering workflow system (`poteto-mode`, 22 playbooks, 36 craft skills, 24 engineering principles, and `poteto-agent` / `comment-sicko` personas) to Paseo as a global, multi-provider capability.

## How it works

The plugin bundles the pstack corpus alongside a Paseo harness adapter (`docs/harness/paseo.md`) and integrates it at both the daemon and client layers:

- **Global agent hook (`agent.open.before`)**: Attaches five `pstack_*` agent tools (`pstack_catalog`, `pstack_read`, `pstack_config`, `pstack_spawn_worker`, `pstack_check_workers`) and injects either lightweight pstack awareness or full persistent Poteto Mode instructions into interactive agents. Also sets `PSTACK_ROOT` in the session environment.
- **Multi-provider worker orchestration**: `pstack_spawn_worker` creates real Paseo child agents (in the current workspace or in an isolated Git worktree workspace) using the Paseo provider and model configured for each pstack role, automatically prepending `worker.md` and the chosen persona.
- **Composer and slash commands**: Adds a persistent **Poteto Mode** toggle in every composer, a searchable **Prompt** picker in new-workspace and draft composers that inserts a playbook, skill, or principle prompt while Poteto Mode is on, an active status pill with quick playbook launchers, and global slash commands (`/poteto-mode`, `/pstack`, `/poteto-help`, `/arena`, `/interrogate`, `/swarm`, `/architect`, `/how`, `/why`, `/sharpen`, `/reframe`, `/blast-radius`, `/no-comments`, `/unslop`, `/tdd`, `/ketchup`, `/teach`, `/setup-pstack`).
- **Library and settings**: Adds a searchable Pstack Library screen to browse and insert any skill, playbook, principle, persona, or guide, plus a Settings screen to pick the reasoning budget and per-role Paseo provider/model mappings.

## Setup

Requires Paseo 0.21.1 or newer with plugins enabled on the target daemon. Open **Settings -> Plugins -> Pstack** (or run `/setup-pstack`) to choose a reasoning budget (`large`, `medium`, `small`) and map pstack roles and multi-model panels to your available Paseo providers and models.

## Capabilities and limits

- Reads the bundled pstack files from the plugin's `assets/pstack` directory and queries live Paseo providers and agents through the Paseo SDK.
- Optional global skill sync in Settings writes symlinks under `~/.agents/skills/` only when triggered by the user.
- Does not send data to external third-party services; all model calls go through your configured Paseo providers.
- Cursor-only automation hooks (Cursor Automations and Bugbot configuration) are skipped with a one-line note per the Paseo harness adapter.
