import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInvocationPrompt, loadPstackCatalog } from "../server/corpus.ts";
import type { PstackCatalogItem, PstackItemKind } from "../shared/rpc.ts";
import {
  applyPromptTemplate,
  buildPromptComboboxOptions,
  isPotetoModeActive,
  parseSelectedPotetoPrompt,
  type PromptLocalizer,
  removePromptTemplate,
  serializeSelectedPotetoPrompt,
  shouldShowComposerPromptPicker,
} from "../client/poteto-prompt.ts";

function makeItem(
  kind: PstackItemKind,
  name: string,
  overrides: Partial<Omit<PstackCatalogItem, "kind" | "name">> = {},
): PstackCatalogItem {
  const title =
    overrides.title ??
    name
      .split("-")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  return {
    kind,
    id: `${kind}:${name}`,
    name,
    title,
    category: overrides.category ?? "Workflow",
    description: overrides.description ?? `${title} description`,
    relativePath: overrides.relativePath ?? `${kind}/${name}.md`,
    absolutePath: overrides.absolutePath ?? `/pstack/${kind}/${name}.md`,
  };
}

const CURATED_PLAYBOOK_ORDER = [
  "feature",
  "bug-fix",
  "investigation",
  "refactoring",
  "perf-issue",
  "prototype",
  "multi-phase-plan",
  "autonomous-run",
  "babysit",
  "shipping",
];

const CURATED_SKILL_ORDER = [
  "architect",
  "arena",
  "interrogate",
  "swarm",
  "tdd",
  "figure-it-out",
  "how",
  "why",
  "blast-radius",
  "sharpen",
  "teach",
  "ketchup",
];

function createCatalog(): PstackCatalogItem[] {
  const playbooks = [...CURATED_PLAYBOOK_ORDER].reverse().map((name) =>
    makeItem("playbook", name, {
      category: "Playbook",
      description:
        name === "feature" ? "New or changed behavior." : `${name} playbook description.`,
    }),
  );
  playbooks.push(
    makeItem("playbook", "eval", {
      category: "Playbook",
      description: "Test how a skill change affects behavior.",
    }),
  );

  const skills = [...CURATED_SKILL_ORDER].reverse().map((name) =>
    makeItem("skill", name, {
      category: name === "architect" ? "Design & Multi-Agent" : "Workflow",
      description: `${name} skill description.`,
    }),
  );
  skills.push(
    makeItem("skill", "unslop", {
      category: "Build & Clean",
      description: "Remove AI writing tells from prose.",
    }),
    makeItem("skill", "poteto-mode", {
      category: "Core & Routing",
      description: "Internal poteto mode router.",
    }),
    makeItem("skill", "setup-pstack", {
      category: "Core & Routing",
      description: "Internal pstack setup.",
    }),
  );

  const principles = [
    makeItem("principle", "boundary-discipline", {
      title: "Boundary Discipline",
      category: "Architecture",
      description: "Concentrate guards at system boundaries.",
    }),
    makeItem("principle", "type-system-discipline", {
      title: "Type System Discipline",
      category: "Architecture",
      description: "Make illegal states unrepresentable.",
    }),
    makeItem("principle", "laziness-protocol", {
      title: "Laziness Protocol",
      category: "Core",
      description: "Bias to deletion and the smallest change.",
    }),
    makeItem("principle", "experience-first", {
      title: "Experience First",
      category: "Core",
      description: "Choose user delight over implementation convenience.",
    }),
  ];

  const otherKinds = [
    makeItem("persona", "poteto-agent", {
      title: "Poteto Agent",
      category: "Subagent Persona",
      description: "Persona wrapper.",
    }),
    makeItem("guide", "quickstart", {
      title: "Quickstart Guide",
      category: "Guide",
      description: "Getting started guide.",
    }),
    makeItem("adapter", "paseo", {
      title: "Paseo Adapter",
      category: "Harness Adapter",
      description: "Harness adapter mapping.",
    }),
    makeItem("worker", "worker", {
      title: "Worker Contract",
      category: "Core Contract",
      description: "Worker contract rules.",
    }),
  ];

  return [...playbooks, ...skills, ...principles, ...otherKinds];
}

const EN_LOCALIZER: PromptLocalizer = {
  clearLabel: "Clear prompt",
  clearDescription: "Remove the applied pstack prompt template",
  kindLabel: (kind) => {
    if (kind === "playbook") return "Playbook";
    if (kind === "skill") return "Skill";
    return "Principle";
  },
  title: (item) => item.title,
  description: (item) => item.description,
};

