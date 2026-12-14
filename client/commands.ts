import type { PluginClientContext } from "@getpaseo/plugin/client";
import { buildPromptRpc, catalogRpc, type PstackItemKind } from "../shared/rpc";
import { POTETO_MODE_METADATA_KEY } from "../shared/settings";

export const LIBRARY_SCREEN_ID = "library";
export const SETTINGS_SCREEN_ID = "pstack";

interface DirectSlashSkill {
  name: string;
  skill: string;
  description: string;
  argumentHint: string;
  activatePotetoMode?: boolean;
}

const DIRECT_SLASH_SKILLS: readonly DirectSlashSkill[] = [
  {
    name: "poteto-mode",
    skill: "poteto-mode",
    description: "Run task with pstack poteto-mode rigor & playbook routing",
    argumentHint: "[task]",
    activatePotetoMode: true,
  },
  {
    name: "poteto-help",
    skill: "poteto-help",
    description: "Find which pstack skill, playbook, or principle fits your task",
    argumentHint: "[question]",
  },
  {
    name: "arena",
    skill: "arena",
    description: "Spawn N parallel candidates across models, pick a base, and graft",
    argumentHint: "[task]",
  },
  {
    name: "interrogate",
    skill: "interrogate",
    description: "Multi-model adversarial review keeping only run-proven findings",
    argumentHint: "[scope]",
  },
  {
    name: "swarm",
    skill: "swarm",
    description: "Fan out parallel workers across independent slices or races",
    argumentHint: "[task]",
  },
  {
    name: "architect",
    skill: "architect",
    description: "Settle caller usage, types, and module boundaries before coding",
    argumentHint: "[topic]",
  },
  {
    name: "how",
    skill: "how",
    description: "Walk through how a subsystem works in code",
    argumentHint: "[question]",
  },
  {
    name: "why",
    skill: "why",
    description: "Trace why something was built this way from commits & PR history",
    argumentHint: "[question]",
  },
  {
    name: "sharpen",
    skill: "sharpen",
    description: "Deepen a prompt before running it (rewrites without executing)",
    argumentHint: "[prompt]",
  },
  {
    name: "reframe",
    skill: "reframe",
    description: "Name an unclear problem with expert terminology & analogies",
    argumentHint: "[description]",
  },
  {
    name: "in-your-own-words",
    skill: "in-your-own-words",
    description: "Play back the goal and smallest change before starting work",
    argumentHint: "[goal]",
  },
  {
    name: "blast-radius",
    skill: "blast-radius",
    description: "Prove what else a small-looking change could break",
    argumentHint: "[change]",
  },
  {
    name: "no-comments",
    skill: "no-comments",
    description: "Spawn Comment Sicko and strip unnecessary comments before review",
    argumentHint: "[scope]",
  },
  {
    name: "unslop",
    skill: "unslop",
    description: "Remove AI writing tells from prose or replies",
    argumentHint: "[target]",
  },
  {
    name: "bro",
    skill: "bro",
    description: "Restate the last message in plain human language with no jargon",
    argumentHint: "",
  },
  {
    name: "tdd",
    skill: "tdd",
    description: "Write the failing test first, then implement the minimal fix",
    argumentHint: "[task]",
  },
  {
    name: "ketchup",
    skill: "ketchup",
    description: "Catch up on what changed since your last message and open calls",
    argumentHint: "",
  },
  {
    name: "teach",
    skill: "teach",
    description: "Explain a change or subsystem diagram by diagram (how + why)",
    argumentHint: "[topic]",
  },
  {
    name: "figure-it-out",
    skill: "figure-it-out",
    description: "Design a rigorous, auditable playbook when no bundled one fits",
    argumentHint: "[task]",
  },
];

async function sendPromptToAgent(
  client: PluginClientContext,
  agentId: string,
  prompt: string,
): Promise<void> {
  const ref = client.paseo.agents.ref(agentId);
  try {
    await ref.send(prompt, { activeTurnBehavior: "queue" });
  } catch {
    await ref.send(prompt);
  }
}

