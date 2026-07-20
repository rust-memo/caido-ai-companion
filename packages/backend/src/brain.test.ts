import { describe, expect, it } from "vitest";

import { getBrainSkill, listBrainSkills, resolveBrainSkill } from "./brain";

const CLAUDE_BRAIN = "/home/adminsec/Downloads/addon/123/ClaudeBrain";

describe("ClaudeBrain integration", () => {
  it("discovers installed playbooks without exposing their file paths", async () => {
    const catalog = await listBrainSkills(CLAUDE_BRAIN);
    expect(catalog.available).toBe(true);
    expect(catalog.skills.some((skill) => skill.id === "hunt-api")).toBe(true);
    expect(JSON.stringify(catalog.skills)).not.toContain("SKILL.md");
  });

  it("loads one validated playbook on demand", async () => {
    const skill = await getBrainSkill(CLAUDE_BRAIN, "hunt-idor");
    expect(skill?.instructions).toContain("IDOR");
    expect(skill?.instructionBytes).toBeGreaterThan(100);
    expect(await getBrainSkill(CLAUDE_BRAIN, "../CLAUDE.md")).toBeUndefined();
  });

  it("auto-routes security language to the matching playbook", async () => {
    const skill = await resolveBrainSkill(
      CLAUDE_BRAIN,
      "AUTO",
      "Review this request for SQL injection",
    );
    expect(skill?.id).toBe("hunt-sqli");
  });
});