const ZH_PLAYBOOK_TITLES: Readonly<Record<string, string>> = {
  feature: "新功能开发",
  "bug-fix": "缺陷修复",
};

const ZH_DESCRIPTIONS: Readonly<Record<string, string>> = {
  feature: "先明确数据结构与边界，再实现新增或变更行为。",
};

const ZH_LOCALIZER: PromptLocalizer = {
  clearLabel: "清除已选提示词",
  clearDescription: "移除已插入的 pstack 提示词模板",
  kindLabel: (kind) => {
    if (kind === "playbook") return "剧本";
    if (kind === "skill") return "技能";
    return "原则";
  },
  title: (item) => ZH_PLAYBOOK_TITLES[item.name] ?? item.title,
  description: (item) => ZH_DESCRIPTIONS[item.name] ?? item.description,
};

test("isPotetoModeActive respects explicit metadata and default fallback", () => {
  assert.equal(isPotetoModeActive({ "pstack.potetoMode": true }, false), true);
  assert.equal(isPotetoModeActive({ "pstack.potetoMode": true }, true), true);
  assert.equal(isPotetoModeActive({ "pstack.potetoMode": false }, true), false);
  assert.equal(isPotetoModeActive({ "pstack.potetoMode": false }, false), false);
  assert.equal(isPotetoModeActive({}, true), true);
  assert.equal(isPotetoModeActive({}, false), false);
  assert.equal(isPotetoModeActive(undefined, true), true);
  assert.equal(isPotetoModeActive(undefined, false), false);
});

test("shouldShowComposerPromptPicker shows only in new-workspace and draft when active", () => {
  assert.equal(shouldShowComposerPromptPicker("new-workspace", true), true);
  assert.equal(shouldShowComposerPromptPicker("draft", true), true);
  assert.equal(shouldShowComposerPromptPicker("agent", true), false);
  assert.equal(shouldShowComposerPromptPicker("new-workspace", false), false);
  assert.equal(shouldShowComposerPromptPicker("draft", false), false);
  assert.equal(shouldShowComposerPromptPicker("agent", false), false);
});

test("parseSelectedPotetoPrompt and serializeSelectedPotetoPrompt round-trip valid selections", () => {
  const prompt = {
    kind: "principle" as const,
    name: "boundary-discipline",
    title: "Boundary Discipline",
  };
  assert.deepEqual(parseSelectedPotetoPrompt(prompt), prompt);
  assert.deepEqual(serializeSelectedPotetoPrompt(prompt), {
    kind: "principle",
    name: "boundary-discipline",
    title: "Boundary Discipline",
  });
  assert.deepEqual(
    parseSelectedPotetoPrompt(serializeSelectedPotetoPrompt(prompt)),
    prompt,
  );
  assert.deepEqual(
    parseSelectedPotetoPrompt({ kind: "playbook", name: " feature ", title: " Feature " }),
    { kind: "playbook", name: "feature", title: "Feature" },
  );
});

test("parseSelectedPotetoPrompt rejects malformed or missing values", () => {
  const malformed: unknown[] = [
    null,
    undefined,
    "playbook:feature",
    42,
    [],
    {},
    { kind: "playbook", name: "feature" },
    { kind: "playbook", title: "Feature" },
    { kind: "persona", name: "poteto-agent", title: "Poteto Agent" },
    { kind: "guide", name: "quickstart", title: "Quickstart" },
    { kind: "adapter", name: "paseo", title: "Paseo Adapter" },
    { kind: "worker", name: "worker", title: "Worker Contract" },
    { kind: "playbook", name: "", title: "Feature" },
    { kind: "playbook", name: "feature", title: "   " },
    { kind: "playbook", name: 123, title: "Feature" },
    { kind: "playbook", name: "feature", title: false },
  ];
  for (const raw of malformed) {
    assert.equal(parseSelectedPotetoPrompt(raw), null);
  }
});

test("applyPromptTemplate inserts a template into an empty composer", () => {
  const template = "Run the Feature playbook.";
  assert.equal(applyPromptTemplate("", null, template), `${template}\n\nTask:\n`);
});

test("applyPromptTemplate preserves a pre-typed user task", () => {
  const template = "Run the Feature playbook.";
  assert.equal(
    applyPromptTemplate("fix the login bug", null, template),
    `${template}\n\nTask:\nfix the login bug`,
  );
});

