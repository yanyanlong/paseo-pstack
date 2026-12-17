# paseo-pstack

A global [Paseo](https://paseo.sh) plugin that brings Cursor's [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) engineering workflow system (`poteto-mode`, 22 playbooks, 36 craft skills, 24 engineering principles, and `poteto-agent` / `comment-sicko` personas) to **every workspace, every agent, and every provider** in Paseo.

## Features

- **Global Agent Tools & System Hook (`agent.open.before`)**
  - Exposes 5 Paseo-native agent tools to interactive agents across providers (`codex`, `cursor`, `opencode`, `pi`, `omp`, `claude`, custom ACP providers, etc.):
    - `pstack_catalog` — browse and search all 22 playbooks, 36 craft skills, 24 engineering principles, 2 personas, and guides.
    - `pstack_read` — read full markdown instructions and local paths for any pstack item, `worker.md`, or the Paseo harness adapter (`docs/harness/paseo.md`).
    - `pstack_config` — inspect reasoning budget, per-role provider/model config, and live available Paseo providers/models.
    - `pstack_spawn_worker` — spawn real Paseo child worker agents (`poteto-agent`, `comment-sicko`, `arena` runners, `interrogate` adversaries, `swarm` workers) using configured Paseo providers/models and optional Git worktree isolation (`isolation: "worktree"`).
    - `pstack_check_workers` — inspect or wait on multiple parallel workers and collect their outputs.
  - Injects `PSTACK_ROOT` into agent environments and appends lightweight pstack awareness (or full persistent **Poteto Mode** instructions when toggled on).
- **Composer Controls & Status Pill**
  - Persistent **Poteto Mode** toggle in every composer (running agents, drafts, and New Workspace).
  - Active **Poteto Mode** pill above the composer with quick-insert playbook shortcuts (`Bug fix`, `Feature`, `Investigation`, `Refactoring`, `Babysit PR`, `Shipping`).
- **Global Slash Commands**
  - `/poteto-mode [task]`, `/pstack [skill | playbook:<name>] [task]`, `/setup-pstack`
  - Direct commands: `/poteto-help`, `/arena`, `/interrogate`, `/swarm`, `/architect`, `/how`, `/why`, `/sharpen`, `/reframe`, `/in-your-own-words`, `/blast-radius`, `/no-comments`, `/unslop`, `/bro`, `/tdd`, `/ketchup`, `/teach`, `/figure-it-out`
- **Pstack Library & Native Settings UI (English & 简体中文)**
  - Automatically switches UI, settings labels/hints, slash command descriptions, Command Center items, and toasts between English (`en`) and Simplified Chinese (`zh-CN`) following Paseo's app language.
  - Sidebar **Pstack** screen to browse, search, preview Markdown, and insert any playbook/skill/principle directly into the focused composer.
  - **Settings → Plugins → Pstack** (replacing `/setup-pstack`) to pick reasoning budget (`large` / `medium` / `small`), map single roles and multi-model panels to live Paseo providers/models, auto-fill multi-provider panels in one click, and optionally sync core skills to `~/.agents/skills/`.

## Installation

### From GitHub (Paseo CLI)

```bash
paseo plugin install github:yanyanlong/paseo-pstack --ref main
```

### Local Development

```bash
git clone https://github.com/yanyanlong/paseo-pstack.git
cd paseo-pstack
npm install
npm run typecheck
paseo plugin install "$(pwd)"
```

After editing source files:

```bash
npm run typecheck
paseo plugin reload paseo-pstack
```

## Project Structure

```text
paseo-pstack/
├── paseo-plugin.json          # Paseo plugin manifest
├── OVERVIEW.md                # Paseo plugin overview
├── index.server.ts            # Daemon entry (settings, RPCs, agent.open.before hook)
├── index.client.tsx           # Client entry (screen, sidebar, settings, composer, commands)
├── shared/
│   ├── rpc.ts                 # Shared Zod RPC contracts
│   └── settings.ts            # Persisted host settings schema & role metadata
├── server/
│   ├── corpus.ts              # Bundled pstack corpus scanner & prompt builder
│   ├── providers.ts           # Live Paseo provider/model discovery & role resolution
│   ├── prompts.ts             # Awareness, Poteto Mode, and worker kickoff prompt builders
│   ├── tools.ts               # 5 Paseo Agent Tools (pstack_*)
│   └── global-skills.ts       # Optional ~/.agents/skills/ symlink sync
├── client/
│   ├── commands.ts            # Slash commands & Command Center entries
│   ├── composer.tsx           # Poteto Mode composer toggle & status pill popover
│   ├── library-screen.tsx     # Cross-platform Pstack Library screen & sidebar row
│   └── settings-screen.tsx    # Native Paseo Settings screen (/setup-pstack)
└── assets/
    ├── icon.png               # Listing icon (512x512)
    ├── screenshots/           # Listing screenshots (English and zh-CN)
    └── pstack/                # Bundled upstream pstack corpus + docs/harness/paseo.md
```

## Credits & License

- Built on top of [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (`poteto`, MIT License).
- Licensed under the [MIT License](./LICENSE).