export function registerPstackCommands(client: PluginClientContext): () => void {
  const removers: (() => void)[] = [];

  // 1. Universal /pstack command
  removers.push(
    client.addSlashCommand({
      name: "pstack",
      description: "Run any pstack skill/playbook or open the Pstack Library",
      argumentHint: "[skill | playbook:<name>] [task]",
      context: "agent",
      async onSubmit({ args, agent, rpc, openScreen }) {
        const trimmed = args.trim();
        if (!trimmed) {
          openScreen({ screenId: LIBRARY_SCREEN_ID });
          return;
        }

        const spaceIdx = trimmed.indexOf(" ");
        const firstToken = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
        const rest = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();

        let kind: PstackItemKind = "skill";
        let name = firstToken;

        if (firstToken.startsWith("playbook:")) {
          kind = "playbook";
          name = firstToken.slice("playbook:".length);
        } else if (firstToken.startsWith("principle:")) {
          kind = "principle";
          name = firstToken.slice("principle:".length);
        } else if (firstToken.startsWith("persona:")) {
          kind = "persona";
          name = firstToken.slice("persona:".length);
        } else if (firstToken.startsWith("principle-")) {
          kind = "principle";
          name = firstToken.slice("principle-".length);
        } else {
          // Check if firstToken matches a playbook if not a skill
          const cat = await rpc(catalogRpc, { query: firstToken });
          const exactSkill = cat.items.find((i) => i.kind === "skill" && i.name === firstToken);
          const exactPlaybook = cat.items.find(
            (i) => i.kind === "playbook" && i.name === firstToken,
          );
          const exactPrinciple = cat.items.find(
            (i) => i.kind === "principle" && i.name === firstToken,
          );
          if (exactSkill) {
            kind = "skill";
            name = exactSkill.name;
          } else if (exactPlaybook) {
            kind = "playbook";
            name = exactPlaybook.name;
          } else if (exactPrinciple) {
            kind = "principle";
            name = exactPrinciple.name;
          } else {
            // Treat entire args as a poteto-mode task
            kind = "skill";
            name = "poteto-mode";
            const built = await rpc(buildPromptRpc, { kind, name, userArgs: trimmed });
            await sendPromptToAgent(client, agent.id, built.prompt);
            return;
          }
        }

        const built = await rpc(buildPromptRpc, { kind, name, userArgs: rest });
        await sendPromptToAgent(client, agent.id, built.prompt);
      },
    }),
  );

  // 2. /setup-pstack opens the Paseo Settings screen directly
  removers.push(
    client.addSlashCommand({
      name: "setup-pstack",
      description: "Configure pstack reasoning budget and Paseo provider/model roles",
      argumentHint: "",
      context: "agent",
      onSubmit({ openSettings }) {
        openSettings(SETTINGS_SCREEN_ID);
      },
    }),
  );

  // 3. Direct skill slash commands
  for (const entry of DIRECT_SLASH_SKILLS) {
    removers.push(
      client.addSlashCommand({
        name: entry.name,
        description: entry.description,
        argumentHint: entry.argumentHint,
        context: "agent",
        async onSubmit({ args, agent, rpc, composers }) {
          if (entry.activatePotetoMode) {
            for (const composer of composers({ agentId: agent.id })) {
              await composer.setMetadata({ [POTETO_MODE_METADATA_KEY]: true });
            }
            if (!args.trim()) {
              // Toggle Poteto Mode on without sending an empty turn
              return;
            }
          }

          const built = await rpc(buildPromptRpc, {
            kind: "skill",
            name: entry.skill,
            userArgs: args,
          });
          await sendPromptToAgent(client, agent.id, built.prompt);
        },
      }),
    );
  }

  // 4. Command Center items
  removers.push(
    client.addCommandCenterItem({
      id: "open-pstack-library",
      title: "Open Pstack Library",
      icon: "Crown",
      keywords: ["pstack", "poteto", "playbook", "skill", "principle", "arena", "interrogate"],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: LIBRARY_SCREEN_ID });
      },
    }),
  );

  removers.push(
    client.addCommandCenterItem({
      id: "open-pstack-settings",
      title: "Configure Pstack Models & Budget",
      icon: "SlidersHorizontal",
      keywords: ["pstack", "setup-pstack", "poteto", "models", "budget"],
      context: "global",
      onSelect({ openSettings }) {
        openSettings(SETTINGS_SCREEN_ID);
      },
    }),
  );

  removers.push(
    client.addCommandCenterItem({
      id: "toggle-poteto-mode",
      title: "Toggle Poteto Mode on Current Agent",
      icon: "Crown",
      keywords: ["pstack", "poteto-mode", "rigor"],
      context: "agent",
      async onSelect({ agent, composers }) {
        const current = agent.metadata[POTETO_MODE_METADATA_KEY] === true;
        for (const composer of composers({ agentId: agent.id })) {
          await composer.setMetadata({ [POTETO_MODE_METADATA_KEY]: current ? null : true });
        }
      },
    }),
  );

  return () => {
    for (const remove of removers.reverse()) {
      remove();
    }
  };
}
