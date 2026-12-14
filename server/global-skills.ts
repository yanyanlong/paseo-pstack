import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { resolvePstackRoot } from "./corpus";

const COPY_MARKER_FILE = ".paseo-pstack-synced.json";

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

function normalizeFsPath(p: string): string {
  const cleaned = p.replace(/^\\\\\?\\/, "");
  const resolved = path.resolve(cleaned).replace(/[\\/]+$/, "");
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function entryExists(p: string): boolean {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

function isManagedEntry(entryPath: string, pstackSkillsDir: string): boolean {
  try {
    const stat = lstatSync(entryPath);
    if (stat.isSymbolicLink()) {
      const target = readlinkSync(entryPath);
      const resolvedTarget = normalizeFsPath(path.resolve(path.dirname(entryPath), target));
      const normalizedRoot = normalizeFsPath(pstackSkillsDir);
      return (
        resolvedTarget === normalizedRoot ||
        resolvedTarget.startsWith(normalizedRoot + path.sep) ||
        (path.basename(entryPath).startsWith("pstack-") &&
          resolvedTarget.includes(`${path.sep}paseo-pstack${path.sep}`))
      );
    }
    if (stat.isDirectory()) {
      const markerPath = path.join(entryPath, COPY_MARKER_FILE);
      if (existsSync(markerPath)) {
        const parsed = JSON.parse(readFileSync(markerPath, "utf8")) as { managedBy?: string };
        return parsed.managedBy === "paseo-pstack";
      }
    }
  } catch {
    return false;
  }
  return false;
}

function linkOrCopySkill(source: string, dest: string): "link" | "copy" {
  const linkType = process.platform === "win32" ? "junction" : "dir";
  try {
    symlinkSync(source, dest, linkType);
    return "link";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code !== "EPERM" && code !== "EACCES" && code !== "ENOTSUP" && code !== "UNKNOWN") {
      throw error;
    }
    // Fallback for restricted Windows environments where symlinks/junctions are disallowed.
    cpSync(source, dest, { recursive: true });
    writeFileSync(
      path.join(dest, COPY_MARKER_FILE),
      JSON.stringify({ managedBy: "paseo-pstack", source }, null, 2) + "\n",
      "utf8",
    );
    return "copy";
  }
}

function removeManagedEntry(entryPath: string): void {
  const stat = lstatSync(entryPath);
  if (stat.isSymbolicLink()) {
    unlinkSync(entryPath);
  } else {
    rmSync(entryPath, { recursive: true, force: true });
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
      if (entryExists(dest)) {
        if (isManagedEntry(dest, pstackSkillsDir)) {
          // Refresh broken or stale-checkout links automatically
          if (!existsSync(path.join(dest, "SKILL.md"))) {
            removeManagedEntry(dest);
            linkOrCopySkill(source, dest);
            created++;
          }
          continue;
        }
        skippedConflicts++;
        continue;
      }
      linkOrCopySkill(source, dest);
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
        if (isManagedEntry(full, pstackSkillsDir)) {
          removeManagedEntry(full);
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
      message: `Removed ${removed} pstack skill(s) from ${targetDir}.`,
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
    if (isManagedEntry(full, pstackSkillsDir)) {
      names.push(entry);
    }
  }
  return names;
}
