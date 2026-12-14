import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readlinkSync,
  symlinkSync,
  unlinkSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { resolvePstackRoot } from "./corpus";

const CORE_EXPORT_SKILLS = [
  "poteto-mode",
  "poteto-help",
  "setup-pstack",
  "arena",
  "interrogate",
  "swarm",
  "architect",
  "how",
  "why",
  "sharpen",
  "reframe",
  "in-your-own-words",
  "blast-radius",
  "no-comments",
  "unslop",
  "bro",
  "tdd",
  "ketchup",
  "teach",
  "figure-it-out",
  "reflect",
  "correct",
  "technical-writing",
  "typescript-best-practices",
  "show-me-your-work",
  "benchmark-checklist",
];

function getGlobalSkillsDir(): string {
  return path.join(homedir(), ".agents", "skills");
}

function isSymlinkIntoPstack(linkPath: string, pstackSkillsDir: string): boolean {
  try {
    const stat = lstatSync(linkPath);
    if (!stat.isSymbolicLink()) return false;
    const target = readlinkSync(linkPath);
    const resolved = path.resolve(path.dirname(linkPath), target);
    return resolved.startsWith(pstackSkillsDir + path.sep) || resolved === pstackSkillsDir;
  } catch {
    return false;
  }
}

export function manageGlobalSkills(action: "status" | "sync" | "remove"): {
  targetDir: string;
  installedCount: number;
  totalCount: number;
  createdCount: number;
  skippedCount: number;
  removedCount: number;
  syncedNames: string[];
  message: string;
} {
  const rootPath = resolvePstackRoot();
  const pstackSkillsDir = path.join(rootPath, "skills");
  const targetDir = getGlobalSkillsDir();

  const availableSkills = CORE_EXPORT_SKILLS.filter((name) =>
    existsSync(path.join(pstackSkillsDir, name, "SKILL.md")),
  );

  if (action === "sync") {
    mkdirSync(targetDir, { recursive: true });
    let created = 0;
    let skippedConflicts = 0;

    for (const name of availableSkills) {
      const source = path.join(pstackSkillsDir, name);
      const dest = path.join(targetDir, `pstack-${name}`);
      if (existsSync(dest)) {
        if (isSymlinkIntoPstack(dest, pstackSkillsDir)) {
          continue;
        }
        skippedConflicts++;
        continue;
      }
      symlinkSync(source, dest, "dir");
      created++;
    }

    const syncedNames = listSyncedNames(targetDir, pstackSkillsDir);
    return {
      targetDir,
      installedCount: syncedNames.length,
      totalCount: availableSkills.length,
      createdCount: created,
      skippedCount: skippedConflicts,
      removedCount: 0,
      syncedNames,
      message:
        created > 0
          ? `Synced ${created} pstack skills into ${targetDir} (${syncedNames.length}/${availableSkills.length} active${skippedConflicts ? `, ${skippedConflicts} skipped` : ""}).`
          : `All ${syncedNames.length}/${availableSkills.length} pstack skills are already synced in ${targetDir}.`,
    };
  }

  if (action === "remove") {
    let removed = 0;
    if (existsSync(targetDir)) {
      for (const entry of readdirSync(targetDir)) {
        const full = path.join(targetDir, entry);
        if (isSymlinkIntoPstack(full, pstackSkillsDir)) {
          unlinkSync(full);
          removed++;
        }
      }
    }
    return {
      targetDir,
      installedCount: 0,
      totalCount: availableSkills.length,
      createdCount: 0,
      skippedCount: 0,
      removedCount: removed,
      syncedNames: [],
      message: `Removed ${removed} pstack skill symlink(s) from ${targetDir}.`,
    };
  }

  const syncedNames = listSyncedNames(targetDir, pstackSkillsDir);
  return {
    targetDir,
    installedCount: syncedNames.length,
    totalCount: availableSkills.length,
    createdCount: 0,
    skippedCount: 0,
    removedCount: 0,
    syncedNames,
    message:
      syncedNames.length > 0
        ? `${syncedNames.length}/${availableSkills.length} pstack skills synced to ${targetDir}.`
        : `Not synced to ${targetDir} (Paseo plugin tools & slash commands already work globally without symlinks).`,
  };
}

function listSyncedNames(targetDir: string, pstackSkillsDir: string): string[] {
  if (!existsSync(targetDir)) return [];
  const names: string[] = [];
  for (const entry of readdirSync(targetDir).sort()) {
    const full = path.join(targetDir, entry);
    if (isSymlinkIntoPstack(full, pstackSkillsDir)) {
      names.push(entry);
    }
  }
  return names;
}
