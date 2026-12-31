# paseo-pstack

A global [Paseo](https://paseo.sh) plugin that brings Cursor's [`pstack`](https://github.com/cursor/plugins/tree/main/pstack) engineering workflow system (`poteto-mode`, 22 playbooks, 36 craft skills, 24 engineering principles, and `poteto-agent` / `comment-sicko` personas) to **every workspace, every agent, and every provider** in Paseo.

[Release notes / 更新说明](./CHANGELOG.md)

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
  - **Settings → Plugins → Pstack** (or `/setup-pstack`) opens the defaults for Poteto Mode, reasoning budget and subagent permissions. Expand **Advanced** to sync CLI skills to `~/.agents/skills/` or reset Pstack.

## Host Agent Profiles

Open **Settings → Plugins → Pstack** and find **Subagents**. The group summaries show how many roles or seats need attention.

1. Expand **Role assignments** or **Multi-model panels** to choose a model or an existing Host profile for each role or seat.
2. Expand **Host Agent Profiles**. Choose **Generate profiles from roles** to reuse compatible profiles and create any that are missing. Generation skips inherited assignments and unavailable providers. If the Host already has profiles, **Link existing profiles** suggests matches based on names and *When to use* notes.
3. In **Review assignments**, select the profiles to use. You can edit the name, provider, model, mode and thinking level of a new profile. Check the counts and skipped assignments before choosing **Apply**. **Restore original assignments** restores the snapshot taken before the first batch and turns off both automatic options. It leaves Host profiles intact.

Generation prefers the newest available non-legacy version of the same model series. It keeps the provider, model variant and distinct seats within a panel. For a model marked as legacy, the preview can suggest the provider's default or a curated model if no newer version fits. The preview shows the original model beside each changed assignment. Existing bindings and automatic creation at launch keep their configured models.

The two launch options default to off. **Smart matching** uses English and Chinese role and task keywords, preserving the configured model of each panel seat. **Create missing profiles at launch** allows a worker to add a profile for its configured model without opening a preview. It does not create profiles for ad hoc model overrides. Explicit links always take priority. A broken link stops the launch until you rebind the role.

For automatic routing, pass `role` and a zero-based `seatIndex` for panels to `pstack_spawn_worker`. To request a specific profile, use `providerModel: "profile:<id>"`. Inspect assignments and issues with `pstack_config({ includeProviders: true })`. Each launch reads the latest profile settings, including provider options and the system prompt. Running sessions keep their current settings.

## Installation

### From the Paseo registry

```bash
paseo plugin install yanyanlong/pstack
```

Registry installs follow the last reviewed commit. To install a specific release directly, use its Git tag.

### From GitHub (Paseo CLI)

```bash
paseo plugin install git:yanyanlong/paseo-pstack --ref v0.2.0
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
│   ├── agent-profiles.ts      # Host profile preview, generation and routing
│   ├── providers.ts           # Live Paseo provider/model discovery & role resolution
│   ├── prompts.ts             # Awareness, Poteto Mode, and worker kickoff prompt builders
│   ├── tools.ts               # 5 Paseo Agent Tools (pstack_*)
│   └── global-skills.ts       # Optional ~/.agents/skills/ symlink sync
├── client/
│   ├── commands.ts            # Slash commands & Command Center entries
│   ├── composer.tsx           # Poteto Mode composer toggle & status pill popover
│   ├── library-screen.tsx     # Cross-platform Pstack Library screen & sidebar row
│   ├── profile-settings.tsx    # Host Agent Profile editor and batch linking
│   └── settings-screen.tsx    # Native Paseo Settings screen (/setup-pstack)
└── assets/
    ├── icon.png               # Listing icon (512x512)
    ├── screenshots/           # Listing screenshots (English and zh-CN)
    └── pstack/                # Bundled upstream pstack corpus + docs/harness/paseo.md
```

## Credits & License

- Built on top of [`cursor/plugins/pstack`](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan (`poteto`, MIT License).
- Licensed under the [MIT License](./LICENSE).
