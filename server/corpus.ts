import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PstackCatalogItem, PstackItemKind } from "../shared/rpc";

const SKILL_CATEGORIES: Record<string, string> = {
  "poteto-mode": "Core & Routing",
  "poteto-help": "Core & Routing",
  "setup-pstack": "Core & Routing",
  "automate-me": "Core & Routing",
  "figure-it-out": "Core & Routing",
  "in-your-own-words": "Clarify & Frame",
  sharpen: "Clarify & Frame",
  reframe: "Clarify & Frame",
  how: "Understand & Catch Up",
  why: "Understand & Catch Up",
  recall: "Understand & Catch Up",
  teach: "Understand & Catch Up",
  ketchup: "Understand & Catch Up",
  "ketchup-video": "Understand & Catch Up",
  architect: "Design & Multi-Agent",
  arena: "Design & Multi-Agent",
  swarm: "Design & Multi-Agent",
  interrogate: "Design & Multi-Agent",
  "blast-radius": "Design & Multi-Agent",
  tdd: "Build & Clean",
  "no-comments": "Build & Clean",
  unslop: "Build & Clean",
  bro: "Build & Clean",
  "technical-writing": "Build & Clean",
  "typescript-best-practices": "Build & Clean",
  "no-prose": "Build & Clean",
  "benchmark-checklist": "Verify & Audit",
  "show-me-your-work": "Verify & Audit",
  "create-verification-skill": "Verify & Audit",
  "maintain-verification-skill": "Verify & Audit",
  "create-formal-verification-skill": "Verify & Audit",
  "maintain-formal-verification-skill": "Verify & Audit",
  statechart: "Verify & Audit",
  reflect: "Improve & Meta",
  correct: "Improve & Meta",
  "make-bot-ui": "Improve & Meta",
};

const PRINCIPLE_CATEGORIES: Record<string, string> = {
  "laziness-protocol": "Core",
  "foundational-thinking": "Core",
  "redesign-from-first-principles": "Core",
  "attack-the-premise": "Core",
  "subtract-before-you-add": "Core",
  "minimize-reader-load": "Core",
  "outcome-oriented-execution": "Core",
  "experience-first": "Core",
  "exhaust-the-design-space": "Core",
  "build-the-lever": "Core",
  "model-the-domain": "Architecture",
  "boundary-discipline": "Architecture",
  "type-system-discipline": "Architecture",
  "make-operations-idempotent": "Architecture",
  "migrate-callers-then-delete-legacy-apis": "Architecture",
  "separate-before-serializing-shared-state": "Architecture",
  "prove-it-works": "Verification",
  "fix-root-causes": "Verification",
  "sequence-verifiable-units": "Verification",
  "test-behavior-not-implementation": "Verification",
  "explain-the-number": "Verification",
  "guard-the-context-window": "Delegation",
  "never-block-on-the-human": "Delegation",
  "encode-lessons-in-structure": "Meta",
};

const PLAYBOOK_DESCRIPTIONS: Record<string, string> = {
  investigation: "Read-only question: how does X work, why was Y built this way, are we sure.",
  "bug-fix": "Reproduce a defect, root-cause it, and fix with runtime evidence.",
  "perf-issue": "Trace a measured slowness and improve it against a baseline.",
  hillclimb: "Sustained, scientific improvement of one metric against a target with before/after measurements.",
  "runtime-forensics": "Diagnose a live symptom (leak, idle-CPU spin, glitch) from instrumentation.",
  "trace-forensics": "Diagnose a captured profiling artifact (cpuprofile, trace, spindump, heap snapshot).",
  feature: "New or changed behavior, built from a named data shape.",
  refactoring: "Behavior-preserving change to structure or shape.",
  prototype: "Throwaway sketch to make a design or behavioral decision cheaply.",
  "visual-parity": "Pixel-exact UI equivalence between two implementations.",
  "authoring-a-skill": "Writing or editing a SKILL.md.",
  eval: "Test how a skill or prompt change affects agent behavior, blinded.",
  babysit: "Drive a PR or stack to merge-ready: conflicts, review threads, CI.",
  shipping: "Independently verify a green stack and land bottom-up.",
  "autonomous-run": "Drive a long task to completion without stopping.",
  "autopilot-full": "Run independent PRs to merged with one owner per PR and swarm verification.",
  "autopilot-stack": "Build and verify PRs for operator review and landing, stacking only on dependencies.",
  "session-pickup": "Resume or take over a prior agent's in-flight work.",
  "pause-safely": "Suspend in-flight work cleanly so it can be resumed later.",
  "multi-phase-plan": "Work that spans phases or stacked PRs.",
  "worktree-cleanup": "Reclaim disk by pruning merged or abandoned worktrees, safety-gated.",
  "opening-a-pr": "Open a ready PR from small ordered commits with a conventional commits title and briefing body.",
};