test("applyPromptTemplate switches templates while preserving user task edits", () => {
  const feature = "Run the Feature playbook.";
  const bugFix = "Run the Bug fix playbook.";
  const applied = applyPromptTemplate("fix the login bug", null, feature);
  const editedTask = `${applied}\nadd regression tests`;

  assert.equal(
    applyPromptTemplate(editedTask, feature, bugFix),
    `${bugFix}\n\nTask:\nfix the login bug\nadd regression tests`,
  );
});

test("applyPromptTemplate is idempotent when re-selecting the same template", () => {
  const feature = "Run the Feature playbook.";
  const withTask = applyPromptTemplate("fix the login bug", null, feature);
  const emptyTask = applyPromptTemplate("", null, feature);

  assert.equal(applyPromptTemplate(withTask, feature, feature), withTask);
  assert.equal(applyPromptTemplate(emptyTask, feature, feature), emptyTask);
});

test("applyPromptTemplate never destroys a manually altered template", () => {
  const feature = "Run the Feature playbook.";
  const bugFix = "Run the Bug fix playbook.";
  const alteredDirective = `${feature}\nExtra user edit.\n\nTask:\nmy task`;
  const alteredWrapper = `${feature}\nmy task`;

  const switchedDirective = applyPromptTemplate(alteredDirective, feature, bugFix);
  assert.equal(switchedDirective, `${bugFix}\n\nTask:\n${alteredDirective}`);
  assert.ok(switchedDirective.includes("Extra user edit."));
  assert.ok(switchedDirective.includes("my task"));

  const switchedWrapper = applyPromptTemplate(alteredWrapper, feature, bugFix);
  assert.equal(switchedWrapper, `${bugFix}\n\nTask:\n${alteredWrapper}`);
});

test("removePromptTemplate restores only the user's task text", () => {
  const feature = "Run the Feature playbook.";
  const applied = applyPromptTemplate("fix the login bug", null, feature);
  assert.equal(removePromptTemplate(applied, feature), "fix the login bug");

  const edited = `${applied}\nadd regression tests`;
  assert.equal(removePromptTemplate(edited, feature), "fix the login bug\nadd regression tests");
});

test("removePromptTemplate restores an empty task and clears an empty applied template", () => {
  const feature = "Run the Feature playbook.";
  const emptyTask = applyPromptTemplate("", null, feature);
  assert.equal(emptyTask, `${feature}\n\nTask:\n`);
  assert.equal(removePromptTemplate(emptyTask, feature), "");
});

test("removePromptTemplate leaves edited or mismatched prompts untouched", () => {
  const feature = "Run the Feature playbook.";
  const alteredDirective = `${feature} extra\n\nTask:\nmy task`;
  const alteredWrapper = `${feature}\nmy task`;
  const plainTask = "my task";

  assert.equal(removePromptTemplate(alteredDirective, feature), alteredDirective);
  assert.equal(removePromptTemplate(alteredWrapper, feature), alteredWrapper);
  assert.equal(removePromptTemplate(plainTask, feature), plainTask);
  assert.equal(removePromptTemplate(`${feature}\n\nTask:\nmy task`, null), `${feature}\n\nTask:\nmy task`);
});

test("buildPromptComboboxOptions orders curated playbooks, curated skills, then remaining prompts for an empty query", () => {
  const catalog = createCatalog();
  const options = buildPromptComboboxOptions(catalog, "", null, EN_LOCALIZER);
  const expectedIds = [
    ...CURATED_PLAYBOOK_ORDER.map((name) => `playbook:${name}`),
    ...CURATED_SKILL_ORDER.map((name) => `skill:${name}`),
    "playbook:eval",
    "skill:unslop",
  ];

  assert.deepEqual(
    options.map((option) => option.id),
    expectedIds,
  );
  assert.ok(options.every((option) => option.action.type === "select"));
  assert.ok(
    !options.some(
      (option) =>
        option.id === "skill:poteto-mode" ||
        option.id === "skill:setup-pstack" ||
        !option.id.match(/^(playbook|skill):/),
    ),
  );

  const featureOption = options.find((option) => option.id === "playbook:feature");
  assert.deepEqual(featureOption, {
    id: "playbook:feature",
    label: "Feature",
    description: "Playbook · feature — New or changed behavior.",
    action: { type: "select", kind: "playbook", name: "feature", title: "Feature" },
  });
});

test("buildPromptComboboxOptions omits missing curated slugs and keeps present ones ordered", () => {
  const catalog = [
    makeItem("skill", "tdd"),
    makeItem("playbook", "bug-fix"),
    makeItem("playbook", "eval"),
    makeItem("skill", "unslop"),
  ];
  const options = buildPromptComboboxOptions(catalog, "", null, EN_LOCALIZER);
  assert.deepEqual(
    options.map((option) => option.id),
    ["playbook:bug-fix", "skill:tdd", "playbook:eval", "skill:unslop"],
  );
});

