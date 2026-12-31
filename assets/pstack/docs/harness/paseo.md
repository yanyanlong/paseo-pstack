# pstack in Paseo

pstack skills use Cursor names. Inside Paseo, read this adapter once per session, then map every Cursor concept in a pstack skill or playbook using the tables below. `<pstack>` means the bundled pstack folder (`PSTACK_ROOT` in your environment, or the absolute path returned by `pstack_read` / `pstack_catalog`).

## Tools

| Cursor | Paseo |
| --- | --- |
| `Task` (spawn a subagent / delegate / panel runner) | Call `pstack_spawn_worker` (preferred for multi-provider / role-routed / worktree-isolated delegates, `poteto-agent`, `comment-sicko`, `arena`, `interrogate`, `swarm`), then `pstack_check_workers` to inspect or wait for results. If `pstack_*` tools are unavailable on your provider (e.g. an ACP provider without plugin tools), use your provider's native subagent tool or Paseo's `create_agent` / `send_agent_prompt` / `get_agent_status` MCP tools. |
| `AskQuestion` | Use your session's question tool if available; otherwise ask concisely in plain text. Remember `worker.md`: spawned workers never ask a human — make reversible choices and report them. |
| Open a todolist / copy playbook steps into the todolist | Use your provider's checklist / todo tool (`update_steps`, `TodoWrite`, etc.) if available. Otherwise keep a markdown checklist at the top of your reply and update it at each phase. |
| Run another pstack skill (`/name` or "the **name** skill") | Call `pstack_read({ kind: "skill", name: "<name>" })` (or read `<pstack>/skills/<name>/SKILL.md` directly) and follow it in full. |
| Open a playbook (`playbooks/<title>.md`) | Call `pstack_read({ kind: "playbook", name: "<title>" })` (or read `<pstack>/skills/poteto-mode/playbooks/<title>.md`). |
| Apply a principle (`principle-<title>`) | Call `pstack_read({ kind: "principle", name: "<title>" })` (or read `<pstack>/skills/principle-<title>/SKILL.md`) before citing it. |
| `Grep`, `Glob` | Use your provider's search/read tools, or shell `rg` / `grep` / `find`. |

## Subagent fields & Personas