interface ParsedMarkdownMeta {
  name?: string;
  description?: string;
  title?: string;
  firstParagraph?: string;
}

function parseMarkdownMeta(content: string): ParsedMarkdownMeta {
  let body = content;
  const meta: ParsedMarkdownMeta = {};

  if (content.startsWith("---\n") || content.startsWith("---\r\n")) {
    const end = content.indexOf("\n---", 3);
    if (end !== -1) {
      const fm = content.slice(4, end);
      body = content.slice(end + 4).trimStart();
      for (const line of fm.split(/\r?\n/)) {
        const match = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line.trim());
        if (!match) continue;
        const key = match[1];
        let val = match[2].trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key === "name") meta.name = val;
        if (key === "description") meta.description = val;
      }
    }
  }

  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (!meta.title && trimmed.startsWith("# ")) {
      meta.title = trimmed.slice(2).trim();
      continue;
    }
    if (trimmed.startsWith("#") || trimmed.startsWith("```") || trimmed.startsWith("|")) {
      continue;
    }
    if (!meta.firstParagraph) {
      meta.firstParagraph = trimmed.replace(/\*\*/g, "").replace(/`/g, "").slice(0, 220);
      break;
    }
  }

  return meta;
}

function titleCase(slug: string): string {
  return slug
    .split("-")
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function isValidPstackRoot(candidate: string): boolean {
  return existsSync(path.join(candidate, "skills", "poteto-mode", "SKILL.md"));
}

let cachedRoot: string | null = null;

export function resolvePstackRoot(): string {
  if (cachedRoot && isValidPstackRoot(cachedRoot)) {
    return cachedRoot;
  }

  const candidates: string[] = [];

  if (process.env.PSTACK_ROOT) {
    candidates.push(process.env.PSTACK_ROOT);
  }

  candidates.push(path.resolve(process.cwd(), "assets", "pstack"));

  try {
    const thisFile = fileURLToPath(import.meta.url);
    let dir = path.dirname(thisFile);
    for (let i = 0; i < 6; i++) {
      candidates.push(path.join(dir, "assets", "pstack"));
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    // import.meta.url may not be a file URL in some bundlers
  }

  // Fallback: inspect Paseo config.json for the paseo-pstack installation path
  try {
    const paseoHome = process.env.PASEO_HOME || path.join(homedir(), ".paseo");
    const configPath = path.join(paseoHome, "config.json");
    if (existsSync(configPath)) {
      const cfg = JSON.parse(readFileSync(configPath, "utf8")) as {
        plugins?: Record<string, { path?: string }>;
      };
      const pluginPath = cfg.plugins?.["paseo-pstack"]?.path;
      if (pluginPath) {
        candidates.push(path.join(pluginPath, "assets", "pstack"));
      }
      if (cfg.plugins) {
        for (const entry of Object.values(cfg.plugins)) {
          if (entry?.path) {
            candidates.push(path.join(entry.path, "assets", "pstack"));
          }
        }
      }
    }
  } catch {
    // ignore config read issues
  }

  for (const candidate of candidates) {
    if (isValidPstackRoot(candidate)) {
      cachedRoot = candidate;
      return candidate;
    }
  }

  throw new Error(
    `Could not locate bundled pstack corpus (assets/pstack). Checked: ${candidates.slice(0, 5).join(", ")}`,
  );
}

export interface PstackCatalogData {
  rootPath: string;
  version: string;
  counts: {
    playbook: number;
    skill: number;
    principle: number;
    persona: number;
    guide: number;
  };
  items: PstackCatalogItem[];
}

let cachedCatalog: PstackCatalogData | null = null;

export function loadPstackCatalog(forceReload = false): PstackCatalogData {
  if (cachedCatalog && !forceReload) {
    return cachedCatalog;
  }

  const rootPath = resolvePstackRoot();
  let version = "unknown";
  try {
    const manifest = JSON.parse(readFileSync(path.join(rootPath, "plugin.json"), "utf8")) as {
      version?: string;
    };
    if (manifest.version) version = manifest.version;
  } catch {
    // ignore
  }

  const items: PstackCatalogItem[] = [];

  // 1. Playbooks
  const playbooksDir = path.join(rootPath, "skills", "poteto-mode", "playbooks");
  if (existsSync(playbooksDir)) {
    for (const file of readdirSync(playbooksDir).sort()) {
      if (!file.endsWith(".md")) continue;
      const slug = file.replace(/\.md$/, "");
      const absolutePath = path.join(playbooksDir, file);
      const content = readFileSync(absolutePath, "utf8");
      const meta = parseMarkdownMeta(content);
      items.push({
        kind: "playbook",
        id: `playbook:${slug}`,
        name: slug,
        title: meta.title || titleCase(slug),
        category: "Playbook",
        description: PLAYBOOK_DESCRIPTIONS[slug] || meta.firstParagraph || `${titleCase(slug)} playbook`,
        relativePath: `skills/poteto-mode/playbooks/${file}`,
        absolutePath,
      });
    }
  }

  // 2. Skills & Principles
  const skillsDir = path.join(rootPath, "skills");
  if (existsSync(skillsDir)) {
    for (const entry of readdirSync(skillsDir, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (!entry.isDirectory()) continue;
      const skillFile = path.join(skillsDir, entry.name, "SKILL.md");
      if (!existsSync(skillFile)) continue;
      const content = readFileSync(skillFile, "utf8");
      const meta = parseMarkdownMeta(content);

      if (entry.name.startsWith("principle-")) {
        const shortName = entry.name.slice("principle-".length);
        items.push({
          kind: "principle",
          id: `principle:${shortName}`,
          name: shortName,
          title: meta.title || titleCase(shortName),
          category: PRINCIPLE_CATEGORIES[shortName] || "Principle",
          description: meta.description || meta.firstParagraph || titleCase(shortName),
          relativePath: `skills/${entry.name}/SKILL.md`,
          absolutePath: skillFile,
        });
      } else {
        items.push({
          kind: "skill",
          id: `skill:${entry.name}`,
          name: entry.name,
          title: meta.title || titleCase(entry.name),
          category: SKILL_CATEGORIES[entry.name] || "Workflow",
          description: meta.description || meta.firstParagraph || titleCase(entry.name),
          relativePath: `skills/${entry.name}/SKILL.md`,
          absolutePath: skillFile,
        });
      }
    }
  }

  // 3. Subagent personas
  const agentsDir = path.join(rootPath, "agents");
  if (existsSync(agentsDir)) {
    for (const file of readdirSync(agentsDir).sort()) {
      if (!file.endsWith(".md")) continue;
      const slug = file.replace(/\.md$/, "");
      const absolutePath = path.join(agentsDir, file);
      const content = readFileSync(absolutePath, "utf8");
      const meta = parseMarkdownMeta(content);
      items.push({
        kind: "persona",
        id: `persona:${slug}`,
        name: slug,
        title: meta.title || titleCase(slug),
        category: "Subagent Persona",
        description: meta.description || meta.firstParagraph || titleCase(slug),
        relativePath: `agents/${file}`,
        absolutePath,
      });
    }
  }

  // 4. Guides
  const guideDir = path.join(rootPath, "docs", "guide");
  if (existsSync(guideDir)) {
    for (const file of readdirSync(guideDir).sort()) {
      if (!file.endsWith(".md")) continue;
      const slug = file.replace(/\.md$/, "");
      const absolutePath = path.join(guideDir, file);
      const content = readFileSync(absolutePath, "utf8");
      const meta = parseMarkdownMeta(content);
      items.push({
        kind: "guide",
        id: `guide:${slug}`,
        name: slug,
        title: meta.title || titleCase(slug),
        category: "Guide",
        description: meta.firstParagraph || titleCase(slug),
        relativePath: `docs/guide/${file}`,
        absolutePath,
      });
    }
  }

  // 5. Special runtime docs: Paseo adapter & worker.md
  const adapterPath = path.join(rootPath, "docs", "harness", "paseo.md");
  if (existsSync(adapterPath)) {
    items.push({
      kind: "adapter",
      id: "adapter:paseo",
      name: "paseo",
      title: "pstack in Paseo (Harness Adapter)",
      category: "Harness Adapter",
      description: "Maps Cursor pstack tools, subagents, models, and features to Paseo-native equivalents.",
      relativePath: "docs/harness/paseo.md",
      absolutePath: adapterPath,
    });
  }

  const workerPath = path.join(rootPath, "skills", "poteto-mode", "worker.md");
  if (existsSync(workerPath)) {
    items.push({
      kind: "worker",
      id: "worker:worker",
      name: "worker",
      title: "Worker Contract (worker.md)",
      category: "Core Contract",
      description: "Universal operator-aligned contract prepended to every spawned worker kickoff.",
      relativePath: "skills/poteto-mode/worker.md",
      absolutePath: workerPath,
    });
  }

  const counts = {
    playbook: items.filter((item) => item.kind === "playbook").length,
    skill: items.filter((item) => item.kind === "skill").length,
    principle: items.filter((item) => item.kind === "principle").length,
    persona: items.filter((item) => item.kind === "persona").length,
    guide: items.filter((item) => item.kind === "guide").length,
  };

  cachedCatalog = { rootPath, version, counts, items };
  return cachedCatalog;
}

export function queryPstackCatalog(filter: {
  kind?: PstackItemKind;
  query?: string;
}): PstackCatalogData {
  const full = loadPstackCatalog();
  let items = full.items;

  if (filter.kind) {
    items = items.filter((item) => item.kind === filter.kind);
  }
  const q = filter.query?.trim().toLowerCase();
  if (q) {
    items = items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q),
    );
  }

  return {
    rootPath: full.rootPath,
    version: full.version,
    counts: full.counts,
    items,
  };
}

function normalizeLookupName(kind: PstackItemKind, rawName: string): string {
  const clean = rawName
    .trim()
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/\.md$/, "");
  if (kind === "principle" && clean.startsWith("principle-")) {
    return clean.slice("principle-".length);
  }
  if (clean.startsWith(`${kind}:`)) {
    return clean.slice(kind.length + 1);
  }
  return clean;
}

export function findPstackItem(kind: PstackItemKind, rawName: string): PstackCatalogItem | null {
  const catalog = loadPstackCatalog();
  if (kind === "adapter") {
    return catalog.items.find((item) => item.kind === "adapter") ?? null;
  }
  if (kind === "worker") {
    return catalog.items.find((item) => item.kind === "worker") ?? null;
  }

  const normalized = normalizeLookupName(kind, rawName);
  const exact = catalog.items.find(
    (item) => item.kind === kind && item.name.toLowerCase() === normalized,
  );
  if (exact) return exact;

  // Allow matching kebab-case or spaces
  const kebab = normalized.replace(/[\s_]+/g, "-");
  return (
    catalog.items.find((item) => item.kind === kind && item.name.toLowerCase() === kebab) ?? null
  );
}

export function readPstackItem(
  kind: PstackItemKind,
  rawName: string,
): { item: PstackCatalogItem; content: string } {
  const item = findPstackItem(kind, rawName);
  if (!item) {
    throw new Error(`Pstack ${kind} "${rawName}" not found. Call pstack_catalog to list valid names.`);
  }
  const content = readFileSync(item.absolutePath, "utf8");
  return { item, content };
}

export function getSpecialPaths(): {
  rootPath: string;
  potetoModePath: string;
  potetoModeDir: string;
  workerPath: string;
  adapterPath: string;
} {
  const rootPath = resolvePstackRoot();
  const potetoModeDir = path.join(rootPath, "skills", "poteto-mode");
  return {
    rootPath,
    potetoModeDir,
    potetoModePath: path.join(potetoModeDir, "SKILL.md"),
    workerPath: path.join(potetoModeDir, "worker.md"),
    adapterPath: path.join(rootPath, "docs", "harness", "paseo.md"),
  };
}

export function buildInvocationPrompt(
  kind: PstackItemKind,
  name: string,
  userArgs?: string,
): { prompt: string; title: string; absolutePath: string; adapterPath: string } {
  const { item } = readPstackItem(kind, name);
  const { potetoModePath, adapterPath } = getSpecialPaths();
  const trimmedArgs = userArgs?.trim() ?? "";

  let directive: string;
  if (kind === "playbook") {
    directive = [
      `Run pstack in Poteto Mode using the **${item.title}** playbook.`,
      `1. Read the Paseo harness adapter: ${adapterPath} (or call pstack_read({ kind: "adapter", name: "paseo" })).`,
      `2. Read Poteto Mode in full: ${potetoModePath} (or call pstack_read({ kind: "skill", name: "poteto-mode" })).`,
      `3. Read the playbook in full: ${item.absolutePath} (or call pstack_read({ kind: "playbook", name: "${item.name}" })), copy its steps into your checklist first, and execute it.`,
    ].join("\n");
  } else if (kind === "skill" && item.name === "poteto-mode") {
    directive = [
      `Run this task in **Poteto Mode** (pstack).`,
      `1. Read the Paseo harness adapter: ${adapterPath} (or call pstack_read({ kind: "adapter", name: "paseo" })).`,
      `2. Read Poteto Mode in full: ${item.absolutePath} (or call pstack_read({ kind: "skill", name: "poteto-mode" })), match the task to a playbook, read that playbook, and follow every non-negotiable.`,
    ].join("\n");
  } else {
    directive = [
      `Use the pstack ${item.kind} **${item.title}** (\`${item.name}\`).`,
      `1. Read ${item.absolutePath} in full (or call pstack_read({ kind: "${item.kind}", name: "${item.name}" })).`,
      `2. Read ${adapterPath} (or call pstack_read({ kind: "adapter", name: "paseo" })) for Paseo tool/model mappings.`,
      `3. Follow its instructions strictly.`,
    ].join("\n");
  }

  const prompt = trimmedArgs ? `${directive}\n\nTask:\n${trimmedArgs}` : directive;
  return {
    prompt,
    title: item.title,
    absolutePath: item.absolutePath,
    adapterPath,
  };
}