test("buildPromptComboboxOptions shows the clear option first for an empty query only when selected", () => {
  const catalog = createCatalog();
  const selected = { kind: "playbook" as const, name: "feature", title: "Feature" };

  const withoutSelection = buildPromptComboboxOptions(catalog, "", null, EN_LOCALIZER);
  assert.ok(!withoutSelection.some((option) => option.id === "__clear__"));

  const withSelection = buildPromptComboboxOptions(catalog, "", selected, EN_LOCALIZER);
  assert.deepEqual(withSelection[0], {
    id: "__clear__",
    label: "Clear prompt",
    description: "Remove the applied pstack prompt template",
    action: { type: "clear" },
  });
  assert.equal(withSelection[1]?.id, "playbook:feature");
  assert.equal(withSelection.length, withoutSelection.length + 1);

  const localized = buildPromptComboboxOptions(catalog, "  ", selected, ZH_LOCALIZER);
  assert.deepEqual(localized[0], {
    id: "__clear__",
    label: "清除已选提示词",
    description: "移除已插入的 pstack 提示词模板",
    action: { type: "clear" },
  });
});

test("buildPromptComboboxOptions localizes option labels and descriptions", () => {
  const catalog = createCatalog();
  const options = buildPromptComboboxOptions(catalog, "", null, ZH_LOCALIZER);
  const featureOption = options.find((option) => option.id === "playbook:feature");
  assert.deepEqual(featureOption, {
    id: "playbook:feature",
    label: "新功能开发",
    description: "剧本 · feature — 先明确数据结构与边界，再实现新增或变更行为。",
    action: { type: "select", kind: "playbook", name: "feature", title: "Feature" },
  });

  const skillOption = options.find((option) => option.id === "skill:architect");
  assert.equal(skillOption?.description, "技能 · architect — architect skill description.");
});

test("buildPromptComboboxOptions searches principles only when a query is present", () => {
  const catalog = createCatalog();

  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "boundary", null, EN_LOCALIZER).map((option) => option.id),
    ["principle:boundary-discipline"],
  );
  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "  LAZINESS PROTOCOL  ", null, EN_LOCALIZER).map(
      (option) => option.id,
    ),
    ["principle:laziness-protocol"],
  );
  const architecture = buildPromptComboboxOptions(catalog, "architecture", null, EN_LOCALIZER);
  assert.deepEqual(
    architecture.map((option) => option.id).sort(),
    ["principle:boundary-discipline", "principle:type-system-discipline"],
  );
  const principles = buildPromptComboboxOptions(catalog, "Principle", null, EN_LOCALIZER);
  assert.deepEqual(
    principles.map((option) => option.id).sort(),
    [
      "principle:boundary-discipline",
      "principle:experience-first",
      "principle:laziness-protocol",
      "principle:type-system-discipline",
    ],
  );
});

test("buildPromptComboboxOptions matches name, title, category, description, kind, and localized fields", () => {
  const catalog = createCatalog();

  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "NEW OR CHANGED", null, EN_LOCALIZER).map(
      (option) => option.id,
    ),
    ["playbook:feature"],
  );
  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "design & multi-agent", null, EN_LOCALIZER).map(
      (option) => option.id,
    ),
    ["skill:architect"],
  );
  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "unslop", null, EN_LOCALIZER).map((option) => option.id),
    ["skill:unslop"],
  );

  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "新功能", null, ZH_LOCALIZER).map((option) => option.id),
    ["playbook:feature"],
  );
  assert.deepEqual(
    buildPromptComboboxOptions(catalog, "数据结构", null, ZH_LOCALIZER).map((option) => option.id),
    ["playbook:feature"],
  );
});

test("buildPromptComboboxOptions matches localized kind labels", () => {
  const catalog = createCatalog();

  const skills = buildPromptComboboxOptions(catalog, "技能", null, ZH_LOCALIZER).map(
    (option) => option.id,
  );
  const expectedSkills = [
    ...[...CURATED_SKILL_ORDER].reverse().map((name) => `skill:${name}`),
    "skill:unslop",
  ];
  assert.deepEqual([...skills].sort(), [...expectedSkills].sort());

  const principles = buildPromptComboboxOptions(catalog, "原则", null, ZH_LOCALIZER).map(
    (option) => option.id,
  );
  assert.deepEqual(
    [...principles].sort(),
    [
      "principle:boundary-discipline",
      "principle:experience-first",
      "principle:laziness-protocol",
      "principle:type-system-discipline",
    ],
  );

  const playbooks = buildPromptComboboxOptions(catalog, "剧本", null, ZH_LOCALIZER).map(
    (option) => option.id,
  );
  assert.deepEqual(
    [...playbooks].sort(),
    [...CURATED_PLAYBOOK_ORDER, "eval"].map((name) => `playbook:${name}`).sort(),
  );
});

