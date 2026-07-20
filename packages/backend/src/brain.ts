import { readdir, readFile } from "fs/promises";
import { join, resolve } from "path";

import type {
  BrainCatalog,
  BrainSkillDetail,
  BrainSkillSummary,
} from "./types";

const MAX_SKILLS = 128;
const MAX_SKILL_CHARS = 32_000;
const VALID_SKILL_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

export async function listBrainSkills(
  rootInput: string,
): Promise<BrainCatalog> {
  const root = normalizeRoot(rootInput);
  if (root === "") {
    return {
      available: false,
      root,
      skills: [],
      reason: "ClaudeBrain path is not configured.",
    };
  }
  const skillRoot = await locateSkillRoot(root);
  if (skillRoot === undefined) {
    return {
      available: false,
      root,
      skills: [],
      reason: `No ClaudeBrain skill directory was found under ${root}.`,
    };
  }

  try {
    const entries = (await readdir(skillRoot)).sort().slice(0, MAX_SKILLS);
    const skills: BrainSkillSummary[] = [];
    for (const id of entries) {
      if (!VALID_SKILL_ID.test(id)) continue;
      const detail = await readSkillFile(skillRoot, id).catch(() => undefined);
      if (detail !== undefined) skills.push(summaryOf(detail));
    }
    return {
      available: skills.length > 0,
      root,
      skills: skills.sort((a, b) =>
        a.category === b.category
          ? a.name.localeCompare(b.name)
          : a.category.localeCompare(b.category),
      ),
      reason:
        skills.length === 0
          ? "ClaudeBrain was found, but no valid SKILL.md files were readable."
          : undefined,
    };
  } catch (error) {
    return {
      available: false,
      root,
      skills: [],
      reason: safeMessage(error),
    };
  }
}

export async function getBrainSkill(
  rootInput: string,
  id: string,
): Promise<BrainSkillDetail | undefined> {
  if (!VALID_SKILL_ID.test(id)) return undefined;
  const root = normalizeRoot(rootInput);
  const skillRoot = await locateSkillRoot(root);
  if (skillRoot === undefined) return undefined;
  return readSkillFile(skillRoot, id).catch(() => undefined);
}

export async function resolveBrainSkill(
  rootInput: string,
  selection: string | undefined,
  routeText: string,
): Promise<BrainSkillDetail | undefined> {
  if (selection === undefined || selection === "NONE") return undefined;
  if (selection !== "AUTO") return getBrainSkill(rootInput, selection);

  const catalog = await listBrainSkills(rootInput);
  if (!catalog.available) return undefined;
  const available = new Set(catalog.skills.map((skill) => skill.id));
  const routed = await autoRoute(rootInput, routeText, available);
  const fallback = available.has("hunt-api")
    ? "hunt-api"
    : catalog.skills[0]?.id;
  return routed === undefined && fallback === undefined
    ? undefined
    : getBrainSkill(rootInput, routed ?? fallback ?? "");
}

async function autoRoute(
  rootInput: string,
  routeText: string,
  available: Set<string>,
): Promise<string | undefined> {
  const root = normalizeRoot(rootInput);
  const triggerPath = join(root, "skills", "hunt", "triggers.json");
  try {
    const raw = (await readFile(triggerPath, "utf8")).toString("utf8");
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const text = routeText.slice(0, 64_000);
    for (const tier of ["triggers", "surface_triggers"]) {
      const mappings = recordValue(parsed[tier]);
      for (const [pattern, target] of Object.entries(mappings)) {
        let matched = false;
        try {
          matched = new RegExp(pattern, "i").test(text);
        } catch {
          continue;
        }
        if (!matched) continue;
        const targets = Array.isArray(target) ? target : [target];
        const selected = targets.find(
          (candidate): candidate is string =>
            typeof candidate === "string" && available.has(candidate),
        );
        if (selected !== undefined) return selected;
      }
    }
  } catch {
    /* Auto mode remains useful with the generic API playbook fallback. */
  }
  return undefined;
}

async function locateSkillRoot(root: string): Promise<string | undefined> {
  if (root === "") return undefined;
  const candidates = [
    join(root, ".openclaude", "skills"),
    join(root, "skills", "hunt"),
    join(root, "skills"),
  ];
  for (const candidate of candidates) {
    try {
      await readdir(candidate);
      return candidate;
    } catch {
      /* Try the next supported ClaudeBrain layout. */
    }
  }
  return undefined;
}

async function readSkillFile(
  skillRoot: string,
  id: string,
): Promise<BrainSkillDetail> {
  const raw = (
    await readFile(join(skillRoot, id, "SKILL.md"), "utf8")
  ).toString("utf8");
  const frontmatter = /^---\s*\n([\s\S]*?)\n---\s*\n?/.exec(raw);
  const metadata = frontmatter?.[1] ?? "";
  const declaredName = metadataValue(metadata, "name");
  const description = metadataValue(metadata, "description");
  const instructions = raw
    .slice(frontmatter?.[0].length ?? 0)
    .trim()
    .slice(0, MAX_SKILL_CHARS);
  const skill: BrainSkillDetail = {
    id,
    name: humanName(declaredName.length > 0 ? declaredName : id),
    description:
      description.length > 0
        ? description
        : "ClaudeBrain security-analysis playbook.",
    category: categoryFor(id),
    instructions,
    instructionBytes: Buffer.byteLength(instructions, "utf8"),
  };
  return skill;
}

function metadataValue(metadata: string, key: string): string {
  const match = new RegExp(`^${key}:\\s*(.+)$`, "im").exec(metadata);
  return (match?.[1] ?? "").trim().replace(/^['"]|['"]$/g, "");
}

function categoryFor(id: string): string {
  if (id.startsWith("hunt-")) return "Hunting playbooks";
  if (id.startsWith("ctf-")) return "CTF workflows";
  if (/wiki|research|learn|nday|arsenal/.test(id)) return "Knowledge workflows";
  if (/triage|evidence|coverage|next-move|ingest|disclosure/.test(id))
    return "Investigation workflow";
  return "General workflow";
}

function humanName(value: string): string {
  return value
    .split("-")
    .filter(Boolean)
    .map((word) => word[0]?.toUpperCase() + word.slice(1))
    .join(" ");
}

function summaryOf(detail: BrainSkillDetail): BrainSkillSummary {
  return {
    id: detail.id,
    name: detail.name,
    description: detail.description,
    category: detail.category,
  };
}

function normalizeRoot(value: string): string {
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed === "" ? "" : resolve(trimmed);
}

function recordValue(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function safeMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
