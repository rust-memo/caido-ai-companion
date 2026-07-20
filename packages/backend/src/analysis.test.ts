import { describe, expect, it } from "vitest";

import { parseAnalysisOutput } from "./analysis";

describe("structured analysis output", () => {
  it("separates the chat answer from the analysis side-panel data", () => {
    const parsed = parseAnalysisOutput(
      'Readable\n```analysis_json\n{"answer":"Use the nonce result","summary":"Needs manual proof","verdict":"inconclusive","confidence":72,"observations":["Token changes"],"evidence":{"supporting":[],"contradicting":[],"missing":["Replay"],"manualVerification":["Replay twice"]},"steps":[{"order":1,"title":"Replay","details":"Send it again","manual":true}],"followUpQuestions":["What status came back?"]}\n```',
      "SECURITY_REVIEW",
    );
    expect(parsed.answer).toBe("Use the nonce result");
    expect(parsed.analysis?.verdict).toBe("inconclusive");
    expect(parsed.analysis?.steps?.[0]?.title).toBe("Replay");
  });
});