test("buildPromptComboboxOptions excludes skipped skills and non-prompt kinds from searches", () => {
  const catalog = createCatalog();
  for (const query of ["poteto", "setup-pstack", "persona", "guide", "adapter", "worker"]) {
    const options = buildPromptComboboxOptions(catalog, query, null, EN_LOCALIZER);
    assert.deepEqual(
      options,
      [],
      `expected no matches for query "${query}"`,
    );
  }

  const allWithQuery = buildPromptComboboxOptions(catalog, "e", null, EN_LOCALIZER);
  assert.ok(!allWithQuery.some((option) => option.id === "skill:poteto-mode"));
  assert.ok(!allWithQuery.some((option) => option.id === "skill:setup-pstack"));
  assert.ok(allWithQuery.every((option) => option.action.type === "select"));
  assert.ok(
    allWithQuery.every(
      (option) =>
        option.action.type === "select" &&
        (option.action.kind === "playbook" ||
          option.action.kind === "skill" ||
          option.action.kind === "principle"),
    ),
  );
});

test("buildPromptComboboxOptions includes clear only when selected and query matches clear terms", () => {
  const catalog = createCatalog();
  const selected = { kind: "skill" as const, name: "architect", title: "Architect" };

  for (const query of ["cle", "clear", "CLEAR", "res", "reset", "清", "清除", "取", "取消"]) {
    const options = buildPromptComboboxOptions(catalog, query, selected, EN_LOCALIZER);
    assert.equal(options[0]?.id, "__clear__", `expected clear option for query "${query}"`);
    assert.deepEqual(options[0]?.action, { type: "clear" });
  }

  for (const query of ["a", "e", "r", "t", "ar", "re", "feature"]) {
    const options = buildPromptComboboxOptions(catalog, query, selected, EN_LOCALIZER);
    assert.ok(
      !options.some((option) => option.id === "__clear__"),
      `did not expect clear option for unrelated query "${query}"`,
    );
  }

  const withoutSelection = buildPromptComboboxOptions(catalog, "clear", null, EN_LOCALIZER);
  assert.deepEqual(withoutSelection, []);
});

test("real bundled pstack corpus round-trips through combobox options and prompt switching", () => {
  const catalog = loadPstackCatalog(true);
  const emptyOptions = buildPromptComboboxOptions(catalog.items, "", null, EN_LOCALIZER);

  assert.equal(emptyOptions[0]?.id, "playbook:feature");
  assert.equal(emptyOptions[1]?.id, "playbook:bug-fix");
  assert.ok(emptyOptions.some((option) => option.id === "skill:arena"));
  assert.ok(!emptyOptions.some((option) => option.id === "skill:poteto-mode"));
  assert.ok(!emptyOptions.some((option) => option.id === "skill:setup-pstack"));
  assert.ok(!emptyOptions.some((option) => option.id.startsWith("principle:")));

  const principleMatches = buildPromptComboboxOptions(
    catalog.items,
    "model-the-domain",
    null,
    EN_LOCALIZER,
  );
  assert.deepEqual(
    principleMatches.map((option) => option.id),
    ["principle:model-the-domain"],
  );

  const featureBuilt = buildInvocationPrompt("playbook", "feature", "");
  const arenaBuilt = buildInvocationPrompt("skill", "arena", "");

  const withFeature = applyPromptTemplate("add search filter", null, featureBuilt.prompt);
  assert.ok(withFeature.includes("Feature"));
  assert.ok(withFeature.endsWith("\n\nTask:\nadd search filter"));

  const switchedToArena = applyPromptTemplate(withFeature, featureBuilt.prompt, arenaBuilt.prompt);
  assert.ok(!switchedToArena.includes(featureBuilt.prompt));
  assert.ok(switchedToArena.startsWith(arenaBuilt.prompt));
  assert.ok(switchedToArena.endsWith("\n\nTask:\nadd search filter"));

  const cleared = removePromptTemplate(switchedToArena, arenaBuilt.prompt);
  assert.equal(cleared, "add search filter");
});
