import type { PluginClientContext, PluginText } from "@getpaseo/plugin/client";
import { buildPromptRpc, catalogRpc, type PstackItemKind } from "../shared/rpc";
import { POTETO_MODE_METADATA_KEY } from "../shared/settings";
import { messages } from "./i18n";
import { POTATO_ICON } from "../shared/icons";

export const LIBRARY_SCREEN_ID = "library";
export const SETTINGS_SCREEN_ID = "pstack";

interface DirectSlashSkill {
  name: string;
  skill: string;
  description: PluginText;
  argumentHint: PluginText;
  activatePotetoMode?: boolean;
}

const DIRECT_SLASH_SKILLS: readonly DirectSlashSkill[] = [
  {
    name: "poteto-mode",
    skill: "poteto-mode",
    description: messages.message("commands.slash.potetoModeDesc"),
    argumentHint: messages.message("commands.slash.hintTask"),
    activatePotetoMode: true,
  },
  {
    name: "poteto-help",
    skill: "poteto-help",
    description: messages.message("commands.slash.potetoHelpDesc"),
    argumentHint: messages.message("commands.slash.hintQuestion"),
  },
  {
    name: "arena",
    skill: "arena",
    description: messages.message("commands.slash.arenaDesc"),
    argumentHint: messages.message("commands.slash.hintTask"),
  },
  {
    name: "interrogate",
    skill: "interrogate",
    description: messages.message("commands.slash.interrogateDesc"),
    argumentHint: messages.message("commands.slash.hintScope"),
  },
  {
    name: "swarm",
    skill: "swarm",
    description: messages.message("commands.slash.swarmDesc"),
    argumentHint: messages.message("commands.slash.hintTask"),
  },
  {
    name: "architect",
    skill: "architect",
    description: messages.message("commands.slash.architectDesc"),
    argumentHint: messages.message("commands.slash.hintTopic"),
  },
  {
    name: "how",
    skill: "how",
    description: messages.message("commands.slash.howDesc"),
    argumentHint: messages.message("commands.slash.hintQuestion"),
  },
  {
    name: "why",
    skill: "why",
    description: messages.message("commands.slash.whyDesc"),
    argumentHint: messages.message("commands.slash.hintQuestion"),
  },
  {
    name: "sharpen",
    skill: "sharpen",
    description: messages.message("commands.slash.sharpenDesc"),
    argumentHint: messages.message("commands.slash.hintPrompt"),
  },
  {
    name: "reframe",
    skill: "reframe",
    description: messages.message("commands.slash.reframeDesc"),
    argumentHint: messages.message("commands.slash.hintDescription"),
  },
  {
    name: "in-your-own-words",
    skill: "in-your-own-words",
    description: messages.message("commands.slash.inYourOwnWordsDesc"),
    argumentHint: messages.message("commands.slash.hintGoal"),
  },
  {
    name: "blast-radius",
    skill: "blast-radius",
    description: messages.message("commands.slash.blastRadiusDesc"),
    argumentHint: messages.message("commands.slash.hintChange"),
  },
  {
    name: "no-comments",
    skill: "no-comments",
    description: messages.message("commands.slash.noCommentsDesc"),
    argumentHint: messages.message("commands.slash.hintScope"),
  },
  {
    name: "unslop",
    skill: "unslop",
    description: messages.message("commands.slash.unslopDesc"),
    argumentHint: messages.message("commands.slash.hintTarget"),
  },
  {
    name: "bro",
    skill: "bro",
    description: messages.message("commands.slash.broDesc"),
    argumentHint: messages.message("commands.slash.hintEmpty"),
  },
  {
    name: "tdd",
    skill: "tdd",
    description: messages.message("commands.slash.tddDesc"),
    argumentHint: messages.message("commands.slash.hintTask"),
  },
  {
    name: "ketchup",
    skill: "ketchup",
    description: messages.message("commands.slash.ketchupDesc"),
    argumentHint: messages.message("commands.slash.hintEmpty"),
  },
  {
    name: "teach",
    skill: "teach",
    description: messages.message("commands.slash.teachDesc"),
    argumentHint: messages.message("commands.slash.hintTopic"),
  },
  {
    name: "figure-it-out",
    skill: "figure-it-out",
    description: messages.message("commands.slash.figureItOutDesc"),
    argumentHint: messages.message("commands.slash.hintTask"),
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
      description: messages.message("commands.slash.pstackDesc"),
      argumentHint: messages.message("commands.slash.pstackHint"),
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
      description: messages.message("commands.slash.setupDesc"),
      argumentHint: messages.message("commands.slash.hintEmpty"),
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
      title: messages.message("commands.openLibrary"),
      icon: POTATO_ICON,
      keywords: [
        "pstack",
        "poteto",
        "playbook",
        "skill",
        "principle",
        "arena",
        "interrogate",
        "剧本",
        "技能库",
        "工程原则",
      ],
      context: "global",
      onSelect({ openScreen }) {
        openScreen({ screenId: LIBRARY_SCREEN_ID });
      },
    }),
  );

  removers.push(
    client.addCommandCenterItem({
      id: "open-pstack-settings",
      title: messages.message("commands.openSettings"),
      icon: "SlidersHorizontal",
      keywords: [
        "pstack",
        "setup-pstack",
        "poteto",
        "models",
        "budget",
        "配置",
        "模型",
        "推理预算",
      ],
      context: "global",
      onSelect({ openSettings }) {
        openSettings(SETTINGS_SCREEN_ID);
      },
    }),
  );

  removers.push(
    client.addCommandCenterItem({
      id: "toggle-poteto-mode",
      title: messages.message("commands.togglePotetoMode"),
      icon: POTATO_ICON,
      keywords: ["pstack", "poteto-mode", "rigor", "模式", "开关"],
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