| Cursor | Paseo |
| --- | --- |
| `subagent_type: "poteto-agent"` | `pstack_spawn_worker({ persona: "poteto-agent", role: "<role>", ... })`. The tool automatically prepends `worker.md`, `poteto-mode` path, and this adapter. |
| `subagent_type: "comment-sicko"` | `pstack_spawn_worker({ persona: "comment-sicko", role: "judgmentProse", readonly: true, ... })`. |
| `subagent_type: "generalPurpose"` | `pstack_spawn_worker({ persona: "general", ... })`. |
| `readonly: true` | Pass `readonly: true` to `pstack_spawn_worker`. It instructs the worker not to edit files; verify with `git status` afterward. |
| `environment: "cloud"` / isolated candidate directory | Pass `isolation: "worktree"` (with optional `baseBranch`) to `pstack_spawn_worker`. Paseo creates a real Git worktree workspace for the worker so parallel candidates never collide on shared state. |
| `environment: "local"` | `isolation: "workspace"` (default). Runs in the caller's workspace directory. |
| `run_in_background: true` | Default in `pstack_spawn_worker` (`wait: false`, `notifyOnFinish: true`). Spawn all N workers first, then end your turn to receive automatic completion notifications as each worker finishes (recommended — never times out!), or call `pstack_check_workers({ agentIds: [...], wait: false })` for an instant snapshot. Avoid long blocking waits; `wait: true` is automatically capped to 45s per call to stay safely within MCP tool deadlines. |
| `resume` | Spawn a fresh worker with the original brief, later directives, and prior worker report/branch (matching poteto-mode's "Fresh subagents by default"). Or send a follow-up to the existing Paseo agent via `paseo` if its uncommitted state must be preserved. |
| `file_attachments` | Pass file paths inside the worker brief. |

## Models & Configuration (`setup-pstack`)

| Cursor | Paseo |
| --- | --- |
| `~/.cursor/rules/pstack-models.mdc` | Stored in Paseo's plugin host settings (`paseo-pstack`). Call `pstack_config({ includeProviders: true })` to read the active reasoning budget (`large`, `medium`, `small`), per-role `provider/model` assignments, and live available Paseo providers/models. |
| `/setup-pstack` | In Paseo UI, type `/setup-pstack` or open **Settings → Plugins → Pstack**. Use `pstack_config({ includeProviders: true })` to inspect Host Agent Profiles, When to use notes and routing issues. Use the settings screen to preview and apply links or generate profiles. |
| Cursor model slugs (`claude-opus-5-5-xhigh-fast`, `gemini-4-neon-xhigh`, etc.) | Paseo uses `<provider>/<model>` specs (for example `codex/gpt-5.4`, `cursor/claude-opus-5-5-xhigh-fast`, `opencode/...`, `pi/...`, `omp/...`, `better-paseo-antigravity/...`) or `"inherit-parent"`. |
| `inherit-parent` or `auto` | Runs the worker on the parent agent's own Paseo provider and model. |
| Multi-model panels (`arena runners`, `arena cross-judge pool`, `interrogate reviewers`) | Configure distinct Paseo providers/models in Settings (e.g., one `codex`, one `cursor` or `better-paseo-antigravity`, one `opencode`/`pi`). `pstack_spawn_worker` resolves panel seats automatically when given `role` and optional `seatIndex` or explicit `providerModel`. |

### Host Agent Profiles

- Use `pstack_spawn_worker` with a role, a concrete task and a zero-based panel seat. Omit `providerModel` and `mode` unless the user explicitly requests an override. For a named Host profile, look up its ID and pass `providerModel: "profile:<id>"`.
- Explicit profile bindings win over optional smart matching. Matching uses specialties and task keywords in names and routing notes. Configured panel models stay distinct. Unmatched roles use their model or the parent. Only the separate opt-in auto-create setting permits adding a profile at launch.
- Profiles provide launch settings, not task instructions. Each worker gets a fresh session, its own Pstack persona and the worker contract. Never copy a profile system prompt into a task brief. Report missing or invalid bindings and ask for a new selection instead of silently changing the model or permission mode.

## Paths & Scripts

| Cursor | Paseo |
| --- | --- |
| `~/.cursor/plugins/.../pstack/<path>` | `<pstack>/<path>` (`$PSTACK_ROOT/<path>`). Bundled locally inside the `paseo-pstack` plugin. Read local copies directly; never fetch GitHub URLs for bundled files. |
| Helper scripts (`watch-pr`, `worktree-audit.sh`, `show-me-your-work/log.sh`, `statechart`) | Located under `$PSTACK_ROOT/skills/.../scripts/`. Run them directly from shell when needed. |
| `.cursor/rules/*.mdc` | Project instructions live in `AGENTS.md`, `CLAUDE.md`, or `.paseo/` depending on the repository. |
| Agent transcripts | Use Paseo's agent timeline / history tools when inspecting prior Paseo sessions. |

## Cursor-only features

Paseo replaces some Cursor features with native Paseo capabilities and skips truly Cursor-only ones cleanly:

| Cursor feature | Paseo handling |
| --- | --- |
| Cursor Automations (`api2.cursor.sh/automations`, `update_state`, `SendToUser`, Benny) | For recurring/scheduled work, Paseo supports native schedules (`paseo` schedules). For Cursor-specific webhook routines, note `Skipped in Paseo: <step>. Cursor-only automation.` and continue. |
| Bugbot | Bugbot review comments on GitHub PRs are normal GitHub review threads — triage them with `gh pr view` / `gh api`. Skip steps that start or configure Cursor Bugbot itself with a one-line note. |
| Cursor cloud agents | Use `isolation: "worktree"` in `pstack_spawn_worker` (Paseo creates real worktree workspaces). Skip Cursor cloud dashboard status steps with a one-line note. |
| `cursor-team-kit` (`deslop`, `control-ui`, `control-cli`) | If not installed in the workspace, perform an equivalent verification pass using Paseo browser tools / ego-browser / local CLI tests and note it briefly. |
| Built-in PR tool | Use `gh` CLI (`gh pr create`, `gh pr view`, `gh pr checks`, etc.). |
